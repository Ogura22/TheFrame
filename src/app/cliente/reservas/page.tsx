"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarIcon, Clock, FileText } from "lucide-react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { FieldBox } from "@/components/field-box";
import { TimeRangeSelect } from "@/components/time-range-select";
import { ContratoAceiteDialog } from "@/components/contrato-aceite-dialog";
import { anexoDoReagendamento } from "@/lib/contrato";
import { List } from "lucide-react";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { WeekView } from "@/components/agenda/week-view";
import { MonthView } from "@/components/agenda/month-view";
import { DayView } from "@/components/agenda/day-view";
import { mapaCoresSalas, type CorSala } from "@/lib/cores-salas";
import { ViewSwitcher } from "@/components/agenda/view-switcher";
import { toISODate, type EventoAgenda, type ModoVisaoAgenda } from "@/lib/agenda-types";
import {
  HORARIOS_RESERVA,
  PASSO_RESERVA_MIN,
  blocosOcupados,
  formatCurrency,
  formatDuracao,
} from "@/lib/mock-data";
import type { MetodoPagamento, PlanoDb, ReservaDb, StatusReservaDb } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/client";
import { useEspaco } from "@/lib/espaco-context";
import { getPlanoAtivo } from "@/lib/plano-ativo";
import { calcularReserva, centavos } from "@/lib/precos";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const HORARIOS = HORARIOS_RESERVA;

type ItemReservaView = { nome: string; quantidade: number; preco_unitario: number };
type ReservaView = ReservaDb & { sala_nome: string; sala_valor_hora: number; itens: ItemReservaView[] };

interface PreviaCancelamento {
  valorPago: number;
  valorEstorno: number;
  dentroDoPrazo: boolean;
  horasLimite: number;
  percentualRetido: number;
}

/**
 * Cancelada pelo app, pelo cliente (estorno pela política) ou pelo anfitrião
 * (estorno integral). As canceladas automaticamente (falta de pagamento,
 * reagendamento) não têm cancelada_em.
 */
function canceladaPeloApp(r: ReservaDb) {
  return r.status === "cancelada" && !!r.cancelada_em;
}

function canceladaPeloAnfitriao(r: ReservaDb) {
  return canceladaPeloApp(r) && r.cancelada_por === "anfitriao";
}

/** Situação do estorno de uma reserva cancelada pelo app. */
function textoCancelamento(r: ReservaDb) {
  const estorno = r.valor_estorno ?? 0;
  const realizado = r.estorno_realizado_em
    ? ` realizado em ${new Date(r.estorno_realizado_em).toLocaleDateString("pt-BR")}`
    : null;
  if (canceladaPeloAnfitriao(r)) {
    if (estorno === 0) return "Reserva cancelada pelo anfitrião.";
    return realizado
      ? `Reserva cancelada pelo anfitrião. Estorno de ${formatCurrency(estorno)}${realizado}.`
      : `Reserva cancelada pelo anfitrião. Entre em contato com o anfitrião para receber o estorno de ${formatCurrency(estorno)}.`;
  }
  if (estorno === 0) return "Cancelada fora do prazo, sem estorno pela política do espaço.";
  return realizado
    ? `Estorno de ${formatCurrency(estorno)}${realizado} pelo espaço.`
    : `Estorno de ${formatCurrency(estorno)} pendente: entre em contato com o espaço.`;
}

/** Reserva criada no checkout que ainda espera o pagamento no Asaas. */
function aguardandoPagamento(r: ReservaDb) {
  return r.status === "pendente" && !r.pago && !!r.pagamento_url;
}

function horasEntre(a: string, b: string) {
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  return (h2 * 60 + m2 - (h1 * 60 + m1)) / 60;
}

function StatusBadge({
  status,
  aguardandoPgto,
  peloAnfitriao,
}: {
  status: StatusReservaDb;
  aguardandoPgto?: boolean;
  peloAnfitriao?: boolean;
}) {
  if (aguardandoPgto) return <Badge variant="secondary">Aguardando pagamento</Badge>;
  if (status === "cancelada" && peloAnfitriao) {
    return <Badge variant="destructive">Cancelada pelo anfitrião</Badge>;
  }
  const map: Record<StatusReservaDb, { label: string; variant: "default" | "secondary" | "destructive" }> = {
    confirmada: { label: "Confirmada", variant: "default" },
    pendente: { label: "Aguardando aprovação", variant: "secondary" },
    cancelada: { label: "Cancelada", variant: "destructive" },
  };
  const s = map[status];
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export default function MinhasReservasPage() {
  const { espacoId } = useEspaco();
  const [lista, setLista] = useState<ReservaView[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [reagendando, setReagendando] = useState<ReservaView | null>(null);
  const [novaData, setNovaData] = useState<Date | undefined>(undefined);
  const [novoRange, setNovoRange] = useState<[string, string] | null>(null);
  const [bloqueados, setBloqueados] = useState<string[]>([]);
  const [termosReagendamentoOpen, setTermosReagendamentoOpen] = useState(false);
  const [planoAtivo, setPlanoAtivo] = useState<PlanoDb | null>(null);
  const [metodoDiferenca, setMetodoDiferenca] = useState<MetodoPagamento>("pix");
  const [temCpf, setTemCpf] = useState(true);
  const [cpf, setCpf] = useState("");
  const [erroReagendamento, setErroReagendamento] = useState<string | null>(null);
  const [enviandoReagendamento, setEnviandoReagendamento] = useState(false);
  const [cancelando, setCancelando] = useState<ReservaView | null>(null);
  const [previaCancelamento, setPreviaCancelamento] = useState<PreviaCancelamento | null>(null);
  const [erroCancelamento, setErroCancelamento] = useState<string | null>(null);
  const [enviandoCancelamento, setEnviandoCancelamento] = useState(false);
  // Primeiro sugere reagendar; só depois mostra a política e o estorno.
  const [etapaCancelamento, setEtapaCancelamento] = useState<"sugestao" | "confirmar">("sugestao");
  const [politicaGeral, setPoliticaGeral] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<ReservaView | null>(null);
  const [coresSalas, setCoresSalas] = useState<Map<string, CorSala>>(new Map());
  const [visao, setVisao] = useState<"lista" | ModoVisaoAgenda>("dia");
  const [diaSelecionado, setDiaSelecionado] = useState(new Date());

  useEffect(() => {
    carregarReservas();

    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      getPlanoAtivo(espacoId, data.user.id).then(setPlanoAtivo);
      supabase
        .from("perfis")
        .select("cpf")
        .eq("id", data.user.id)
        .maybeSingle()
        .then(({ data: perfil }) => setTemCpf(!!perfil?.cpf));
    });
    supabase
      .from("politicas_cancelamento")
      .select("horas_antecedencia_gratuita")
      .eq("espaco_id", espacoId)
      .maybeSingle()
      .then(({ data }) => setPoliticaGeral(data?.horas_antecedencia_gratuita ?? null));
    // Mesma ordem da tela de Salas do anfitrião, para as cores baterem.
    supabase
      .from("salas")
      .select("id")
      .eq("espaco_id", espacoId)
      .order("created_at")
      .then(({ data }) => setCoresSalas(mapaCoresSalas(data ?? [])));
  }, [espacoId]);

  async function carregarReservas(verificarPagamentos = true) {
    setCarregando(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setCarregando(false);
      return;
    }

    const { data } = await supabase
      .from("reservas")
      .select("*, salas(nome, valor_hora), reserva_itens(quantidade, preco_unitario, itens(nome))")
      .eq("cliente_id", user.id)
      .order("dia", { ascending: false });

    const linhas = (data ?? []) as unknown as (ReservaDb & {
      salas: { nome: string; valor_hora: number } | null;
      reserva_itens: { quantidade: number; preco_unitario: number; itens: { nome: string } | null }[] | null;
    })[];
    const agora = new Date();
    setLista(
      linhas.map((r) => ({
        ...r,
        status:
          r.status === "pendente" && !r.pago && r.expira_em && new Date(r.expira_em) < agora
            ? "cancelada"
            : r.status,
        sala_nome: r.salas?.nome ?? "Sala",
        sala_valor_hora: r.salas?.valor_hora ?? 0,
        itens: (r.reserva_itens ?? []).map((ri) => ({
          nome: ri.itens?.nome ?? "Item",
          quantidade: ri.quantidade,
          preco_unitario: ri.preco_unitario,
        })),
      }))
    );
    setCarregando(false);

    // O webhook do Asaas pode atrasar (e nunca chega no localhost): consulta
    // o Asaas para as reservas ainda aguardando pagamento e recarrega se
    // alguma mudou.
    if (!verificarPagamentos) return;
    const pendentes = linhas.filter(
      (r) => aguardandoPagamento(r) && (!r.expira_em || new Date(r.expira_em) >= agora)
    );
    if (pendentes.length === 0) return;
    const respostas = await Promise.all(
      pendentes.map((r) =>
        fetch(`/api/pagamentos/status?reserva=${r.id}`)
          .then((res) => (res.ok ? (res.json() as Promise<{ status: string; pago: boolean }>) : null))
          .catch(() => null)
      )
    );
    if (respostas.some((s) => s && (s.pago || s.status !== "pendente"))) {
      carregarReservas(false);
    }
  }

  useEffect(() => {
    if (!reagendando || !novaData) return;
    const supabase = createClient();
    supabase
      .rpc("horarios_ocupados", {
        p_sala_id: reagendando.sala_id,
        p_dia: toISODate(novaData),
        p_ignorar_reserva: reagendando.id,
      })
      .then(({ data: ocupadas }: { data: { hora_inicio: string; hora_fim: string }[] | null }) => {
        setBloqueados(blocosOcupados(ocupadas ?? []));
      });
  }, [reagendando, novaData]);

  const hojeISO = toISODate(new Date());

  // Canceladas pelo app (cliente ou anfitrião) continuam em "Próximas" até a
  // data passar, para o estorno a combinar com o espaço ficar visível.
  const proximas = lista
    .filter((r) => r.dia >= hojeISO && (r.status !== "cancelada" || canceladaPeloApp(r)))
    .sort((a, b) => a.dia.localeCompare(b.dia));
  const historico = lista
    .filter((r) => r.dia < hojeISO || (r.status === "cancelada" && !canceladaPeloApp(r)))
    .sort((a, b) => b.dia.localeCompare(a.dia));

  // Mesma regra do servidor (horasLimiteRemarcacao): plano, depois política, padrão 48h.
  const limiteHoras = planoAtivo?.horas_antecedencia_remarcacao ?? politicaGeral ?? 48;
  const horasAteReservaOriginal = reagendando
    ? (new Date(
        `${reagendando.dia}T${reagendando.hora_inicio.slice(0, 5)}:00`
      ).getTime() -
        Date.now()) /
      3600000
    : null;
  const foraDoPrazo = horasAteReservaOriginal !== null && horasAteReservaOriginal < limiteHoras;

  // Mesmo cálculo do servidor (/api/pagamentos/reagendar): preço por hora da
  // reserva original; se aumentar, paga só a diferença.
  const horasNovoRange = novoRange ? horasEntre(novoRange[0], novoRange[1]) : 0;
  const horasAtuais = reagendando
    ? horasEntre(reagendando.hora_inicio.slice(0, 5), reagendando.hora_fim.slice(0, 5))
    : 0;
  // Reserva coberta pelo plano: horas extras pelo valor normal da sala e
  // reduzir a duração não gera diferença (mesma regra do servidor).
  const usouPlano = (reagendando?.horas_plano ?? 0) > 0;
  const valorHoraReagendando = reagendando
    ? usouPlano
      ? reagendando.sala_valor_hora
      : reagendando.valor / horasAtuais
    : 0;
  const horasExtras = horasNovoRange - horasAtuais;
  const diferenca =
    horasExtras > 0
      ? calcularReserva(horasExtras, valorHoraReagendando, [], metodoDiferenca)
      : null;
  const novoValorSala = usouPlano
    ? centavos((reagendando?.valor ?? 0) + Math.max(0, horasExtras) * valorHoraReagendando)
    : centavos(valorHoraReagendando * horasNovoRange);
  const salaNaoUsada =
    horasExtras < 0 && !usouPlano ? centavos(valorHoraReagendando * -horasExtras) : 0;

  const eventos: EventoAgenda[] = lista.map((r) => ({
    id: r.id,
    dia: r.dia,
    horaInicio: r.hora_inicio.slice(0, 5),
    horaFim: r.hora_fim.slice(0, 5),
    titulo: r.sala_nome,
    subtitulo: r.itens.length
      ? r.itens.map((i) => `${i.nome} x${i.quantidade}`).join(", ")
      : undefined,
    status: r.status,
    canceladaPeloAnfitriao: canceladaPeloAnfitriao(r),
    cor: coresSalas.get(r.sala_id),
    aguardando: !r.pago,
  }));

  function selecionarEvento(id: string) {
    const r = lista.find((x) => x.id === id);
    // Abre os detalhes; reagendar, cancelar e pagar partem de lá.
    if (r) setDetalhe(r);
  }

  function abrirReagendamento(r: ReservaView) {
    setErroReagendamento(null);
    setReagendando(r);
    setNovaData(new Date(`${r.dia}T00:00:00`));
    // Reservas antigas em :30 não cabem nos blocos de 1 h: começa sem horário.
    const ini = r.hora_inicio.slice(0, 5);
    const fim = r.hora_fim.slice(0, 5);
    setNovoRange(
      HORARIOS.includes(ini) && (HORARIOS.includes(fim) || fim === "24:00") ? [ini, fim] : null
    );
  }

  async function confirmarReagendamento(contratoVersao: number | null) {
    if (!reagendando || !novaData || !novoRange) return;
    setEnviandoReagendamento(true);
    setErroReagendamento(null);
    const resposta = await fetch("/api/pagamentos/reagendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reservaId: reagendando.id,
        dia: toISODate(novaData),
        inicio: novoRange[0],
        fim: novoRange[1],
        metodo: diferenca ? metodoDiferenca : undefined,
        cpf: diferenca && !temCpf ? cpf : undefined,
        contratoVersao: contratoVersao ?? undefined,
      }),
    }).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as
      | { modo?: "reagendado" | "pagamento"; url?: string; erro?: string }
      | null;
    setEnviandoReagendamento(false);

    if (!resposta?.ok || !corpo?.modo) {
      setErroReagendamento(
        corpo?.erro ??
          (resposta
            ? `Não foi possível reagendar (erro ${resposta.status}). Tente novamente.`
            : "Sem conexão com o servidor. Tente novamente.")
      );
      return;
    }
    if (corpo.modo === "pagamento" && corpo.url) {
      window.location.href = corpo.url;
      return;
    }
    setReagendando(null);
    await carregarReservas();
  }

  function abrirCancelamento(r: ReservaView) {
    setCancelando(r);
    setEtapaCancelamento("sugestao");
    setPreviaCancelamento(null);
    setErroCancelamento(null);
  }

  function reagendarEmVezDeCancelar() {
    if (!cancelando) return;
    const r = cancelando;
    setCancelando(null);
    abrirReagendamento(r);
  }

  async function seguirComCancelamento() {
    if (!cancelando) return;
    const r = cancelando;
    setEtapaCancelamento("confirmar");
    const resposta = await fetch(`/api/pagamentos/cancelar?reserva=${r.id}`).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as
      | (PreviaCancelamento & { erro?: string })
      | null;
    if (!resposta?.ok || !corpo || corpo.erro) {
      setErroCancelamento(corpo?.erro ?? "Não foi possível consultar a política de cancelamento.");
      return;
    }
    setPreviaCancelamento(corpo);
  }

  async function confirmarCancelamento() {
    if (!cancelando) return;
    setEnviandoCancelamento(true);
    setErroCancelamento(null);
    const resposta = await fetch("/api/pagamentos/cancelar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reservaId: cancelando.id }),
    }).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as { erro?: string } | null;
    setEnviandoCancelamento(false);
    if (!resposta?.ok) {
      setErroCancelamento(corpo?.erro ?? "Não foi possível cancelar. Tente novamente.");
      return;
    }
    setCancelando(null);
    await carregarReservas();
  }

  function ReservaCard({ r, podeAgir }: { r: ReservaView; podeAgir: boolean }) {
    return (
      <Card>
        <CardContent className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">{r.sala_nome}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarIcon className="size-3.5" />
              {new Date(`${r.dia}T00:00:00`).toLocaleDateString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })}
              <Clock className="ml-2 size-3.5" />
              {r.hora_inicio.slice(0, 5)}–{r.hora_fim.slice(0, 5)} (
              {formatDuracao(horasEntre(r.hora_inicio.slice(0, 5), r.hora_fim.slice(0, 5)))})
            </p>
            <p className="text-xs text-muted-foreground">
              {r.reagenda_de && !r.pago ? "Diferença do reagendamento: " : ""}
              {formatCurrency(r.valor_total ?? r.valor)} · {r.pago ? "Pago" : "Pagamento pendente"}
            </p>
            <StatusBadge
              status={r.status}
              aguardandoPgto={aguardandoPagamento(r)}
              peloAnfitriao={canceladaPeloAnfitriao(r)}
            />
            {canceladaPeloApp(r) && (
              <p
                className={cn(
                  "text-xs",
                  canceladaPeloAnfitriao(r) && !r.estorno_realizado_em
                    ? "rounded-md bg-red-50 px-2 py-1.5 font-medium text-red-700"
                    : "text-muted-foreground"
                )}
              >
                {textoCancelamento(r)}
              </p>
            )}
          </div>
          {podeAgir && aguardandoPagamento(r) && (
            <div className="flex shrink-0 flex-col gap-1.5">
              <Button size="sm" render={<a href={r.pagamento_url!} />}>
                Pagar agora
              </Button>
              <Button
                size="sm"
                variant="outline"
                render={<Link href={`/cliente/pagamento?reserva=${r.id}`} />}
              >
                Já paguei
              </Button>
            </div>
          )}
          {podeAgir && r.status !== "cancelada" && !aguardandoPagamento(r) && (
            <div className="flex shrink-0 flex-col gap-1.5">
              <Button size="sm" variant="outline" onClick={() => abrirReagendamento(r)}>
                Reagendar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => abrirCancelamento(r)}
              >
                Cancelar
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (carregando) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-sm text-muted-foreground">
        Carregando...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Minhas reservas
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Consulte, reagende ou cancele suas reservas.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <ViewSwitcher
          modo={visao === "lista" ? null : visao}
          onChange={setVisao}
        />
        <button
          onClick={() => setVisao("lista")}
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
            visao === "lista"
              ? "bg-card text-foreground shadow-sm ring-1 ring-foreground/10"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <List className="size-3.5" />
          Lista
        </button>
      </div>

      {visao === "lista" && (
        <Tabs defaultValue="proximas" className="mt-4">
          <TabsList>
            <TabsTrigger value="proximas">Próximas</TabsTrigger>
            <TabsTrigger value="historico">Histórico</TabsTrigger>
          </TabsList>

          <TabsContent value="proximas" className="mt-4 space-y-3">
            {proximas.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Nenhuma reserva futura.
              </p>
            ) : (
              proximas.map((r) => <ReservaCard key={r.id} r={r} podeAgir />)
            )}
          </TabsContent>

          <TabsContent value="historico" className="mt-4 space-y-3">
            {historico.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Nenhuma reserva no histórico ainda.
              </p>
            ) : (
              historico.map((r) => <ReservaCard key={r.id} r={r} podeAgir={false} />)
            )}
          </TabsContent>
        </Tabs>
      )}

      {visao === "dia" && (
        <div className="mt-4">
          <DayView
            date={diaSelecionado}
            onDateChange={setDiaSelecionado}
            eventos={eventos}
            onSelect={selecionarEvento}
            vazio={
              toISODate(diaSelecionado) >= hojeISO && (
                <Button size="sm" render={<Link href="/cliente" />}>
                  Reservar uma sala
                </Button>
              )
            }
          />
        </div>
      )}

      {visao === "semana" && (
        <div className="mt-4">
          <WeekView
            date={diaSelecionado}
            onDateChange={setDiaSelecionado}
            eventos={eventos}
            onSelect={selecionarEvento}
            onAbrirDia={(d) => {
              setDiaSelecionado(d);
              setVisao("dia");
            }}
          />
        </div>
      )}

      {visao === "mes" && (
        <div className="mt-4">
          <MonthView
            date={diaSelecionado}
            onDateChange={setDiaSelecionado}
            eventos={eventos}
            onSelect={selecionarEvento}
            onAbrirDia={(d) => {
              setDiaSelecionado(d);
              setVisao("dia");
            }}
          />
        </div>
      )}

      <Dialog open={!!detalhe} onOpenChange={(open) => !open && setDetalhe(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          {detalhe && (() => {
            const r = detalhe;
            const inicio = r.hora_inicio.slice(0, 5);
            const fim = r.hora_fim.slice(0, 5);
            const futura = r.dia >= hojeISO;
            const aguardando = aguardandoPagamento(r);
            const podeAlterar = futura && r.status !== "cancelada" && !aguardando;
            const totalItens = r.itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0);
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{r.sala_nome}</DialogTitle>
                  <DialogDescription className="first-letter:uppercase">
                    {new Date(`${r.dia}T00:00:00`).toLocaleDateString("pt-BR", {
                      weekday: "long",
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                    })}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 text-sm">
                  <StatusBadge
                    status={r.status}
                    aguardandoPgto={aguardando}
                    peloAnfitriao={canceladaPeloAnfitriao(r)}
                  />
                  {canceladaPeloApp(r) && (
                    <p
                      className={cn(
                        "text-xs",
                        canceladaPeloAnfitriao(r) && !r.estorno_realizado_em
                          ? "rounded-md bg-red-50 px-2 py-1.5 font-medium text-red-700"
                          : "text-muted-foreground"
                      )}
                    >
                      {textoCancelamento(r)}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Sala</span>
                      <span className="font-medium">{r.sala_nome}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Horário</span>
                      <span className="font-medium">
                        {inicio}–{fim}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({formatDuracao(horasEntre(inicio, fim))})
                        </span>
                      </span>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-1.5">
                    <p className="font-medium">Itens comprados</p>
                    {r.itens.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum item adicional.</p>
                    ) : (
                      r.itens.map((i, idx) => (
                        <div key={idx} className="flex justify-between text-muted-foreground">
                          <span>
                            {i.nome} <span className="text-xs">x{i.quantidade}</span>
                          </span>
                          <span>{formatCurrency(i.quantidade * i.preco_unitario)}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <Separator />

                  <div className="space-y-1.5">
                    {r.horas_plano > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Horas do plano ({formatDuracao(r.horas_plano)})</span>
                        <span>Incluso</span>
                      </div>
                    )}
                    <div className="flex justify-between text-muted-foreground">
                      <span>Sala</span>
                      <span>{formatCurrency(r.valor)}</span>
                    </div>
                    {totalItens > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Itens</span>
                        <span>{formatCurrency(totalItens)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold">
                      <span>
                        {r.reagenda_de && !r.pago ? "Diferença do reagendamento" : "Total"}
                      </span>
                      <span>{formatCurrency(r.valor_total ?? r.valor)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.pago ? "Pago" : "Pagamento pendente"}
                      {r.valor_total != null && " · inclui comissão da plataforma e taxa de pagamento"}
                    </p>
                  </div>
                </div>

                <Link
                  href={`/cliente/contrato?reserva=${r.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <FileText className="size-3.5" />
                  Ver contrato e anexo desta reserva
                </Link>

                {futura && aguardando && (
                  <DialogFooter>
                    <Button
                      variant="outline"
                      render={<Link href={`/cliente/pagamento?reserva=${r.id}`} />}
                    >
                      Já paguei
                    </Button>
                    <Button render={<a href={r.pagamento_url!} />}>Pagar agora</Button>
                  </DialogFooter>
                )}
                {podeAlterar && (
                  <DialogFooter>
                    <Button
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setDetalhe(null);
                        abrirCancelamento(r);
                      }}
                    >
                      Cancelar reserva
                    </Button>
                    <Button
                      onClick={() => {
                        setDetalhe(null);
                        abrirReagendamento(r);
                      }}
                    >
                      Reagendar
                    </Button>
                  </DialogFooter>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!reagendando}
        onOpenChange={(open) => !open && setReagendando(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reagendar reserva</DialogTitle>
            <DialogDescription>
              O novo horário vale assim que você confirmar e o espaço é
              avisada. Se a nova duração for maior, você paga só a diferença.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {foraDoPrazo && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                Esta reserva está fora do prazo de remarcação ({limiteHoras}h de
                antecedência). Para alterá-la, entre em contato com o espaço.
              </div>
            )}

            {!foraDoPrazo && (
            <>
            <Popover>
              <PopoverTrigger
                render={
                  <button type="button" className="w-full text-left">
                    <FieldBox
                      label="Nova data"
                      icon={
                        <CalendarIcon className="size-4 text-muted-foreground" />
                      }
                    >
                      {novaData
                        ? novaData.toLocaleDateString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                          })
                        : "Selecionar data"}
                    </FieldBox>
                  </button>
                }
              />
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={novaData}
                  onSelect={setNovaData}
                  locale={ptBR}
                  disabled={{ before: new Date() }}
                />
              </PopoverContent>
            </Popover>

            <div>
              <p className="mb-2 text-sm font-medium">Novo horário</p>
              <TimeRangeSelect
                slots={HORARIOS}
                blocked={bloqueados}
                value={novoRange}
                onChange={setNovoRange}
                minimoHoras={planoAtivo?.horas_minimas ?? 1}
                stepMin={PASSO_RESERVA_MIN}
              />
            </div>

            {novoRange && (
              <>
                <Separator />
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Nova duração</span>
                    <span>
                      {formatDuracao(horasNovoRange)}
                      <span className="text-muted-foreground">
                        {" "}(antes {formatDuracao(horasAtuais)})
                      </span>
                    </span>
                  </div>
                  {diferenca ? (
                    <>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Sala ({formatDuracao(horasExtras)} a mais)</span>
                        <span>{formatCurrency(diferenca.valorBase)}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Taxa de conveniência</span>
                        <span>{formatCurrency(diferenca.comissao)}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>
                          Taxa de processamento ({metodoDiferenca === "pix" ? "Pix" : "cartão"})
                        </span>
                        <span>{formatCurrency(diferenca.taxaGateway)}</span>
                      </div>
                      <Separator className="my-1" />
                      <div className="flex justify-between font-semibold">
                        <span>Diferença a pagar</span>
                        <span>{formatCurrency(diferenca.totalGeral)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between font-semibold">
                      <span>A pagar</span>
                      <span>{formatCurrency(0)}</span>
                    </div>
                  )}
                </div>

                {salaNaoUsada > 0 && (
                  <div className="rounded-md border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-amber-800">
                    A nova duração é menor que a reservada. A diferença de{" "}
                    {formatCurrency(salaNaoUsada)} não é devolvida automaticamente:
                    em caso de estorno, entre em contato com o espaço.
                  </div>
                )}

                {diferenca && (
                  <div className="space-y-3">
                    <div>
                      <p className="mb-2 text-sm font-medium">Pagar a diferença com</p>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        {(
                          [
                            ["pix", "Pix", "Aprovação na hora"],
                            ["cartao", "Cartão de crédito", "À vista"],
                          ] as const
                        ).map(([valor, titulo, detalhe]) => (
                          <button
                            key={valor}
                            type="button"
                            onClick={() => setMetodoDiferenca(valor)}
                            className={cn(
                              "rounded-md border px-3 py-2 text-left transition-colors",
                              metodoDiferenca === valor
                                ? "border-primary bg-primary/5 ring-1 ring-primary"
                                : "hover:bg-muted"
                            )}
                          >
                            <p className="font-medium">{titulo}</p>
                            <p className="text-xs text-muted-foreground">{detalhe}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                    {!temCpf && (
                      <div className="space-y-1.5">
                        <Label htmlFor="cpf-reagendamento">CPF do pagador</Label>
                        <Input
                          id="cpf-reagendamento"
                          inputMode="numeric"
                          placeholder="000.000.000-00"
                          value={cpf}
                          onChange={(e) => setCpf(e.target.value)}
                        />
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      O novo horário fica reservado por 30 minutos para o
                      pagamento. Até lá, sua reserva atual continua valendo.
                    </p>
                  </div>
                )}
              </>
            )}
            </>
            )}
          </div>

          {erroReagendamento && (
            <p className="text-sm text-destructive">{erroReagendamento}</p>
          )}

          <DialogFooter>
            <Button
              disabled={foraDoPrazo || !novaData || !novoRange || enviandoReagendamento}
              onClick={() => setTermosReagendamentoOpen(true)}
            >
              Seguir com a confirmação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cancelando} onOpenChange={(open) => !open && setCancelando(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancelar reserva</DialogTitle>
            {cancelando && (
              <DialogDescription>
                {cancelando.sala_nome} ·{" "}
                {new Date(`${cancelando.dia}T00:00:00`).toLocaleDateString("pt-BR")} ·{" "}
                {cancelando.hora_inicio.slice(0, 5)}–{cancelando.hora_fim.slice(0, 5)}
              </DialogDescription>
            )}
          </DialogHeader>

          {etapaCancelamento === "sugestao" && (
            <>
              <div className="space-y-2 text-sm">
                <p className="font-medium">Você não prefere reagendar?</p>
                <p className="text-muted-foreground">
                  Você pode trocar para outro dia ou horário sem perder o que já pagou.
                  No cancelamento, o estorno segue a política do espaço e a comissão e a
                  taxa da plataforma não são devolvidas.
                </p>
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={seguirComCancelamento}
                >
                  Quero cancelar
                </Button>
                <Button onClick={reagendarEmVezDeCancelar}>Reagendar</Button>
              </DialogFooter>
            </>
          )}

          {etapaCancelamento === "confirmar" && !previaCancelamento && !erroCancelamento && (
            <p className="text-sm text-muted-foreground">Consultando a política do espaço...</p>
          )}

          {etapaCancelamento === "confirmar" && previaCancelamento && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Política do espaço: cancelamentos com {previaCancelamento.horasLimite}h ou mais de
                antecedência têm estorno integral. Fora desse prazo, o espaço retém{" "}
                {previaCancelamento.percentualRetido}% do valor.
              </p>
              <div className="space-y-1.5">
                <div className="flex justify-between text-muted-foreground">
                  <span>Valor da reserva (sala e itens)</span>
                  <span>{formatCurrency(previaCancelamento.valorPago)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Situação</span>
                  <span>{previaCancelamento.dentroDoPrazo ? "Dentro do prazo" : "Fora do prazo"}</span>
                </div>
                <Separator className="my-1" />
                <div className="flex justify-between font-semibold">
                  <span>Estorno</span>
                  <span>{formatCurrency(previaCancelamento.valorEstorno)}</span>
                </div>
              </div>
              <div className="rounded-md border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-amber-800">
                {previaCancelamento.valorEstorno > 0
                  ? `O estorno não é feito automaticamente: para receber ${formatCurrency(previaCancelamento.valorEstorno)}, entre em contato com o espaço.`
                  : "Pela política do espaço, este cancelamento não tem estorno."}{" "}
                Comissão e taxa da plataforma não são estornadas.
              </div>
            </div>
          )}

          {erroCancelamento && <p className="text-sm text-destructive">{erroCancelamento}</p>}

          {etapaCancelamento === "confirmar" && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setCancelando(null)}>
                Voltar
              </Button>
              <Button
                variant="destructive"
                disabled={!previaCancelamento || enviandoCancelamento}
                onClick={confirmarCancelamento}
              >
                {enviandoCancelamento ? "Cancelando..." : "Confirmar cancelamento"}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {reagendando && novaData && novoRange && (
        <ContratoAceiteDialog
          open={termosReagendamentoOpen}
          onOpenChange={setTermosReagendamentoOpen}
          espacoId={espacoId}
          cpfInformado={diferenca && !temCpf ? cpf : undefined}
          anexo={anexoDoReagendamento({
            sala: reagendando.sala_nome,
            dia: toISODate(novaData),
            inicio: novoRange[0],
            fim: novoRange[1],
            horas: horasNovoRange,
            horasPlano: reagendando.horas_plano ?? 0,
            novoValorSala,
            original: {
              dia: reagendando.dia,
              inicio: reagendando.hora_inicio,
              fim: reagendando.hora_fim,
            },
            diferenca,
            metodo: metodoDiferenca,
          })}
          onConfirm={async (versao) => {
            await confirmarReagendamento(versao);
            setTermosReagendamentoOpen(false);
          }}
          confirmLabel={diferenca ? "Aceitar e pagar a diferença" : "Aceitar e reagendar"}
        />
      )}
    </div>
  );
}
