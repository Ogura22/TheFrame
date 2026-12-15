"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

function proximoMes() {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return toISODate(d);
}

export function PlanosConteudo() {
  const { espacoId } = useEspaco();
  const [planos, setPlanos] = useState<PlanoDb[]>([]);
  const [itens, setItens] = useState<ItemDb[]>([]);
  const [assinaturaAtual, setAssinaturaAtual] = useState<AssinaturaDb | null>(null);
  const [planoAtivoId, setPlanoAtivoId] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    const supabase = createClient();

    async function carregar() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const [planosRes, itensRes, assinaturaRes] = await Promise.all([
        supabase
          .from("planos")
          .select("*")
          .eq("espaco_id", espacoId)
          .eq("ativo", true)
          .order("tipo"),
        supabase.from("itens").select("*").eq("espaco_id", espacoId),
        user
          ? supabase
              .from("assinaturas")
              .select("*")
              .eq("cliente_id", user.id)
              .eq("status", "ativa")
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const listaPlanos = planosRes.data ?? [];
      const avulso = listaPlanos.find((p) => p.tipo === "avulso");

      setPlanos(listaPlanos);
      setItens(itensRes.data ?? []);
      setAssinaturaAtual(assinaturaRes.data ?? null);
      setPlanoAtivoId(assinaturaRes.data?.plano_id ?? avulso?.id ?? null);
      setCarregando(false);
    }

    carregar();
  }, [espacoId]);

  async function assinar(plano: PlanoDb) {
    setProcessando(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setProcessando(false);
      return;
    }

    if (assinaturaAtual) {
      await supabase
        .from("assinaturas")
        .update({ status: "cancelada" })
        .eq("id", assinaturaAtual.id);
    }

    if (plano.tipo === "avulso") {
      setAssinaturaAtual(null);
      setPlanoAtivoId(plano.id);
      setProcessando(false);
      return;
    }

    const { data: nova } = await supabase
      .from("assinaturas")
      .insert({
        cliente_id: user.id,
        plano_id: plano.id,
        horas_restantes: plano.horas_incluidas,
        status: "ativa",
        proxima_cobranca: proximoMes(),
      })
      .select("*")
      .single();

    setAssinaturaAtual(nova ?? null);
    setPlanoAtivoId(plano.id);
    setProcessando(false);
  }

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

  return (
    <div>
      <div
        className={cn(
          "grid items-stretch gap-4",
          planos.length >= 3 ? "md:grid-cols-3" : planos.length === 2 ? "md:grid-cols-2" : "mx-auto max-w-sm"
        )}
      >
        {planos.map((p) => {
          const ativo = p.id === planoAtivoId;
          const info = tiposPlanoInfoDb[p.tipo];
          const nomesItens = (p.itens_inclusos_ids ?? [])
            .map((id) => itens.find((i) => i.id === id)?.nome)
            .filter(Boolean);
          const caracteristicas = [
            p.horas_incluidas ? `${p.horas_incluidas}h incluídas por mês` : null,
            p.recorrencia
              ? `Toda ${p.recorrencia.diaSemana.toLowerCase()}, ${p.recorrencia.horaInicio}–${p.recorrencia.horaFim} · ${p.recorrencia.sala}`
              : null,
            nomesItens.length ? `Inclui ${nomesItens.join(", ")}` : null,
            `Mínimo de ${p.horas_minimas}h por reserva`,
            p.horas_antecedencia_remarcacao !== null
              ? `Remarcação grátis até ${p.horas_antecedencia_remarcacao}h antes`
              : "Remarcação conforme a política do espaço",
            p.tipo === "avulso" ? "Sem compromisso mensal" : "Cobrança mensal no cartão",
          ].filter((c): c is string => !!c);

          return (
            <div
              key={p.id}
              className={cn(
                "relative flex flex-col rounded-xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md",
                ativo && "border-brand ring-2 ring-brand"
              )}
            >
              {ativo && (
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
                {p.tipo === "fixo" && p.valor === 0 ? (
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
                {p.tipo === "avulso" ? "Paga só pelas horas que reservar" : "Renovação automática"}
              </p>

              <Button
                className="mt-5 w-full"
                variant={ativo ? "outline" : "default"}
                disabled={ativo || processando}
                onClick={() => assinar(p)}
              >
                {ativo ? "Plano atual" : p.tipo === "avulso" ? "Usar avulso" : "Assinar este plano"}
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
                Taxas da plataforma: {comissaoLabelPorTipoDb(p.tipo)}
              </p>
            </div>
          );
        })}
      </div>

      {assinaturaAtual && planoAtivoId === assinaturaAtual.plano_id && (
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Próxima cobrança em{" "}
          {assinaturaAtual.proxima_cobranca &&
            new Date(`${assinaturaAtual.proxima_cobranca}T00:00:00`).toLocaleDateString(
              "pt-BR"
            )}
          {assinaturaAtual.horas_restantes !== null &&
            ` · ${assinaturaAtual.horas_restantes}h restantes neste ciclo`}
        </p>
      )}
    </div>
  );
}
