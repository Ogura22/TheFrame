import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { gerarSlots } from "@/lib/mock-data";
import { calcularReserva, horasEntre } from "@/lib/precos";
import { AsaasErro, criarClienteAsaas, criarCobrancaAsaas } from "@/lib/asaas";
import {
  MINUTOS_SEGURANDO_HORARIO,
  existeConflito,
  hojeBrasil,
  liberarReservasExpiradas,
} from "@/lib/pagamentos";

const HORARIOS = gerarSlots("07:00", "24:00", 30);
// O fim é exclusivo: pode ser qualquer horário depois do primeiro, até 24:00.
const FINS = [...HORARIOS.slice(1), "24:00"];

interface Pedido {
  salaId: string;
  dia: string;
  inicio: string;
  fim: string;
  metodo: "pix" | "cartao";
  cpf?: string;
  itens?: { id: string; quantidade: number }[];
}

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    const digito = ((soma * 10) % 11) % 10;
    if (digito !== Number(cpf[tamanho])) return false;
  }
  return true;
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
    .select("id, tipo, clinica_id, nome, email, celular, cpf, asaas_customer_id")
    .eq("id", user.id)
    .single();
  if (!perfil || perfil.tipo !== "cliente") return erro("Apenas clientes podem reservar.", 403);

  const { data: sala } = await admin
    .from("salas")
    .select("id, nome, clinica_id, valor_hora, clinicas(asaas_wallet_id)")
    .eq("id", pedido.salaId)
    .single();
  if (!sala || sala.clinica_id !== perfil.clinica_id) return erro("Sala não encontrada.", 404);

  const carteira = (sala.clinicas as unknown as { asaas_wallet_id: string | null } | null)
    ?.asaas_wallet_id;
  if (!carteira) {
    return erro("Esta clínica ainda não configurou o recebimento de pagamentos online.");
  }

  // Regra do plano: mínimo de horas por reserva.
  const horas = horasEntre(pedido.inicio, pedido.fim);
  const { data: assinatura } = await admin
    .from("assinaturas")
    .select("planos(horas_minimas)")
    .eq("cliente_id", user.id)
    .eq("status", "ativa")
    .maybeSingle();
  let horasMinimas: number = 1;
  const doPlano = (assinatura?.planos as unknown as { horas_minimas: number } | null)
    ?.horas_minimas;
  if (doPlano != null) {
    horasMinimas = doPlano;
  } else {
    const { data: avulso } = await admin
      .from("planos")
      .select("horas_minimas")
      .eq("clinica_id", sala.clinica_id)
      .eq("tipo", "avulso")
      .maybeSingle();
    horasMinimas = (avulso?.horas_minimas as number | undefined) ?? 1;
  }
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
        .eq("clinica_id", sala.clinica_id)
        .in("id", pedidoItens.map((i) => i.id))
    : { data: [] };
  const itens = pedidoItens.map((p) => ({ ...p, db: itensDb?.find((i) => i.id === p.id) }));
  const faltando = itens.find((i) => !i.db || i.db.estoque < i.quantidade);
  if (faltando) {
    return erro(faltando.db ? `Estoque insuficiente de ${faltando.db.nome}.` : "Item não encontrado.");
  }

  const valores = calcularReserva(
    horas,
    sala.valor_hora,
    itens.map((i) => ({ preco: i.db!.preco, quantidade: i.quantidade }))
  );

  // CPF é obrigatório para o Asaas emitir a cobrança.
  let cpf = perfil.cpf?.replace(/\D/g, "") ?? "";
  if (!cpf) {
    cpf = pedido.cpf?.replace(/\D/g, "") ?? "";
    if (!cpfValido(cpf)) return erro("Informe um CPF válido para pagar.");
    await admin.from("perfis").update({ cpf }).eq("id", perfil.id);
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
      clinica_id: sala.clinica_id,
      cliente_id: user.id,
      sala_id: sala.id,
      dia: pedido.dia,
      hora_inicio: pedido.inicio,
      hora_fim: pedido.fim,
      valor: valores.valorBase,
      valor_total: valores.totalGeral,
      status: "pendente",
      pago: false,
      pagamento_metodo: pedido.metodo,
      expira_em: new Date(Date.now() + MINUTOS_SEGURANDO_HORARIO * 60_000).toISOString(),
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

  try {
    let clienteAsaas = perfil.asaas_customer_id;
    if (!clienteAsaas) {
      clienteAsaas = (
        await criarClienteAsaas({
          nome: perfil.nome,
          cpf,
          email: perfil.email,
          celular: perfil.celular,
          referencia: perfil.id,
        })
      ).id;
      await admin.from("perfis").update({ asaas_customer_id: clienteAsaas }).eq("id", perfil.id);
    }

    // O Asaas só aceita URL de retorno do domínio cadastrado na conta (Minha
    // Conta → Informações). APP_URL fixa esse domínio, para não depender do
    // endereço pelo qual o cliente abriu o site (ex.: links de deploy da
    // Vercel). Em localhost não há retorno: o cliente volta por "Minhas reservas".
    const origem = (process.env.APP_URL ?? request.nextUrl.origin).replace(/\/+$/, "");
    const dadosCobranca = {
      clienteId: clienteAsaas,
      metodo: pedido.metodo,
      valor: valores.totalGeral,
      vencimento: hojeBrasil(),
      descricao: `Reserva ${sala.nome} — ${pedido.dia.split("-").reverse().join("/")} ${pedido.inicio}–${pedido.fim}`,
      referencia: reserva.id,
      carteiraClinica: carteira,
      valorClinica: valores.valorClinica,
      urlRetorno: origem.startsWith("https://")
        ? `${origem}/cliente/pagamento?reserva=${reserva.id}`
        : undefined,
    };
    let cobranca;
    try {
      cobranca = await criarCobrancaAsaas(dadosCobranca);
    } catch (e) {
      // Domínio não cadastrado ou diferente: cobra sem o retorno automático
      // em vez de travar o pagamento.
      const erroDeRetorno =
        e instanceof AsaasErro && /successUrl|dom[ií]nio/i.test(e.message);
      if (!erroDeRetorno || !dadosCobranca.urlRetorno) throw e;
      console.warn("Asaas recusou a URL de retorno; cobrando sem ela:", e.message);
      cobranca = await criarCobrancaAsaas({ ...dadosCobranca, urlRetorno: undefined });
    }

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
