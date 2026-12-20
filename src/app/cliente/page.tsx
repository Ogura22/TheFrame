"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, MessageCircle, Users } from "lucide-react";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { SalaCarrossel } from "@/components/sala-carrossel";
import { TimeRangeSlider } from "@/components/time-range-slider";
import { ItemsCatalog, type CatalogItem } from "@/components/items-catalog";
import { TermsGateDialog } from "@/components/terms-acceptance";
import { useCart } from "@/lib/cart-context";
import { useReservation } from "@/lib/reservation-context";
import { useEspaco } from "@/lib/espaco-context";
import { createClient } from "@/lib/supabase/client";
import {
  getAssinaturaVigente,
  getPlanoAtivo,
  horasCobertas,
  type AssinaturaVigente,
} from "@/lib/plano-ativo";
import { useRouter } from "next/navigation";
import {
  HORARIOS_RESERVA,
  PASSO_RESERVA_MIN,
  blocosOcupados,
  formatCurrency,
  formatDuracao,
} from "@/lib/mock-data";
import { toISODate } from "@/lib/agenda-types";
import { calcularReserva, horasEntre } from "@/lib/precos";
import type { ItemDb, MetodoPagamento, PlanoDb, SalaDb } from "@/lib/db-types";

const HORARIOS = HORARIOS_RESERVA;
const PLACEHOLDER_IMG = "https://picsum.photos/seed/item-sem-foto/300/300";

function paraCatalogo(item: ItemDb): CatalogItem {
  return {
    id: item.id,
    nome: item.nome,
    categoria: item.categoria,
    preco: item.preco,
    estoque: item.estoque,
    imagem: item.imagem_url ?? PLACEHOLDER_IMG,
  };
}

function PassoTitulo({ n, titulo }: { n: number; titulo: string }) {
  return (
    <h2 className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
      <span className="flex size-6 items-center justify-center rounded-[3px] bg-primary font-mono text-xs font-semibold text-primary-foreground">
        {n}
      </span>
      {titulo}
    </h2>
  );
}

export default function ClientePage() {
  const { espacoId, espacoNome } = useEspaco();
  const {
    data,
    setData,
    salaId,
    setSalaId,
    range,
    setRange,
    abrirCheckout,
    limparSolicitacaoCheckout,
    reset: resetReserva,
  } = useReservation();
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [itensAbertos, setItensAbertos] = useState(false);
  const [termosOpen, setTermosOpen] = useState(false);
  const [metodo, setMetodo] = useState<MetodoPagamento>("pix");
  const [cpf, setCpf] = useState("");
  const [temCpf, setTemCpf] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { cart: itemsCart, setQty: setItemQty, clear: clearCart } = useCart();

  const [salas, setSalasState] = useState<SalaDb[]>([]);
  const [itens, setItens] = useState<ItemDb[]>([]);
  const [bloqueados, setBloqueados] = useState<string[]>([]);
  const [planoAtivo, setPlanoAtivo] = useState<PlanoDb | null>(null);
  const [assinatura, setAssinatura] = useState<AssinaturaVigente | null>(null);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase
        .from("salas")
        .select("*")
        .eq("espaco_id", espacoId)
        .eq("ativa", true)
        .order("created_at"),
      supabase.from("itens").select("*").eq("espaco_id", espacoId).order("created_at"),
    ]).then(([salasRes, itensRes]) => {
      const listaSalas = salasRes.data ?? [];
      setSalasState(listaSalas);
      setItens(itensRes.data ?? []);
      // Sala guardada que foi desativada: troca pela primeira disponível.
      if ((!salaId || !listaSalas.some((s) => s.id === salaId)) && listaSalas[0]) {
        setSalaId(listaSalas[0].id);
      }
    });

    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      getPlanoAtivo(espacoId, data.user.id).then(setPlanoAtivo);
      getAssinaturaVigente(data.user.id).then(setAssinatura);
      supabase
        .from("perfis")
        .select("cpf")
        .eq("id", data.user.id)
        .single()
        .then(({ data: perfil }) => setTemCpf(!!perfil?.cpf));
    });
  }, [espacoId, salaId, setSalaId]);

  useEffect(() => {
    if (!salaId || !data) return;
    const supabase = createClient();
    // RPC: o RLS só mostra as reservas do próprio cliente; a função devolve
    // os horários ocupados por qualquer pessoa (sem dizer quem).
    supabase
      .rpc("horarios_ocupados", { p_sala_id: salaId, p_dia: toISODate(data) })
      .then(({ data: ocupadas }: { data: { hora_inicio: string; hora_fim: string }[] | null }) => {
        setBloqueados(blocosOcupados(ocupadas ?? []));
        setRange(null);
      });
  }, [salaId, data, setRange]);

  useEffect(() => {
    if (abrirCheckout) {
      setConfirmModalOpen(true);
      limparSolicitacaoCheckout();
    }
  }, [abrirCheckout, limparSolicitacaoCheckout]);

  function abrirConfirmacao() {
    setConfirmModalOpen(true);
  }

  const sala = useMemo(() => salas.find((s) => s.id === salaId), [salas, salaId]);

  const horas = range ? horasEntre(range[0], range[1]) : 0;

  const itensSelecionados = useMemo(
    () =>
      Object.entries(itemsCart)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => ({ item: itens.find((i) => i.id === id)!, qty }))
        .filter((e) => e.item),
    [itemsCart, itens]
  );
  // Plano Flex: horas do pacote cobrem a reserva; só o excedente é cobrado.
  const horasPlano = horasCobertas(assinatura, horas);
  const semCobranca = horas > 0 && horasPlano === horas && itensSelecionados.length === 0;
  const { valorBase, comissao, taxaGateway, itensTotal, totalGeral } =
    calcularReserva(
      horas - horasPlano,
      sala?.valor_hora ?? 0,
      itensSelecionados.map(({ item, qty }) => ({ preco: item.preco, quantidade: qty })),
      metodo
    );
  const nomeMetodo = metodo === "pix" ? "Pix" : "cartão";
  const qtdItens = itensSelecionados.reduce((s, { qty }) => s + qty, 0);

  // O servidor recalcula o valor, cria a reserva (segurando o horário) e a
  // cobrança no Asaas; aqui só levamos o cliente para a página de pagamento.
  async function finalizarReserva() {
    if (!sala || !data || !range) return;
    setEnviando(true);
    setErro(null);

    const resposta = await fetch("/api/pagamentos/reserva", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        salaId: sala.id,
        dia: toISODate(data),
        inicio: range[0],
        fim: range[1],
        metodo,
        cpf: temCpf ? undefined : cpf,
        itens: itensSelecionados.map(({ item, qty }) => ({ id: item.id, quantidade: qty })),
      }),
    }).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as
      | { url?: string; confirmada?: boolean; erro?: string }
      | null;

    // Coberta pelas horas do plano: confirmada sem pagamento.
    if (resposta?.ok && corpo?.confirmada) {
      clearCart();
      resetReserva();
      router.push("/cliente/reservas");
      return;
    }

    if (!resposta?.ok || !corpo?.url) {
      setErro(corpo?.erro ?? "Não foi possível iniciar o pagamento. Tente novamente.");
      setTermosOpen(false);
      setEnviando(false);
      return;
    }

    clearCart();
    resetReserva();
    window.location.href = corpo.url;
  }

  if (salas.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center text-sm text-muted-foreground">
        Esse espaço ainda não cadastrou nenhuma sala disponível para reserva.
      </div>
    );
  }

  const dataLonga = data
    ? data.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "2-digit",
        month: "long",
      })
    : null;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 lg:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Reservar uma sala
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{espacoNome}</p>
        </div>
        <Badge variant="secondary" className="shrink-0">
          Confirmação automática
        </Badge>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="min-w-0 space-y-8">
          <section>
            <PassoTitulo n={1} titulo="Escolha a sala" />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {salas.map((s) => {
                const ativa = s.id === salaId;
                return (
                  <div
                    key={s.id}
                    className={cn(
                      "overflow-hidden rounded-2xl border bg-card transition-all hover:border-foreground/40",
                      ativa && "border-primary ring-2 ring-primary/20"
                    )}
                  >
                  {/* Tocar na foto também escolhe a sala; arrastar passa as fotos. */}
                  <div onClick={() => setSalaId(s.id)} className="cursor-pointer">
                    <SalaCarrossel fotos={s.fotos ?? []} nome={s.nome} />
                  </div>
                  <button
                    type="button"
                    aria-pressed={ativa}
                    onClick={() => setSalaId(s.id)}
                    className="block w-full p-4 text-left"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium leading-snug">{s.nome}</p>
                      {ativa && (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-[3px] bg-brand text-primary-foreground">
                          <Check className="size-3" />
                        </span>
                      )}
                    </div>
                    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="size-4" />
                        {s.capacidade} {s.capacidade === 1 ? "pessoa" : "pessoas"}
                      </span>
                      <span className="font-medium text-foreground">
                        {formatCurrency(s.valor_hora)}/h
                      </span>
                    </div>
                  </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <PassoTitulo n={2} titulo="Escolha o dia" />
            <div className="mt-3 w-fit max-w-full overflow-x-auto rounded-2xl border bg-card p-2">
              <Calendar
                mode="single"
                selected={data}
                onSelect={setData}
                locale={ptBR}
                disabled={{ before: new Date() }}
              />
            </div>
          </section>

          <section>
            <PassoTitulo n={3} titulo="Escolha o horário" />
            <div className="mt-3">
              <TimeRangeSlider
                slots={HORARIOS}
                blocked={bloqueados}
                value={range}
                onChange={setRange}
                minimoHoras={planoAtivo?.horas_minimas ?? 1}
                stepMin={PASSO_RESERVA_MIN}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Toque em um horário para iniciar e em outro para concluir a
                seleção. Os valores são somados automaticamente.
                {planoAtivo && planoAtivo.horas_minimas > 1 && (
                  <>
                    {" "}
                    Seu plano ({planoAtivo.nome}) exige no mínimo{" "}
                    {planoAtivo.horas_minimas}h por reserva.
                  </>
                )}
              </p>
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Resumo da reserva</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Sala</span>
                <span className="text-right font-medium">{sala?.nome ?? "—"}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Dia</span>
                <span className="text-right first-letter:uppercase">{dataLonga ?? "—"}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Horário</span>
                <span>{range ? `${range[0]}–${range[1]}` : "—"}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Duração</span>
                <span>{horas > 0 ? formatDuracao(horas) : "—"}</span>
              </div>
              <Separator className="my-2" />
              {horasPlano > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Horas do plano ({formatDuracao(horasPlano)})</span>
                  <span>Incluso</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  {horasPlano > 0 ? `Horas extras (${formatDuracao(horas - horasPlano)})` : "Valor"} (
                  {formatCurrency(sala?.valor_hora ?? 0)}/h)
                </span>
                <span>{formatCurrency(valorBase)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Taxa de conveniência</span>
                <span>{formatCurrency(comissao)}</span>
              </div>
              {itensTotal > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Itens adicionados</span>
                  <span>{formatCurrency(itensTotal)}</span>
                </div>
              )}
              <div className="flex justify-between text-muted-foreground">
                <span>Taxa de processamento ({nomeMetodo})</span>
                <span>{formatCurrency(taxaGateway)}</span>
              </div>
              <Separator className="my-2" />
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span>{formatCurrency(totalGeral)}</span>
              </div>
              <Button
                size="lg"
                className="mt-3 hidden w-full lg:inline-flex"
                disabled={!range}
                onClick={abrirConfirmacao}
              >
                Reservar
              </Button>
              <a
                href="https://wa.me/5500000000000"
                target="_blank"
                rel="noreferrer"
                className="mt-1 hidden items-center justify-center gap-2 text-xs text-muted-foreground hover:text-foreground lg:flex"
              >
                <MessageCircle className="size-4" />
                Dúvidas? Fale pelo WhatsApp
              </a>
            </CardContent>
          </Card>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/90 shadow-[0_-4px_16px_-8px_rgb(0_0_0_/_0.15)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-lg font-semibold">{formatCurrency(totalGeral)}</p>
          </div>
          <Button size="lg" disabled={!range} onClick={abrirConfirmacao}>
            Reservar
          </Button>
          <a
            href="https://wa.me/5500000000000"
            target="_blank"
            rel="noreferrer"
            aria-label="Falar pelo WhatsApp"
            className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#25D366] text-white"
          >
            <MessageCircle className="size-5" />
          </a>
        </div>
      </div>

      <Dialog open={confirmModalOpen} onOpenChange={setConfirmModalOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar reserva</DialogTitle>
            <DialogDescription>
              Revise os dados, adicione itens se precisar e conclua o
              pagamento automático.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sala</span>
              <span>{sala?.nome}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Horário</span>
              <span>
                {range?.[0]}–{range?.[1]} ({formatDuracao(horas)})
              </span>
            </div>

            <Separator />

            {horasPlano > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Horas do plano ({formatDuracao(horasPlano)})</span>
                <span>Incluso</span>
              </div>
            )}
            <div className="flex justify-between text-muted-foreground">
              <span>Locação da sala</span>
              <span>{formatCurrency(valorBase)}</span>
            </div>
            {comissao > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Taxa de conveniência</span>
                <span>{formatCurrency(comissao)}</span>
              </div>
            )}
            {itensTotal > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Itens adicionados</span>
                <span>{formatCurrency(itensTotal)}</span>
              </div>
            )}
            {taxaGateway > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Taxa de processamento ({nomeMetodo})</span>
                <span>{formatCurrency(taxaGateway)}</span>
              </div>
            )}
            <div className="flex justify-between font-medium">
              <span>Total a pagar</span>
              <span>{formatCurrency(totalGeral)}</span>
            </div>

            {itensSelecionados.length > 0 && (
              <ul className="space-y-1 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                {itensSelecionados.map(({ item, qty }) => (
                  <li key={item.id} className="flex justify-between">
                    <span>
                      {qty}x {item.nome}
                    </span>
                    <span>{formatCurrency(item.preco * qty)}</span>
                  </li>
                ))}
              </ul>
            )}

            {itens.length > 0 && (
              <>
                <Separator />

                <div>
                  <button
                    type="button"
                    onClick={() => setItensAbertos((a) => !a)}
                    aria-expanded={itensAbertos}
                    className="flex w-full items-center justify-between gap-2 rounded-md py-1 text-left"
                  >
                    <span className="font-medium">
                      Adicionar itens{" "}
                      <span className="font-normal text-muted-foreground">(opcional)</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {qtdItens > 0
                        ? `${qtdItens} ${qtdItens === 1 ? "item" : "itens"} · ${formatCurrency(itensTotal)}`
                        : `${itens.length} disponíveis`}
                      <ChevronDown
                        className={cn("size-4 transition-transform", itensAbertos && "rotate-180")}
                      />
                    </span>
                  </button>
                  {itensAbertos && (
                    <div className="mt-2">
                      <ItemsCatalog
                        itens={itens.map(paraCatalogo)}
                        cart={itemsCart}
                        onQtyChange={setItemQty}
                        compact
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            <Separator />

            {semCobranca ? (
              <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                Esta reserva é coberta pelas horas do seu plano: não há pagamento.
                Ela é confirmada na hora.
              </p>
            ) : (
            <>
            <div>
              <p className="mb-2 font-medium">Forma de pagamento</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["pix", "Pix", "Aprovação na hora"],
                    ["cartao", "Cartão de crédito", "À vista"],
                  ] as const
                ).map(([valor, titulo, detalhe]) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setMetodo(valor)}
                    className={cn(
                      "rounded-md border px-3 py-2 text-left transition-colors",
                      metodo === valor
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
                <Label htmlFor="cpf-pagamento">CPF do pagador</Label>
                <Input
                  id="cpf-pagamento"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Necessário para emitir a cobrança. Fica salvo no seu perfil.
                </p>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              O horário fica reservado por 30 minutos enquanto você conclui o
              pagamento.
            </p>
            </>
            )}

            {erro && <p className="text-sm text-destructive">{erro}</p>}
          </div>

          <DialogFooter>
            <Button
              disabled={!semCobranca && !temCpf && cpf.replace(/\D/g, "").length !== 11}
              onClick={() => setTermosOpen(true)}
            >
              {semCobranca ? "Confirmar reserva" : "Seguir para o pagamento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TermsGateDialog
        open={termosOpen}
        onOpenChange={setTermosOpen}
        onConfirm={finalizarReserva}
        confirmLabel={
          enviando
            ? semCobranca
              ? "Confirmando..."
              : "Gerando pagamento..."
            : semCobranca
              ? "Aceitar e confirmar"
              : "Aceitar e ir para o pagamento"
        }
      />
    </div>
  );
}
