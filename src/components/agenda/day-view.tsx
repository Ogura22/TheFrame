"use client";

import type { ReactNode } from "react";
import { CalendarX2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  adicionarDias,
  estiloEventoAgenda,
  eventoVisivel,
  inicioDaSemana,
  seloEventoAgenda,
  toISODate,
  type EventoAgenda,
} from "@/lib/agenda-types";
import { HORA_FIM, HORA_INI, iniciais, minutos, posicionar, useAgora } from "./week-view";

const ALTURA_HORA = 64;
// A grade mostra só o trecho do dia com reservas (com folga), no mínimo 6h.
const MIN_HORAS_GRADE = 6;

function formatarDuracao(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

export function DayView({
  date,
  onDateChange,
  eventos,
  onSelect,
  vazio,
}: {
  date: Date;
  onDateChange: (d: Date) => void;
  eventos: EventoAgenda[];
  onSelect: (id: string) => void;
  /** Conteúdo extra do aviso de dia sem reservas (ex.: botão para reservar). */
  vazio?: ReactNode;
}) {
  const agora = useAgora();
  const hoje = toISODate(agora);
  const iso = toISODate(date);
  const ehHoje = iso === hoje;
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();

  const semana = Array.from({ length: 7 }, (_, i) => adicionarDias(inicioDaSemana(date), i));
  const visiveis = eventos.filter(eventoVisivel);
  const doDia = posicionar(visiveis.filter((e) => e.dia === iso));
  const ativos = doDia.filter((p) => p.evento.status !== "cancelada");
  const minutosReservados = ativos.reduce((s, p) => s + (p.fim - p.ini), 0);

  // Recorte da grade: da primeira à última reserva, com 1h de folga.
  let horaIni = HORA_INI;
  let horaFim = HORA_FIM;
  if (doDia.length) {
    horaIni = Math.max(HORA_INI, Math.floor(Math.min(...doDia.map((p) => p.ini)) / 60) - 1);
    horaFim = Math.min(HORA_FIM, Math.ceil(Math.max(...doDia.map((p) => p.fim)) / 60) + 1);
    while (horaFim - horaIni < MIN_HORAS_GRADE) {
      if (horaFim < HORA_FIM) horaFim++;
      else if (horaIni > HORA_INI) horaIni--;
      else break;
    }
  }
  const horas = Array.from({ length: horaFim - horaIni }, (_, i) => horaIni + i);
  const inicioMin = horaIni * 60;
  const fimMin = horaFim * 60;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-base font-semibold first-letter:uppercase">
            {date.toLocaleDateString("pt-BR", { weekday: "long" })}
          </p>
          <p className="text-sm text-muted-foreground">
            {date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex rounded-md border bg-card">
          <button
            aria-label="Dia anterior"
            onClick={() => onDateChange(adicionarDias(date, -1))}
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
            aria-label="Próximo dia"
            onClick={() => onDateChange(adicionarDias(date, 1))}
            className="flex size-10 items-center justify-center hover:bg-muted"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {/* Semana do dia escolhido, com um ponto nos dias que têm reserva. */}
      <div className="grid grid-cols-7 gap-1 rounded-md border bg-card p-1.5">
        {semana.map((d) => {
          const dIso = toISODate(d);
          const selecionado = dIso === iso;
          const ehHojeD = dIso === hoje;
          const cores = visiveis
            .filter((e) => e.dia === dIso)
            .slice(0, 3)
            .map((e) => estiloEventoAgenda(e).cor.fg);
          return (
            <button
              key={dIso}
              onClick={() => onDateChange(d)}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-md py-1.5 transition-colors",
                selecionado ? "bg-brand text-white" : "hover:bg-muted"
              )}
            >
              <span
                className={cn(
                  "text-[10px] font-medium uppercase tracking-wide",
                  selecionado ? "text-white/85" : ehHojeD ? "text-[#C2410C]" : "text-muted-foreground"
                )}
              >
                {d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}
              </span>
              <span className={cn("text-base font-semibold", !selecionado && ehHojeD && "text-[#C2410C]")}>
                {d.getDate()}
              </span>
              <span className="flex h-1.5 gap-0.5">
                {cores.map((c, i) => (
                  <span
                    key={i}
                    className="size-1.5 rounded-full"
                    style={{ background: selecionado ? "white" : c }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {doDia.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed bg-card px-4 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <CalendarX2 className="size-5 text-muted-foreground" />
          </span>
          <div>
            <p className="text-sm font-medium">Nenhuma reserva neste dia</p>
            <p className="text-xs text-muted-foreground">
              Use as setas ou a semana acima para ver outros dias.
            </p>
          </div>
          {vazio}
        </div>
      ) : (
        <>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock className="size-3.5" />
            {ativos.length === 0
              ? "Nenhuma reserva ativa"
              : `${ativos.length} ${ativos.length === 1 ? "reserva" : "reservas"} · ${formatarDuracao(minutosReservados)} reservadas`}
          </p>

          <div className="relative grid rounded-md border bg-card" style={{ gridTemplateColumns: "56px 1fr" }}>
            <div>
              {horas.map((h) => (
                <div
                  key={h}
                  className="pr-2 pt-1 text-right font-mono text-[11px] text-muted-foreground"
                  style={{ height: ALTURA_HORA }}
                >
                  {String(h).padStart(2, "0")}:00
                </div>
              ))}
            </div>

            <div
              className={cn("relative border-l border-border/60", ehHoje && "bg-[#FFF7F2]")}
              style={{
                height: horas.length * ALTURA_HORA,
                backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${ALTURA_HORA}px)`,
              }}
            >
              {doDia.map(({ evento: e, ini, fim, coluna, colunas: n }) => {
                const { cor, style } = estiloEventoAgenda(e);
                const selo = seloEventoAgenda(e);
                const largura = 100 / n;
                const altura = ((fim - ini) / 60) * ALTURA_HORA - 4;
                const passou = ehHoje ? fim <= agoraMin : iso < hoje;
                const cancelada = e.status === "cancelada";
                return (
                  <button
                    key={e.id}
                    onClick={() => onSelect(e.id)}
                    className={cn(
                      "absolute flex gap-2.5 overflow-hidden rounded-lg px-2.5 py-2 text-left text-xs leading-tight shadow-sm transition-[transform,box-shadow] hover:z-10 hover:-translate-y-px hover:shadow-md",
                      passou && !cancelada && "opacity-60"
                    )}
                    style={{
                      ...style,
                      top: ((Math.max(ini, inicioMin) - inicioMin) / 60) * ALTURA_HORA + 2,
                      height: Math.max(28, altura),
                      left: `calc(${coluna * largura}% + 4px)`,
                      width: `calc(${largura}% - 8px)`,
                    }}
                  >
                    {altura >= 44 && (
                      <span
                        className="flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                        style={{ background: cor.av, color: cor.fg }}
                      >
                        {iniciais(e.titulo)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={cn("truncate text-sm font-semibold", cancelada && "line-through")}>
                          {e.titulo}
                        </span>
                        {selo && (
                          <span className="shrink-0 rounded-[4px] bg-card/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                            {selo}
                          </span>
                        )}
                      </span>
                      {altura >= 40 && (
                        <span className="mt-0.5 block truncate opacity-85">
                          {e.horaInicio}–{e.horaFim} · {formatarDuracao(minutos(e.horaFim) - minutos(e.horaInicio))}
                        </span>
                      )}
                      {altura >= 60 && e.subtitulo && (
                        <span className="mt-0.5 block truncate opacity-75">{e.subtitulo}</span>
                      )}
                    </span>
                  </button>
                );
              })}

              {ehHoje && agoraMin >= inicioMin && agoraMin < fimMin && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-brand"
                  style={{ top: ((agoraMin - inicioMin) / 60) * ALTURA_HORA }}
                >
                  <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-brand" />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
