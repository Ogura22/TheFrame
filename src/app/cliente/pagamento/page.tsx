"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Estado =
  | { tipo: "verificando" }
  | { tipo: "pago" }
  | { tipo: "aguardando"; url: string | null }
  | { tipo: "cancelada" }
  | { tipo: "erro"; mensagem: string };

const INTERVALO_MS = 4000;
const TENTATIVAS = 15; // ~1 minuto esperando o Asaas confirmar

function RetornoPagamento() {
  const reservaId = useSearchParams().get("reserva");
  const [estado, setEstado] = useState<Estado>({ tipo: "verificando" });

  useEffect(() => {
    if (!reservaId) return;
    let ativo = true;
    let tentativas = 0;

    async function verificar() {
      const resposta = await fetch(`/api/pagamentos/status?reserva=${reservaId}`).catch(() => null);
      const corpo = (await resposta?.json().catch(() => null)) as
        | { pago?: boolean; status?: string; url?: string | null; erro?: string }
        | null;
      if (!ativo) return;

      if (!resposta?.ok || !corpo) {
        setEstado({ tipo: "erro", mensagem: corpo?.erro ?? "Não foi possível verificar o pagamento." });
      } else if (corpo.pago && corpo.status === "confirmada") {
        setEstado({ tipo: "pago" });
      } else if (corpo.status === "cancelada") {
        setEstado({ tipo: "cancelada" });
      } else {
        setEstado({ tipo: "aguardando", url: corpo.url ?? null });
        if (++tentativas < TENTATIVAS) setTimeout(verificar, INTERVALO_MS);
      }
    }

    verificar();
    return () => {
      ativo = false;
    };
  }, [reservaId]);

  if (!reservaId) {
    return <Mensagem titulo="Reserva não informada" texto="Abra a reserva em Minhas reservas." />;
  }

  switch (estado.tipo) {
    case "verificando":
      return <Mensagem titulo="Verificando pagamento..." texto="Só um instante." />;
    case "pago":
      return (
        <Mensagem
          selo="Reserva confirmada"
          titulo="Pagamento aprovado!"
          texto="Sua reserva está confirmada. Você encontra os detalhes em Minhas reservas."
        />
      );
    case "aguardando":
      return (
        <Mensagem
          selo="Aguardando pagamento"
          titulo="Ainda não recebemos a confirmação"
          texto="Se você já pagou, a confirmação chega em instantes e esta página atualiza sozinha. O horário fica reservado por 30 minutos."
          urlPagamento={estado.url}
        />
      );
    case "cancelada":
      return (
        <Mensagem
          titulo="Reserva expirada"
          texto="O prazo para pagamento acabou e o horário foi liberado. Se você pagou, a clínica fará o estorno ou confirmará sua reserva."
        />
      );
    case "erro":
      return <Mensagem titulo="Algo deu errado" texto={estado.mensagem} />;
  }
}

function Mensagem({
  selo,
  titulo,
  texto,
  urlPagamento,
}: {
  selo?: string;
  titulo: string;
  texto: string;
  urlPagamento?: string | null;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
      {selo && <Badge className="mb-4">{selo}</Badge>}
      <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
      <p className="mt-2 text-muted-foreground">{texto}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        {urlPagamento && (
          <Button render={<a href={urlPagamento} />}>Ir para o pagamento</Button>
        )}
        <Button variant="outline" render={<Link href="/cliente/reservas" />}>
          Minhas reservas
        </Button>
      </div>
    </div>
  );
}

export default function PaginaRetornoPagamento() {
  return (
    <Suspense>
      <RetornoPagamento />
    </Suspense>
  );
}
