"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { cn } from "@/lib/utils";
import {
  comissaoLabelPorTipoDb,
  tiposPlanoInfoDb,
  type AssinaturaDb,
  type ItemDb,
  type PlanoDb,
} from "@/lib/db-types";
import { useEspaco } from "@/lib/espaco-context";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency } from "@/lib/mock-data";
import { toISODate } from "@/lib/agenda-types";

type Acao =
  | { tipo: "assinar"; plano: PlanoDb }
  | { tipo: "trocar"; plano: PlanoDb }
  | { tipo: "manter"; plano: PlanoDb }
  | { tipo: "cancelar" };

function dataBr(iso: string | null | undefined) {
  return iso ? iso.split("-").reverse().join("/") : "o fim do ciclo";
}

async function buscarDados(espacoId: string) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [planosRes, itensRes, assinaturaRes, perfilRes] = await Promise.all([
    supabase.from("planos").select("*").eq("espaco_id", espacoId).order("tipo"),
    supabase.from("itens").select("*").eq("espaco_id", espacoId),
    user
      ? supabase
          .from("assinaturas")
          .select("*")
          .eq("cliente_id", user.id)
          .in("status", ["pendente", "ativa", "inadimplente"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    user
      ? supabase.from("perfis").select("cpf").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  let assinatura = (assinaturaRes.data ?? null) as AssinaturaDb | null;
  // Cancelamento agendado cujo ciclo já acabou: não vale mais.
  if (assinatura?.encerra_em && assinatura.encerra_em <= toISODate(new Date())) {
    assinatura = null;
  }
  // Planos ocultos pelo espaço só aparecem para quem já assina (ou vai assinar).
  const meus = [assinatura?.plano_id, assinatura?.proximo_plano_id];
  return {
    planos: ((planosRes.data ?? []) as PlanoDb[]).filter((p) => p.ativo || meus.includes(p.id)),
    itens: (itensRes.data ?? []) as ItemDb[],
    assinatura,
    temCpf: !!(perfilRes.data as { cpf: string | null } | null)?.cpf,
  };
}

export function PlanosConteudo() {
  const { espacoId } = useEspaco();
  const [planos, setPlanos] = useState<PlanoDb[]>([]);
  const [itens, setItens] = useState<ItemDb[]>([]);
  // Assinatura em andamento: aguardando 1º pagamento, ativa ou em atraso.
  const [atual, setAtual] = useState<AssinaturaDb | null>(null);
  const [temCpf, setTemCpf] = useState(true);
  const [cpf, setCpf] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [acao, setAcao] = useState<Acao | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(
    async (sincronizar: boolean) => {
      const aplicar = (d: Awaited<ReturnType<typeof buscarDados>>) => {
        setPlanos(d.planos);
        setItens(d.itens);
        setAtual(d.assinatura);
        setTemCpf(d.temCpf);
        setCarregando(false);
      };
      const dados = await buscarDados(espacoId);
      aplicar(dados);

      // Voltando do pagamento (ou webhook atrasado): confere no Asaas.
      const a = dados.assinatura;
      if (sincronizar && a && a.status !== "ativa") {
        const r = await fetch("/api/planos/status").catch(() => null);
        const s = (await r?.json().catch(() => null)) as { status?: string } | null;
        if (s?.status !== a.status) aplicar(await buscarDados(espacoId));
      }
    },
    [espacoId]
  );

  useEffect(() => {
    carregar(true);
  }, [carregar]);

  // Voltou para esta aba (o pagamento foi feito na outra): confere no Asaas.
  const aguardandoPagamento = atual?.status === "pendente";
  useEffect(() => {
    if (!aguardandoPagamento) return;
    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregar(true);
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [aguardandoPagamento, carregar]);

  if (carregando) {
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        Carregando...
      </p>
    );
  }

  if (planos.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Nenhum plano disponível ainda.
      </p>
    );
  }

  const avulso = planos.find((p) => p.tipo === "avulso");
  const vigente = atual?.status === "ativa" ? atual : null;
  const planoAtualId = vigente?.plano_id ?? avulso?.id ?? null;
  const nomePlano = (id: string | null | undefined) => planos.find((p) => p.id === id)?.nome ?? "";

  async function executar() {
    if (!acao) return;
    setEnviando(true);
    setErro(null);
    const ehCancelar = acao.tipo === "cancelar";
    // A fatura do Asaas abre em outra aba. A aba é aberta já no clique (antes
    // de esperar o servidor), senão o navegador bloqueia como pop-up.
    const novaAba = acao.tipo === "assinar" ? window.open("", "_blank") : null;
    const resposta = await fetch(ehCancelar ? "/api/planos/cancelar" : "/api/planos/assinar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: ehCancelar
        ? undefined
        : JSON.stringify({ planoId: acao.plano.id, cpf: temCpf ? undefined : cpf }),
    }).catch(() => null);
    const corpo = (await resposta?.json().catch(() => null)) as
      | { modo?: string; url?: string | null; mensagem?: string; encerraEm?: string; erro?: string }
      | null;
    setEnviando(false);

    if (!resposta?.ok || !corpo) {
      novaAba?.close();
      setErro(corpo?.erro ?? "Não foi possível concluir agora. Tente novamente.");
      return;
    }
    if (corpo.modo === "pagamento" && corpo.url) {
      if (novaAba && !novaAba.closed) {
        novaAba.location.href = corpo.url;
      } else {
        // Pop-up bloqueado: segue na mesma aba.
        window.location.href = corpo.url;
        return;
      }
      setAcao(null);
      setAviso("O pagamento foi aberto em uma nova aba. Depois de pagar, volte para esta tela.");
      await carregar(false);
      return;
    }
    novaAba?.close();
    setAcao(null);
    setAviso(
      corpo.mensagem ??
        (corpo.modo === "agendado" && ehCancelar
          ? `Plano cancelado. Ele continua valendo até ${dataBr(corpo.encerraEm)}.`
          : corpo.modo === "cancelada"
            ? "Assinatura cancelada."
            : null)
    );
    await carregar(false);
  }

  function botaoDoPlano(p: PlanoDb) {
    const ehAtual = p.id === planoAtualId;
    if (p.tipo === "fixo") {
      return { label: "Sob consulta", disabled: true, variant: "outline" as const };
    }
    if (ehAtual) {
      if (vigente?.proximo_plano_id) {
        return {
          label: "Manter este plano",
          variant: "outline" as const,
          onClick: () => setAcao({ tipo: "manter", plano: p }),
        };
      }
      return { label: "Plano atual", disabled: true, variant: "outline" as const };
    }
    if (vigente?.encerra_em) {
      return {
        label: `Disponível a partir de ${dataBr(vigente.encerra_em)}`,
        disabled: true,
        variant: "outline" as const,
      };
    }
    if (p.tipo === "avulso") {
      return { label: "Voltar ao avulso", variant: "outline" as const, onClick: () => setAcao({ tipo: "cancelar" }) };
    }
    if (vigente?.proximo_plano_id === p.id) {
      return {
        label: `Começa em ${dataBr(vigente.proxima_cobranca)}`,
        disabled: true,
        variant: "outline" as const,
      };
    }
    if (vigente) {
      return { label: "Trocar para este plano", onClick: () => setAcao({ tipo: "trocar", plano: p }) };
    }
    if (atual?.status === "pendente" && atual.plano_id === p.id) {
      return { label: "Pagar 1ª mensalidade", onClick: () => setAcao({ tipo: "assinar", plano: p }) };
    }
    return { label: "Assinar este plano", onClick: () => setAcao({ tipo: "assinar", plano: p }) };
  }

  return (
    <div>
      {aviso && (
        <p className="mb-6 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {aviso}
        </p>
      )}

      {atual?.status === "pendente" && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex items-center gap-2">
            <CreditCard className="size-4 shrink-0" />
            Falta pagar a 1ª mensalidade do plano {nomePlano(atual.plano_id)} para ativá-lo.
          </span>
          <span className="flex gap-2">
            {atual.pagamento_url && (
              <Button
                size="sm"
                render={<a href={atual.pagamento_url} target="_blank" rel="noopener noreferrer" />}
              >
                Pagar agora
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => carregar(true)}>
              Já paguei
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAcao({ tipo: "cancelar" })}>
              Desistir
            </Button>
          </span>
        </div>
      )}

      {atual?.status === "inadimplente" && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            A mensalidade do plano {nomePlano(atual.plano_id)} não foi paga. Enquanto isso, valem
            as regras do avulso; o Asaas tentará cobrar o cartão de novo.
          </span>
          <Button size="sm" variant="ghost" onClick={() => setAcao({ tipo: "cancelar" })}>
            Cancelar plano
          </Button>
        </div>
      )}

      {vigente && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm shadow-sm">
          <div className="space-y-0.5">
            <p className="font-medium">
              Plano {nomePlano(vigente.plano_id)} ativo
              {vigente.horas_restantes !== null && (
                <span className="font-normal text-muted-foreground">
                  {" "}· {vigente.horas_restantes}h restantes neste ciclo
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {vigente.encerra_em
                ? `Cancelado: vale até ${dataBr(vigente.encerra_em)}. Depois você volta ao avulso, sem novas cobranças.`
                : vigente.proximo_plano_id
                  ? `A partir de ${dataBr(vigente.proxima_cobranca)} seu plano passa a ser ${nomePlano(vigente.proximo_plano_id)}.`
                  : `Próxima cobrança no cartão em ${dataBr(vigente.proxima_cobranca)}.`}
            </p>
          </div>
          {!vigente.encerra_em && (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={() => setAcao({ tipo: "cancelar" })}
            >
              Cancelar plano
            </Button>
          )}
        </div>
      )}

      <div
        className={cn(
          "grid items-stretch gap-4",
          planos.length >= 3 ? "md:grid-cols-3" : planos.length === 2 ? "md:grid-cols-2" : "mx-auto max-w-sm"
        )}
      >
        {planos.map((p) => {
          const ehAtual = p.id === planoAtualId;
          const info = tiposPlanoInfoDb[p.tipo];
          const botao = botaoDoPlano(p);
          const nomesItens = (p.itens_inclusos_ids ?? [])
            .map((id) => itens.find((i) => i.id === id)?.nome)
            .filter(Boolean);
          const caracteristicas = [
            p.horas_incluidas ? `${p.horas_incluidas}h incluídas por mês` : null,
            p.tipo === "flex" ? "Horas extras pelo valor normal da sala" : null,
            p.recorrencia
              ? `Toda ${p.recorrencia.diaSemana.toLowerCase()}, ${p.recorrencia.horaInicio}–${p.recorrencia.horaFim} · ${p.recorrencia.sala}`
              : null,
            nomesItens.length ? `Inclui ${nomesItens.join(", ")}` : null,
            `Mínimo de ${p.horas_minimas}h por reserva`,
            p.horas_antecedencia_remarcacao !== null
              ? `Remarcação grátis até ${p.horas_antecedencia_remarcacao}h antes`
              : "Remarcação conforme a política do espaço",
            p.tipo === "avulso"
              ? "Sem compromisso mensal"
              : p.tipo === "fixo"
                ? "Contratação direto com o espaço"
                : "Mensalidade no cartão, cancele quando quiser",
          ].filter((c): c is string => !!c);

          return (
            <div
              key={p.id}
              className={cn(
                "relative flex flex-col rounded-xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md",
                ehAtual && "border-brand ring-2 ring-brand"
              )}
            >
              {ehAtual && (
                <span className="absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-brand px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                  <Check className="size-3" />
                  Seu plano atual
                </span>
              )}

              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">{p.nome}</h3>
                <Badge variant="secondary" className="text-[10px]">
                  {info.label}
                </Badge>
              </div>
              <p className="mt-1 min-h-10 text-sm text-muted-foreground">{info.descricao}</p>

              <div className="mt-5 flex items-baseline gap-1">
                {p.tipo === "fixo" ? (
                  <span className="text-2xl font-bold tracking-tight">Sob consulta</span>
                ) : p.valor === 0 ? (
                  <span className="text-3xl font-bold tracking-tight">Grátis</span>
                ) : (
                  <>
                    <span className="text-3xl font-bold tracking-tight">{formatCurrency(p.valor)}</span>
                    <span className="text-sm text-muted-foreground">/mês</span>
                  </>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {p.tipo === "avulso"
                  ? "Paga só pelas horas que reservar"
                  : p.tipo === "fixo"
                    ? "Fale com o espaço para contratar"
                    : "Renovação automática todo mês"}
              </p>

              <Button
                className="mt-5 w-full"
                variant={botao.variant ?? "default"}
                disabled={botao.disabled || enviando}
                onClick={botao.onClick}
              >
                {botao.label}
              </Button>

              <ul className="mt-6 flex-1 space-y-2.5 border-t pt-5 text-sm">
                {caracteristicas.map((c) => (
                  <li key={c} className="flex items-start gap-2">
                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                      <Check className="size-3" />
                    </span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>

              <p className="mt-5 text-[11px] text-muted-foreground">
                Taxas da plataforma nas reservas: {comissaoLabelPorTipoDb(p.tipo)}
              </p>
            </div>
          );
        })}
      </div>

      <Dialog
        open={!!acao}
        onOpenChange={(open) => {
          if (!open) {
            setAcao(null);
            setErro(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          {acao?.tipo === "assinar" && (
            <>
              <DialogHeader>
                <DialogTitle>Assinar {acao.plano.nome}</DialogTitle>
                <DialogDescription>
                  {formatCurrency(acao.plano.valor)}/mês, cobrados no cartão de crédito todo mês até
                  você cancelar.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <p>
                  O pagamento seguro do Asaas abre em uma nova aba, para você informar o cartão e pagar a 1ª
                  mensalidade. O plano é ativado assim que o pagamento for confirmado.
                </p>
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  Ao cancelar, o plano continua valendo até o fim do mês já pago. Não há estorno de
                  mensalidades pagas.
                </p>
                {!temCpf && (
                  <div className="space-y-1.5">
                    <Label htmlFor="cpf-plano">CPF do titular</Label>
                    <Input
                      id="cpf-plano"
                      inputMode="numeric"
                      placeholder="000.000.000-00"
                      value={cpf}
                      onChange={(e) => setCpf(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {acao?.tipo === "trocar" && vigente && (
            <>
              <DialogHeader>
                <DialogTitle>Trocar para {acao.plano.nome}</DialogTitle>
                <DialogDescription>
                  A troca vale a partir de {dataBr(vigente.proxima_cobranca)}, no fim do ciclo já
                  pago.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <p>
                  Até lá, você continua com o plano {nomePlano(vigente.plano_id)}. A partir de{" "}
                  {dataBr(vigente.proxima_cobranca)}, a mensalidade passa a ser{" "}
                  {formatCurrency(acao.plano.valor)} no mesmo cartão.
                </p>
                <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Não haverá estorno do valor já pago.
                </p>
              </div>
            </>
          )}

          {acao?.tipo === "manter" && vigente && (
            <DialogHeader>
              <DialogTitle>Manter o plano {acao.plano.nome}</DialogTitle>
              <DialogDescription>
                A troca agendada para {dataBr(vigente.proxima_cobranca)} é desfeita e você continua
                no plano atual.
              </DialogDescription>
            </DialogHeader>
          )}

          {acao?.tipo === "cancelar" && (
            <>
              <DialogHeader>
                <DialogTitle>Cancelar plano {nomePlano(atual?.plano_id)}</DialogTitle>
                <DialogDescription>
                  {vigente
                    ? `Seu plano continua valendo até ${dataBr(vigente.proxima_cobranca)}. Depois você volta ao avulso e não haverá novas cobranças.`
                    : "A assinatura é encerrada e a cobrança em aberto, removida."}
                </DialogDescription>
              </DialogHeader>
              {vigente && (
                <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Não haverá estorno do valor já pago.
                </p>
              )}
            </>
          )}

          {erro && <p className="text-sm text-destructive">{erro}</p>}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setAcao(null)} disabled={enviando}>
              Voltar
            </Button>
            <Button
              variant={acao?.tipo === "cancelar" ? "destructive" : "default"}
              disabled={
                enviando ||
                (acao?.tipo === "assinar" && !temCpf && cpf.replace(/\D/g, "").length !== 11)
              }
              onClick={executar}
            >
              {enviando
                ? "Aguarde..."
                : acao?.tipo === "assinar"
                  ? "Abrir pagamento"
                  : acao?.tipo === "trocar"
                    ? "Confirmar troca"
                    : acao?.tipo === "manter"
                      ? "Manter plano"
                      : "Cancelar plano"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
