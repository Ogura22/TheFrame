"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/mock-data";
import {
  adicionarDias,
  inicioDaSemana,
  inicioGradeMes,
  toISODate,
  type ModoVisaoAgenda,
} from "@/lib/agenda-types";
import type { SalaDb } from "@/lib/db-types";

export type VisaoAgenda = ModoVisaoAgenda | "lista";

export interface ReservaAgenda {
  id: string;
  sala_id: string;
  sala: string;
  dr: string;
  dia: string;
  hora_inicio: string;
  hora_fim: string;
  valor: number;
  valorItens: number;
  status: "confirmada" | "pendente" | "cancelada";
  pago: boolean;
  materiais: string[];
  /** Horário reservado pelo próprio anfitrião, sem custo. */
  uso_interno?: boolean;
}

// Uso interno: neutro e listrado, para não confundir com reservas de clientes.
const INTERNO = { bg: "#F4F4F5", fg: "#3F3F46", av: "#E4E4E7" };
const FUNDO_INTERNO = "repeating-linear-gradient(135deg, #F4F4F5 0 6px, #E9E9EC 6px 12px)";

function estiloReserva(
  r: ReservaAgenda,
  corDaSala: Map<string, (typeof CORES)[number]>
) {
  if (r.uso_interno) {
    return {
      cor: INTERNO,
      selo: "Interno",
      style: { background: FUNDO_INTERNO, color: INTERNO.fg, border: `1px solid #D4D4D8` },
      fundoSelo: "var(--card)",
    };
  }
  const cor = corDaSala.get(r.sala_id) ?? CORES[0];
  const pend = aguardando(r);
  return {
    cor,
    selo: pend ? "Aguardando" : "Pago",
    style: {
      background: pend ? "var(--card)" : cor.bg,
      color: cor.fg,
      border: pend ? `1.5px dashed ${cor.fg}` : "1px solid transparent",
    },
    fundoSelo: pend ? cor.bg : "var(--card)",
  };
}

// Uma cor por sala (fundo claro + texto escuro, contraste AA).
const CORES = [
  { bg: "#E8EEFC", fg: "#1E3A8A", av: "#C7D5F8" },
  { bg: "#FDEBDD", fg: "#9A3412", av: "#F8CFAF" },
  { bg: "#E2F3EE", fg: "#115E59", av: "#BFE3D8" },
  { bg: "#F3E8FD", fg: "#6B21A8", av: "#E0C8F8" },
  { bg: "#FDF6D8", fg: "#854D0E", av: "#F5E3A3" },
  { bg: "#FCE7EF", fg: "#9D174D", av: "#F7C6D8" },
];

const HORA_INI = 7;
const HORA_FIM = 24;
const ALTURA_HORA = 56;
const HORAS_DIA = HORA_FIM - HORA_INI;

function emHoras(hora: string) {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  return h + m / 60;
}

function iniciais(nome: string) {
  const p = nome.replace(/^(dr|dra)\.?\s+/i, "").trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase();
}

function hhmm(h: number) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function ativa(r: ReservaAgenda) {
  return r.status !== "cancelada";
}

function aguardando(r: ReservaAgenda) {
  return !r.pago;
}

/** Horas ocupadas no dia, só dentro do expediente da grade. */
function horasOcupadas(reservas: ReservaAgenda[]) {
  return reservas.reduce((s, r) => {
    const ini = Math.max(HORA_INI, emHoras(r.hora_inicio));
    const fim = Math.min(HORA_FIM, emHoras(r.hora_fim) || HORA_FIM);
    return s + Math.max(0, fim - ini);
  }, 0);
}

function useAgora() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return agora;
}

const VISOES: { valor: VisaoAgenda; label: string }[] = [
  { valor: "dia", label: "Dia" },
  { valor: "semana", label: "Semana" },
  { valor: "mes", label: "Mês" },
  { valor: "lista", label: "Lista" },
];

export function AgendaAnfitriao({
  data,
  onDataChange,
  visao,
  onVisaoChange,
  reservas,
  salas,
  onSelect,
  onReservar,
  outrasVisoes,
}: {
  data: Date;
  onDataChange: (d: Date) => void;
  visao: VisaoAgenda;
  onVisaoChange: (v: VisaoAgenda) => void;
  reservas: ReservaAgenda[];
  salas: SalaDb[];
  onSelect: (id: string) => void;
  /** Abre a reserva de uso interno (sem custo) do anfitrião. */
  onReservar?: () => void;
  /** Conteúdo das visões Semana, Mês e Lista. */
  outrasVisoes: React.ReactNode;
}) {
  const agora = useAgora();
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const [salaMobile, setSalaMobile] = useState<string | null>(null);

  const corDaSala = useMemo(() => {
    const m = new Map<string, (typeof CORES)[number]>();
    salas.forEach((s, i) => m.set(s.id, CORES[i % CORES.length]));
    return m;
  }, [salas]);

  const diaISO = toISODate(data);
  const ehHoje = diaISO === toISODate(agora);
  const agoraH = agora.getHours() + agora.getMinutes() / 60;

  const ativas = useMemo(() => reservas.filter(ativa), [reservas]);
  const doDia = useMemo(
    () =>
      ativas
        .filter((r) => r.dia === diaISO)
        .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio)),
    [ativas, diaISO]
  );
  // Sala desativada só aparece no dia se ainda tiver reserva nele.
  const salasDoDia = salas.filter(
    (s) => s.ativa !== false || doDia.some((r) => r.sala_id === s.id)
  );
  const salasVisiveis = salasDoDia.filter((s) => !ocultas.has(s.id));
  const doDiaVisiveis = doDia.filter((r) => !ocultas.has(r.sala_id));

  // Indicadores do dia
  const capacidade = Math.max(1, salasVisiveis.length * HORAS_DIA);
  const ocupacao = Math.round((horasOcupadas(doDiaVisiveis) / capacidade) * 100);
  const semanaPassada = toISODate(adicionarDias(data, -7));
  const ocupacaoAnterior = Math.round(
    (horasOcupadas(
      ativas.filter((r) => r.dia === semanaPassada && !ocultas.has(r.sala_id))
    ) /
      capacidade) *
      100
  );
  const variacao = ocupacao - ocupacaoAnterior;
  const internas = doDiaVisiveis.filter((r) => r.uso_interno).length;
  const pagas = doDiaVisiveis.filter((r) => !aguardando(r) && !r.uso_interno).length;
  const receita = doDiaVisiveis.reduce((s, r) => s + r.valor + r.valorItens, 0);
  const proxima = ehHoje
    ? doDiaVisiveis.find((r) => emHoras(r.hora_inicio) > agoraH)
    : doDiaVisiveis[0];
  const minutosParaProxima = proxima
    ? Math.round((emHoras(proxima.hora_inicio) - agoraH) * 60)
    : 0;

  function mudarDia(delta: number) {
    onDataChange(adicionarDias(data, delta));
  }

  const tituloData = data.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-5">
      {/* Título e controles */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C2410C]">
            Agenda
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight first-letter:uppercase sm:text-[28px]">
            {visao === "dia"
              ? tituloData
              : visao === "lista"
                ? "Todas as reservas"
                : visao === "semana"
                  ? "Semana"
                  : "Mês"}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onReservar && (
            <button
              onClick={onReservar}
              className="flex h-10 items-center gap-1.5 rounded-md bg-foreground px-3.5 text-sm font-medium text-background hover:bg-foreground/90"
            >
              <Plus className="size-4" />
              Reservar horário
            </button>
          )}
          {/* Semana e Mês têm a própria navegação. */}
          <div className={cn("flex rounded-md border bg-card", visao !== "dia" && "hidden")}>
            <button
              aria-label="Anterior"
              onClick={() => mudarDia(-1)}
              className="flex size-10 items-center justify-center hover:bg-muted"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              onClick={() => onDataChange(new Date())}
              className="h-10 border-x px-3.5 text-sm font-medium hover:bg-muted"
            >
              Hoje
            </button>
            <button
              aria-label="Próximo"
              onClick={() => mudarDia(1)}
              className="flex size-10 items-center justify-center hover:bg-muted"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div role="tablist" aria-label="Visão da agenda" className="flex rounded-md bg-muted p-[3px]">
            {VISOES.map((v) => (
              <button
                key={v.valor}
                role="tab"
                aria-selected={visao === v.valor}
                onClick={() => onVisaoChange(v.valor)}
                className={cn(
                  "h-[34px] rounded-[4px] px-3 text-[13px] font-medium transition-colors",
                  visao === v.valor
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visao !== "dia" ? (
        outrasVisoes
      ) : (
        <>
          {/* Indicadores: grade no computador, carrossel no celular */}
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-4">
            <Indicador titulo="Ocupação do dia">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight sm:text-[28px]">{ocupacao}%</span>
                {variacao !== 0 && (
                  <span className={cn("text-xs font-medium", variacao > 0 ? "text-emerald-700" : "text-muted-foreground")}>
                    {variacao > 0 ? "+" : ""}
                    {variacao} pts vs. semana passada
                  </span>
                )}
              </div>
              <div className="mt-2.5 h-1.5 rounded-full bg-muted">
                <div className="h-1.5 rounded-full bg-brand" style={{ width: `${Math.min(100, ocupacao)}%` }} />
              </div>
            </Indicador>
            <Indicador titulo="Reservas no dia">
              <p className="text-2xl font-semibold tracking-tight sm:text-[28px]">{doDiaVisiveis.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {pagas} {pagas === 1 ? "paga" : "pagas"} · {doDiaVisiveis.length - pagas - internas}{" "}
                aguardando pagamento
                {internas > 0 && ` · ${internas} uso interno`}
              </p>
            </Indicador>
            <Indicador titulo="Receita prevista do dia">
              <p className="text-2xl font-semibold tracking-tight sm:text-[28px]">{formatCurrency(receita)}</p>
              <p className="mt-1 text-xs text-muted-foreground">Sala e itens, sem comissão</p>
            </Indicador>
            <button
              type="button"
              disabled={!proxima}
              onClick={() => proxima && onSelect(proxima.id)}
              className="w-[220px] shrink-0 snap-start rounded-md bg-foreground p-4 text-left text-background sm:w-auto"
            >
              <p className="text-xs text-background/70">
                {proxima
                  ? ehHoje
                    ? `Próxima reserva · em ${minutosParaProxima < 60 ? `${minutosParaProxima} min` : `${Math.floor(minutosParaProxima / 60)}h${String(minutosParaProxima % 60).padStart(2, "0")}`}`
                    : "Primeira reserva do dia"
                  : ehHoje
                    ? "Próxima reserva"
                    : "Primeira reserva do dia"}
              </p>
              {proxima ? (
                <>
                  <p className="mt-1.5 truncate text-lg font-semibold">{proxima.dr}</p>
                  <p className="mt-1 truncate text-xs text-background/80">
                    {proxima.hora_inicio.slice(0, 5)}–{proxima.hora_fim.slice(0, 5)} · {proxima.sala}
                    {proxima.materiais.length > 0 && " · com itens"}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-sm text-background/80">Nenhuma reserva pela frente.</p>
              )}
            </button>
          </div>

          {/* Computador: lateral + grade por sala */}
          <div className="hidden gap-5 md:flex md:items-start">
            {/* Fixa ao rolar: a página rola, o calendário e as salas ficam no lugar. */}
            <aside className="sticky top-6 hidden w-[250px] shrink-0 space-y-3.5 self-start lg:block">
              <MiniMes data={data} onDataChange={onDataChange} reservas={ativas} />
              <div className="rounded-md border bg-card p-4">
                <p className="mb-2 text-sm font-semibold">Salas</p>
                {salasDoDia.map((s) => {
                  const cor = corDaSala.get(s.id)!;
                  const daSala = doDia.filter((r) => r.sala_id === s.id);
                  const pct = Math.round((horasOcupadas(daSala) / HORAS_DIA) * 100);
                  return (
                    <label key={s.id} className="flex cursor-pointer items-center gap-2.5 py-1.5 text-[13px]">
                      <input
                        type="checkbox"
                        checked={!ocultas.has(s.id)}
                        onChange={() =>
                          setOcultas((o) => {
                            const n = new Set(o);
                            if (n.has(s.id)) n.delete(s.id);
                            else n.add(s.id);
                            return n;
                          })
                        }
                        className="size-4 accent-foreground"
                      />
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: cor.fg }} />
                      <span className="min-w-0 flex-1 truncate">{s.nome}</span>
                      <span className="text-xs text-muted-foreground">{pct}%</span>
                    </label>
                  );
                })}
              </div>
              <Legenda />
            </aside>

            <GradeDia
              salas={salasVisiveis}
              reservas={doDiaVisiveis}
              corDaSala={corDaSala}
              agoraH={ehHoje ? agoraH : null}
              onSelect={onSelect}
            />
          </div>

          {/* Celular: semana + filtro + lista */}
          <div className="space-y-4 md:hidden">
            <FaixaSemana data={data} onDataChange={onDataChange} reservas={ativas} />
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
              {[{ id: null as string | null, nome: "Todas" }, ...salasDoDia.map((s) => ({ id: s.id as string | null, nome: s.nome }))].map(
                (f) => {
                  const ativo = salaMobile === f.id;
                  const cor = f.id ? corDaSala.get(f.id) : null;
                  return (
                    <button
                      key={f.id ?? "todas"}
                      onClick={() => setSalaMobile(f.id)}
                      className={cn(
                        "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium",
                        ativo ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground"
                      )}
                    >
                      {cor && <span className="size-2 rounded-full" style={{ background: cor.fg }} />}
                      {f.nome}
                    </button>
                  );
                }
              )}
            </div>
            <ListaDia
              reservas={salaMobile ? doDia.filter((r) => r.sala_id === salaMobile) : doDia}
              mostrarSala={!salaMobile}
              mostrarLivres={!!salaMobile}
              corDaSala={corDaSala}
              agoraH={ehHoje ? agoraH : null}
              onSelect={onSelect}
            />
          </div>
        </>
      )}
    </div>
  );
}

function Indicador({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="w-[180px] shrink-0 snap-start rounded-md border bg-card p-4 sm:w-auto">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

function Legenda() {
  return (
    <div className="space-y-2 px-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-2">
        <span className="size-3.5 rounded-[3px] bg-[#E8EEFC]" />
        Paga
      </span>
      <span className="flex items-center gap-2">
        <span className="size-3.5 rounded-[3px] border-[1.5px] border-dashed border-[#9A3412]" />
        Aguardando pagamento
      </span>
      <span className="flex items-center gap-2">
        <span className="size-3.5 rounded-[3px] border border-zinc-300" style={{ background: FUNDO_INTERNO }} />
        Uso interno (sem custo)
      </span>
    </div>
  );
}

function MiniMes({
  data,
  onDataChange,
  reservas,
}: {
  data: Date;
  onDataChange: (d: Date) => void;
  reservas: ReservaAgenda[];
}) {
  const [mesBase, setMesBase] = useState(() => new Date(data.getFullYear(), data.getMonth(), 1));
  // Acompanha o dia escolhido quando ele muda de mês.
  const mesDaData = `${data.getFullYear()}-${data.getMonth()}`;
  const [ultimoMes, setUltimoMes] = useState(mesDaData);
  if (ultimoMes !== mesDaData) {
    setUltimoMes(mesDaData);
    setMesBase(new Date(data.getFullYear(), data.getMonth(), 1));
  }

  const diasComReserva = useMemo(() => new Set(reservas.map((r) => r.dia)), [reservas]);
  const inicio = inicioGradeMes(mesBase);
  const dias = Array.from({ length: 42 }, (_, i) => adicionarDias(inicio, i));
  const selecionado = toISODate(data);
  const hoje = toISODate(new Date());

  return (
    <div className="rounded-md border bg-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold first-letter:uppercase">
          {mesBase.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
        </span>
        <div className="flex">
          <button
            aria-label="Mês anterior"
            onClick={() => setMesBase(new Date(mesBase.getFullYear(), mesBase.getMonth() - 1, 1))}
            className="flex size-7 items-center justify-center rounded hover:bg-muted"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            aria-label="Próximo mês"
            onClick={() => setMesBase(new Date(mesBase.getFullYear(), mesBase.getMonth() + 1, 1))}
            className="flex size-7 items-center justify-center rounded hover:bg-muted"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-7 text-center text-[11px] text-muted-foreground">
        {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-0.5">
        {dias.map((d) => {
          const iso = toISODate(d);
          const foraDoMes = d.getMonth() !== mesBase.getMonth();
          const sel = iso === selecionado;
          return (
            <button
              key={iso}
              onClick={() => onDataChange(d)}
              className={cn(
                "flex h-8 flex-col items-center justify-center gap-0.5 rounded text-xs",
                sel ? "bg-foreground font-semibold text-background" : "hover:bg-muted",
                !sel && iso === hoje && "font-semibold text-[#C2410C]",
                foraDoMes && !sel && "text-muted-foreground/50"
              )}
            >
              {d.getDate()}
              <span className={cn("size-1 rounded-full", diasComReserva.has(iso) ? "bg-brand" : "bg-transparent")} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function GradeDia({
  salas,
  reservas,
  corDaSala,
  agoraH,
  onSelect,
}: {
  salas: SalaDb[];
  reservas: ReservaAgenda[];
  corDaSala: Map<string, (typeof CORES)[number]>;
  agoraH: number | null;
  onSelect: (id: string) => void;
}) {
  if (salas.length === 0) {
    return (
      <div className="flex-1 rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
        Nenhuma sala selecionada.
      </div>
    );
  }

  // Sem rolagem própria: a página rola o dia inteiro. (Um overflow aqui
  // impediria o cabeçalho das salas de ficar preso no topo.)
  const colunas = `56px repeat(${salas.length}, minmax(0, 1fr))`;
  const horas = Array.from({ length: HORAS_DIA }, (_, i) => HORA_INI + i);

  return (
    <section className="min-w-0 flex-1 rounded-md border bg-card">
      <div>
        <div>
          <div
            className="sticky top-0 z-10 grid rounded-t-md border-b bg-card"
            style={{ gridTemplateColumns: colunas }}
          >
            <div />
            {salas.map((s) => {
              const cor = corDaSala.get(s.id)!;
              return (
                <div key={s.id} className="flex items-center gap-2.5 border-l border-border/60 px-3 py-2.5">
                  {s.fotos?.[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.fotos[0]} alt="" className="size-9 shrink-0 rounded-md object-cover" />
                  ) : (
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-md"
                      style={{ background: `linear-gradient(135deg, ${cor.av}, ${cor.bg})`, color: cor.fg }}
                    >
                      <ImageOff className="size-3.5 opacity-60" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{s.nome}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {s.ativa === false && "Desativada · "}
                      {s.capacidade} {s.capacidade === 1 ? "pessoa" : "pessoas"} · {formatCurrency(s.valor_hora)}/h
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <div className="relative grid" style={{ gridTemplateColumns: colunas }}>
              <div>
                {horas.map((h) => (
                  <div
                    key={h}
                    className="pr-2 pt-1 text-right font-mono text-[11px] text-muted-foreground"
                    style={{ height: ALTURA_HORA }}
                  >
                    {hhmm(h)}
                  </div>
                ))}
              </div>
              {salas.map((s) => {
                return (
                  <div
                    key={s.id}
                    className="relative border-l border-border/60"
                    style={{
                      height: HORAS_DIA * ALTURA_HORA,
                      backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${ALTURA_HORA}px)`,
                    }}
                  >
                    {reservas
                      .filter((r) => r.sala_id === s.id)
                      .map((r) => {
                        const ini = emHoras(r.hora_inicio);
                        const fim = emHoras(r.hora_fim) || HORA_FIM;
                        const top = (Math.max(HORA_INI, ini) - HORA_INI) * ALTURA_HORA + 2;
                        const altura = (Math.min(HORA_FIM, fim) - Math.max(HORA_INI, ini)) * ALTURA_HORA - 4;
                        const est = estiloReserva(r, corDaSala);
                        const passou = agoraH !== null && fim <= agoraH;
                        return (
                          <button
                            key={r.id}
                            onClick={() => onSelect(r.id)}
                            className={cn(
                              "absolute inset-x-1.5 overflow-hidden rounded-md px-2.5 py-1.5 text-left text-xs transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md",
                              passou && "opacity-55"
                            )}
                            style={{ top, height: Math.max(24, altura), ...est.style }}
                          >
                            <span className="flex items-center gap-1.5">
                              <Avatar nome={r.dr} cor={est.cor} />
                              <span className="truncate text-[13px] font-semibold">{r.dr}</span>
                            </span>
                            {altura >= 44 && (
                              <span className="mt-1 block truncate opacity-85">
                                {r.hora_inicio.slice(0, 5)}–{r.hora_fim.slice(0, 5)}
                                {r.materiais.length > 0 && ` · ${r.materiais.length} ${r.materiais.length === 1 ? "item" : "itens"}`}
                              </span>
                            )}
                            {altura >= 96 && (
                              <span
                                className="absolute bottom-2 left-2.5 rounded-[3px] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                                style={{ background: est.fundoSelo }}
                              >
                                {est.selo}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                );
              })}

              {agoraH !== null && agoraH >= HORA_INI && agoraH < HORA_FIM && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute right-0 h-0.5 bg-brand"
                  style={{ left: 52, top: (agoraH - HORA_INI) * ALTURA_HORA }}
                >
                  <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-brand" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Avatar({ nome, cor }: { nome: string; cor: (typeof CORES)[number] }) {
  return (
    <span
      className="flex size-[22px] shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
      style={{ background: cor.av, color: cor.fg }}
    >
      {iniciais(nome)}
    </span>
  );
}

function FaixaSemana({
  data,
  onDataChange,
  reservas,
}: {
  data: Date;
  onDataChange: (d: Date) => void;
  reservas: ReservaAgenda[];
}) {
  const inicio = inicioDaSemana(data);
  const dias = Array.from({ length: 7 }, (_, i) => adicionarDias(inicio, i));
  const comReserva = new Set(reservas.map((r) => r.dia));
  const sel = toISODate(data);
  const hoje = toISODate(new Date());
  return (
    <div className="grid grid-cols-7 gap-1">
      {dias.map((d) => {
        const iso = toISODate(d);
        const ativo = iso === sel;
        return (
          <button
            key={iso}
            onClick={() => onDataChange(d)}
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-0.5 rounded-lg",
              ativo ? "bg-foreground text-background" : iso === hoje ? "text-[#C2410C]" : ""
            )}
          >
            <span className="text-[11px] opacity-70">
              {d.toLocaleDateString("pt-BR", { weekday: "narrow" }).toUpperCase()}
            </span>
            <span className="text-base font-semibold">{d.getDate()}</span>
            <span className={cn("size-1 rounded-full", comReserva.has(iso) ? "bg-brand" : "bg-transparent")} />
          </button>
        );
      })}
    </div>
  );
}

type ItemLista =
  | { tipo: "reserva"; r: ReservaAgenda; hora: string }
  | { tipo: "livre"; de: number; ate: number }
  | { tipo: "agora" };

function ListaDia({
  reservas,
  mostrarSala,
  mostrarLivres,
  corDaSala,
  agoraH,
  onSelect,
}: {
  reservas: ReservaAgenda[];
  mostrarSala: boolean;
  mostrarLivres: boolean;
  corDaSala: Map<string, (typeof CORES)[number]>;
  agoraH: number | null;
  onSelect: (id: string) => void;
}) {
  const itens: ItemLista[] = [];
  let cursor = HORA_INI;
  let agoraPosto = agoraH === null;
  let ultimaHora: string | null = null;
  for (const r of reservas) {
    const ini = emHoras(r.hora_inicio);
    if (!agoraPosto && agoraH! < ini) {
      itens.push({ tipo: "agora" });
      agoraPosto = true;
      ultimaHora = null;
    }
    if (mostrarLivres && ini > cursor) {
      itens.push({ tipo: "livre", de: cursor, ate: ini });
      ultimaHora = null;
    }
    const hora = r.hora_inicio.slice(0, 5);
    // Mesmo horário em salas diferentes: o horário aparece uma vez só.
    itens.push({ tipo: "reserva", r, hora: hora === ultimaHora ? "" : hora });
    ultimaHora = hora;
    cursor = Math.max(cursor, emHoras(r.hora_fim) || HORA_FIM);
  }
  if (!agoraPosto && agoraH! < HORA_FIM) itens.push({ tipo: "agora" });
  if (mostrarLivres && cursor < HORA_FIM) itens.push({ tipo: "livre", de: cursor, ate: HORA_FIM });

  if (reservas.length === 0 && !mostrarLivres) {
    return (
      <p className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">
        Nenhuma reserva neste dia.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {itens.map((it, i) => (
        <div key={i} className="flex items-stretch gap-2.5">
          <div className="w-11 shrink-0 pt-2.5 text-right font-mono text-[11px] text-muted-foreground">
            {it.tipo === "reserva" ? it.hora : it.tipo === "livre" ? hhmm(it.de) : ""}
          </div>
          {it.tipo === "agora" && (
            <div className="flex flex-1 items-center gap-1.5 py-1.5">
              <span className="size-2 rounded-full bg-brand" />
              <span className="h-0.5 flex-1 bg-brand" />
              <span className="text-[11px] font-semibold text-[#C2410C]">agora</span>
            </div>
          )}
          {it.tipo === "livre" && (
            <div className="flex-1 rounded-md border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
              Livre · {hhmm(it.de)}–{hhmm(it.ate)}
            </div>
          )}
          {it.tipo === "reserva" && (() => {
            const r = it.r;
            const est = estiloReserva(r, corDaSala);
            const ini = emHoras(r.hora_inicio);
            const fim = emHoras(r.hora_fim) || HORA_FIM;
            const emAndamento = agoraH !== null && ini <= agoraH && agoraH < fim;
            const passou = agoraH !== null && fim <= agoraH;
            return (
              <button
                onClick={() => onSelect(r.id)}
                className={cn("min-w-0 flex-1 rounded-md px-3 py-2.5 text-left", passou && "opacity-50")}
                style={est.style}
              >
                <span className="flex items-center gap-2">
                  <Avatar nome={r.dr} cor={est.cor} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.dr}</span>
                  <span
                    className="shrink-0 rounded-[3px] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                    style={{ background: est.fundoSelo }}
                  >
                    {emAndamento ? "Agora" : est.selo}
                  </span>
                </span>
                <span className="mt-1 block truncate text-xs opacity-85">
                  {mostrarSala && `${r.sala} · `}
                  {r.hora_inicio.slice(0, 5)}–{r.hora_fim.slice(0, 5)}
                  {r.materiais.length > 0 && ` · ${r.materiais.length} ${r.materiais.length === 1 ? "item" : "itens"}`}
                </span>
              </button>
            );
          })()}
        </div>
      ))}
    </div>
  );
}
