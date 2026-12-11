import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EspacoProvider } from "@/lib/espaco-context";
import { BotaoSair } from "@/components/espaco/painel-nav";

export default async function EspacoLayout({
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

  if (!perfil?.espaco_id || !["anfitriao", "recepcao"].includes(perfil.tipo)) {
    redirect("/");
  }

  const { data: espaco } = await supabase
    .from("espacos")
    .select("nome, aprovacao")
    .eq("id", perfil.espaco_id)
    .single();

  if (espaco && espaco.aprovacao !== "aprovado") {
    const rejeitado = espaco.aprovacao === "rejeitado";
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-semibold tracking-tight">
          {rejeitado ? "Cadastro não aprovado" : "Cadastro em análise"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {rejeitado
            ? `O cadastro de ${espaco.nome} não foi aprovado. Fale com o suporte para entender o motivo.`
            : `Recebemos o cadastro de ${espaco.nome}. Assim que for aprovado, você poderá cadastrar salas e horários e receber reservas.`}
        </p>
        <div className="mt-6">
          <BotaoSair />
        </div>
      </div>
    );
  }

  return (
    <EspacoProvider
      espacoId={perfil.espaco_id}
      espacoNome={espaco?.nome ?? "Espaço"}
    >
      {children}
    </EspacoProvider>
  );
}
