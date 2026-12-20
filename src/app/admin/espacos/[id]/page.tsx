"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { tiposPlanoInfoDb, type EspacoDb, type TipoPlanoDb } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/client";
import { enviarRedefinicaoSenha } from "@/lib/reset-password";
import { ContratoEditor } from "@/components/contrato-editor";

const TODOS_TIPOS: TipoPlanoDb[] = ["avulso", "flex", "fixo"];

export default function EditarEspacoPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [espaco, setEspaco] = useState<EspacoDb | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [excluirOpen, setExcluirOpen] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [emailAdmin, setEmailAdmin] = useState<string | null>(null);
  const [enviandoReset, setEnviandoReset] = useState(false);
  const [resetEnviado, setResetEnviado] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("espacos")
      .select("*")
      .eq("id", params.id)
      .single()
      .then(({ data }) => {
        setEspaco(data);
        setCarregando(false);
      });

    supabase
      .from("perfis")
      .select("email")
      .eq("espaco_id", params.id)
      .eq("tipo", "anfitriao")
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setEmailAdmin(data?.email ?? null));
  }, [params.id]);

  async function resetarSenhaAdmin() {
    if (!emailAdmin) return;
    setEnviandoReset(true);
    await enviarRedefinicaoSenha(emailAdmin);
    setEnviandoReset(false);
    setResetEnviado(true);
  }

  function toggleTipo(tipo: TipoPlanoDb) {
    if (!espaco) return;
    setSalvo(false);
    const atual = espaco.tipos_plano_habilitados;
    setEspaco({
      ...espaco,
      tipos_plano_habilitados: atual.includes(tipo)
        ? atual.filter((t) => t !== tipo)
        : [...atual, tipo],
    });
  }

  async function salvar() {
    if (!espaco) return;
    setSalvando(true);
    setErro(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("espacos")
      .update({
        nome: espaco.nome,
        documento: espaco.documento,
        telefone: espaco.telefone,
        email: espaco.email,
        endereco: espaco.endereco,
        cidade: espaco.cidade,
        checkout: espaco.checkout,
        comissao_percentual: espaco.comissao_percentual,
        asaas_wallet_id: espaco.asaas_wallet_id?.trim() || null,
        tipos_plano_habilitados: espaco.tipos_plano_habilitados,
      })
      .eq("id", espaco.id);
    setSalvando(false);
    if (error) {
      setErro("Não foi possível salvar. Tente novamente.");
      return;
    }
    setSalvo(true);
  }

  async function excluir() {
    if (!espaco) return;
    setExcluindo(true);
    const supabase = createClient();
    const { error } = await supabase.from("espacos").delete().eq("id", espaco.id);
    setExcluindo(false);
    if (error) {
      setErro("Não foi possível excluir. Tente novamente.");
      setExcluirOpen(false);
      return;
    }
    router.push("/admin");
  }

  if (carregando || !espaco) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center text-sm text-muted-foreground">
        Carregando...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Editar espaço</h1>
      <p className="mt-1 text-sm text-muted-foreground">{espaco.nome}</p>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Dados do espaço</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nome">Nome</Label>
            <Input
              id="nome"
              value={espaco.nome}
              onChange={(e) => {
                setSalvo(false);
                setEspaco({ ...espaco, nome: e.target.value });
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="documento">CNPJ ou CPF</Label>
              <Input
                id="documento"
                value={espaco.documento}
                onChange={(e) => {
                  setSalvo(false);
                  setEspaco({ ...espaco, documento: e.target.value });
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cidade">Cidade</Label>
              <Input
                id="cidade"
                value={espaco.cidade ?? ""}
                onChange={(e) => {
                  setSalvo(false);
                  setEspaco({ ...espaco, cidade: e.target.value });
                }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="telefone">Telefone</Label>
              <Input
                id="telefone"
                value={espaco.telefone ?? ""}
                onChange={(e) => {
                  setSalvo(false);
                  setEspaco({ ...espaco, telefone: e.target.value });
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                value={espaco.email ?? ""}
                onChange={(e) => {
                  setSalvo(false);
                  setEspaco({ ...espaco, email: e.target.value });
                }}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="endereco">Endereço</Label>
            <Input
              id="endereco"
              value={espaco.endereco ?? ""}
              onChange={(e) => {
                setSalvo(false);
                setEspaco({ ...espaco, endereco: e.target.value });
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Checkout</Label>
            <Select
              value={espaco.checkout}
              onValueChange={(v) => {
                if (!v) return;
                setSalvo(false);
                setEspaco({ ...espaco, checkout: v as EspacoDb["checkout"] });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: EspacoDb["checkout"]) =>
                    v === "automatico" ? "Automático" : "Com confirmação"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="automatico">Automático</SelectItem>
                <SelectItem value="com_confirmacao">Com confirmação</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="comissao">Comissão da plataforma (%)</Label>
            <Input
              id="comissao"
              type="number"
              step="0.1"
              value={espaco.comissao_percentual}
              onChange={(e) => {
                setSalvo(false);
                setEspaco({
                  ...espaco,
                  comissao_percentual: Number(e.target.value) || 0,
                });
              }}
              className="w-32"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wallet">Wallet ID do Asaas</Label>
            <Input
              id="wallet"
              value={espaco.asaas_wallet_id ?? ""}
              placeholder="ex.: 0b8a1c2d-..."
              onChange={(e) => {
                setSalvo(false);
                setEspaco({ ...espaco, asaas_wallet_id: e.target.value });
              }}
            />
            <p className="text-xs text-muted-foreground">
              Carteira do espaço no Asaas, que recebe o valor da sala e dos
              itens de cada reserva. Sem ela, o cliente não consegue pagar
              online.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Tipos de plano habilitados</Label>
            <div className="space-y-1.5">
              {TODOS_TIPOS.map((tipo) => (
                <label key={tipo} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={espaco.tipos_plano_habilitados.includes(tipo)}
                    onChange={() => toggleTipo(tipo)}
                  />
                  {tiposPlanoInfoDb[tipo].label}
                </label>
              ))}
            </div>
          </div>

          {erro && <p className="text-sm text-destructive">{erro}</p>}

          <div className="flex items-center gap-3">
            <Button onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar alterações"}
            </Button>
            {salvo && (
              <span className="text-sm text-muted-foreground">Alterações salvas.</span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Acesso do espaço</CardTitle>
          <CardDescription>
            {emailAdmin
              ? `Login de administração: ${emailAdmin}`
              : "Nenhum login de administração vinculado a este espaço."}
          </CardDescription>
        </CardHeader>
        {emailAdmin && (
          <CardContent>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                onClick={resetarSenhaAdmin}
                disabled={enviandoReset}
              >
                {enviandoReset ? "Enviando..." : "Redefinir senha do admin do espaço"}
              </Button>
              {resetEnviado && (
                <span className="text-sm text-muted-foreground">
                  Link de redefinição enviado.
                </span>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      <div className="mt-6">
        <ContratoEditor espacoId={params.id} />
      </div>

      <Card className="mt-6 border-destructive/30">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Excluir espaço</CardTitle>
          <CardDescription>
            Apaga o espaço e todos os dados ligados a ela (salas, itens,
            reservas, planos). Não dá pra desfazer.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setExcluirOpen(true)}>
            Excluir espaço
          </Button>
        </CardContent>
      </Card>

      <Dialog open={excluirOpen} onOpenChange={setExcluirOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {espaco.nome}?</DialogTitle>
            <DialogDescription>
              Essa ação remove permanentemente o espaço e todos os dados
              ligados a ela. Não dá pra desfazer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="destructive" onClick={excluir} disabled={excluindo}>
              {excluindo ? "Excluindo..." : "Sim, excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
