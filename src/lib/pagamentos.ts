import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  AsaasErro,
  criarClienteAsaas,
  criarCobrancaAsaas,
  excluirCobrancaAsaas,
} from "@/lib/asaas";
import { filtroReservaAtiva } from "@/lib/agenda-types";
import { ajustarHorasPlano, assinaturaVigente } from "@/lib/assinaturas";
// Blocos de 1 h, os mesmos da tela; o servidor recusa horários fora deles.
export { HORARIOS_RESERVA, FINS_RESERVA } from "@/lib/mock-data";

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
  r: { salaId: string; dia: string; inicio: string; fim: string; ignorarId?: string | string[] }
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
  const ignorar = [r.ignorarId ?? []].flat();
  if (ignorar.length) consulta = consulta.not("id", "in", `(${ignorar.join(",")})`);
  const { count, error } = await consulta;
  if (error) throw error;
  return (count ?? 0) > 0;
}

/** Mínimo de horas por reserva: do plano ativo do cliente, senão do plano avulso do espaço. */
export async function horasMinimasDoCliente(admin: Admin, clienteId: string, espacoId: string) {
  const assinatura = await assinaturaVigente(admin, clienteId);
  const doPlano = assinatura?.planos?.horas_minimas;
  if (doPlano != null) return doPlano;

  const { data: avulso } = await admin
    .from("planos")
    .select("horas_minimas")
    .eq("espaco_id", espacoId)
    .eq("tipo", "avulso")
    .maybeSingle();
  return (avulso?.horas_minimas as number | undefined) ?? 1;
}

/**
 * Antecedência mínima (em horas) para o cliente remarcar: a do plano dele
 * (ou do avulso do espaço) e, se o plano não define, a da política de
 * cancelamento do espaço (padrão 48h).
 */
export async function horasLimiteRemarcacao(admin: Admin, clienteId: string, espacoId: string) {
  const assinatura = await assinaturaVigente(admin, clienteId);
  const doPlano = assinatura?.planos?.horas_antecedencia_remarcacao;
  if (doPlano != null) return doPlano;

  if (!assinatura) {
    const { data: avulso } = await admin
      .from("planos")
      .select("horas_antecedencia_remarcacao")
      .eq("espaco_id", espacoId)
      .eq("tipo", "avulso")
      .maybeSingle();
    const doAvulso = avulso?.horas_antecedencia_remarcacao as number | null | undefined;
    if (doAvulso != null) return doAvulso;
  }

  const { data: politica } = await admin
    .from("politicas_cancelamento")
    .select("horas_antecedencia_gratuita")
    .eq("espaco_id", espacoId)
    .maybeSingle();
  return (politica?.horas_antecedencia_gratuita as number | undefined) ?? 48;
}

/** Cliente do Asaas ligado ao perfil; cria no primeiro pagamento. */
export async function garantirClienteAsaas(
  admin: Admin,
  perfil: {
    id: string;
    nome: string;
    email: string | null;
    celular: string | null;
    asaas_customer_id: string | null;
  },
  cpf: string
) {
  if (perfil.asaas_customer_id) return perfil.asaas_customer_id;
  const { id } = await criarClienteAsaas({
    nome: perfil.nome,
    cpf,
    email: perfil.email,
    celular: perfil.celular,
    referencia: perfil.id,
  });
  await admin.from("perfis").update({ asaas_customer_id: id }).eq("id", perfil.id);
  return id;
}

/**
 * Cria a cobrança com URL de retorno para o app. O Asaas só aceita retorno
 * para o domínio cadastrado na conta (Minha Conta → Informações); APP_URL fixa
 * esse domínio. Se ele recusar, cobra sem o retorno automático em vez de
 * travar o pagamento. Em localhost não há retorno: o cliente volta por
 * "Minhas reservas".
 */
export async function criarCobrancaComRetorno(
  dados: Omit<Parameters<typeof criarCobrancaAsaas>[0], "urlRetorno">,
  origemRequisicao: string
) {
  const origem = (process.env.APP_URL ?? origemRequisicao).replace(/\/+$/, "");
  const urlRetorno = origem.startsWith("https://")
    ? `${origem}/cliente/pagamento?reserva=${dados.referencia}`
    : undefined;
  try {
    return await criarCobrancaAsaas({ ...dados, urlRetorno });
  } catch (e) {
    const erroDeRetorno = e instanceof AsaasErro && /successUrl|dom[ií]nio/i.test(e.message);
    if (!erroDeRetorno || !urlRetorno) throw e;
    console.warn("Asaas recusou a URL de retorno; cobrando sem ela:", e.message);
    return criarCobrancaAsaas(dados);
  }
}

export function formatarReais(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatarQuando(dia: string, inicio: string, fim?: string) {
  const data = dia.split("-").reverse().join("/");
  return fim ? `${data} ${inicio.slice(0, 5)}–${fim.slice(0, 5)}` : `${data} ${inicio.slice(0, 5)}`;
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
    .select(
      "id, espaco_id, cliente_id, sala_id, dia, hora_inicio, hora_fim, status, pago, valor_total, reagenda_de, horas_plano"
    )
    .eq("asaas_payment_id", paymentId)
    .maybeSingle();

  if (!reserva || reserva.pago) return reserva;

  // Diferença de reagendamento: a reserva original, que esta substitui.
  const { data: original } = reserva.reagenda_de
    ? await admin
        .from("reservas")
        .select("id, cliente_id, dia, hora_inicio, hora_fim, status, valor_total, horas_plano")
        .eq("id", reserva.reagenda_de)
        .maybeSingle()
    : { data: null };
  const substitui =
    original && original.cliente_id === reserva.cliente_id && original.status !== "cancelada"
      ? original
      : null;

  // Pagou depois de o prazo vencer: só reativa se ninguém pegou o horário.
  const conflito =
    reserva.status === "cancelada" &&
    (await existeConflito(admin, {
      salaId: reserva.sala_id,
      dia: reserva.dia,
      inicio: reserva.hora_inicio,
      fim: reserva.hora_fim,
      ignorarId: substitui ? [reserva.id, substitui.id] : reserva.id,
    }));

  await admin
    .from("reservas")
    .update(
      conflito
        ? { pago: true, expira_em: null }
        : {
            pago: true,
            status: "confirmada",
            expira_em: null,
            // O total da reserva passa a ser o original + a diferença paga agora.
            // As horas do plano já foram descontadas na original: passam para esta.
            ...(substitui && {
              valor_total:
                Math.round(((substitui.valor_total ?? 0) + (reserva.valor_total ?? 0)) * 100) / 100,
              horas_plano: substitui.horas_plano ?? 0,
            }),
          }
    )
    .eq("id", reserva.id);

  if (substitui && !conflito) {
    await admin.from("reservas").update({ status: "cancelada" }).eq("id", substitui.id);
    await admin.from("reserva_itens").update({ reserva_id: reserva.id }).eq("reserva_id", substitui.id);
    // O contrato e o anexo original seguem com a reserva (texto e hash intactos).
    await admin.from("aceites_contrato").update({ reserva_id: reserva.id }).eq("reserva_id", substitui.id);
    await admin.from("notificacoes").insert({
      espaco_id: reserva.espaco_id,
      tipo: "reagendamento",
      titulo: "Reserva reagendada",
      descricao: `Reserva de ${formatarQuando(substitui.dia, substitui.hora_inicio, substitui.hora_fim)} passou para ${formatarQuando(reserva.dia, reserva.hora_inicio, reserva.hora_fim)}. Diferença de ${formatarReais(reserva.valor_total ?? 0)} paga.`,
    });
    return { ...reserva, pago: true, status: "confirmada" };
  }

  // Horas do pacote Flex usadas nesta reserva: descontadas quando ela é paga.
  if (!conflito && reserva.horas_plano > 0) {
    await ajustarHorasPlano(admin, reserva.cliente_id, reserva.horas_plano);
  }

  const quando = formatarQuando(reserva.dia, reserva.hora_inicio);
  await admin.from("notificacoes").insert(
    conflito
      ? {
          espaco_id: reserva.espaco_id,
          tipo: "pagamento",
          titulo: "Pagamento recebido para reserva expirada",
          descricao: `A reserva de ${quando} expirou antes do pagamento e o horário já foi ocupado. Estorne o valor ao cliente pelo painel do Asaas.`,
        }
      : {
          espaco_id: reserva.espaco_id,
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

export { cpfValido } from "@/lib/cpf";
