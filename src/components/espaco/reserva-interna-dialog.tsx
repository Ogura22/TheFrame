"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TimeRangeSelect } from "@/components/time-range-select";
import { HORARIOS_RESERVA, PASSO_RESERVA_MIN, blocosOcupados } from "@/lib/mock-data";
import { toISODate } from "@/lib/agenda-types";
import { cn } from "@/lib/utils";
import type { ReservaDb, SalaDb } from "@/lib/db-types";

/** Reserva que ainda segura o horário (não cancelada nem expirada). */
function ocupaHorario(r: ReservaDb, agora: Date) {
  if (r.status === "cancelada") return false;
  return r.status === "confirmada" || !r.expira_em || new Date(r.expira_em) > agora;
}

/**
 * Anfitrião reserva um horário da própria agenda, sem custo (uso próprio,
 * manutenção, limpeza...). O horário fica indisponível para os clientes.
 */
export function ReservaInternaDialog({
  open,
  onOpenChange,
  salas,
  reservas,
  diaInicial,
  onCriada,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  salas: SalaDb[];
  reservas: ReservaDb[];
  diaInicial: Date;
  onCriada: (reserva: ReservaDb) => void;
}) {
  const hoje = toISODate(new Date());
  const [salaId, setSalaId] = useState<string | null>(null);
  const [dia, setDia] = useState(hoje);
  const [range, setRange] = useState<[string, string] | null>(null);
  const [titulo, setTitulo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Recomeça o formulário a cada abertura, no dia que está na agenda.
  const [abertoAntes, setAbertoAntes] = useState(open);
  if (open !== abertoAntes) {
    setAbertoAntes(open);
    if (open) {
      const inicial = toISODate(diaInicial);
      setSalaId(salas[0]?.id ?? null);
      setDia(inicial < hoje ? hoje : inicial);
      setRange(null);
      setTitulo("");
      setErro(null);
    }
  }

  const agora = new Date();
  const ocupadas = reservas.filter(
    (r) => r.sala_id === salaId && r.dia === dia && ocupaHorario(r, agora)
  );
  // Hoje: horários que já passaram também ficam indisponíveis.
  const passados =
    dia === hoje ? HORARIOS_RESERVA.filter((h) => Number(h.slice(0, 2)) <= agora.getHours()) : [];
  const bloqueados = [...new Set([...blocosOcupados(ocupadas), ...passados])];

  async function confirmar() {
    if (!salaId || !range) return;
    setEnviando(true);
    setErro(null);
    const resposta = await fetch("/api/espaco/reservas/interna", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salaId, dia, inicio: range[0], fim: range[1], titulo }),
    }).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as
      | { reserva?: ReservaDb; erro?: string }
      | null;
    setEnviando(false);
    if (!resposta?.ok || !corpo?.reserva) {
      setErro(corpo?.erro ?? "Não foi possível reservar. Tente novamente.");
      return;
    }
    onCriada(corpo.reserva);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reservar horário</DialogTitle>
          <DialogDescription>
            Uso do próprio espaço, sem custo. O horário fica indisponível para os
            clientes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Sala</Label>
            <div className="flex flex-wrap gap-2">
              {salas.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSalaId(s.id);
                    setRange(null);
                  }}
                  className={cn(
                    "h-9 rounded-full border px-3.5 text-[13px] font-medium",
                    salaId === s.id
                      ? "border-foreground bg-foreground text-background"
                      : "bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  {s.nome}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="dia-interno">Data</Label>
            <Input
              id="dia-interno"
              type="date"
              min={hoje}
              value={dia}
              onChange={(e) => {
                setDia(e.target.value);
                setRange(null);
              }}
            />
          </div>

          <div className="pt-1">
            <TimeRangeSelect
              slots={HORARIOS_RESERVA}
              blocked={bloqueados}
              value={range}
              onChange={setRange}
              stepMin={PASSO_RESERVA_MIN}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="titulo-interno">Descrição (opcional)</Label>
            <Input
              id="titulo-interno"
              placeholder="Ex.: atendimento próprio, manutenção"
              maxLength={80}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </div>

          {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          <Button disabled={!salaId || !range || !dia || enviando} onClick={confirmar}>
            {enviando ? "Reservando..." : "Reservar sem custo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
