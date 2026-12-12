import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Usuário logado da equipe de um espaço (anfitrião ou recepção). As rotas do
 * painel usam o admin client, então a checagem de quem pode o quê é aqui.
 */
export async function equipeLogada() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data: perfil } = await admin
    .from("perfis")
    .select("id, tipo, espaco_id")
    .eq("id", user.id)
    .single();
  if (!perfil?.espaco_id || !["anfitriao", "recepcao"].includes(perfil.tipo)) return null;

  return { admin, userId: user.id, espacoId: perfil.espaco_id as string };
}
