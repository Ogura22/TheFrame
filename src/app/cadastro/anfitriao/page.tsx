"use client";

import { useState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { AuthShell, LinkDestaque } from "@/components/auth-shell";
import { cadastrarAnfitriao } from "./actions";

export default function CadastroAnfitriaoPage() {
  const [form, setForm] = useState({
    nome: "",
    celular: "",
    email: "",
    senha: "",
    espacoNome: "",
    documento: "",
    cidade: "",
    endereco: "",
  });
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [confirmacaoEnviada, setConfirmacaoEnviada] = useState(false);

  function campo<K extends keyof typeof form>(k: K) {
    return {
      value: form[k],
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm((f) => ({ ...f, [k]: e.target.value })),
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);
    const res = await cadastrarAnfitriao(form);
    setCarregando(false);

    if (!res.ok) {
      setErro(res.erro ?? "Não foi possível concluir o cadastro.");
      return;
    }
    if (res.precisaConfirmarEmail) {
      setConfirmacaoEnviada(true);
      return;
    }
    // Já com sessão: o middleware leva ao painel do espaço.
    window.location.href = "/";
  }

  if (confirmacaoEnviada) {
    return (
      <AuthShell
        titulo="Confirme seu e-mail"
        subtitulo={`Enviamos um link de confirmação para ${form.email}. Depois de confirmar, entre na sua conta. O espaço ficará em análise até ser aprovado.`}
      >
        <div className="flex flex-col items-center gap-4">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <MailCheck className="size-6" />
          </span>
          <Button className="w-full" render={<Link href="/login" />}>
            Ir para o login
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      titulo="Cadastre seu espaço"
      subtitulo="Crie sua conta de anfitrião. Depois você cadastra as salas, os horários e os preços."
      largo
      rodape={
        <>
          Já tem conta? <LinkDestaque href="/login">Entrar</LinkDestaque>
          {" · "}
          Quer só reservar?{" "}
          <LinkDestaque href="/cadastro/cliente">Conta de cliente</LinkDestaque>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Card>
          <CardContent className="space-y-4">
            <h2 className="text-sm font-semibold tracking-tight">Seus dados</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome</Label>
                <Input id="nome" required {...campo("nome")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="celular">Celular</Label>
                <Input
                  id="celular"
                  required
                  placeholder="(11) 99999-9999"
                  {...campo("celular")}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" type="email" required {...campo("email")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="senha">Senha</Label>
                <Input
                  id="senha"
                  type="password"
                  required
                  minLength={6}
                  {...campo("senha")}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4">
            <h2 className="text-sm font-semibold tracking-tight">Seu espaço</h2>
            <div className="space-y-1.5">
              <Label htmlFor="espacoNome">Nome do espaço</Label>
              <Input
                id="espacoNome"
                required
                placeholder="Ex: Goud Coworking"
                {...campo("espacoNome")}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="documento">CNPJ ou CPF</Label>
                <Input id="documento" required {...campo("documento")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cidade">Cidade</Label>
                <Input id="cidade" required {...campo("cidade")} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="endereco">Endereço (opcional)</Label>
              <Input id="endereco" {...campo("endereco")} />
            </div>
          </CardContent>
        </Card>

        {erro && <p className="text-sm text-destructive">{erro}</p>}

        <Button type="submit" size="lg" className="w-full" disabled={carregando}>
          {carregando ? "Cadastrando..." : "Cadastrar meu espaço"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Todo espaço passa por uma análise rápida antes de receber reservas.
        </p>
      </form>
    </AuthShell>
  );
}
