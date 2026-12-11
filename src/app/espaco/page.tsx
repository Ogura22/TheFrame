"use client";

import { useEffect, useState } from "react";
import { Link2, List, Upload, FileText } from "lucide-react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { AgendaCalendar } from "@/components/agenda-calendar";
import { WeekView } from "@/components/agenda/week-view";
import { MonthView } from "@/components/agenda/month-view";
import { ViewSwitcher } from "@/components/agenda/view-switcher";
import type { EventoAgenda, ModoVisaoAgenda } from "@/lib/agenda-types";
import { StockManager } from "@/components/stock-manager";
import { ClientesTab } from "@/components/espaco/clientes-tab";
import { SalasTab } from "@/components/espaco/salas-tab";
import { apagarFotosSala } from "@/lib/fotos-salas";
import { MarcaTab } from "@/components/espaco/marca-tab";
import { PoliticaTab } from "@/components/espaco/politica-tab";
import { NotificacoesTab } from "@/components/espaco/notificacoes-tab";
import { PlanosTab } from "@/components/espaco/planos-tab";
import { EstornosCard } from "@/components/espaco/estornos-card";
import { cn } from "@/lib/utils";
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
  materiais: string[];
  valorItens: number;
};

/**
 * Entra no financeiro: reserva paga e não cancelada, ou cancelada pelo
 * cliente no app (o estorno é descontado à parte). Ficam de fora as
 * canceladas automaticamente: substituídas por um reagendamento (o valor
 * passou para a reserva nova) ou pagas depois de o horário ser ocupado.
 */
function contaNoFinanceiro(r: ReservaDb) {
  return r.pago && (r.status !== "cancelada" || !!r.cancelada_em);
}

function reservasParaEventos(reservas: ReservaView[]): EventoAgenda[] {
  return reservas.map((r) => ({
    id: r.id,
    dia: r.dia,
    horaInicio: r.hora_inicio.slice(0, 5),
    horaFim: r.hora_fim.slice(0, 5),
    titulo: r.dr,
    subtitulo: r.sala,
    status: r.status,
  }));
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
  const [visao, setVisao] = useState<"lista" | ModoVisaoAgenda>("dia");
  const [diaCalendario, setDiaCalendario] = useState(new Date());
  const [termosModeloOpen, setTermosModeloOpen] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [arquivoTermos, setArquivoTermos] = useState<string | null>(null);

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
          "*, salas(nome), perfis:cliente_id(nome), reserva_itens(quantidade, preco_unitario, itens(nome))"
        )
        .eq("espaco_id", espacoId)
        .order("dia", { ascending: false });

      type Linha = ReservaDb & {
        salas: { nome: string } | null;
        perfis: { nome: string } | null;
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
          dr: r.perfis?.nome ?? "Cliente",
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
  const pendentes = reservas.filter((r) => !r.pago && r.status !== "cancelada");

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {espacoNome}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Painel da administração do espaço
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border bg-card px-4 py-3 text-sm">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Link2 className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">Link de cadastro para seus clientes</p>
          <p className="text-xs text-muted-foreground">
            Quem se cadastrar por este link fica vinculado ao seu espaço e já
            pode reservar suas salas.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            const url = `${window.location.origin}/cadastro/cliente?espaco=${espacoId}`;
            await navigator.clipboard?.writeText(url).catch(() => null);
            setLinkCopiado(true);
            setTimeout(() => setLinkCopiado(false), 2000);
          }}
        >
          {linkCopiado ? "Link copiado" : "Copiar link"}
        </Button>
      </div>

      <Tabs defaultValue="agenda" className="mt-8">
        <TabsList className="flex w-full justify-start overflow-x-auto">
          <TabsTrigger value="agenda">Agenda</TabsTrigger>
          <TabsTrigger value="salas">Salas</TabsTrigger>
          <TabsTrigger value="clientes">Clientes</TabsTrigger>
          <TabsTrigger value="estoque">Estoque</TabsTrigger>
          <TabsTrigger value="planos">Planos</TabsTrigger>
          <TabsTrigger value="politica">Política</TabsTrigger>
          <TabsTrigger value="notificacoes">Notificações</TabsTrigger>
          <TabsTrigger value="contrato">Contrato</TabsTrigger>
          <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
          <TabsTrigger value="marca">Marca</TabsTrigger>
        </TabsList>

        <TabsContent value="agenda" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">
                  Reservas das salas
                </CardTitle>
                <CardDescription>
                  Clique em uma reserva para ver materiais solicitados.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ViewSwitcher
                  modo={visao === "lista" ? "dia" : visao}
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
            </CardHeader>
            <CardContent>
              {carregandoReservas && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Carregando...
                </p>
              )}
              {!carregandoReservas && visao === "dia" && (
                <AgendaCalendar
                  date={diaCalendario}
                  onDateChange={setDiaCalendario}
                  salas={salas}
                  reservas={reservas.map((r) => ({
                    id: r.id,
                    dr: r.dr,
                    especialidade: "",
                    sala: r.sala,
                    dia: r.dia,
                    horaInicio: r.hora_inicio.slice(0, 5),
                    horaFim: r.hora_fim.slice(0, 5),
                    valor: r.valor,
                    status: r.status,
                    pago: r.pago,
                    materiais: r.materiais,
                  }))}
                  onSelect={(r) =>
                    setSelecionada(reservas.find((x) => x.id === r.id) ?? null)
                  }
                />
              )}
              {!carregandoReservas && (visao === "semana" || visao === "mes") && (
                <>
                  {visao === "semana" ? (
                    <WeekView
                      date={diaCalendario}
                      onDateChange={setDiaCalendario}
                      eventos={reservasParaEventos(reservas)}
                      onSelect={(id) =>
                        setSelecionada(reservas.find((x) => x.id === id) ?? null)
                      }
                    />
                  ) : (
                    <MonthView
                      date={diaCalendario}
                      onDateChange={setDiaCalendario}
                      eventos={reservasParaEventos(reservas)}
                      onSelect={(id) =>
                        setSelecionada(reservas.find((x) => x.id === id) ?? null)
                      }
                      onAbrirDia={(d) => {
                        setDiaCalendario(d);
                        setVisao("dia");
                      }}
                    />
                  )}
                </>
              )}
              {!carregandoReservas && visao === "lista" && (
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
                        onClick={() => setSelecionada(r)}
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
                        <TableCell>{r.pago ? "Sim" : "Não"}</TableCell>
                        <TableCell>
                          <StatusBadge status={r.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {!carregandoReservas && reservas.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhuma reserva ainda.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="salas" className="mt-4">
          <SalasTab
            salas={salas}
            carregando={carregandoSalas}
            onCriar={criarSala}
            onRemover={removerSala}
            onAtualizar={atualizarSala}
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
            <DialogTitle>{selecionada?.dr}</DialogTitle>
            <DialogDescription>
              {selecionada?.sala} · {selecionada?.hora_inicio.slice(0, 5)}–
              {selecionada?.hora_fim.slice(0, 5)}
            </DialogDescription>
          </DialogHeader>
          <div className="text-sm">
            <p className="font-medium">Materiais solicitados</p>
            {selecionada?.materiais.length ? (
              <ul className="mt-2 list-inside list-disc text-muted-foreground">
                {selecionada.materiais.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-muted-foreground">
                Nenhum material solicitado.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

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
  );
}
