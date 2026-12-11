import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Páginas públicas (landing, login, cadastro) não fazem sentido para quem já
 * entrou: manda direto para a área do tipo de conta. Defesa em profundidade —
 * o proxy também faz isso, mas aqui não depende dele.
 */
export async function redirecionaSeLogado() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: perfil } = await supabase
    .from("perfis")
    .select("tipo")
    .eq("id", user.id)
    .single();
  if (!perfil) return;

  if (perfil.tipo === "super_admin") redirect("/admin");
  if (perfil.tipo === "cliente") redirect("/cliente");
  redirect("/espaco");
}
