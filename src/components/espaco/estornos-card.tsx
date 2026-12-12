"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import type { ReservaDb } from "@/lib/db-types";

type ReservaComEstorno = ReservaDb & { sala: string; dr: string };

function data(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR");
}

/**
 * Estornos devidos a clientes: reservas canceladas pelo cliente (segundo a
 * política) ou pelo próprio espaço (integral). O espaço devolve o
 * valor por fora (Pix, painel do Asaas) e marca aqui; o cliente passa a ver o
 * estorno como realizado em "Minhas reservas".
 */
export function EstornosCard({
  reservas,
  onAtualizada,
}: {
  reservas: ReservaComEstorno[];
  onAtualizada: (id: string, estornoRealizadoEm: string | null) => void;
}) {
  const [filtro, setFiltro] = useState<"pendentes" | "realizados">("pendentes");
  const [confirmando, setConfirmando] = useState<ReservaComEstorno | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const comEstorno = reservas
    .filter((r) => r.status === "cancelada" && (r.valor_estorno ?? 0) > 0)
    .sort((a, b) => (b.cancelada_em ?? "").localeCompare(a.cancelada_em ?? ""));
  const pendentes = comEstorno.filter((r) => !r.estorno_realizado_em);
  const realizados = comEstorno.filter((r) => r.estorno_realizado_em);
  const totalPendente = pendentes.reduce((s, r) => s + (r.valor_estorno ?? 0), 0);
  const visiveis = filtro === "pendentes" ? pendentes : realizados;

  async function marcar(r: ReservaComEstorno, realizado: boolean) {
    setSalvando(true);
    setErro(null);
    const valor = realizado ? new Date().toISOString() : null;
    const { error } = await createClient()
      .from("reservas")
      .update({ estorno_realizado_em: valor })
      .eq("id", r.id);
    setSalvando(false);
    if (error) {
      setErro("Não foi possível salvar. Tente novamente.");
      return;
    }
    onAtualizada(r.id, valor);
    setConfirmando(null);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="text-base">Estornos</CardTitle>
          <CardDescription>
            {pendentes.length > 0
              ? `${pendentes.length} pendente(s), somando ${formatCurrency(totalPendente)}`
              : "Nenhum estorno pendente"}
          </CardDescription>
        </div>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant={filtro === "pendentes" ? "default" : "outline"}
            onClick={() => setFiltro("pendentes")}
          >
            Pendentes ({pendentes.length})
          </Button>
          <Button
            size="sm"
            variant={filtro === "realizados" ? "default" : "outline"}
            onClick={() => setFiltro("realizados")}
          >
            Realizados ({realizados.length})
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {visiveis.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {filtro === "pendentes" ? "Nenhum estorno pendente." : "Nenhum estorno realizado ainda."}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Reserva</TableHead>
                <TableHead>Cancelada em</TableHead>
                <TableHead>Estorno</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.dr}</TableCell>
                  <TableCell>
                    {r.sala} · {new Date(`${r.dia}T00:00:00`).toLocaleDateString("pt-BR")}{" "}
                    {r.hora_inicio.slice(0, 5)}–{r.hora_fim.slice(0, 5)}
                  </TableCell>
                  <TableCell>{r.cancelada_em ? data(r.cancelada_em) : "—"}</TableCell>
                  <TableCell>{formatCurrency(r.valor_estorno ?? 0)}</TableCell>
                  <TableCell>
                    {r.estorno_realizado_em ? (
                      <Badge>Realizado em {data(r.estorno_realizado_em)}</Badge>
                    ) : (
                      <Badge variant="secondary">Pendente</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.estorno_realizado_em ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={salvando}
                        onClick={() => marcar(r, false)}
                      >
                        Desfazer
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => setConfirmando(r)}>
                        Marcar como realizado
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {erro && !confirmando && <p className="mt-2 text-sm text-destructive">{erro}</p>}
      </CardContent>

      <Dialog open={!!confirmando} onOpenChange={(open) => !open && setConfirmando(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar estorno</DialogTitle>
            {confirmando && (
              <DialogDescription>
                Confirme que você já devolveu {formatCurrency(confirmando.valor_estorno ?? 0)} para{" "}
                {confirmando.dr}. O cliente verá o estorno como realizado.
              </DialogDescription>
            )}
          </DialogHeader>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmando(null)}>
              Voltar
            </Button>
            <Button
              disabled={salvando}
              onClick={() => confirmando && marcar(confirmando, true)}
            >
              {salvando ? "Salvando..." : "Estorno realizado"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
