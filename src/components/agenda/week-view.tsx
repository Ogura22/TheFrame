"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { gerarSlots } from "@/lib/mock-data";
import {
  adicionarDias,
  estiloEventoAgenda,
  eventoVisivel,
  inicioDaSemana,
  toISODate,
  type EventoAgenda,
} from "@/lib/agenda-types";

// Mesmo horário de funcionamento da visão de Dia (07h–24h).
const HORAS_GRADE = gerarSlots("07:00", "24:00", 30);
const ROW_HEIGHT = 28;
const INICIO_MIN = 7 * 60;
const FIM_MIN = 24 * 60;

function minutos(hora: string) {
  const [h, m] = hora.split(":").map(Number);
  // "00:00" como fim significa meia-noite do mesmo dia.
  return h === 0 && m === 0 ? 24 * 60 : h * 60 + m;
}

interface EventoPosicionado {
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
function posicionar(eventos: EventoAgenda[]): EventoPosicionado[] {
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

export function WeekView({
  date,
  onDateChange,
  eventos,
  onSelect,
}: {
  date: Date;
  onDateChange: (d: Date) => void;
  eventos: EventoAgenda[];
  onSelect: (id: string) => void;
}) {
  const inicio = inicioDaSemana(date);
  const dias = Array.from({ length: 7 }, (_, i) => adicionarDias(inicio, i));
  const hoje = toISODate(new Date());

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => onDateChange(adicionarDias(date, -7))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => onDateChange(adicionarDias(date, 7))}
          >
            <ChevronRight className="size-4" />
          </Button>
          <span className="ml-2 text-sm font-medium first-letter:uppercase">
            {dias[0].toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} –{" "}
            {dias[6].toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onDateChange(new Date())}>
          Hoje
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <div
          className="grid min-w-max"
          style={{
            gridTemplateColumns: `56px repeat(7, minmax(120px, 1fr))`,
            gridTemplateRows: `auto repeat(${HORAS_GRADE.length}, ${ROW_HEIGHT}px)`,
          }}
        >
          <div className="sticky top-0 z-10 border-r border-b bg-muted/40" />
          {dias.map((d) => {
            const iso = toISODate(d);
            return (
              <div
                key={iso}
                className={cn(
                  "sticky top-0 z-10 border-r border-b bg-muted/40 px-2 py-1.5 text-center text-xs font-medium last:border-r-0",
                  iso === hoje && "bg-primary/10 text-primary"
                )}
              >
                <div className="capitalize">
                  {d.toLocaleDateString("pt-BR", { weekday: "short" })}
                </div>
                <div className="text-sm">{d.getDate()}</div>
              </div>
            );
          })}

          {HORAS_GRADE.map((hora, rowIdx) => (
            <div
              key={`t-${hora}`}
              className="flex items-start justify-end border-r border-b px-1.5 pt-0.5 text-[10px] text-muted-foreground"
              style={{ gridRow: rowIdx + 2, gridColumn: 1 }}
            >
              {hora.endsWith(":00") ? hora : ""}
            </div>
          ))}

          {dias.map((d, colIdx) =>
            HORAS_GRADE.map((hora, rowIdx) => (
              <div
                key={`${colIdx}-${hora}`}
                className="border-r border-b last:border-r-0"
                style={{ gridRow: rowIdx + 2, gridColumn: colIdx + 2 }}
              />
            ))
          )}

          {dias.map((d, colIdx) => {
            const iso = toISODate(d);
            const doDia = posicionar(
              eventos.filter((e) => e.dia === iso && eventoVisivel(e))
            );
            if (!doDia.length) return null;
            return (
              <div
                key={`ev-${iso}`}
                className="pointer-events-none relative"
                style={{
                  gridRow: `2 / span ${HORAS_GRADE.length}`,
                  gridColumn: colIdx + 2,
                }}
              >
                {doDia.map(({ evento: e, ini, fim, coluna, colunas }) => {
                  const largura = 100 / colunas;
                  return (
                    <button
                      key={e.id}
                      onClick={() => onSelect(e.id)}
                      title={`${e.status === "cancelada" ? "Cancelada · " : ""}${e.titulo}${e.subtitulo ? ` · ${e.subtitulo}` : ""} · ${e.horaInicio}–${e.horaFim}`}
                      className={cn(
                        "pointer-events-auto absolute overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[10px] leading-tight shadow-sm transition-opacity hover:z-10 hover:opacity-90",
                        estiloEventoAgenda(e)
                      )}
                      style={{
                        top: ((ini - INICIO_MIN) / 30) * ROW_HEIGHT + 2,
                        height: Math.max(20, ((fim - ini) / 30) * ROW_HEIGHT - 4),
                        left: `calc(${coluna * largura}% + 2px)`,
                        width: `calc(${largura}% - 4px)`,
                      }}
                    >
                      {e.status === "cancelada" && (
                        <p className="truncate text-[9px] font-semibold uppercase tracking-wide">
                          Cancelada
                        </p>
                      )}
                      <p
                        className={cn(
                          "truncate font-medium",
                          e.status === "cancelada" && "line-through"
                        )}
                      >
                        {e.titulo}
                      </p>
                      {e.subtitulo && (
                        <p className="truncate text-muted-foreground">{e.subtitulo}</p>
                      )}
                      <p className="truncate opacity-70">
                        {e.horaInicio}–{e.horaFim}
                      </p>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
