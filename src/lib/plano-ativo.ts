import { createClient } from "@/lib/supabase/client";
import { toISODate } from "@/lib/agenda-types";
import type { AssinaturaDb, PlanoDb } from "@/lib/db-types";

export type AssinaturaVigente = AssinaturaDb & { planos: PlanoDb | null };

/**
 * Assinatura que está valendo agora: paga (ativa) e, se cancelada pelo
 * cliente, ainda dentro do ciclo pago. Mesma regra do servidor
 * (assinaturaVigente em lib/assinaturas).
 */
export async function getAssinaturaVigente(clienteId: string): Promise<AssinaturaVigente | null> {
  const supabase = createClient();
  const { data } = await supabase
    .from("assinaturas")
    .select("*, planos!assinaturas_plano_id_fkey(*)")
    .eq("cliente_id", clienteId)
    .eq("status", "ativa")
    .or(`encerra_em.is.null,encerra_em.gt.${toISODate(new Date())}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as AssinaturaVigente | null) ?? null;
}

/**
 * Plano que rege a próxima reserva/remarcação do cliente neste espaço:
 * o plano da assinatura vigente dele, ou o "Avulso" do espaço se não tiver.
 */
export async function getPlanoAtivo(
  espacoId: string,
  clienteId: string
): Promise<PlanoDb | null> {
  const vigente = await getAssinaturaVigente(clienteId);
  if (vigente?.planos) return vigente.planos;

  const supabase = createClient();
  const { data: avulso } = await supabase
    .from("planos")
    .select("*")
    .eq("espaco_id", espacoId)
    .eq("tipo", "avulso")
    .maybeSingle();

  return avulso ?? null;
}

/** Horas do pacote Flex que cobrem uma reserva de `horas` (mesma regra do servidor). */
export function horasCobertas(vigente: AssinaturaVigente | null, horas: number) {
  if (vigente?.planos?.tipo !== "flex") return 0;
  return Math.max(0, Math.min(horas, vigente.horas_restantes ?? 0));
}
