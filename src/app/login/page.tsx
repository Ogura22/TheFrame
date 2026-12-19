"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { enviarRedefinicaoSenha } from "@/lib/reset-password";
import { AuthShell, LinkDestaque } from "@/components/auth-shell";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const [esqueciOpen, setEsqueciOpen] = useState(false);
  const [emailEsqueci, setEmailEsqueci] = useState("");
  const [enviandoReset, setEnviandoReset] = useState(false);
  const [resetEnviado, setResetEnviado] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
    });

    setCarregando(false);

    if (error) {
      console.error("Falha no login:", error.code, error.status, error.message);
      const texto = `${error.code ?? ""} ${error.message}`.toLowerCase();
      setErro(
        texto.includes("not confirmed") || texto.includes("email_not_confirmed")
          ? "Seu e-mail ainda não foi confirmado. Abra o link que enviamos no cadastro."
          : texto.includes("rate limit")
            ? "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo."
            : "E-mail ou senha incorretos."
      );
      return;
    }

    // Navegação completa (não client-side): garante que o middleware rode
    // do zero e nenhuma página da sessão anterior fique em cache no navegador.
    window.location.href = "/";
  }

  async function handleEsqueciSenha() {
    if (!emailEsqueci) return;
    setEnviandoReset(true);
    await enviarRedefinicaoSenha(emailEsqueci);
    setEnviandoReset(false);
    setResetEnviado(true);
  }

  return (
    <AuthShell
      titulo="Entrar"
      subtitulo="Acesse sua conta do The Frame."
      rodape={
        <>
          Não tem conta? <LinkDestaque href="/cadastro">Cadastre-se</LinkDestaque>
        </>
      }
    >
      <Card>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="senha">Senha</Label>
                <button
                  type="button"
                  onClick={() => {
                    setEmailEsqueci(email);
                    setResetEnviado(false);
                    setEsqueciOpen(true);
                  }}
                  className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Esqueci minha senha
                </button>
              </div>
              <Input
                id="senha"
                type="password"
                required
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
            </div>

            {erro && <p className="text-sm text-destructive">{erro}</p>}

            <Button type="submit" className="w-full" disabled={carregando}>
              {carregando ? "Entrando..." : "Entrar"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Dialog open={esqueciOpen} onOpenChange={setEsqueciOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              {resetEnviado
                ? `Se existir uma conta com o e-mail ${emailEsqueci}, enviamos um link de redefinição.`
                : "Informe o e-mail da sua conta para receber o link de redefinição."}
            </DialogDescription>
          </DialogHeader>

          {!resetEnviado && (
            <div className="space-y-1.5">
              <Label htmlFor="email-esqueci">E-mail</Label>
              <Input
                id="email-esqueci"
                type="email"
                value={emailEsqueci}
                onChange={(e) => setEmailEsqueci(e.target.value)}
              />
            </div>
          )}

          <DialogFooter>
            {!resetEnviado && (
              <Button onClick={handleEsqueciSenha} disabled={enviandoReset || !emailEsqueci}>
                {enviandoReset ? "Enviando..." : "Enviar link"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AuthShell>
  );
}
