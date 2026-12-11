"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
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
import { formatCurrency } from "@/lib/mock-data";
import type { EspacoDb, ReservaDb, SalaDb } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/client";
import { definirAprovacaoEspaco } from "./espacos/actions";

function horasEntre(a: string, b: string) {
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  return (h2 * 60 + m2 - (h1 * 60 + m1)) / 60;
}

export default function AdminPage() {
  const [espacos, setEspacos] = useState<EspacoDb[]>([]);
  const [salas, setSalas] = useState<SalaDb[]>([]);
  const [reservas, setReservas] = useState<ReservaDb[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from("espacos").select("*").order("created_at"),
      supabase.from("salas").select("*"),
      supabase.from("reservas").select("*").neq("status", "cancelada"),
    ]).then(([espacosRes, salasRes, reservasRes]) => {
      setEspacos(espacosRes.data ?? []);
      setSalas(salasRes.data ?? []);
      setReservas(reservasRes.data ?? []);
      setCarregando(false);
    });
  }, []);

  const [atualizando, setAtualizando] = useState<string | null>(null);

  async function aprovar(id: string, aprovacao: "aprovado" | "rejeitado") {
    setAtualizando(id);
    const res = await definirAprovacaoEspaco(id, aprovacao);
    setAtualizando(null);
    if (res.ok) {
      setEspacos((lista) =>
        lista.map((e) => (e.id === id ? { ...e, aprovacao } : e))
      );
    }
  }

  function resumoEspaco(espacoId: string) {
    const doEspaco = reservas.filter((r) => r.espaco_id === espacoId);
    const horas = doEspaco.reduce(
      (acc, r) => acc + horasEntre(r.hora_inicio.slice(0, 5), r.hora_fim.slice(0, 5)),
      0
    );
    const faturamentoBruto = doEspaco.reduce((acc, r) => acc + r.valor, 0);
    return { horas, faturamentoBruto, comissao: faturamentoBruto * 0.08 };
  }

  const faturamentoTotal = reservas.reduce((acc, r) => acc + r.valor, 0);
  const comissaoTotal = faturamentoTotal * 0.08;
  const horasTotal = reservas.reduce(
    (acc, r) => acc + horasEntre(r.hora_inicio.slice(0, 5), r.hora_fim.slice(0, 5)),
    0
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Administração do sistema
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Visão consolidada de todos os espaços na plataforma
        </p>
      </div>

      <Tabs defaultValue="espacos" className="mt-8">
        <TabsList>
          <TabsTrigger value="espacos">Espaços</TabsTrigger>
          <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
        </TabsList>

        <TabsContent value="espacos" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">Espaços cadastrados</CardTitle>
                <CardDescription>
                  {espacos.filter((e) => e.aprovacao === "aprovado").length} ativo(s) na plataforma
                  {espacos.some((e) => e.aprovacao === "pendente") &&
                    ` · ${espacos.filter((e) => e.aprovacao === "pendente").length} aguardando aprovação`}
                </CardDescription>
              </div>
              <Button size="sm" render={<Link href="/admin/espacos/nova" />}>
                Novo espaço
              </Button>
            </CardHeader>
            <CardContent>
              {carregando && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Carregando...
                </p>
              )}
              {!carregando && espacos.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum espaço cadastrado ainda.
                </p>
              )}
              {!carregando && espacos.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Espaço</TableHead>
                      <TableHead>Documento</TableHead>
                      <TableHead>Cidade</TableHead>
                      <TableHead>Salas</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Checkout</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {espacos.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.nome}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {c.documento}
                        </TableCell>
                        <TableCell>{c.cidade}</TableCell>
                        <TableCell>
                          {salas.filter((s) => s.espaco_id === c.id).length}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              c.aprovacao === "aprovado"
                                ? "default"
                                : c.aprovacao === "pendente"
                                  ? "secondary"
                                  : "destructive"
                            }
                          >
                            {c.aprovacao}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              c.checkout === "automatico" ? "default" : "secondary"
                            }
                          >
                            {c.checkout === "automatico" ? "automático" : "com confirmação"}
                          </Badge>
                        </TableCell>
                        <TableCell className="space-x-2 whitespace-nowrap">
                          {c.aprovacao === "pendente" && (
                            <>
                              <Button
                                size="sm"
                                disabled={atualizando === c.id}
                                onClick={() => aprovar(c.id, "aprovado")}
                              >
                                Aprovar
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={atualizando === c.id}
                                onClick={() => aprovar(c.id, "rejeitado")}
                              >
                                Rejeitar
                              </Button>
                            </>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            render={<Link href={`/admin/espacos/${c.id}`} />}
                          >
                            Editar
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="financeiro" className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Faturamento bruto total</CardDescription>
                <CardTitle className="text-2xl">
                  {formatCurrency(faturamentoTotal)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Receita da plataforma (8%)</CardDescription>
                <CardTitle className="text-2xl">
                  {formatCurrency(comissaoTotal)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Horas locadas no período</CardDescription>
                <CardTitle className="text-2xl">{horasTotal}h</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Retorno por espaço</CardTitle>
              <CardDescription>
                Filtros de dia, semana, mês e período customizado entram no V2.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Espaço</TableHead>
                    <TableHead>Horas locadas</TableHead>
                    <TableHead>Faturamento bruto</TableHead>
                    <TableHead>Comissão plataforma</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {espacos.map((c) => {
                    const r = resumoEspaco(c.id);
                    return (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.nome}</TableCell>
                        <TableCell>{r.horas}h</TableCell>
                        <TableCell>{formatCurrency(r.faturamentoBruto)}</TableCell>
                        <TableCell>{formatCurrency(r.comissao)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
