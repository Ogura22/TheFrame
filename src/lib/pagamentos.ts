import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { excluirCobrancaAsaas } from "@/lib/asaas";
import { filtroReservaAtiva } from "@/lib/agenda-types";

type Admin = ReturnType<typeof createAdminClient>;

/** Quanto tempo uma reserva aguardando pagamento segura o horário. */
export const MINUTOS_SEGURANDO_HORARIO = 30;

/** Data de hoje (YYYY-MM-DD) no horário de Brasília — o servidor roda em UTC. */
export function hojeBrasil() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

export async function existeConflito(
  admin: Admin,
  r: { salaId: string; dia: string; inicio: string; fim: string; ignorarId?: string }
) {
  let consulta = admin
    .from("reservas")
    .select("id", { count: "exact", head: true })
    .eq("sala_id", r.salaId)
    .eq("dia", r.dia)
    .neq("status", "cancelada")
    .lt("hora_inicio", r.fim)
    .gt("hora_fim", r.inicio)
    .or(filtroReservaAtiva());
  if (r.ignorarId) consulta = consulta.neq("id", r.ignorarId);
  const { count, error } = await consulta;
  if (error) throw error;
  return (count ?? 0) > 0;
}

/** Cancela reservas cujo prazo de pagamento venceu e apaga a cobrança no Asaas. */
export async function liberarReservasExpiradas(admin: Admin, salaId: string, dia: string) {
  const { data: expiradas } = await admin
    .from("reservas")
    .update({ status: "cancelada" })
    .eq("sala_id", salaId)
    .eq("dia", dia)
    .eq("status", "pendente")
    .eq("pago", false)
    .lt("expira_em", new Date().toISOString())
    .select("asaas_payment_id");

  await Promise.allSettled(
    (expiradas ?? [])
      .map((r) => r.asaas_payment_id as string | null)
      .filter((id): id is string => !!id)
      .map((id) => excluirCobrancaAsaas(id))
  );
}

/**
 * Marca como paga a reserva ligada a uma cobrança do Asaas. Idempotente:
 * o Asaas pode avisar mais de uma vez (RECEIVED e CONFIRMED, reenvios).
 */
export async function confirmarPagamento(admin: Admin, paymentId: string) {
  const { data: reserva } = await admin
    .from("reservas")
    .select("id, clinica_id, sala_id, dia, hora_inicio, hora_fim, status, pago, valor_total")
    .eq("asaas_payment_id", paymentId)
    .maybeSingle();

  if (!reserva || reserva.pago) return reserva;

  // Pagou depois de o prazo vencer: só reativa se ninguém pegou o horário.
  const conflito =
    reserva.status === "cancelada" &&
    (await existeConflito(admin, {
      salaId: reserva.sala_id,
      dia: reserva.dia,
      inicio: reserva.hora_inicio,
      fim: reserva.hora_fim,
      ignorarId: reserva.id,
    }));

  await admin
    .from("reservas")
    .update(
      conflito
        ? { pago: true, expira_em: null }
        : { pago: true, status: "confirmada", expira_em: null }
    )
    .eq("id", reserva.id);

  const quando = `${reserva.dia.split("-").reverse().join("/")} ${reserva.hora_inicio.slice(0, 5)}`;
  await admin.from("notificacoes").insert(
    conflito
      ? {
          clinica_id: reserva.clinica_id,
          tipo: "pagamento",
          titulo: "Pagamento recebido para reserva expirada",
          descricao: `A reserva de ${quando} expirou antes do pagamento e o horário já foi ocupado. Estorne o valor ao cliente pelo painel do Asaas.`,
        }
      : {
          clinica_id: reserva.clinica_id,
          tipo: "pagamento",
          titulo: "Pagamento confirmado",
          descricao: `Reserva de ${quando} paga e confirmada.`,
        }
  );

  return { ...reserva, pago: true, status: conflito ? "cancelada" : "confirmada" };
}

/** Cobrança vencida ou apagada no Asaas: libera o horário se ainda não foi pago. */
export async function cancelarPorFaltaDePagamento(admin: Admin, paymentId: string) {
  await admin
    .from("reservas")
    .update({ status: "cancelada" })
    .eq("asaas_payment_id", paymentId)
    .eq("status", "pendente")
    .eq("pago", false);
}

/** Cobrança estornada: a reserva deixa de valer. */
export async function registrarEstorno(admin: Admin, paymentId: string) {
  await admin
    .from("reservas")
    .update({ pago: false, status: "cancelada" })
    .eq("asaas_payment_id", paymentId);
}
