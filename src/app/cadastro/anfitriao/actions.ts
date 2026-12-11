"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface CadastrarAnfitriaoInput {
  nome: string;
  celular: string;
  email: string;
  senha: string;
  espacoNome: string;
  documento: string;
  cidade: string;
  endereco: string;
}

export interface CadastrarAnfitriaoResult {
  ok: boolean;
  erro?: string;
  precisaConfirmarEmail?: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Cadastro público de anfitrião. Roda no servidor porque o papel (tipo) e o
// vínculo com o espaço só podem ser gravados com a service role: o navegador
// nunca decide quem é anfitrião. O espaço nasce "pendente" e só aparece como
// ativo depois que um super admin aprova.
export async function cadastrarAnfitriao(
  input: CadastrarAnfitriaoInput
): Promise<CadastrarAnfitriaoResult> {
  const nome = input.nome.trim();
  const celular = input.celular.trim();
  const email = input.email.trim().toLowerCase();
  const espacoNome = input.espacoNome.trim();
  const documento = input.documento.trim();
  const cidade = input.cidade.trim();
  const endereco = input.endereco.trim();

  if (!nome || !celular || !espacoNome || !documento || !cidade) {
    return { ok: false, erro: "Preencha todos os campos obrigatórios." };
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, erro: "Informe um e-mail válido." };
  }
  if (input.senha.length < 6) {
    return { ok: false, erro: "A senha precisa ter pelo menos 6 caracteres." };
  }

  const admin = createAdminClient();

  const { data: espaco, error: erroEspaco } = await admin
    .from("espacos")
    .insert({
      nome: espacoNome,
      documento,
      cidade,
      endereco: endereco || null,
      telefone: celular,
      email,
      aprovacao: "pendente",
    })
    .select("id")
    .single();

  if (erroEspaco || !espaco) {
    return { ok: false, erro: "Não foi possível cadastrar o espaço. Tente novamente." };
  }

  async function desfazer(userId?: string) {
    if (userId) await admin.auth.admin.deleteUser(userId);
    await admin.from("espacos").delete().eq("id", espaco!.id);
  }

  // signUp pelo cliente com cookies: envia o e-mail de confirmação (se estiver
  // ativado no projeto) e já inicia a sessão quando não houver confirmação.
  const supabase = await createClient();
  const { data, error: erroSignUp } = await supabase.auth.signUp({
    email,
    password: input.senha,
    options: { data: { nome, celular } },
  });

  if (erroSignUp || !data.user) {
    await desfazer();
    return {
      ok: false,
      erro: erroSignUp?.message.includes("already registered")
        ? "Já existe uma conta com esse e-mail."
        : "Não foi possível criar a conta. Tente novamente.",
    };
  }

  // Com e-mail já cadastrado e confirmação ativada, o Supabase devolve um
  // usuário "falso" sem identidades em vez de erro.
  if (data.user.identities && data.user.identities.length === 0) {
    await desfazer();
    return { ok: false, erro: "Já existe uma conta com esse e-mail." };
  }

  const { error: erroMeta } = await admin.auth.admin.updateUserById(
    data.user.id,
    { app_metadata: { tipo: "anfitriao", espaco_id: espaco.id } }
  );
  const { error: erroPerfil } = await admin
    .from("perfis")
    .update({ tipo: "anfitriao", espaco_id: espaco.id })
    .eq("id", data.user.id);

  if (erroMeta || erroPerfil) {
    await desfazer(data.user.id);
    return { ok: false, erro: "Não foi possível concluir o cadastro. Tente novamente." };
  }

  // Todo espaço nasce com o plano "Avulso", igual ao cadastro feito pelo admin.
  await admin.from("planos").insert({
    espaco_id: espaco.id,
    tipo: "avulso",
    nome: "Avulso",
    valor: 0,
    horas_minimas: 1,
    ativo: true,
  });

  return { ok: true, precisaConfirmarEmail: !data.session };
}
