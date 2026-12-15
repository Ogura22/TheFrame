import { NextResponse, type NextRequest } from "next/server";
import { centavos } from "@/lib/precos";
import { excluirCobrancaAsaas } from "@/lib/asaas";
import { equipeLogada } from "@/lib/equipe-espaco";
import { ajustarHorasPlano } from "@/lib/assinaturas";

// Cancelamento de qualquer reserva do espaço pelo anfitrião.
// - Reserva paga: o cliente tem direito ao estorno integral do que o espaço
//   recebeu (sala + itens), sem a política de cancelamento. O estorno é
//   combinado entre os dois e marcado depois em Financeiro > Estornos.
// - Reserva aguardando pagamento: a cobrança no Asaas é excluída.
// - Uso interno do anfitrião: só libera o horário.
//
// POST { reservaId }

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export async function POST(request: NextRequest) {
  const equipe = await equipeLogada();
  if (!equipe) return erro("Acesso restrito à equipe do espaço.", 403);
  const { admin, espacoId } = equipe;

  const corpo = (await request.json().catch(() => null)) as { reservaId?: string } | null;
  if (!corpo?.reservaId) return erro("Reserva não informada.");

  const { data: reserva } = await admin
    .from("reservas")
    .select("id, espaco_id, cliente_id, valor, status, pago, uso_interno, asaas_payment_id, horas_plano")
    .eq("id", corpo.reservaId)
    .maybeSingle();
  if (!reserva || reserva.espaco_id !== espacoId) return erro("Reserva não encontrada.", 404);
  if (reserva.status === "cancelada") return erro("Esta reserva já foi cancelada.");

  let valorEstorno: number | null = null;
  if (reserva.pago && !reserva.uso_interno) {
    const { data: itens } = await admin
      .from("reserva_itens")
      .select("quantidade, preco_unitario")
      .eq("reserva_id", reserva.id);
    const valorItens = (itens ?? []).reduce((s, i) => s + i.quantidade * i.preco_unitario, 0);
    valorEstorno = centavos(reserva.valor + valorItens);
  }

  const canceladaEm = new Date().toISOString();
  const { error } = await admin
    .from("reservas")
    .update({
      status: "cancelada",
      cancelada_em: canceladaEm,
      cancelada_por: "anfitriao",
      valor_estorno: valorEstorno,
    })
    .eq("id", reserva.id);
  if (error) {
    console.error("Falha ao cancelar reserva (anfitrião):", error);
    return erro(`Não foi possível cancelar: ${error.message}`, 500);
  }

  // Horas do plano Flex já descontadas voltam ao pacote do cliente.
  if (reserva.pago && reserva.horas_plano > 0) {
    await ajustarHorasPlano(admin, reserva.cliente_id, -reserva.horas_plano);
  }

  // Cobranças que não vão mais ser pagas: a da própria reserva (se ainda
  // aguardava pagamento) e a de um reagendamento com diferença pendente.
  const { data: reagendamentos } = await admin
    .from("reservas")
    .update({ status: "cancelada" })
    .eq("reagenda_de", reserva.id)
    .eq("status", "pendente")
    .eq("pago", false)
    .select("asaas_payment_id");
  const cobrancas = [
    !reserva.pago ? (reserva.asaas_payment_id as string | null) : null,
    ...(reagendamentos ?? []).map((r) => r.asaas_payment_id as string | null),
  ].filter((id): id is string => !!id);
  await Promise.allSettled(cobrancas.map((id) => excluirCobrancaAsaas(id)));

  return NextResponse.json({ canceladaEm, valorEstorno });
}
