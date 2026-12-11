"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface CriarEspacoLoginInput {
  espacoNome: string;
  documento: string;
  cidade: string;
  adminNome: string;
  adminEmail: string;
  adminSenha: string;
}

export interface CriarEspacoLoginResult {
  ok: boolean;
  erro?: string;
}

export async function criarEspacoComLogin(
  input: CriarEspacoLoginInput
): Promise<CriarEspacoLoginResult> {
  // Confere que quem está chamando é mesmo super_admin antes de usar a
  // service role key — a Server Action roda no servidor, mas ainda assim
  // não confiamos em quem a invoca sem checar a sessão.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Faça login de novo." };

  const { data: perfil } = await supabase
    .from("perfis")
    .select("tipo")
    .eq("id", user.id)
    .single();
  if (perfil?.tipo !== "super_admin") {
    return { ok: false, erro: "Só o Super Admin pode criar espaços." };
  }

  const { data: espaco, error: erroEspaco } = await supabase
    .from("espacos")
    .insert({
      nome: input.espacoNome,
      documento: input.documento,
      cidade: input.cidade,
    })
    .select("id")
    .single();

  if (erroEspaco || !espaco) {
    return {
      ok: false,
      erro: erroEspaco?.message ?? "Não foi possível criar o espaço.",
    };
  }

  const admin = createAdminClient();
  const { error: erroUsuario } = await admin.auth.admin.createUser({
    email: input.adminEmail,
    password: input.adminSenha,
    email_confirm: true,
    user_metadata: { nome: input.adminNome },
    // Papel e espaço vão no app_metadata: só a service role escreve nele.
    // O user_metadata pode ser preenchido por qualquer um no cadastro público.
    app_metadata: { tipo: "anfitriao", espaco_id: espaco.id },
  });

  if (erroUsuario) {
    // Reverte o espaço criado para não deixar lixo órfão sem administrador.
    await supabase.from("espacos").delete().eq("id", espaco.id);
    return { ok: false, erro: erroUsuario.message };
  }

  // Todo espaço nasce com o plano "Avulso" — ele também é configurável
  // (quantidade mínima de horas, antecedência para remarcação), não é mais
  // só uma constante do front.
  await supabase.from("planos").insert({
    espaco_id: espaco.id,
    tipo: "avulso",
    nome: "Avulso",
    valor: 0,
    horas_minimas: 1,
    ativo: true,
  });

  return { ok: true };
}

export async function definirAprovacaoEspaco(
  espacoId: string,
  aprovacao: "aprovado" | "rejeitado" | "pendente"
): Promise<{ ok: boolean; erro?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Faça login de novo." };

  const { data: perfil } = await supabase
    .from("perfis")
    .select("tipo")
    .eq("id", user.id)
    .single();
  if (perfil?.tipo !== "super_admin") {
    return { ok: false, erro: "Só o Super Admin altera a aprovação." };
  }

  const { error } = await supabase
    .from("espacos")
    .update({ aprovacao })
    .eq("id", espacoId);
  if (error) return { ok: false, erro: error.message };
  return { ok: true };
}
