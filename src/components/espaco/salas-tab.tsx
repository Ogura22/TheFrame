"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Pencil, Plus, Power, PowerOff, Star, Trash2, X } from "lucide-react";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/mock-data";
import { cn } from "@/lib/utils";
import { useEspaco } from "@/lib/espaco-context";
import {
  MAX_FOTOS_SALA,
  TIPOS_FOTO,
  apagarFotosSala,
  enviarFotoSala,
  salvarFotosSala,
  validarFoto,
} from "@/lib/fotos-salas";
import type { SalaDb } from "@/lib/db-types";

type DadosSala = { nome: string; capacidade: number; valor_hora: number };

/** Miniatura com botões de capa e remover. */
function Miniatura({
  src,
  capa,
  onRemover,
  onTornarCapa,
  desabilitado,
}: {
  src: string;
  capa: boolean;
  onRemover: () => void;
  onTornarCapa?: () => void;
  desabilitado?: boolean;
}) {
  return (
    <div className="group relative h-16 w-20 shrink-0 overflow-hidden rounded-md border bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="size-full object-cover" />
      {capa && (
        <span className="absolute bottom-0 left-0 bg-black/60 px-1 text-[10px] font-medium text-white">
          Capa
        </span>
      )}
      <button
        type="button"
        aria-label="Remover foto"
        disabled={desabilitado}
        onClick={onRemover}
        className="absolute right-0.5 top-0.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-white opacity-100 transition-opacity hover:bg-black/80 sm:opacity-0 sm:group-hover:opacity-100"
      >
        <X className="size-3" />
      </button>
      {!capa && onTornarCapa && (
        <button
          type="button"
          aria-label="Usar como capa"
          title="Usar como capa"
          disabled={desabilitado}
          onClick={onTornarCapa}
          className="absolute bottom-0.5 left-0.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-white opacity-100 transition-opacity hover:bg-black/80 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Star className="size-3" />
        </button>
      )}
    </div>
  );
}

/** Botão "+" que abre o seletor de arquivos (aceita várias de uma vez). */
function AdicionarFoto({
  restantes,
  onArquivos,
  carregando,
}: {
  restantes: number;
  onArquivos: (files: File[]) => void;
  carregando?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  if (restantes <= 0) return null;
  return (
    <>
      <button
        type="button"
        disabled={carregando}
        onClick={() => ref.current?.click()}
        className="flex h-16 w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border border-dashed text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground disabled:opacity-60"
      >
        {carregando ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <ImagePlus className="size-4" />
        )}
        <span className="text-[10px]">{carregando ? "Enviando" : "Adicionar"}</span>
      </button>
      <input
        ref={ref}
        type="file"
        accept={TIPOS_FOTO.join(",")}
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).slice(0, restantes);
          e.target.value = "";
          if (files.length) onArquivos(files);
        }}
      />
    </>
  );
}

/** Fotos de uma sala já cadastrada: adicionar, remover e escolher a capa. */
function FotosDaSala({
  sala,
  onAtualizar,
}: {
  sala: SalaDb;
  onAtualizar: (sala: SalaDb) => void;
}) {
  const { espacoId } = useEspaco();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fotos = sala.fotos ?? [];

  async function gravar(novas: string[]) {
    await salvarFotosSala(sala.id, novas);
    onAtualizar({ ...sala, fotos: novas });
  }

  async function adicionar(files: File[]) {
    setErro(null);
    const invalida = files.map(validarFoto).find(Boolean);
    if (invalida) return setErro(invalida);
    setOcupado(true);
    const enviadas: string[] = [];
    try {
      for (const f of files) enviadas.push(await enviarFotoSala(f, espacoId, sala.id));
      await gravar([...fotos, ...enviadas].slice(0, MAX_FOTOS_SALA));
    } catch (e) {
      await apagarFotosSala(enviadas);
      setErro(`Não foi possível enviar a foto. ${e instanceof Error ? e.message : ""}`);
    } finally {
      setOcupado(false);
    }
  }

  async function remover(url: string) {
    setErro(null);
    setOcupado(true);
    try {
      await gravar(fotos.filter((f) => f !== url));
      await apagarFotosSala([url]);
    } catch {
      setErro("Não foi possível remover a foto.");
    } finally {
      setOcupado(false);
    }
  }

  async function tornarCapa(url: string) {
    setErro(null);
    setOcupado(true);
    try {
      await gravar([url, ...fotos.filter((f) => f !== url)]);
    } catch {
      setErro("Não foi possível trocar a capa.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        {fotos.map((url, i) => (
          <Miniatura
            key={url}
            src={url}
            capa={i === 0}
            desabilitado={ocupado}
            onRemover={() => remover(url)}
            onTornarCapa={() => tornarCapa(url)}
          />
        ))}
        <AdicionarFoto
          restantes={MAX_FOTOS_SALA - fotos.length}
          onArquivos={adicionar}
          carregando={ocupado}
        />
      </div>
      {erro && <p className="text-xs text-destructive">{erro}</p>}
    </div>
  );
}

function NovaSalaDialog({
  open,
  onOpenChange,
  onCriar,
  onAtualizar,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCriar: (dados: DadosSala) => Promise<SalaDb | null>;
  onAtualizar: (sala: SalaDb) => void;
}) {
  const { espacoId } = useEspaco();
  const [nome, setNome] = useState("");
  const [capacidade, setCapacidade] = useState("1");
  const [valorHora, setValorHora] = useState("");
  const [arquivos, setArquivos] = useState<{ file: File; preview: string }[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // URLs de pré-visualização criadas; liberadas ao limpar e ao desmontar.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const lista = previews.current;
    return () => lista.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  function limpar() {
    setNome("");
    setCapacidade("1");
    setValorHora("");
    previews.current.forEach((u) => URL.revokeObjectURL(u));
    previews.current.length = 0;
    setArquivos([]);
    setErro(null);
  }

  function adicionar(files: File[]) {
    setErro(null);
    const invalida = files.map(validarFoto).find(Boolean);
    if (invalida) return setErro(invalida);
    const novos = files.slice(0, MAX_FOTOS_SALA - arquivos.length).map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return { file, preview };
    });
    setArquivos((l) => [...l, ...novos]);
  }

  async function criar() {
    setErro(null);
    setSalvando(true);
    const sala = await onCriar({
      nome: nome.trim(),
      capacidade: Number(capacidade) || 1,
      valor_hora: Number(valorHora) || 0,
    });
    if (!sala) {
      setSalvando(false);
      setErro("Não foi possível criar a sala. Tente novamente.");
      return;
    }

    if (arquivos.length > 0) {
      const enviadas: string[] = [];
      try {
        for (const a of arquivos) enviadas.push(await enviarFotoSala(a.file, espacoId, sala.id));
        await salvarFotosSala(sala.id, enviadas);
        onAtualizar({ ...sala, fotos: enviadas });
      } catch {
        await apagarFotosSala(enviadas);
        setSalvando(false);
        // A sala já existe: o anfitrião pode tentar as fotos de novo na lista.
        limpar();
        onOpenChange(false);
        alert("A sala foi criada, mas as fotos não foram enviadas. Adicione-as na lista de salas.");
        return;
      }
    }

    setSalvando(false);
    limpar();
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (salvando) return;
        onOpenChange(o);
        if (!o) limpar();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova sala</DialogTitle>
          <DialogDescription>
            Fica disponível para reserva assim que criada.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sala-nome">Nome</Label>
            <Input
              id="sala-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Sala 1 — Reunião"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sala-capacidade">Capacidade</Label>
              <Input
                id="sala-capacidade"
                type="number"
                min={1}
                value={capacidade}
                onChange={(e) => setCapacidade(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sala-valor">Valor/hora (R$)</Label>
              <Input
                id="sala-valor"
                type="number"
                step="0.01"
                value={valorHora}
                onChange={(e) => setValorHora(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Fotos (até {MAX_FOTOS_SALA})</Label>
            <div className="flex flex-wrap gap-2">
              {arquivos.map((a, i) => (
                <Miniatura
                  key={a.preview}
                  src={a.preview}
                  capa={i === 0}
                  desabilitado={salvando}
                  onRemover={() => setArquivos((l) => l.filter((x) => x !== a))}
                  onTornarCapa={() => setArquivos((l) => [a, ...l.filter((x) => x !== a)])}
                />
              ))}
              <AdicionarFoto
                restantes={MAX_FOTOS_SALA - arquivos.length}
                onArquivos={adicionar}
                carregando={salvando}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              JPG, PNG ou WebP, até 5 MB cada. A primeira foto é a capa.
            </p>
          </div>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter>
          <Button disabled={!nome.trim() || !valorHora || salvando} onClick={criar}>
            {salvando && <Loader2 className="size-4 animate-spin" />}
            {salvando ? "Criando..." : "Criar sala"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Edição dos dados da sala. Reservas já feitas guardam o valor cobrado,
 *  então um novo preço só vale para as próximas reservas. */
function EditarSalaDialog({
  sala,
  onOpenChange,
  onSalvar,
}: {
  sala: SalaDb | null;
  onOpenChange: (open: boolean) => void;
  onSalvar: (id: string, dados: DadosSala) => Promise<boolean>;
}) {
  const [nome, setNome] = useState("");
  const [capacidade, setCapacidade] = useState("1");
  const [valorHora, setValorHora] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregadaId, setCarregadaId] = useState<string | null>(null);

  // Preenche o formulário quando abre para outra sala.
  if (sala && sala.id !== carregadaId) {
    setCarregadaId(sala.id);
    setNome(sala.nome);
    setCapacidade(String(sala.capacidade));
    setValorHora(String(sala.valor_hora));
    setErro(null);
  }

  const valor = Number(valorHora.replace(",", "."));
  const cap = Number(capacidade);
  const valido = nome.trim().length > 0 && Number.isInteger(cap) && cap >= 1 && valor > 0;
  const mudouPreco = !!sala && valido && valor !== sala.valor_hora;

  async function salvar() {
    if (!sala || !valido) return;
    setErro(null);
    setSalvando(true);
    const ok = await onSalvar(sala.id, {
      nome: nome.trim(),
      capacidade: cap,
      valor_hora: Math.round(valor * 100) / 100,
    });
    setSalvando(false);
    if (!ok) {
      setErro("Não foi possível salvar. Tente novamente.");
      return;
    }
    setCarregadaId(null);
    onOpenChange(false);
  }

  return (
    <Dialog
      open={!!sala}
      onOpenChange={(o) => {
        if (salvando) return;
        if (!o) setCarregadaId(null);
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar sala</DialogTitle>
          <DialogDescription>
            As fotos são editadas direto na lista de salas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="editar-sala-nome">Nome</Label>
            <Input
              id="editar-sala-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="editar-sala-capacidade">Capacidade</Label>
              <Input
                id="editar-sala-capacidade"
                type="number"
                min={1}
                step={1}
                value={capacidade}
                onChange={(e) => setCapacidade(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="editar-sala-valor">Valor/hora (R$)</Label>
              <Input
                id="editar-sala-valor"
                type="number"
                min={0.01}
                step="0.01"
                value={valorHora}
                onChange={(e) => setValorHora(e.target.value)}
              />
            </div>
          </div>

          {mudouPreco && sala && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-medium">
                {formatCurrency(sala.valor_hora)}/h → {formatCurrency(valor)}/h
              </p>
              <p className="mt-1">
                O novo valor vale só para as próximas reservas. As reservas já
                feitas mantêm o valor que o cliente pagou.
              </p>
            </div>
          )}
          {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={salvando} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!valido || salvando} onClick={salvar}>
            {salvando && <Loader2 className="size-4 animate-spin" />}
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SalasTab({
  salas,
  carregando,
  onCriar,
  onEditar,
  onRemover,
  onAtualizar,
  onAlternarAtiva,
  futurasPorSala,
}: {
  salas: SalaDb[];
  carregando: boolean;
  onCriar: (dados: DadosSala) => Promise<SalaDb | null>;
  /** Salva nome, capacidade e valor/hora; devolve false se não conseguiu. */
  onEditar: (id: string, dados: DadosSala) => Promise<boolean>;
  onRemover: (id: string) => void;
  onAtualizar: (sala: SalaDb) => void;
  /** Desativa ou reativa a sala; devolve false se não conseguiu. */
  onAlternarAtiva: (sala: SalaDb) => Promise<boolean>;
  /** Reservas futuras ainda válidas, por sala (aviso ao desativar). */
  futurasPorSala: Record<string, number>;
}) {
  const [novaOpen, setNovaOpen] = useState(false);
  const [editando, setEditando] = useState<SalaDb | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [erro, setErro] = useState<{ id: string; msg: string } | null>(null);

  async function alternar(s: SalaDb) {
    setSalvando(s.id);
    setErro(null);
    const ok = await onAlternarAtiva(s);
    setSalvando(null);
    if (!ok) {
      setErro({ id: s.id, msg: "Não foi possível salvar. Tente novamente." });
      return;
    }
    setConfirmando(null);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-base">Salas</CardTitle>
          <CardDescription>
            Salas disponíveis para locação neste espaço. Até {MAX_FOTOS_SALA} fotos por
            sala aparecem em carrossel para o cliente.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setNovaOpen(true)}>
          <Plus className="size-4" />
          Nova sala
        </Button>
      </CardHeader>
      <CardContent className="divide-y">
        {carregando && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Carregando...
          </p>
        )}
        {!carregando && salas.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhuma sala cadastrada ainda. Crie a primeira para liberar
            reservas.
          </p>
        )}
        {salas.map((s) => {
          const futuras = futurasPorSala[s.id] ?? 0;
          return (
            <div key={s.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-3">
                <div className={cn("min-w-0", !s.ativa && "opacity-60")}>
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {s.nome}
                    {!s.ativa && (
                      <span className="rounded-[3px] bg-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-700">
                        Desativada
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Capacidade {s.capacidade} · {formatCurrency(s.valor_hora)}/h
                    {(s.fotos?.length ?? 0) === 0 && (
                      <span className="ml-1 text-amber-600">· sem fotos</span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="outline" size="sm" onClick={() => setEditando(s)}>
                    <Pencil className="size-4" />
                    Editar
                  </Button>
                  {s.ativa ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={salvando === s.id}
                      onClick={() => {
                        setErro(null);
                        setConfirmando(confirmando === s.id ? null : s.id);
                      }}
                    >
                      <PowerOff className="size-4" />
                      Desativar
                    </Button>
                  ) : (
                    <Button size="sm" disabled={salvando === s.id} onClick={() => alternar(s)}>
                      <Power className="size-4" />
                      {salvando === s.id ? "Reativando..." : "Reativar"}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remover ${s.nome}`}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => onRemover(s.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>

              {confirmando === s.id && s.ativa && (
                <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
                  <p className="font-medium text-amber-900">Desativar {s.nome} temporariamente?</p>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900">
                    <li>A sala some da tela de reserva dos clientes até você reativá-la.</li>
                    <li>
                      {futuras === 0
                        ? "Não há reservas futuras nesta sala."
                        : `${futuras} reserva(s) futura(s) continuam valendo. Cancele pela agenda as que não puderem acontecer.`}
                    </li>
                    <li>Fotos, preço e histórico são mantidos.</li>
                  </ul>
                  {erro?.id === s.id && (
                    <p className="text-xs font-medium text-destructive">{erro.msg}</p>
                  )}
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setConfirmando(null)}>
                      Voltar
                    </Button>
                    <Button size="sm" disabled={salvando === s.id} onClick={() => alternar(s)}>
                      {salvando === s.id ? "Desativando..." : "Desativar sala"}
                    </Button>
                  </div>
                </div>
              )}
              {erro?.id === s.id && !s.ativa && (
                <p className="text-xs font-medium text-destructive">{erro.msg}</p>
              )}

              <FotosDaSala sala={s} onAtualizar={onAtualizar} />
            </div>
          );
        })}
      </CardContent>

      <NovaSalaDialog
        open={novaOpen}
        onOpenChange={setNovaOpen}
        onCriar={onCriar}
        onAtualizar={onAtualizar}
      />
      <EditarSalaDialog
        sala={editando}
        onOpenChange={(o) => !o && setEditando(null)}
        onSalvar={onEditar}
      />
    </Card>
  );
}
