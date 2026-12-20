import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcularReserva, horasEntre } from "@/lib/precos";
import { AsaasErro } from "@/lib/asaas";
import {
  FINS_RESERVA as FINS,
  HORARIOS_RESERVA as HORARIOS,
  MINUTOS_SEGURANDO_HORARIO,
  cpfValido,
  criarCobrancaComRetorno,
  existeConflito,
  formatarQuando,
  garantirClienteAsaas,
  hojeBrasil,
  horasMinimasDoCliente,
  liberarReservasExpiradas,
} from "@/lib/pagamentos";
import { ajustarHorasPlano, assinaturaVigente, horasCobertasPeloPlano } from "@/lib/assinaturas";
import { camposContratoFaltando } from "@/lib/contrato";
import {
  contratoVigente,
  politicaDoAnexo,
  registrarAceitesDaReserva,
} from "@/lib/contrato-servidor";


interface Pedido {
  salaId: string;
  dia: string;
  inicio: string;
  fim: string;
  metodo: "pix" | "cartao";
  cpf?: string;
  itens?: { id: string; quantidade: number }[];
  /** Versão do contrato que o cliente leu e aceitou na tela. */
  contratoVersao?: number;
}

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Sessão expirada. Faça login de novo.", 401);

  const pedido = (await request.json().catch(() => null)) as Pedido | null;
  if (
    !pedido ||
    !/^\d{4}-\d{2}-\d{2}$/.test(pedido.dia) ||
    !HORARIOS.includes(pedido.inicio) ||
    !FINS.includes(pedido.fim) ||
    pedido.fim <= pedido.inicio ||
    !["pix", "cartao"].includes(pedido.metodo)
  ) {
    return erro("Dados da reserva inválidos.");
  }
  if (pedido.dia < hojeBrasil()) return erro("Escolha uma data a partir de hoje.");

  const admin = createAdminClient();

  const { data: perfil } = await admin
    .from("perfis")
    .select(
      "id, tipo, espaco_id, nome, email, celular, cpf, asaas_customer_id, nacionalidade, estado_civil, especialidade, registro_profissional, rg, rg_orgao, endereco_cobranca, cep"
    )
    .eq("id", user.id)
    .single();
  if (!perfil || perfil.tipo !== "cliente") return erro("Apenas clientes podem reservar.", 403);

  const { data: sala } = await admin
    .from("salas")
    .select("id, nome, espaco_id, valor_hora, ativa, espacos(asaas_wallet_id, nome, documento, endereco, cidade)")
    .eq("id", pedido.salaId)
    .single();
  if (!sala || sala.espaco_id !== perfil.espaco_id) return erro("Sala não encontrada.", 404);
  if (!sala.ativa) return erro("Esta sala está temporariamente indisponível.");

  const carteira = (sala.espacos as unknown as { asaas_wallet_id: string | null } | null)
    ?.asaas_wallet_id;

  // Regra do plano: mínimo de horas por reserva.
  const horas = horasEntre(pedido.inicio, pedido.fim);
  const horasMinimas = await horasMinimasDoCliente(admin, user.id, sala.espaco_id);
  if (horas < horasMinimas) return erro(`Seu plano exige no mínimo ${horasMinimas}h por reserva.`);

  // Itens: preço e estoque vêm do banco, nunca do navegador.
  const pedidoItens = (pedido.itens ?? []).filter((i) => i.quantidade > 0);
  if (pedidoItens.some((i) => !Number.isInteger(i.quantidade) || i.quantidade > 99)) {
    return erro("Quantidade de itens inválida.");
  }
  const { data: itensDb } = pedidoItens.length
    ? await admin
        .from("itens")
        .select("id, nome, preco, estoque")
        .eq("espaco_id", sala.espaco_id)
        .in("id", pedidoItens.map((i) => i.id))
    : { data: [] };
  const itens = pedidoItens.map((p) => ({ ...p, db: itensDb?.find((i) => i.id === p.id) }));
  const faltando = itens.find((i) => !i.db || i.db.estoque < i.quantidade);
  if (faltando) {
    return erro(faltando.db ? `Estoque insuficiente de ${faltando.db.nome}.` : "Item não encontrado.");
  }

  // Plano Flex: as horas do pacote cobrem a reserva (sem cobrança); só o que
  // passar delas é cobrado. As horas são descontadas quando a reserva é paga.
  const horasPlano = horasCobertasPeloPlano(await assinaturaVigente(admin, user.id), horas);
  const valores = calcularReserva(
    horas - horasPlano,
    sala.valor_hora,
    itens.map((i) => ({ preco: i.db!.preco, quantidade: i.quantidade })),
    pedido.metodo
  );
  const semCobranca = valores.totalGeral === 0;

  if (!carteira && !semCobranca) {
    return erro("Este espaço ainda não configurou o recebimento de pagamentos online.");
  }

  // CPF é obrigatório para o Asaas emitir a cobrança.
  let cpf = perfil.cpf?.replace(/\D/g, "") ?? "";
  if (!cpf && !semCobranca) {
    cpf = pedido.cpf?.replace(/\D/g, "") ?? "";
    if (!cpfValido(cpf)) return erro("Informe um CPF válido para pagar.");
    await admin.from("perfis").update({ cpf }).eq("id", perfil.id);
  }

  // Contrato: se o espaço publicou um, o cliente precisa ter os dados que ele
  // exige e ter aceitado exatamente a versão vigente.
  const contrato = await contratoVigente(admin, sala.espaco_id);
  if (contrato) {
    const faltandoNoContrato = camposContratoFaltando({ ...perfil, cpf: perfil.cpf || cpf });
    if (faltandoNoContrato.length) {
      return erro(
        `Complete seus dados para o contrato: ${faltandoNoContrato.map((c) => c.rotulo).join(", ")}.`,
        422
      );
    }
    if (pedido.contratoVersao !== contrato.versao) {
      return erro("O contrato do espaço foi atualizado. Leia e aceite a versão nova.", 409);
    }
  }

  await liberarReservasExpiradas(admin, sala.id, pedido.dia);
  if (
    await existeConflito(admin, {
      salaId: sala.id,
      dia: pedido.dia,
      inicio: pedido.inicio,
      fim: pedido.fim,
    })
  ) {
    return erro("Esse horário acabou de ser reservado. Escolha outro.", 409);
  }

  const { data: reserva, error: erroReserva } = await admin
    .from("reservas")
    .insert({
      espaco_id: sala.espaco_id,
      cliente_id: user.id,
      sala_id: sala.id,
      dia: pedido.dia,
      hora_inicio: pedido.inicio,
      hora_fim: pedido.fim,
      valor: valores.valorBase,
      valor_total: valores.totalGeral,
      horas_plano: horasPlano,
      ...(semCobranca
        ? { status: "confirmada", pago: true }
        : {
            status: "pendente",
            pago: false,
            pagamento_metodo: pedido.metodo,
            expira_em: new Date(Date.now() + MINUTOS_SEGURANDO_HORARIO * 60_000).toISOString(),
          }),
    })
    .select("id")
    .single();
  if (erroReserva || !reserva) return erro("Não foi possível criar a reserva.", 500);

  if (itens.length) {
    await admin.from("reserva_itens").insert(
      itens.map((i) => ({
        reserva_id: reserva.id,
        item_id: i.id,
        quantidade: i.quantidade,
        preco_unitario: i.db!.preco,
      }))
    );
  }

  // Aceite eletrônico (contrato geral + Anexo de Uso Eventual), com o IP real.
  // Sem aceite registrado a reserva não segue.
  if (contrato) {
    const espacoContrato = sala.espacos as unknown as {
      nome: string;
      documento: string | null;
      endereco: string | null;
      cidade: string | null;
    };
    const politica = await politicaDoAnexo(admin, sala.espaco_id);
    try {
      await registrarAceitesDaReserva(admin, {
        contrato,
        clienteId: user.id,
        locatario: { ...perfil, cpf: perfil.cpf || cpf },
        espaco: espacoContrato,
        reservaId: reserva.id,
        request,
        anexo: {
          versaoContrato: contrato.versao,
          sala: sala.nome,
          dia: pedido.dia,
          inicio: pedido.inicio,
          fim: pedido.fim,
          horas,
          horasPlano,
          valorSala: valores.valorBase,
          comissao: valores.comissao,
          itens: itens.map((i) => ({
            nome: i.db!.nome,
            quantidade: i.quantidade,
            preco: i.db!.preco,
          })),
          taxaProcessamento: valores.taxaGateway,
          formaPagamento: semCobranca ? null : pedido.metodo,
          total: valores.totalGeral,
          ...politica,
        },
      });
    } catch (e) {
      console.error(e);
      await admin.from("reservas").delete().eq("id", reserva.id);
      return erro("Não foi possível registrar o aceite do contrato. Tente novamente.", 500);
    }
  }

  // Tudo coberto pelo plano: confirmada na hora, sem passar pelo Asaas.
  if (semCobranca) {
    await ajustarHorasPlano(admin, user.id, horasPlano);
    await admin.from("notificacoes").insert({
      espaco_id: sala.espaco_id,
      tipo: "reserva",
      titulo: "Nova reserva pelo plano",
      descricao: `Reserva de ${formatarQuando(pedido.dia, pedido.inicio, pedido.fim)} em ${sala.nome}, coberta pelas horas do plano.`,
    });
    return NextResponse.json({ reservaId: reserva.id, confirmada: true });
  }

  try {
    const clienteAsaas = await garantirClienteAsaas(admin, perfil, cpf);
    const cobranca = await criarCobrancaComRetorno(
      {
        clienteId: clienteAsaas,
        metodo: pedido.metodo,
        valor: valores.totalGeral,
        vencimento: hojeBrasil(),
        descricao: `Reserva ${sala.nome} — ${pedido.dia.split("-").reverse().join("/")} ${pedido.inicio}–${pedido.fim}`,
        referencia: reserva.id,
        carteiraEspaco: carteira!,
        valorEspaco: valores.valorEspaco,
      },
      request.nextUrl.origin
    );

    await admin
      .from("reservas")
      .update({ asaas_payment_id: cobranca.id, pagamento_url: cobranca.invoiceUrl })
      .eq("id", reserva.id);

    return NextResponse.json({ reservaId: reserva.id, url: cobranca.invoiceUrl });
  } catch (e) {
    // Sem cobrança, a reserva não pode ficar segurando o horário.
    await admin.from("reservas").delete().eq("id", reserva.id);
    console.error("Falha ao criar cobrança no Asaas:", e);
    return erro(
      e instanceof AsaasErro && e.status < 500
        ? `Pagamento recusado pelo Asaas: ${e.message}`
        : "Não foi possível iniciar o pagamento. Tente novamente.",
      502
    );
  }
}
