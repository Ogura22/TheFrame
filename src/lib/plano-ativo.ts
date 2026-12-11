import { createClient } from "@/lib/supabase/client";
import type { PlanoDb } from "@/lib/db-types";

/**
 * Plano que rege a próxima reserva/remarcação do cliente neste espaço:
 * o plano da assinatura ativa dele, ou o "Avulso" do espaço se não tiver
 * assinatura nenhuma.
 */
export async function getPlanoAtivo(
  espacoId: string,
  clienteId: string
): Promise<PlanoDb | null> {
  const supabase = createClient();

  const { data: assinatura } = await supabase
    .from("assinaturas")
    .select("plano_id, planos(*)")
    .eq("cliente_id", clienteId)
    .eq("status", "ativa")
    .maybeSingle();

  const planoAssinatura = (assinatura as unknown as { planos: PlanoDb | null } | null)
    ?.planos;
  if (planoAssinatura) return planoAssinatura;

  const { data: avulso } = await supabase
    .from("planos")
    .select("*")
    .eq("espaco_id", espacoId)
    .eq("tipo", "avulso")
    .maybeSingle();

  return avulso ?? null;
}
