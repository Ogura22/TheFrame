"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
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
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { PlanosConteudo } from "@/components/planos-conteudo";
import { createClient } from "@/lib/supabase/client";
import { enviarRedefinicaoSenha } from "@/lib/reset-password";
import type { PerfilDb } from "@/lib/db-types";
import { cpfValido, formatarCpf, somenteDigitosCpf } from "@/lib/cpf";

const PLACEHOLDER_FOTO = "https://picsum.photos/seed/sem-foto/200/200";

export default function PerfilPage() {
  const [perfil, setPerfil] = useState<PerfilDb | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEnviado, setResetEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [cpfDigitado, setCpfDigitado] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const cpfEditavel = !!perfil && !perfil.cpf;
  const incompleto =
    !!perfil &&
    [
      perfil.especialidade,
      perfil.registro_profissional,
      perfil.endereco_cobranca,
      perfil.celular,
      perfil.cpf,
    ].some((c) => !c?.trim());

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: perfilDb } = await supabase
        .from("perfis")
        .select("*")
        .eq("id", data.user.id)
        .single();
      setPerfil(perfilDb);
      setCarregando(false);
    });
  }, []);

  async function salvar() {
    if (!perfil) return;
    setErro(null);
    const campos = [
      perfil.nome,
      perfil.especialidade,
      perfil.registro_profissional,
      perfil.endereco_cobranca,
      perfil.celular,
    ];
    if (campos.some((c) => !c?.trim()) || (cpfEditavel && !cpfDigitado)) {
      setErro("Todos os campos são obrigatórios.");
      return;
    }
    const cpfNovo = cpfEditavel ? somenteDigitosCpf(cpfDigitado) : null;
    if (cpfNovo !== null && !cpfValido(cpfNovo)) {
      setErro("CPF inválido. Confira os números.");
      return;
    }

    setSalvando(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("perfis")
      .update({
        nome: perfil.nome.trim(),
        especialidade: perfil.especialidade!.trim(),
        registro_profissional: perfil.registro_profissional!.trim(),
        endereco_cobranca: perfil.endereco_cobranca!.trim(),
        celular: perfil.celular!.trim(),
        // O CPF só pode ser informado uma vez (o banco não deixa trocar depois).
        ...(cpfNovo ? { cpf: cpfNovo } : {}),
      })
      .eq("id", perfil.id);
    setSalvando(false);
    if (error) {
      setErro("Não foi possível salvar. Tente novamente.");
      return;
    }
    if (cpfNovo) {
      setPerfil({ ...perfil, cpf: cpfNovo });
      setCpfDigitado("");
    }
    setSalvo(true);
  }

  async function handleFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !perfil) return;

    const supabase = createClient();
    const caminho = `${perfil.id}/foto-${Date.now()}.${file.name.split(".").pop()}`;
    const { error } = await supabase.storage.from("perfis").upload(caminho, file, {
      upsert: true,
    });
    if (error) return;

    const { data } = supabase.storage.from("perfis").getPublicUrl(caminho);
    await supabase.from("perfis").update({ foto_url: data.publicUrl }).eq("id", perfil.id);
    setPerfil({ ...perfil, foto_url: data.publicUrl });
  }

  async function enviarResetSenha() {
    if (!perfil?.email) return;
    await enviarRedefinicaoSenha(perfil.email);
    setResetEnviado(true);
  }

  if (carregando || !perfil) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-sm text-muted-foreground">
        Carregando...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Perfil</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Seus dados e o plano que rege suas reservas neste espaço.
      </p>

      <Tabs defaultValue="conta" className="mt-6">
        <TabsList>
          <TabsTrigger value="conta">Conta</TabsTrigger>
          <TabsTrigger value="planos">Planos</TabsTrigger>
        </TabsList>

        <TabsContent value="conta" className="mt-5">
      {incompleto && (
        <p className="mb-5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Seu cadastro está incompleto. Preencha todos os campos abaixo e salve.
        </p>
      )}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="group relative size-20 shrink-0 overflow-hidden rounded-full border"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={perfil.foto_url ?? PLACEHOLDER_FOTO}
            alt={perfil.nome}
            className="size-full object-cover"
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-transparent transition-colors group-hover:bg-black/40 group-hover:text-white">
            <Camera className="size-5" />
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFoto}
        />
        <div>
          <p className="font-medium">{perfil.nome}</p>
          <p className="text-sm text-muted-foreground">{perfil.especialidade}</p>
        </div>
      </div>

      <Card className="mt-6">
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nome">Nome</Label>
            <Input
              id="nome"
              value={perfil.nome}
              onChange={(e) => {
                setSalvo(false);
                setPerfil({ ...perfil, nome: e.target.value });
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="especialidade">Profissão ou área de atuação</Label>
            <Input
              id="especialidade"
              value={perfil.especialidade ?? ""}
              onChange={(e) => {
                setSalvo(false);
                setPerfil({ ...perfil, especialidade: e.target.value });
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cpf">CPF</Label>
              {cpfEditavel ? (
                <Input
                  id="cpf"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  required
                  value={cpfDigitado}
                  onChange={(e) => {
                    setSalvo(false);
                    setCpfDigitado(formatarCpf(e.target.value));
                  }}
                />
              ) : (
                <Input id="cpf" value={formatarCpf(perfil.cpf ?? "")} disabled />
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="registro">Registro profissional</Label>
              <Input
                id="registro"
                required
                value={perfil.registro_profissional ?? ""}
                onChange={(e) => {
                  setSalvo(false);
                  setPerfil({ ...perfil, registro_profissional: e.target.value });
                }}
                placeholder="Ex: CRP 06/123456"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="endereco">Endereço de cobrança</Label>
            <Input
              id="endereco"
              value={perfil.endereco_cobranca ?? ""}
              onChange={(e) => {
                setSalvo(false);
                setPerfil({ ...perfil, endereco_cobranca: e.target.value });
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="celular">Celular</Label>
              <Input
                id="celular"
                value={perfil.celular ?? ""}
                onChange={(e) => {
                  setSalvo(false);
                  setPerfil({ ...perfil, celular: e.target.value });
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" value={perfil.email ?? ""} disabled />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar alterações"}
        </Button>
        <Button variant="outline" onClick={() => setResetOpen(true)}>
          Redefinir senha
        </Button>
        {salvo && !erro && (
          <span className="text-sm text-muted-foreground">Alterações salvas.</span>
        )}
      </div>
      {erro && <p className="mt-2 text-sm text-destructive">{erro}</p>}

      <Dialog
        open={resetOpen}
        onOpenChange={(o) => {
          setResetOpen(o);
          if (!o) setResetEnviado(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              {resetEnviado
                ? `Enviamos um link de redefinição para ${perfil.email}.`
                : "Vamos enviar um link de redefinição de senha para o seu e-mail cadastrado."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {!resetEnviado && (
              <Button onClick={enviarResetSenha}>Enviar link</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
        </TabsContent>

        <TabsContent value="planos" className="mt-5">
          <PlanosConteudo />
        </TabsContent>
      </Tabs>
    </div>
  );
}
