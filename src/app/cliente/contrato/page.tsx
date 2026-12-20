"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

interface Aceite {
  id: string;
  tipo: "contrato" | "anexo";
  versao: number | null;
  texto: string | null;
  hash_contrato: string;
  ip: string | null;
  created_at: string;
  contrato_id: string | null;
}

export default function ContratoReservaPage() {
  return (
    <Suspense>
      <ContratoReserva />
    </Suspense>
  );
}

/**
 * Contrato e anexo aceitos numa reserva, exatamente como foram aceitos
 * (texto gravado no momento do aceite). Imprimir → "Salvar como PDF".
 */
function ContratoReserva() {
  const reservaId = useSearchParams().get("reserva");
  const [aceites, setAceites] = useState<Aceite[] | null>(null);

  useEffect(() => {
    if (!reservaId) return;
    const supabase = createClient();
    (async () => {
      const { data: daReserva } = await supabase
        .from("aceites_contrato")
        .select("id, tipo, versao, texto, hash_contrato, ip, created_at, contrato_id")
        .eq("reserva_id", reservaId)
        .order("created_at");
      const lista = (daReserva ?? []) as Aceite[];
      const anexos = lista.filter((a) => a.tipo === "anexo");
      let contrato = lista.find((a) => a.tipo === "contrato");
      // O contrato é aceito uma vez por versão: se foi em outra reserva,
      // busca o aceite daquela versão.
      const contratoId = anexos[0]?.contrato_id;
      if (!contrato && contratoId) {
        const { data } = await supabase
          .from("aceites_contrato")
          .select("id, tipo, versao, texto, hash_contrato, ip, created_at, contrato_id")
          .eq("contrato_id", contratoId)
          .eq("tipo", "contrato")
          .limit(1)
          .maybeSingle();
        contrato = (data as Aceite | null) ?? undefined;
      }
      setAceites([...(contrato ? [contrato] : []), ...anexos]);
    })();
  }, [reservaId]);

  const carregando = !!reservaId && aceites === null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" render={<Link href="/cliente/reservas" />}>
          <ArrowLeft className="size-4" />
          Minhas reservas
        </Button>
        {!!aceites?.length && (
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" />
            Imprimir / salvar PDF
          </Button>
        )}
      </div>

      {carregando && <p className="text-sm text-muted-foreground">Carregando...</p>}

      {!carregando && !aceites?.length && (
        <p className="text-sm text-muted-foreground">
          Esta reserva não tem contrato registrado (o espaço ainda não usava contrato na plataforma
          quando ela foi feita).
        </p>
      )}

      {aceites?.map((a, i) => (
        <section
          key={a.id}
          className={`rounded-md border p-5 print:border-0 print:p-0 ${i > 0 ? "mt-6 print:break-before-page" : ""}`}
        >
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{a.texto}</pre>
          <div className="mt-6 border-t pt-3 text-xs text-muted-foreground">
            <p>
              {a.tipo === "contrato"
                ? `Contrato (versão ${a.versao ?? "-"}) aceito eletronicamente`
                : "Anexo aceito eletronicamente"}{" "}
              em {new Date(a.created_at).toLocaleString("pt-BR")}
              {a.ip ? `, IP ${a.ip}` : ""}.
            </p>
            <p className="break-all">Código de verificação (SHA-256): {a.hash_contrato}</p>
          </div>
        </section>
      ))}
    </div>
  );
}
