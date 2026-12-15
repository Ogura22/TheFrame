"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, Users, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/mock-data";
import { COMISSAO_PCT, centavos } from "@/lib/precos";
import type { AssinaturaDb, PlanoDb } from "@/lib/db-types";

export type AssinanteView = AssinaturaDb & {
  perfis: { nome: string; celular: string | null; email: string | null } | null;
};

type Filtro = "todos" | "ativas" | "atraso" | "cancelando" | "aguardando";

function dataBr(iso: string | null | undefined) {
  return iso ? iso.split("-").reverse().join("/") : "—";
}

function situacao(a: AssinanteView) {
  if (a.status === "pendente") return "aguardando" as const;
  if (a.status === "inadimplente") return "atraso" as const;
  if (a.encerra_em) return "cancelando" as const;
  return "ativas" as const;
}

function BadgeSituacao({ a, nomePlano }: { a: AssinanteView; nomePlano: (id: string | null) => string }) {
  switch (situacao(a)) {
    case "aguardando":
      return <Badge variant="secondary">Aguardando 1º pagamento</Badge>;
    case "atraso":
      return <Badge variant="destructive">Mensalidade em atraso</Badge>;
    case "cancelando":
      return (
        <Badge variant="outline" className="border-amber-400 text-amber-800">
          Cancelado · vale até {dataBr(a.encerra_em)}
        </Badge>
      );
    default:
      return a.proximo_plano_id ? (
        <Badge variant="outline" className="border-sky-400 text-sky-800">
          Troca p/ {nomePlano(a.proximo_plano_id)} em {dataBr(a.proxima_cobranca)}
        </Badge>
      ) : (
        <Badge className="bg-emerald-600 text-white">Ativa</Badge>
      );
  }
}

export function AssinantesCard({
  assinaturas,
  planos,
  carregando,
}: {
  assinaturas: AssinanteView[];
  planos: PlanoDb[];
  carregando: boolean;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const nomePlano = (id: string | null) => planos.find((p) => p.id === id)?.nome ?? "—";
  const valorPlano = (id: string | null) => planos.find((p) => p.id === id)?.valor ?? 0;

  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { todos: 0, ativas: 0, atraso: 0, cancelando: 0, aguardando: 0 };
    for (const a of assinaturas) {
      c.todos++;
      c[situacao(a)]++;
    }
    return c;
  }, [assinaturas]);

  // Receita recorrente: mensalidades que seguem sendo cobradas (ativas e não
  // canceladas), já pelo plano do próximo ciclo quando há troca agendada.
  const receitaMensal = assinaturas
    .filter((a) => situacao(a) === "ativas")
    .reduce((s, a) => s + valorPlano(a.proximo_plano_id ?? a.plano_id), 0);
  const receitaEspaco = centavos(receitaMensal * (1 - COMISSAO_PCT));

  const visiveis = assinaturas.filter((a) => filtro === "todos" || situacao(a) === filtro);

  const kpis = [
    { icone: Users, rotulo: "Assinantes ativos", valor: String(contagem.ativas + contagem.cancelando) },
    {
      icone: Wallet,
      rotulo: "Receita mensal recorrente",
      valor: formatCurrency(receitaMensal),
      detalhe: `${formatCurrency(receitaEspaco)} para o espaço (após 8% da plataforma)`,
    },
    { icone: AlertTriangle, rotulo: "Em atraso", valor: String(contagem.atraso), alerta: contagem.atraso > 0 },
    { icone: CalendarClock, rotulo: "Cancelamentos agendados", valor: String(contagem.cancelando) },
  ];

  const filtros: { id: Filtro; rotulo: string }[] = [
    { id: "todos", rotulo: "Todos" },
    { id: "ativas", rotulo: "Ativos" },
    { id: "atraso", rotulo: "Em atraso" },
    { id: "cancelando", rotulo: "Cancelando" },
    { id: "aguardando", rotulo: "Aguardando pagamento" },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Assinantes</CardTitle>
        <CardDescription>
          Clientes com plano pago, cobrados todo mês no cartão pelo Asaas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <div
              key={k.rotulo}
              className={cn(
                "rounded-lg border bg-muted/30 p-3",
                k.alerta && "border-red-300 bg-red-50"
              )}
            >
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <k.icone className="size-3.5" />
                {k.rotulo}
              </p>
              <p className={cn("mt-1 text-xl font-semibold", k.alerta && "text-red-700")}>{k.valor}</p>
              {k.detalhe && <p className="text-[11px] text-muted-foreground">{k.detalhe}</p>}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filtros.map((f) => (
            <button
              key={f.id}
              onClick={() => setFiltro(f.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filtro === f.id
                  ? "border-brand bg-brand text-white"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {f.rotulo}
              <span className="ml-1 opacity-75">{contagem[f.id]}</span>
            </button>
          ))}
        </div>

        {carregando ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Carregando...</p>
        ) : visiveis.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {assinaturas.length === 0
              ? "Nenhum cliente assina um plano ainda."
              : "Nenhum assinante nesta situação."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Cliente</th>
                  <th className="px-3 py-2 font-medium">Plano</th>
                  <th className="px-3 py-2 font-medium">Situação</th>
                  <th className="px-3 py-2 font-medium">Horas restantes</th>
                  <th className="px-3 py-2 font-medium">Próxima cobrança</th>
                  <th className="px-3 py-2 font-medium">Desde</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visiveis.map((a) => (
                  <tr key={a.id} className="align-top">
                    <td className="px-3 py-2.5">
                      <p className="font-medium">{a.perfis?.nome ?? "Cliente"}</p>
                      <p className="text-xs text-muted-foreground">
                        {a.perfis?.celular ?? a.perfis?.email ?? ""}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p>{nomePlano(a.plano_id)}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatCurrency(valorPlano(a.plano_id))}/mês
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <BadgeSituacao a={a} nomePlano={nomePlano} />
                    </td>
                    <td className="px-3 py-2.5">
                      {a.status === "ativa" && a.horas_restantes !== null ? `${a.horas_restantes}h` : "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      {situacao(a) === "ativas" ? dataBr(a.proxima_cobranca) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {new Date(a.created_at).toLocaleDateString("pt-BR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
