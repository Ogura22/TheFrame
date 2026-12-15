import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  AsaasErro,
  STATUS_PAGO,
  cobrancasDaAssinaturaAsaas,
  criarAssinaturaAsaas,
  removerAssinaturaAsaas,
} from "@/lib/asaas";
import { COMISSAO_PCT, centavos } from "@/lib/precos";
import type { PlanoDb, StatusAssinaturaDb } from "@/lib/db-types";

type Admin = ReturnType<typeof createAdminClient>;

// Regras dos planos pagos (decididas com o espaço/plataforma):
// - cobrança mensal só no cartão, pela assinatura do Asaas;
// - a plataforma fica com 8% da mensalidade, descontados do valor do plano
//   (o cliente paga o preço do plano; o espaço recebe 92% no split);
// - troca e cancelamento valem no fim do ciclo pago, sem estorno.

export interface AssinaturaComPlano {
  id: string;
  cliente_id: string;
  plano_id: string;
  status: StatusAssinaturaDb;
  horas_restantes: number | null;
  proxima_cobranca: string | null;
  encerra_em: string | null;
  proximo_plano_id: string | null;
  asaas_subscription_id: string | null;
  pagamento_url: string | null;
  ultimo_pagamento_id: string | null;
  planos: PlanoDb | null;
}

const CAMPOS = "*, planos!assinaturas_plano_id_fkey(*)";

/** Data de hoje (YYYY-MM-DD) no horário de Brasília. */
function hoje() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Mesmo dia no mês seguinte (31/01 → 28/02). */
export function somarMes(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  const alvo = new Date(Date.UTC(a, m, Math.min(d, ultimoDia)));
  return alvo.toISOString().slice(0, 10);
}

/** Quanto do valor do plano vai para o espaço no split. */
export function valorEspacoDoPlano(valor: number) {
  return centavos(valor * (1 - COMISSAO_PCT));
}

/** Cancelamentos agendados cujo ciclo já terminou passam a "cancelada". */
export async function encerrarExpiradas(admin: Admin, clienteId: string) {
  await admin
    .from("assinaturas")
    .update({ status: "cancelada" })
    .eq("cliente_id", clienteId)
    .in("status", ["ativa", "inadimplente"])
    .lte("encerra_em", hoje());
}

/**
 * Assinatura que está valendo agora: paga (ativa) e, se cancelada pelo
 * cliente, ainda dentro do ciclo pago.
 */
export async function assinaturaVigente(admin: Admin, clienteId: string) {
  const { data } = await admin
    .from("assinaturas")
    .select(CAMPOS)
    .eq("cliente_id", clienteId)
    .eq("status", "ativa")
    .or(`encerra_em.is.null,encerra_em.gt.${hoje()}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as AssinaturaComPlano | null;
}

/** Assinatura em andamento (aguardando pagamento, ativa ou em atraso). */
export async function assinaturaAtual(admin: Admin, clienteId: string) {
  await encerrarExpiradas(admin, clienteId);
  const { data } = await admin
    .from("assinaturas")
    .select(CAMPOS)
    .eq("cliente_id", clienteId)
    .in("status", ["pendente", "ativa", "inadimplente"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as AssinaturaComPlano | null;
}

/** Horas do pacote Flex que cobrem uma reserva de `horas`. */
export function horasCobertasPeloPlano(vigente: AssinaturaComPlano | null, horas: number) {
  if (vigente?.planos?.tipo !== "flex") return 0;
  return Math.max(0, Math.min(horas, vigente.horas_restantes ?? 0));
}

/** Desconta (negativo devolve) horas do pacote da assinatura vigente. */
export async function ajustarHorasPlano(admin: Admin, clienteId: string, horasUsadas: number) {
  if (!horasUsadas) return;
  const vigente = await assinaturaVigente(admin, clienteId);
  if (vigente?.planos?.tipo !== "flex" || vigente.horas_restantes === null) return;
  const teto = vigente.planos.horas_incluidas ?? Infinity;
  const novas = Math.min(teto, Math.max(0, vigente.horas_restantes - horasUsadas));
  await admin.from("assinaturas").update({ horas_restantes: novas }).eq("id", vigente.id);
}

/** Remove a assinatura no Asaas; já removida (404) conta como sucesso. */
export async function removerNoAsaas(subscriptionId: string | null) {
  if (!subscriptionId) return;
  try {
    await removerAssinaturaAsaas(subscriptionId);
  } catch (e) {
    if (e instanceof AsaasErro && e.status === 404) return;
    throw e;
  }
}

/**
 * Cria a assinatura no Asaas com retorno para a tela de planos. Se o Asaas
 * recusar a URL de retorno (domínio não cadastrado), cria sem ela.
 */
export async function criarAssinaturaComRetorno(
  dados: Omit<Parameters<typeof criarAssinaturaAsaas>[0], "urlRetorno">,
  origemRequisicao: string
) {
  const origem = (process.env.APP_URL ?? origemRequisicao).replace(/\/+$/, "");
  const urlRetorno = origem.startsWith("https://")
    ? `${origem}/cliente/planos?assinatura=${dados.referencia}`
    : undefined;
  try {
    return await criarAssinaturaAsaas({ ...dados, urlRetorno });
  } catch (e) {
    const erroDeRetorno = e instanceof AsaasErro && /successUrl|dom[ií]nio/i.test(e.message);
    if (!erroDeRetorno || !urlRetorno) throw e;
    console.warn("Asaas recusou a URL de retorno da assinatura; criando sem ela:", e.message);
    return criarAssinaturaAsaas(dados);
  }
}

async function porSubscription(admin: Admin, subscriptionId: string) {
  const { data } = await admin
    .from("assinaturas")
    .select(CAMPOS)
    .eq("asaas_subscription_id", subscriptionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as AssinaturaComPlano | null;
}

async function notificarEspaco(admin: Admin, plano: PlanoDb | null, titulo: string, descricao: string) {
  if (!plano) return;
  await admin.from("notificacoes").insert({
    espaco_id: plano.espaco_id,
    tipo: "pagamento",
    titulo,
    descricao,
  });
}

/**
 * Mensalidade paga: ativa (ou renova) o ciclo. Aplica a troca de plano
 * agendada e recarrega as horas do Flex. Idempotente.
 */
export async function confirmarPagamentoAssinatura(
  admin: Admin,
  pagamento: { id: string; subscription: string; dueDate?: string | null }
) {
  const a = await porSubscription(admin, pagamento.subscription);
  if (!a || a.status === "cancelada" || a.ultimo_pagamento_id === pagamento.id) return a;

  const planoId = a.proximo_plano_id ?? a.plano_id;
  const { data: plano } = await admin.from("planos").select("*").eq("id", planoId).maybeSingle();
  const vencimento = pagamento.dueDate ?? hoje();

  await admin
    .from("assinaturas")
    .update({
      status: "ativa",
      plano_id: planoId,
      proximo_plano_id: null,
      horas_restantes: (plano as PlanoDb | null)?.horas_incluidas ?? null,
      proxima_cobranca: somarMes(vencimento),
      ultimo_pagamento_id: pagamento.id,
      pagamento_url: null,
    })
    .eq("id", a.id);

  const { data: cliente } = await admin
    .from("perfis")
    .select("nome")
    .eq("id", a.cliente_id)
    .maybeSingle();
  await notificarEspaco(
    admin,
    plano as PlanoDb | null,
    a.status === "pendente" ? "Nova assinatura de plano" : "Mensalidade de plano paga",
    `${cliente?.nome ?? "Cliente"} · plano ${(plano as PlanoDb | null)?.nome ?? ""}.`
  );
  return a;
}

/**
 * Mensalidade vencida sem pagamento. Se era a 1ª, a assinatura nem começou:
 * é removida. Senão fica inadimplente (vale o avulso) até o Asaas cobrar.
 */
export async function registrarAtrasoAssinatura(admin: Admin, subscriptionId: string) {
  const a = await porSubscription(admin, subscriptionId);
  if (!a || a.status === "cancelada") return;
  if (a.status === "pendente") {
    await removerNoAsaas(subscriptionId).catch((e) =>
      console.error("Falha ao remover assinatura não paga no Asaas:", e)
    );
    await admin.from("assinaturas").update({ status: "cancelada" }).eq("id", a.id);
    return;
  }
  if (a.status === "ativa" && !a.encerra_em) {
    await admin.from("assinaturas").update({ status: "inadimplente" }).eq("id", a.id);
    await notificarEspaco(
      admin,
      a.planos,
      "Mensalidade de plano em atraso",
      `A mensalidade do plano ${a.planos?.nome ?? ""} venceu sem pagamento.`
    );
  }
}

/** Mensalidade estornada: a assinatura é encerrada. */
export async function registrarEstornoAssinatura(admin: Admin, subscriptionId: string) {
  const a = await porSubscription(admin, subscriptionId);
  if (!a || a.status === "cancelada") return;
  await removerNoAsaas(subscriptionId).catch((e) =>
    console.error("Falha ao remover assinatura estornada no Asaas:", e)
  );
  await admin.from("assinaturas").update({ status: "cancelada" }).eq("id", a.id);
}

/**
 * Consulta o Asaas (o webhook pode atrasar e não chega no localhost):
 * processa a última mensalidade paga e guarda a fatura da 1ª cobrança.
 */
export async function sincronizarAssinatura(admin: Admin, a: AssinaturaComPlano) {
  if (!a.asaas_subscription_id || a.status === "cancelada") return;
  const cobrancas = await cobrancasDaAssinaturaAsaas(a.asaas_subscription_id);
  const pagas = cobrancas
    .filter((c) => STATUS_PAGO.includes(c.status))
    .sort((x, y) => y.dueDate.localeCompare(x.dueDate));
  if (pagas[0] && pagas[0].id !== a.ultimo_pagamento_id) {
    await confirmarPagamentoAssinatura(admin, {
      id: pagas[0].id,
      subscription: a.asaas_subscription_id,
      dueDate: pagas[0].dueDate,
    });
    return;
  }
  if (a.status === "pendente" && !a.pagamento_url) {
    const aberta = cobrancas.find((c) => c.status === "PENDING");
    if (aberta) {
      await admin.from("assinaturas").update({ pagamento_url: aberta.invoiceUrl }).eq("id", a.id);
    }
  }
}
