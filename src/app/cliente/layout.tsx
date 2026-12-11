import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ClienteShell } from "@/components/cliente-shell";

export default async function ClienteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: perfil } = await supabase
    .from("perfis")
    .select("tipo, espaco_id")
    .eq("id", user.id)
    .single();

  if (!perfil) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center text-sm text-muted-foreground">
        Não encontramos o perfil desta conta. Saia e entre de novo; se
        persistir, fale com o suporte.
      </div>
    );
  }

  if (perfil.tipo !== "cliente") {
    redirect(
      perfil.tipo === "super_admin"
        ? "/admin"
        : perfil.tipo === "cliente"
          ? "/cliente"
          : "/espaco"
    );
  }

  // O espaço do cliente é decidida no cadastro (ver trigger handle_new_user)
  // e gravada no próprio perfil — não depende mais de qual espaço foi
  // criada primeiro no sistema.
  if (!perfil.espaco_id) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center text-sm text-muted-foreground">
        Sua conta ainda não está vinculada a nenhum espaço. Fale com o
        suporte para resolver isso.
      </div>
    );
  }

  const { data: espaco } = await supabase
    .from("espacos")
    .select("id, nome")
    .eq("id", perfil.espaco_id)
    .single();

  if (!espaco) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center text-sm text-muted-foreground">
        O espaço vinculado à sua conta não foi encontrada. Fale com o
        suporte.
      </div>
    );
  }

  return (
    <ClienteShell espacoId={espaco.id} espacoNome={espaco.nome}>
      {children}
    </ClienteShell>
  );
}
