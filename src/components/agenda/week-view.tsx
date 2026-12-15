"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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

// Mesmo horário de funcionamento da visão de Dia (07h–24h).
export const HORA_INI = 7;
export const HORA_FIM = 24;
const ALTURA_HORA = 48;
const INICIO_MIN = HORA_INI * 60;
const FIM_MIN = HORA_FIM * 60;
const HORAS = Array.from({ length: HORA_FIM - HORA_INI }, (_, i) => HORA_INI + i);

export function minutos(hora: string) {
  const [h, m] = hora.split(":").map(Number);
  // "00:00" como fim significa meia-noite do mesmo dia.
  return h === 0 && m === 0 ? 24 * 60 : h * 60 + m;
}

export function iniciais(nome: string) {
  const p = nome.replace(/^(dr|dra)\.?\s+/i, "").trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase();
}

export interface EventoPosicionado {
  evento: EventoAgenda;
  ini: number;
  fim: number;
  coluna: number;
  colunas: number;
}

/**
 * Distribui eventos que se sobrepõem em colunas lado a lado (estilo Google
 * Agenda). Eventos que se cruzam, direta ou indiretamente, formam um grupo;
 * cada um vai para a primeira coluna livre do grupo, e todos do grupo dividem
 * a largura do dia pelo número de colunas usadas.
 */
export function posicionar(eventos: EventoAgenda[]): EventoPosicionado[] {
  const ordenados = eventos
    .map((e) => ({
      evento: e,
      ini: Math.max(INICIO_MIN, minutos(e.horaInicio)),
      fim: Math.min(FIM_MIN, minutos(e.horaFim)),
      coluna: 0,
      colunas: 1,
    }))
    .filter((p) => p.fim > p.ini)
    .sort((a, b) => a.ini - b.ini || b.fim - a.fim);

  const resultado: EventoPosicionado[] = [];
  let grupo: EventoPosicionado[] = [];
  let fimColunas: number[] = [];
  let fimGrupo = -1;

  const fecharGrupo = () => {
    for (const p of grupo) p.colunas = fimColunas.length;
    resultado.push(...grupo);
    grupo = [];
    fimColunas = [];
  };

  for (const p of ordenados) {
    if (grupo.length && p.ini >= fimGrupo) fecharGrupo();
    let col = fimColunas.findIndex((fim) => fim <= p.ini);
    if (col === -1) {
      col = fimColunas.length;
      fimColunas.push(p.fim);
    } else {
      fimColunas[col] = p.fim;
    }
    p.coluna = col;
    grupo.push(p);
    fimGrupo = Math.max(fimGrupo, p.fim);
  }
  if (grupo.length) fecharGrupo();
  return resultado;
}

export function useAgora() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return agora;
}

function tituloSemana(ini: Date, fim: Date) {
  const mesmoMes = ini.getMonth() === fim.getMonth();
  const mes = (d: Date) => d.toLocaleDateString("pt-BR", { month: "long" });
  return mesmoMes
    ? `${ini.getDate()} – ${fim.getDate()} de ${mes(fim)}`
    : `${ini.getDate()} de ${mes(ini)} – ${fim.getDate()} de ${mes(fim)}`;
}

export function WeekView({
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
  /** Clique no cabeçalho do dia: abre a visão de Dia. */
  onAbrirDia?: (d: Date) => void;
}) {
  const agora = useAgora();
  const inicio = inicioDaSemana(date);
  const dias = Array.from({ length: 7 }, (_, i) => adicionarDias(inicio, i));
  const hoje = toISODate(agora);
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();
  const colunas = "56px repeat(7, minmax(92px, 1fr))";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-base font-semibold first-letter:uppercase">
          {tituloSemana(dias[0], dias[6])}
        </p>
        <div className="flex rounded-md border bg-card">
          <button
            aria-label="Semana anterior"
            onClick={() => onDateChange(adicionarDias(date, -7))}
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
            aria-label="Próxima semana"
            onClick={() => onDateChange(adicionarDias(date, 7))}
            className="flex size-10 items-center justify-center hover:bg-muted"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {/* Rolagem lateral só no celular; no computador o cabeçalho fica preso no topo. */}
      <div className="overflow-x-auto rounded-md border bg-card md:overflow-visible">
        <div className="min-w-[700px]">
          <div
            className="sticky top-0 z-10 grid rounded-t-md border-b bg-card"
            style={{ gridTemplateColumns: colunas }}
          >
            <div />
            {dias.map((d) => {
              const iso = toISODate(d);
              const ehHoje = iso === hoje;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={!onAbrirDia}
                  onClick={() => onAbrirDia?.(d)}
                  className={cn(
                    "flex flex-col items-center gap-0.5 border-l border-border/60 py-2.5",
                    onAbrirDia && "hover:bg-muted/60"
                  )}
                >
                  <span
                    className={cn(
                      "text-[11px] font-medium uppercase tracking-wide",
                      ehHoje ? "text-[#C2410C]" : "text-muted-foreground"
                    )}
                  >
                    {d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}
                  </span>
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-full text-base font-semibold",
                      ehHoje && "bg-brand text-white"
                    )}
                  >
                    {d.getDate()}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative grid" style={{ gridTemplateColumns: colunas }}>
            <div>
              {HORAS.map((h) => (
                <div
                  key={h}
                  className="pr-2 pt-1 text-right font-mono text-[11px] text-muted-foreground"
                  style={{ height: ALTURA_HORA }}
                >
                  {String(h).padStart(2, "0")}:00
                </div>
              ))}
            </div>

            {dias.map((d) => {
              const iso = toISODate(d);
              const ehHoje = iso === hoje;
              const doDia = posicionar(eventos.filter((e) => e.dia === iso && eventoVisivel(e)));
              return (
                <div
                  key={iso}
                  className={cn("relative border-l border-border/60", ehHoje && "bg-[#FFF7F2]")}
                  style={{
                    height: HORAS.length * ALTURA_HORA,
                    backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${ALTURA_HORA}px)`,
                  }}
                >
                  {doDia.map(({ evento: e, ini, fim, coluna, colunas: n }) => {
                    const { cor, style } = estiloEventoAgenda(e);
                    const selo = seloEventoAgenda(e);
                    const largura = 100 / n;
                    const altura = ((fim - ini) / 60) * ALTURA_HORA - 3;
                    const passou = ehHoje ? fim <= agoraMin : iso < hoje;
                    const cancelada = e.status === "cancelada";
                    return (
                      <button
                        key={e.id}
                        onClick={() => onSelect(e.id)}
                        title={`${selo ? `${selo} · ` : ""}${e.titulo}${e.subtitulo ? ` · ${e.subtitulo}` : ""} · ${e.horaInicio}–${e.horaFim}`}
                        className={cn(
                          "absolute overflow-hidden rounded-md px-1.5 py-1 text-left text-[11px] leading-tight transition-[transform,box-shadow] hover:z-10 hover:-translate-y-px hover:shadow-md",
                          passou && !cancelada && "opacity-55"
                        )}
                        style={{
                          ...style,
                          top: ((ini - INICIO_MIN) / 60) * ALTURA_HORA + 1.5,
                          height: Math.max(20, altura),
                          left: `calc(${coluna * largura}% + 3px)`,
                          width: `calc(${largura}% - 6px)`,
                        }}
                      >
                        <span className="flex items-center gap-1">
                          {n === 1 && altura >= 40 && (
                            <span
                              className="flex size-[18px] shrink-0 items-center justify-center rounded-full text-[8px] font-bold"
                              style={{ background: cor.av, color: cor.fg }}
                            >
                              {iniciais(e.titulo)}
                            </span>
                          )}
                          <span className={cn("truncate font-semibold", cancelada && "line-through")}>
                            {e.titulo}
                          </span>
                        </span>
                        {altura >= 34 && (
                          <span className="mt-0.5 block truncate opacity-85">
                            {e.horaInicio}–{e.horaFim}
                          </span>
                        )}
                        {altura >= 52 && e.subtitulo && (
                          <span className="block truncate opacity-75">{e.subtitulo}</span>
                        )}
                        {selo && altura >= 76 && (
                          <span className="absolute bottom-1.5 left-1.5 rounded-[3px] bg-card/90 px-1 py-px text-[9px] font-semibold uppercase tracking-wide">
                            {selo}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {ehHoje && agoraMin >= INICIO_MIN && agoraMin < FIM_MIN && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-brand"
                      style={{ top: ((agoraMin - INICIO_MIN) / 60) * ALTURA_HORA }}
                    >
                      <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-brand" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
