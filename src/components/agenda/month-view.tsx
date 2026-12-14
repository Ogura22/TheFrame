"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  adicionarDias,
  estiloEventoAgenda,
  eventoVisivel,
  inicioGradeMes,
  seloEventoAgenda,
  toISODate,
  type EventoAgenda,
} from "@/lib/agenda-types";

const MAX_VISIVEIS = 3;
const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function MonthView({
  date,
  onDateChange,
  eventos,
  onSelect,
  onAbrirDia,
}: {
  date: Date;
  onDateChange: (d: Date) => void;
  eventos: EventoAgenda[];
  onSelect: (id: string) => void;
  /** Abre a visão de Dia para a data clicada — evita poluir o mês com detalhes. */
  onAbrirDia: (d: Date) => void;
}) {
  const inicio = inicioGradeMes(date);
  const dias = Array.from({ length: 42 }, (_, i) => adicionarDias(inicio, i));
  const hoje = toISODate(new Date());
  const mesAtual = date.getMonth();

  function mudarMes(delta: number) {
    onDateChange(new Date(date.getFullYear(), date.getMonth() + delta, 1));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-base font-semibold first-letter:uppercase">
          {date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
        </p>
        <div className="flex rounded-md border bg-card">
          <button
            aria-label="Mês anterior"
            onClick={() => mudarMes(-1)}
            className="flex size-10 items-center justify-center hover:bg-muted"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            onClick={() => onDateChange(new Date())}
            className="h-10 border-x px-3.5 text-sm font-medium hover:bg-muted"
          >
            Hoje
          </button>
          <button
            aria-label="Próximo mês"
            onClick={() => mudarMes(1)}
            className="flex size-10 items-center justify-center hover:bg-muted"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border bg-card">
        <div className="grid grid-cols-7 border-b">
          {DIAS_SEMANA.map((d) => (
            <div
              key={d}
              className="py-2 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {dias.map((d, i) => {
            const iso = toISODate(d);
            const doMes = d.getMonth() === mesAtual;
            const ehHoje = iso === hoje;
            const eventosDoDia = eventos
              .filter((e) => e.dia === iso && eventoVisivel(e))
              .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
            const visiveis = eventosDoDia.slice(0, MAX_VISIVEIS);
            const restantes = eventosDoDia.length - visiveis.length;

            return (
              <div
                key={iso}
                className={cn(
                  "flex min-h-20 min-w-0 flex-col gap-1 border-border/60 p-1.5 sm:min-h-28",
                  i % 7 !== 0 && "border-l",
                  i >= 7 && "border-t",
                  !doMes && "bg-muted/30"
                )}
              >
                <button
                  onClick={() => onAbrirDia(d)}
                  aria-label={`Abrir ${d.toLocaleDateString("pt-BR")}`}
                  className={cn(
                    "flex size-7 items-center justify-center self-start rounded-full text-xs font-semibold hover:bg-muted",
                    ehHoje && "bg-brand text-white hover:bg-brand/90",
                    !doMes && !ehHoje && "font-normal text-muted-foreground/50"
                  )}
                >
                  {d.getDate()}
                </button>

                {/* Celular: só pontos coloridos; o dia abre ao tocar. */}
                {eventosDoDia.length > 0 && (
                  <button
                    onClick={() => onAbrirDia(d)}
                    className="flex flex-wrap gap-0.5 px-0.5 sm:hidden"
                    aria-label={`${eventosDoDia.length} reserva(s)`}
                  >
                    {eventosDoDia.slice(0, 6).map((e) => (
                      <span
                        key={e.id}
                        className="size-1.5 rounded-full"
                        style={{ background: estiloEventoAgenda(e).cor.fg }}
                      />
                    ))}
                  </button>
                )}

                <div className="hidden min-w-0 flex-col gap-1 sm:flex">
                  {visiveis.map((e) => {
                    const { style } = estiloEventoAgenda(e);
                    const selo = seloEventoAgenda(e);
                    const cancelada = e.status === "cancelada";
                    return (
                      <button
                        key={e.id}
                        onClick={() => onSelect(e.id)}
                        title={`${selo ? `${selo} · ` : ""}${e.titulo}${e.subtitulo ? ` · ${e.subtitulo}` : ""} · ${e.horaInicio}–${e.horaFim}`}
                        className="flex min-w-0 items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-left text-[11px] leading-tight transition-shadow hover:shadow-sm"
                        style={style}
                      >
                        <span className="shrink-0 font-mono text-[10px] opacity-80">
                          {e.horaInicio}
                        </span>
                        <span className={cn("truncate font-medium", cancelada && "line-through")}>
                          {e.titulo}
                        </span>
                      </button>
                    );
                  })}

                  {restantes > 0 && (
                    <button
                      onClick={() => onAbrirDia(d)}
                      className="self-start px-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      +{restantes} mais
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
