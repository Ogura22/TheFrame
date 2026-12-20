"use client";

import { useEffect, useState } from "react";
import { Upload, FileText } from "lucide-react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { NOMES_SECAO, PainelNav, type SecaoPainel } from "@/components/espaco/painel-nav";
import { WeekView } from "@/components/agenda/week-view";
import { MonthView } from "@/components/agenda/month-view";
import { AgendaAnfitriao, type VisaoAgenda } from "@/components/agenda/agenda-anfitriao";
import { toISODate, type EventoAgenda } from "@/lib/agenda-types";
import { mapaCoresSalas } from "@/lib/cores-salas";
import { StockManager } from "@/components/stock-manager";
import { ClientesTab } from "@/components/espaco/clientes-tab";
import { SalasTab } from "@/components/espaco/salas-tab";
import { apagarFotosSala } from "@/lib/fotos-salas";
import { MarcaTab } from "@/components/espaco/marca-tab";
import { PoliticaTab } from "@/components/espaco/politica-tab";
import { NotificacoesTab } from "@/components/espaco/notificacoes-tab";
import { PlanosTab } from "@/components/espaco/planos-tab";
import { EstornosCard } from "@/components/espaco/estornos-card";
import { ReservaInternaDialog } from "@/components/espaco/reserva-interna-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency, termosContratoExemplo } from "@/lib/mock-data";
import type { ItemDb, ReservaDb, ReservaItemDb, SalaDb } from "@/lib/db-types";
import { useEspaco } from "@/lib/espaco-context";
import { createClient } from "@/lib/supabase/client";

type ReservaView = ReservaDb & {
  sala: string;
  dr: string;
  celular: string | null;
  especialidade: string | null;
  materiais: string[];
  valorItens: number;
};

/** Link do WhatsApp para o celular do cliente (assume Brasil se vier sem DDI). */
function linkWhatsApp(celular: string) {
  const d = celular.replace(/\D/g, "");
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`;
}

/**
 * Entra no financeiro: reserva paga e não cancelada, ou cancelada pelo
 * cliente no app (o estorno é descontado à parte). Ficam de fora as
 * canceladas automaticamente: substituídas por um reagendamento (o valor
 * passou para a reserva nova) ou pagas depois de o horário ser ocupado.
 */
function contaNoFinanceiro(r: ReservaDb) {
  return !r.uso_interno && r.pago && (r.status !== "cancelada" || !!r.cancelada_em);
}

function reservasParaEventos(reservas: ReservaView[], salas: SalaDb[]): EventoAgenda[] {
  const cores = mapaCoresSalas(salas);
  return reservas.map((r) => ({
    id: r.id,
    dia: r.dia,
    horaInicio: r.hora_inicio.slice(0, 5),
    horaFim: r.hora_fim.slice(0, 5),
    titulo: r.dr,
    subtitulo: r.sala,
    status: r.status,
    interno: r.uso_interno,
    cor: cores.get(r.sala_id),
    aguardando: !r.pago,
  }));
}

/** Nome mostrado na agenda: cliente, ou a descrição do uso interno. */
function nomeNaAgenda(r: ReservaDb, nomeCliente: string | undefined) {
  if (r.uso_interno) return r.titulo || "Uso interno";
  return nomeCliente ?? "Cliente";
}

function StatusBadge({ status }: { status: ReservaDb["status"] }) {
  const map = {
    confirmada: { label: "Confirmada", variant: "default" as const },
    pendente: { label: "Pendente", variant: "secondary" as const },
    cancelada: { label: "Cancelada", variant: "destructive" as const },
  };
  const s = map[status];
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export default function EspacoPage() {
  const { espacoId, espacoNome } = useEspaco();
  const [reservas, setReservas] = useState<ReservaView[]>([]);
  const [salas, setSalas] = useState<SalaDb[]>([]);
  const [carregandoSalas, setCarregandoSalas] = useState(true);
  const [carregandoReservas, setCarregandoReservas] = useState(true);
  const [selecionada, setSelecionada] = useState<ReservaView | null>(null);
  const [visao, setVisao] = useState<VisaoAgenda>("dia");
  const [diaCalendario, setDiaCalendario] = useState(new Date());
  const [termosModeloOpen, setTermosModeloOpen] = useState(false);
  const [secao, setSecao] = useState<SecaoPainel>("agenda");
  const [naoLidas, setNaoLidas] = useState(0);
  const [arquivoTermos, setArquivoTermos] = useState<string | null>(null);
  const [reservandoInterna, setReservandoInterna] = useState(false);
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState(false);
  const [cancelandoReserva, setCancelandoReserva] = useState(false);
  const [erroCancelar, setErroCancelar] = useState<string | null>(null);

  function abrirReserva(id: string) {
    setSelecionada(reservas.find((x) => x.id === id) ?? null);
    setConfirmandoCancelamento(false);
    setErroCancelar(null);
  }

  function adicionarReservaInterna(r: ReservaDb) {
    setReservas((l) => [
      {
        ...r,
        sala: salas.find((s) => s.id === r.sala_id)?.nome ?? "Sala",
        dr: nomeNaAgenda(r, undefined),
        celular: null,
        especialidade: null,
        materiais: [],
        valorItens: 0,
      },
      ...l,
    ]);
  }

  async function cancelarReserva() {
    if (!selecionada) return;
    setCancelandoReserva(true);
    setErroCancelar(null);
    const resposta = await fetch("/api/espaco/reservas/cancelar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reservaId: selecionada.id }),
    }).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as
      | { canceladaEm?: string; valorEstorno?: number | null; erro?: string }
      | null;
    setCancelandoReserva(false);
    if (!resposta?.ok || !corpo?.canceladaEm) {
      setErroCancelar(corpo?.erro ?? "Não foi possível cancelar. Tente novamente.");
      return;
    }
    const id = selecionada.id;
    setReservas((l) =>
      l.map((r) =>
        r.id === id
          ? {
              ...r,
              status: "cancelada",
              cancelada_em: corpo.canceladaEm!,
              cancelada_por: "anfitriao",
              valor_estorno: corpo.valorEstorno ?? null,
            }
          : r
      )
    );
    setSelecionada(null);
  }

  useEffect(() => {
    const supabase = createClient();

    async function carregar() {
      supabase
        .from("salas")
        .select("*")
        .eq("espaco_id", espacoId)
        .order("created_at")
        .then(({ data }) => {
          setSalas(data ?? []);
          setCarregandoSalas(false);
        });

      const { data } = await supabase
        .from("reservas")
        .select(
          "*, salas(nome), perfis:cliente_id(nome, celular, especialidade), reserva_itens(quantidade, preco_unitario, itens(nome))"
        )
        .eq("espaco_id", espacoId)
        .order("dia", { ascending: false });

      type Linha = ReservaDb & {
        salas: { nome: string } | null;
        perfis: { nome: string; celular: string | null; especialidade: string | null } | null;
        reserva_itens: (Pick<ReservaItemDb, "quantidade" | "preco_unitario"> & {
          itens: Pick<ItemDb, "nome"> | null;
        })[];
      };

      // Reservas que expiraram sem pagamento não ocupam mais o horário.
      const agora = new Date();
      const linhas = ((data ?? []) as unknown as Linha[]).filter(
        (r) =>
          !(r.status === "pendente" && !r.pago && r.expira_em && new Date(r.expira_em) < agora)
      );
      setReservas(
        linhas.map((r) => ({
          ...r,
          sala: r.salas?.nome ?? "Sala",
          dr: nomeNaAgenda(r, r.perfis?.nome),
          celular: r.uso_interno ? null : (r.perfis?.celular ?? null),
          especialidade: r.perfis?.especialidade ?? null,
          materiais: r.reserva_itens.map(
            (ri) => `${ri.itens?.nome ?? "Item"} (x${ri.quantidade})`
          ),
          valorItens: r.reserva_itens.reduce((s, ri) => s + ri.quantidade * ri.preco_unitario, 0),
        }))
      );
      setCarregandoReservas(false);
    }

    carregar();
  }, [espacoId]);

  // Contador do sino: atualiza ao trocar de seção (ex.: depois de ler na aba).
  useEffect(() => {
    createClient()
      .from("notificacoes")
      .select("id", { count: "exact", head: true })
      .eq("espaco_id", espacoId)
      .eq("lida", false)
      .then(({ count }) => setNaoLidas(count ?? 0));
  }, [espacoId, secao]);

  async function criarSala(dados: { nome: string; capacidade: number; valor_hora: number }) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("salas")
      .insert({ ...dados, espaco_id: espacoId })
      .select("*")
      .single();
    if (error || !data) return null;
    setSalas((l) => [...l, data]);
    return data as SalaDb;
  }

  async function editarSala(
    id: string,
    dados: { nome: string; capacidade: number; valor_hora: number }
  ) {
    const { data, error } = await createClient()
      .from("salas")
      .update(dados)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) {
      console.error("Falha ao editar sala:", error);
      return `Não foi possível salvar: ${error.message}`;
    }
    // Nenhuma linha alterada: o RLS barrou (sessão vencida ou usuário que
    // não é da equipe deste espaço).
    if (!data) {
      return "Não foi possível salvar: sua sessão pode ter expirado. Saia e entre de novo.";
    }
    atualizarSala(data as SalaDb);
    return null;
  }

  function atualizarSala(sala: SalaDb) {
    setSalas((l) => l.map((s) => (s.id === sala.id ? sala : s)));
  }

  async function removerSala(id: string) {
    const supabase = createClient();
    const fotos = salas.find((s) => s.id === id)?.fotos ?? [];
    const { error } = await supabase.from("salas").delete().eq("id", id);
    if (error) return;
    setSalas((l) => l.filter((s) => s.id !== id));
    await apagarFotosSala(fotos);
  }

  async function alternarSalaAtiva(sala: SalaDb) {
    const { data, error } = await createClient()
      .from("salas")
      .update({ ativa: !sala.ativa })
      .eq("id", sala.id)
      .select("*")
      .single();
    if (error || !data) return false;
    atualizarSala(data as SalaDb);
    return true;
  }

  // Reservas futuras que ainda valem, por sala (aviso ao desativar).
  const hojeISO = toISODate(new Date());
  const futurasPorSala: Record<string, number> = {};
  for (const r of reservas) {
    if (r.status !== "cancelada" && r.dia >= hojeISO) {
      futurasPorSala[r.sala_id] = (futurasPorSala[r.sala_id] ?? 0) + 1;
    }
  }
  const salasAtivas = salas.filter((s) => s.ativa);

  // O espaço recebe a sala e os itens pelo split; comissão e taxa são pagas
  // pelo cliente à parte e ficam com a plataforma.
  const contabilizadas = reservas.filter(contaNoFinanceiro);
  const recebido = contabilizadas.reduce((acc, r) => acc + r.valor + r.valorItens, 0);
  const canceladasComEstorno = contabilizadas.filter(
    (r) => r.status === "cancelada" && (r.valor_estorno ?? 0) > 0
  );
  const estornosRealizados = canceladasComEstorno
    .filter((r) => r.estorno_realizado_em)
    .reduce((acc, r) => acc + (r.valor_estorno ?? 0), 0);
  const estornosPendentes = canceladasComEstorno
    .filter((r) => !r.estorno_realizado_em)
    .reduce((acc, r) => acc + (r.valor_estorno ?? 0), 0);
  const netoEspaco = recebido - estornosRealizados - estornosPendentes;
  const pendentes = reservas.filter(
    (r) => !r.uso_interno && !r.pago && r.status !== "cancelada"
  );

  return (
    <div className="md:pl-[72px]">
      <PainelNav
        secao={secao}
        onSecao={setSecao}
        naoLidas={naoLidas}
        espacoId={espacoId}
        espacoNome={espacoNome}
      />
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-12 md:pt-8 lg:px-10">
      {secao !== "agenda" && (
        <div className="mb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C2410C]">
            {espacoNome}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-[28px]">
            {NOMES_SECAO[secao]}
          </h1>
        </div>
      )}

      <Tabs value={secao} onValueChange={(v) => setSecao(v as SecaoPainel)}>
        <TabsContent value="agenda">
          {carregandoReservas || carregandoSalas ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Carregando...</p>
          ) : (
            <AgendaAnfitriao
              data={diaCalendario}
              onDataChange={setDiaCalendario}
              visao={visao}
              onVisaoChange={setVisao}
              reservas={reservas}
              salas={salas}
              onSelect={abrirReserva}
              onReservar={salasAtivas.length ? () => setReservandoInterna(true) : undefined}
              outrasVisoes={
          visao === "semana" ? (
            <WeekView
              date={diaCalendario}
              onDateChange={setDiaCalendario}
              eventos={reservasParaEventos(reservas, salas)}
              onSelect={abrirReserva}
              onAbrirDia={(d) => {
                setDiaCalendario(d);
                setVisao("dia");
              }}
            />
          ) : visao === "mes" ? (
            <MonthView
              date={diaCalendario}
              onDateChange={setDiaCalendario}
              eventos={reservasParaEventos(reservas, salas)}
              onSelect={abrirReserva}
              onAbrirDia={(d) => {
                setDiaCalendario(d);
                setVisao("dia");
              }}
            />
          ) : (
          <Card>
            <CardContent>
              {visao === "lista" && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Sala</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Horário</TableHead>
                      <TableHead>Valor</TableHead>
                      <TableHead>Pago</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reservas.map((r) => (
                      <TableRow
                        key={r.id}
                        className="cursor-pointer"
                        onClick={() => abrirReserva(r.id)}
                      >
                        <TableCell className="font-medium">{r.dr}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {r.sala}
                        </TableCell>
                        <TableCell>
                          {new Date(`${r.dia}T00:00:00`).toLocaleDateString("pt-BR")}
                        </TableCell>
                        <TableCell>
                          {r.hora_inicio.slice(0, 5)}–{r.hora_fim.slice(0, 5)}
                        </TableCell>
                        <TableCell>{formatCurrency(r.valor)}</TableCell>
                        <TableCell>
                          {r.uso_interno ? "Uso interno" : r.pago ? "Sim" : "Não"}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={r.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {reservas.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhuma reserva ainda.
                </p>
              )}
            </CardContent>
          </Card>
          )
              }
            />
          )}
        </TabsContent>

        <TabsContent value="salas" className="mt-4">
          <SalasTab
            salas={salas}
            carregando={carregandoSalas}
            onCriar={criarSala}
            onEditar={editarSala}
            onRemover={removerSala}
            onAtualizar={atualizarSala}
            onAlternarAtiva={alternarSalaAtiva}
            futurasPorSala={futurasPorSala}
          />
        </TabsContent>

        <TabsContent value="estoque" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Materiais, produtos e conveniência
              </CardTitle>
              <CardDescription>
                Itens disponíveis para venda no checkout e na aba do cliente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <StockManager />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="clientes" className="mt-4">
          <ClientesTab />
        </TabsContent>

        <TabsContent value="planos" className="mt-4">
          <PlanosTab />
        </TabsContent>

        <TabsContent value="politica" className="mt-4">
          <PoliticaTab />
        </TabsContent>

        <TabsContent value="notificacoes" className="mt-4">
          <NotificacoesTab />
        </TabsContent>

        <TabsContent value="contrato" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Contrato de locação
              </CardTitle>
              <CardDescription>
                Documento apresentado ao cliente para aceite antes da
                confirmação da reserva.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
                  <Upload className="size-4" />
                  Enviar novo contrato (PDF)
                  <input
                    type="file"
                    accept="application/pdf,.doc,.docx"
                    className="hidden"
                    onChange={(e) =>
                      setArquivoTermos(e.target.files?.[0]?.name ?? null)
                    }
                  />
                </label>
                <Button
                  variant="outline"
                  onClick={() => setTermosModeloOpen(true)}
                >
                  <FileText className="size-4" />
                  Ver modelo de exemplo
                </Button>
              </div>

              <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                {arquivoTermos
                  ? `Arquivo atual: ${arquivoTermos}`
                  : "Nenhum contrato próprio enviado ainda — o espaço está usando o modelo de exemplo da plataforma."}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="marca" className="mt-4">
          <MarcaTab />
        </TabsContent>

        <TabsContent value="financeiro" className="mt-4 space-y-4">

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Recebido (sala e itens)</CardDescription>
                <CardTitle className="text-2xl">{formatCurrency(recebido)}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {contabilizadas.length} reserva(s) paga(s)
                </p>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Estornos</CardDescription>
                <CardTitle className="text-2xl">
                  {formatCurrency(estornosRealizados + estornosPendentes)}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {formatCurrency(estornosRealizados)} realizado(s) ·{" "}
                  {formatCurrency(estornosPendentes)} pendente(s)
                </p>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Líquido do espaço</CardDescription>
                <CardTitle className="text-2xl">{formatCurrency(netoEspaco)}</CardTitle>
                <p className="text-xs text-muted-foreground">Recebido menos estornos</p>
              </CardHeader>
            </Card>
          </div>
          <p className="text-xs text-muted-foreground">
            A comissão da plataforma (8%) e a taxa de pagamento (2,99%) são pagas pelo
            cliente à parte e não saem do valor do espaço.
          </p>

          <EstornosCard
            reservas={reservas}
            onAtualizada={(id, estornoRealizadoEm) =>
              setReservas((l) =>
                l.map((r) => (r.id === id ? { ...r, estorno_realizado_em: estornoRealizadoEm } : r))
              )
            }
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Pendências de pagamento
              </CardTitle>
              <CardDescription>
                {pendentes.length} reserva(s) aguardando pagamento
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendentes.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.dr}</TableCell>
                      <TableCell>
                        {new Date(`${r.dia}T00:00:00`).toLocaleDateString("pt-BR")}
                      </TableCell>
                      <TableCell>{formatCurrency(r.valor)}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={!!selecionada}
        onOpenChange={(open) => !open && setSelecionada(null)}
      >
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <DialogTitle>{selecionada?.dr}</DialogTitle>
                <DialogDescription>
                  {selecionada?.uso_interno
                    ? "Uso interno do espaço, sem custo"
                    : selecionada?.especialidade || "Cliente"}
                </DialogDescription>
              </div>
              {selecionada && selecionada.status !== "cancelada" && (
                <Badge
                  variant={selecionada.pago ? "default" : "secondary"}
                  className={selecionada.uso_interno ? "bg-zinc-200 text-zinc-800" : undefined}
                >
                  {selecionada.uso_interno
                    ? "Uso interno"
                    : selecionada.pago
                      ? "Pago"
                      : "Aguardando pagamento"}
                </Badge>
              )}
              {selecionada?.status === "cancelada" && <StatusBadge status="cancelada" />}
            </div>
          </DialogHeader>
          {selecionada?.status === "cancelada" && selecionada.cancelada_por && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              Cancelada {selecionada.cancelada_por === "anfitriao" ? "pelo espaço" : "pelo cliente"}
              {selecionada.cancelada_em &&
                ` em ${new Date(selecionada.cancelada_em).toLocaleDateString("pt-BR")}`}
              {(selecionada.valor_estorno ?? 0) > 0 &&
                (selecionada.estorno_realizado_em
                  ? `. Estorno de ${formatCurrency(selecionada.valor_estorno ?? 0)} realizado.`
                  : `. Estorno de ${formatCurrency(selecionada.valor_estorno ?? 0)} pendente (Financeiro › Estornos).`)}
            </p>
          )}
          {selecionada && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Sala</p>
                <p className="mt-0.5 font-medium">{selecionada.sala}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Quando</p>
                <p className="mt-0.5 font-medium">
                  {new Date(`${selecionada.dia}T00:00:00`).toLocaleDateString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                  })}{" "}
                  · {selecionada.hora_inicio.slice(0, 5)}–{selecionada.hora_fim.slice(0, 5)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Itens</p>
                <p className="mt-0.5 font-medium">
                  {selecionada.materiais.length ? selecionada.materiais.join(", ") : "Nenhum"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Valor do espaço</p>
                <p className="mt-0.5 font-medium">
                  {formatCurrency(selecionada.valor + selecionada.valorItens)}
                </p>
              </div>
            </div>
          )}
          {selecionada?.celular && (
            <Button
              className="w-full"
              render={
                <a href={linkWhatsApp(selecionada.celular)} target="_blank" rel="noopener noreferrer" />
              }
            >
              Falar no WhatsApp
            </Button>
          )}
          {selecionada && selecionada.status !== "cancelada" && !confirmandoCancelamento && (
            <Button
              variant="ghost"
              className="w-full text-destructive hover:text-destructive"
              onClick={() => setConfirmandoCancelamento(true)}
            >
              {selecionada.uso_interno ? "Liberar horário" : "Cancelar reserva"}
            </Button>
          )}
          {selecionada && selecionada.status !== "cancelada" && confirmandoCancelamento && (
            <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
              <p className="font-medium text-red-800">
                {selecionada.uso_interno ? "Liberar este horário?" : "Cancelar esta reserva?"}
              </p>
              <p className="text-xs text-red-700">
                {selecionada.uso_interno
                  ? "O horário volta a ficar disponível para os clientes."
                  : selecionada.pago
                    ? `O cliente verá a reserva como cancelada pelo anfitrião, com o aviso para entrar em contato sobre o estorno integral de ${formatCurrency(selecionada.valor + selecionada.valorItens)} (sala e itens). Depois de devolver, marque em Financeiro › Estornos.`
                    : "O cliente verá a reserva como cancelada pelo anfitrião e a cobrança pendente será cancelada."}
              </p>
              {erroCancelar && <p className="text-xs font-medium text-destructive">{erroCancelar}</p>}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={cancelandoReserva}
                  onClick={() => setConfirmandoCancelamento(false)}
                >
                  Voltar
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  disabled={cancelandoReserva}
                  onClick={cancelarReserva}
                >
                  {cancelandoReserva
                    ? "Cancelando..."
                    : selecionada.uso_interno
                      ? "Liberar"
                      : "Confirmar cancelamento"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ReservaInternaDialog
        open={reservandoInterna}
        onOpenChange={setReservandoInterna}
        salas={salasAtivas}
        reservas={reservas}
        diaInicial={diaCalendario}
        onCriada={adicionarReservaInterna}
      />

      <Dialog open={termosModeloOpen} onOpenChange={setTermosModeloOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Contrato de locação — modelo</DialogTitle>
            <DialogDescription>
              Documento de exemplo da plataforma, usado enquanto o espaço não
              enviar um contrato próprio.
            </DialogDescription>
          </DialogHeader>
          <pre className="whitespace-pre-wrap font-sans text-xs text-muted-foreground">
            {termosContratoExemplo}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
    </div>
  );
}
