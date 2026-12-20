"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, LinkDestaque } from "@/components/auth-shell";
import { cpfValido, formatarCpf, somenteDigitosCpf } from "@/lib/cpf";
import { ESTADOS_CIVIS, formatarCep } from "@/lib/contrato";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Traduz os erros mais comuns do Supabase Auth; o resto cai na mensagem
// genérica (o detalhe fica no console do navegador).
function mensagemErroCadastro(error: { code?: string; message: string }) {
  const texto = `${error.code ?? ""} ${error.message}`.toLowerCase();
  if (texto.includes("already registered") || texto.includes("user_already_exists")) {
    return "Já existe uma conta com esse e-mail.";
  }
  if (texto.includes("sending confirmation") || texto.includes("email_send")) {
    return "Não conseguimos enviar o e-mail de confirmação. Tente de novo em alguns minutos ou fale com o suporte.";
  }
  if (texto.includes("rate limit") || texto.includes("over_email_send_rate_limit")) {
    return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
  }
  if (texto.includes("database error")) {
    return "Não foi possível salvar o cadastro. Confira o link de cadastro do espaço ou fale com o suporte.";
  }
  if (texto.includes("weak_password") || texto.includes("password")) {
    return "Senha fraca. Use pelo menos 6 caracteres, misturando letras e números.";
  }
  return "Não foi possível criar a conta. Tente novamente.";
}

export default function CadastroPage() {
  return (
    <Suspense>
      <CadastroForm />
    </Suspense>
  );
}

// Todos os campos são obrigatórios: o espaço precisa saber quem é o
// profissional (registro), o CPF é exigido no pagamento e a qualificação
// completa (nacionalidade, estado civil, RG, endereço) preenche o contrato.
function CadastroForm() {
  const searchParams = useSearchParams();
  const espacoId = searchParams.get("espaco");
  const [form, setForm] = useState({
    nome: "",
    celular: "",
    especialidade: "",
    registro: "",
    cpf: "",
    nacionalidade: "brasileira",
    estadoCivil: "",
    rg: "",
    rgOrgao: "",
    endereco: "",
    cep: "",
    email: "",
    senha: "",
  });
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [confirmacaoEnviada, setConfirmacaoEnviada] = useState(false);

  function campo<K extends keyof typeof form>(k: K) {
    return {
      value: form[k],
      required: true,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm((f) => ({ ...f, [k]: e.target.value })),
    };
  }

  function validar() {
    const vazio = Object.entries(form).find(([, v]) => !v.trim());
    if (vazio) return "Preencha todos os campos.";
    if (somenteDigitosCpf(form.celular).length < 10) {
      return "Informe o celular com DDD.";
    }
    if (!cpfValido(somenteDigitosCpf(form.cpf))) return "CPF inválido. Confira os números.";
    if (form.cep.replace(/\D/g, "").length !== 8) return "CEP inválido: são 8 números.";
    if (!EMAIL_RE.test(form.email.trim())) return "Informe um e-mail válido.";
    if (form.senha.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const invalido = validar();
    if (invalido) {
      setErro(invalido);
      return;
    }
    setCarregando(true);

    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim().toLowerCase(),
      password: form.senha,
      options: {
        data: {
          nome: form.nome.trim(),
          celular: form.celular.trim(),
          especialidade: form.especialidade.trim(),
          registro_profissional: form.registro.trim(),
          cpf: somenteDigitosCpf(form.cpf),
          endereco_cobranca: form.endereco.trim(),
          nacionalidade: form.nacionalidade.trim(),
          estado_civil: form.estadoCivil,
          rg: form.rg.trim(),
          rg_orgao: form.rgOrgao.trim(),
          cep: form.cep.replace(/\D/g, ""),
          espaco_id: espacoId ?? undefined,
        },
      },
    });

    setCarregando(false);

    if (error) {
      console.error("Falha no cadastro:", error.code, error.status, error.message);
      setErro(mensagemErroCadastro(error));
      return;
    }

    // Projeto com confirmação de e-mail ativada: sem sessão ainda.
    if (!data.session) {
      setConfirmacaoEnviada(true);
      return;
    }

    window.location.href = "/";
  }

  if (confirmacaoEnviada) {
    return (
      <AuthShell
        titulo="Confirme seu e-mail"
        subtitulo={`Enviamos um link de confirmação para ${form.email}. Clique nele para ativar sua conta e depois faça login.`}
      >
        <Button className="w-full" render={<Link href="/login" />}>
          Ir para o login
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      titulo="Criar conta de cliente"
      subtitulo="Reserve salas por hora e pague online. Todos os campos são obrigatórios."
      largo
      rodape={
        <>
          Já tem conta? <LinkDestaque href="/login">Entrar</LinkDestaque>
          {" · "}
          Tem um espaço?{" "}
          <LinkDestaque href="/cadastro/anfitriao">Cadastre-o</LinkDestaque>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Card>
          <CardContent className="space-y-4">
            <h2 className="text-sm font-semibold tracking-tight">Seus dados</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome completo</Label>
                <Input id="nome" autoComplete="name" {...campo("nome")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="celular">Celular</Label>
                <Input
                  id="celular"
                  type="tel"
                  autoComplete="tel"
                  placeholder="(11) 99999-9999"
                  {...campo("celular")}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="especialidade">Profissão ou área de atuação</Label>
                <Input
                  id="especialidade"
                  placeholder="Ex: Psicóloga, Dentista"
                  {...campo("especialidade")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="registro">Registro profissional</Label>
                <Input
                  id="registro"
                  placeholder="Ex: CRP 06/123456"
                  {...campo("registro")}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nacionalidade">Nacionalidade</Label>
                <Input id="nacionalidade" {...campo("nacionalidade")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="estado-civil">Estado civil</Label>
                <select
                  id="estado-civil"
                  required
                  value={form.estadoCivil}
                  onChange={(e) => setForm((f) => ({ ...f, estadoCivil: e.target.value }))}
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="">Selecione</option>
                  {ESTADOS_CIVIS.map((ec) => (
                    <option key={ec} value={ec}>
                      {ec}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cpf">CPF</Label>
                <Input
                  id="cpf"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  required
                  value={form.cpf}
                  onChange={(e) => setForm((f) => ({ ...f, cpf: formatarCpf(e.target.value) }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rg">RG</Label>
                <Input id="rg" {...campo("rg")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rg-orgao">Órgão expedidor</Label>
                <Input id="rg-orgao" placeholder="Ex: Detran-RJ" {...campo("rgOrgao")} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
              <div className="space-y-1.5">
                <Label htmlFor="endereco">Endereço</Label>
                <Input
                  id="endereco"
                  autoComplete="street-address"
                  placeholder="Rua, número, bairro, cidade - UF"
                  {...campo("endereco")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cep">CEP</Label>
                <Input
                  id="cep"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="00000-000"
                  required
                  value={form.cep}
                  onChange={(e) => setForm((f) => ({ ...f, cep: formatarCep(e.target.value) }))}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Esses dados preenchem automaticamente o seu contrato de locação com o espaço.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4">
            <h2 className="text-sm font-semibold tracking-tight">Acesso</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" type="email" autoComplete="email" {...campo("email")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="senha">Senha</Label>
                <Input
                  id="senha"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  placeholder="Mínimo de 6 caracteres"
                  {...campo("senha")}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {erro && <p className="text-sm text-destructive">{erro}</p>}

        <Button type="submit" size="lg" className="w-full" disabled={carregando}>
          {carregando ? "Criando conta..." : "Criar conta"}
        </Button>
      </form>
    </AuthShell>
  );
}
