import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcularReserva, centavos, horasEntre } from "@/lib/precos";
import { AsaasErro, excluirCobrancaAsaas } from "@/lib/asaas";
import {
  FINS_RESERVA,
  HORARIOS_RESERVA,
  MINUTOS_SEGURANDO_HORARIO,
  cpfValido,
  criarCobrancaComRetorno,
  existeConflito,
  formatarQuando,
  formatarReais,
  garantirClienteAsaas,
  hojeBrasil,
  horasLimiteRemarcacao,
  horasMinimasDoCliente,
  liberarReservasExpiradas,
} from "@/lib/pagamentos";

// Reagendamento de uma reserva já paga. Vale na hora:
// - mesma duração ou menor: troca o horário e avisa o espaço (sem estorno
//   automático; o cliente combina com o espaço);
// - duração maior: cria uma reserva nova que segura o horário por 30 min e
//   cobra só a diferença. A troca acontece quando o pagamento é confirmado
//   (confirmarPagamento); se não pagar, a original continua valendo.

interface Pedido {
  reservaId: string;
  dia: string;
  inicio: string;
  fim: string;
  metodo?: "pix" | "cartao";
  cpf?: string;
}

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export async function POST(request: NextRequest) {
  try {
    return await reagendar(request);
  } catch (e) {
    console.error("Erro inesperado no reagendamento:", e);
    return erro(`Erro inesperado no reagendamento: ${(e as { message?: string } | null)?.message ?? String(e)}`, 500);
  }
}

async function reagendar(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Sessão expirada. Faça login de novo.", 401);

  const pedido = (await request.json().catch(() => null)) as Pedido | null;
  if (
    !pedido?.reservaId ||
    !/^\d{4}-\d{2}-\d{2}$/.test(pedido.dia) ||
    !HORARIOS_RESERVA.includes(pedido.inicio) ||
    !FINS_RESERVA.includes(pedido.fim) ||
    pedido.fim <= pedido.inicio
  ) {
    return erro("Dados do reagendamento inválidos.");
  }
  const hoje = hojeBrasil();
  if (pedido.dia < hoje) return erro("Escolha uma data a partir de hoje.");

  const admin = createAdminClient();

  const { data: original } = await admin
    .from("reservas")
    .select(
      "id, espaco_id, cliente_id, sala_id, dia, hora_inicio, hora_fim, valor, valor_total, status, pago, horas_plano, salas(nome, ativa, valor_hora, espacos(asaas_wallet_id))"
    )
    .eq("id", pedido.reservaId)
    .maybeSingle();
  if (!original || original.cliente_id !== user.id) return erro("Reserva não encontrada.", 404);
  if ((original.salas as unknown as { ativa: boolean } | null)?.ativa === false) {
    return erro("Esta sala está temporariamente desativada. Fale com o espaço para remarcar.");
  }
  if (original.status === "cancelada") return erro("Esta reserva foi cancelada.");
  if (!original.pago) return erro("Só é possível reagendar reservas já pagas.");
  if (original.dia < hoje) return erro("Esta reserva já passou.");

  // Prazo de remarcação: conta até o início da reserva original, no fuso de
  // Brasília (o servidor roda em UTC).
  const inicioOriginal = new Date(`${original.dia}T${original.hora_inicio.slice(0, 5)}:00-03:00`);
  const horasAte = (inicioOriginal.getTime() - Date.now()) / 3_600_000;
  if (horasAte <= 0) return erro("Esta reserva já começou.");
  const limiteHoras = await horasLimiteRemarcacao(admin, user.id, original.espaco_id);
  if (horasAte < limiteHoras) {
    return erro(
      `O prazo para remarcar é de ${limiteHoras}h de antecedência. Fale com o espaço para alterar esta reserva.`
    );
  }

  const inicioAtual = original.hora_inicio.slice(0, 5);
  const fimAtual = original.hora_fim.slice(0, 5);
  if (pedido.dia === original.dia && pedido.inicio === inicioAtual && pedido.fim === fimAtual) {
    return erro("Escolha um horário diferente do atual.");
  }

  const horasAtuais = horasEntre(inicioAtual, fimAtual);
  const horasNovas = horasEntre(pedido.inicio, pedido.fim);
  const horasMinimas = await horasMinimasDoCliente(admin, user.id, original.espaco_id);
  if (horasNovas < horasMinimas) {
    return erro(`Seu plano exige no mínimo ${horasMinimas}h por reserva.`);
  }

  await liberarReservasExpiradas(admin, original.sala_id, pedido.dia);
  // Pedidos de reagendamento anteriores desta reserva que não foram pagos
  // deixam de segurar horário.
  const { data: anteriores } = await admin
    .from("reservas")
    .update({ status: "cancelada" })
    .eq("reagenda_de", original.id)
    .eq("status", "pendente")
    .eq("pago", false)
    .select("asaas_payment_id");
  await Promise.allSettled(
    (anteriores ?? [])
      .map((r) => r.asaas_payment_id as string | null)
      .filter((id): id is string => !!id)
      .map((id) => excluirCobrancaAsaas(id))
  );

  if (
    await existeConflito(admin, {
      salaId: original.sala_id,
      dia: pedido.dia,
      inicio: pedido.inicio,
      fim: pedido.fim,
      ignorarId: original.id,
    })
  ) {
    return erro("Esse horário já está ocupado. Escolha outro.", 409);
  }

  const sala = original.salas as unknown as {
    nome: string;
    valor_hora: number;
    espacos: { asaas_wallet_id: string | null } | null;
  } | null;
  // Preço por hora que o cliente pagou na reserva original. Reserva coberta
  // (toda ou em parte) pelas horas do plano: as horas extras saem pelo valor
  // normal da sala e reduzir a duração não muda o valor pago.
  const usouPlano = (original.horas_plano ?? 0) > 0;
  const valorHora = usouPlano ? (sala?.valor_hora ?? 0) : original.valor / horasAtuais;
  const novoValorSala = usouPlano
    ? centavos(original.valor + Math.max(0, horasNovas - horasAtuais) * valorHora)
    : centavos(valorHora * horasNovas);
  const de = formatarQuando(original.dia, inicioAtual, fimAtual);
  const para = formatarQuando(pedido.dia, pedido.inicio, pedido.fim);

  // ---------- Mesma duração ou menor: vale na hora ----------
  if (horasNovas <= horasAtuais) {
    const { error: erroTroca } = await admin
      .from("reservas")
      .update({
        dia: pedido.dia,
        hora_inicio: pedido.inicio,
        hora_fim: pedido.fim,
        valor: novoValorSala,
        status: "confirmada",
      })
      .eq("id", original.id);
    if (erroTroca) {
      console.error("Falha ao reagendar (troca de horário):", erroTroca);
      return erro(`Não foi possível reagendar: ${erroTroca.message}`, 500);
    }

    const diferenca = centavos(original.valor - novoValorSala);
    await admin.from("notificacoes").insert({
      espaco_id: original.espaco_id,
      tipo: "reagendamento",
      titulo: "Reserva reagendada",
      descricao:
        `Reserva de ${de} passou para ${para}.` +
        (diferenca > 0
          ? ` Duração reduzida: o cliente pode pedir estorno de até ${formatarReais(diferenca)} da sala.`
          : ""),
    });
    return NextResponse.json({ modo: "reagendado" });
  }

  // ---------- Duração maior: cobra a diferença ----------
  const carteira = sala?.espacos?.asaas_wallet_id;
  if (!carteira) {
    return erro("Este espaço ainda não configurou o recebimento de pagamentos online.");
  }
  if (!pedido.metodo || !["pix", "cartao"].includes(pedido.metodo)) {
    return erro("Escolha a forma de pagamento da diferença.");
  }

  const { data: perfil } = await admin
    .from("perfis")
    .select("id, nome, email, celular, cpf, asaas_customer_id")
    .eq("id", user.id)
    .single();
  if (!perfil) return erro("Perfil não encontrado.", 404);
  let cpf = perfil.cpf?.replace(/\D/g, "") ?? "";
  if (!cpf) {
    cpf = pedido.cpf?.replace(/\D/g, "") ?? "";
    if (!cpfValido(cpf)) return erro("Informe um CPF válido para pagar.");
    await admin.from("perfis").update({ cpf }).eq("id", perfil.id);
  }

  // Comissão e taxa só sobre as horas a mais; o espaço recebe a sala extra.
  const diferenca = calcularReserva(horasNovas - horasAtuais, valorHora, [], pedido.metodo);

  const { data: nova, error: erroNova } = await admin
    .from("reservas")
    .insert({
      espaco_id: original.espaco_id,
      cliente_id: user.id,
      sala_id: original.sala_id,
      dia: pedido.dia,
      hora_inicio: pedido.inicio,
      hora_fim: pedido.fim,
      valor: novoValorSala,
      // Enquanto pendente, guarda só a diferença; na confirmação vira
      // original + diferença.
      valor_total: diferenca.totalGeral,
      status: "pendente",
      pago: false,
      pagamento_metodo: pedido.metodo,
      expira_em: new Date(Date.now() + MINUTOS_SEGURANDO_HORARIO * 60_000).toISOString(),
      reagenda_de: original.id,
    })
    .select("id")
    .single();
  if (erroNova || !nova) {
    console.error("Falha ao reagendar (reserva da diferença):", erroNova);
    return erro(`Não foi possível reagendar: ${erroNova?.message ?? "erro desconhecido"}`, 500);
  }

  try {
    const clienteAsaas = await garantirClienteAsaas(admin, perfil, cpf);
    const cobranca = await criarCobrancaComRetorno(
      {
        clienteId: clienteAsaas,
        metodo: pedido.metodo,
        valor: diferenca.totalGeral,
        vencimento: hojeBrasil(),
        descricao: `Diferença do reagendamento ${sala?.nome ?? "da sala"} — ${de} para ${para}`,
        referencia: nova.id,
        carteiraEspaco: carteira,
        valorEspaco: diferenca.valorEspaco,
      },
      request.nextUrl.origin
    );

    await admin
      .from("reservas")
      .update({ asaas_payment_id: cobranca.id, pagamento_url: cobranca.invoiceUrl })
      .eq("id", nova.id);

    return NextResponse.json({ modo: "pagamento", reservaId: nova.id, url: cobranca.invoiceUrl });
  } catch (e) {
    await admin.from("reservas").delete().eq("id", nova.id);
    console.error("Falha ao criar cobrança da diferença no Asaas:", e);
    return erro(
      e instanceof AsaasErro && e.status < 500
        ? `Pagamento recusado pelo Asaas: ${e.message}`
        : "Não foi possível iniciar o pagamento. Tente novamente.",
      502
    );
  }
}
