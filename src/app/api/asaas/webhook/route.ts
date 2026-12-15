import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  cancelarPorFaltaDePagamento,
  confirmarPagamento,
  registrarEstorno,
} from "@/lib/pagamentos";
import {
  confirmarPagamentoAssinatura,
  registrarAtrasoAssinatura,
  registrarEstornoAssinatura,
} from "@/lib/assinaturas";

// Configure no painel do Asaas (Integrações → Webhooks):
//   URL:   https://<seu-dominio>/api/asaas/webhook
//   Token: o mesmo valor de ASAAS_WEBHOOK_TOKEN
//   Eventos de cobrança.

function tokenConfere(recebido: string | null) {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!tokenConfere(request.headers.get("asaas-access-token"))) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  const evento = (await request.json().catch(() => null)) as {
    event?: string;
    payment?: { id?: string; subscription?: string | null; dueDate?: string | null };
  } | null;
  const paymentId = evento?.payment?.id;
  if (!evento?.event || !paymentId) return NextResponse.json({ ok: true });

  const admin = createAdminClient();
  const subscription = evento.payment?.subscription;
  try {
    // Mensalidade de plano (cobrança gerada por uma assinatura do Asaas).
    if (subscription) {
      switch (evento.event) {
        case "PAYMENT_RECEIVED":
        case "PAYMENT_CONFIRMED":
          await confirmarPagamentoAssinatura(admin, {
            id: paymentId,
            subscription,
            dueDate: evento.payment?.dueDate,
          });
          break;
        case "PAYMENT_OVERDUE":
          await registrarAtrasoAssinatura(admin, subscription);
          break;
        case "PAYMENT_REFUNDED":
          await registrarEstornoAssinatura(admin, subscription);
          break;
      }
      return NextResponse.json({ ok: true });
    }

    switch (evento.event) {
      case "PAYMENT_RECEIVED":
      case "PAYMENT_CONFIRMED":
        await confirmarPagamento(admin, paymentId);
        break;
      case "PAYMENT_OVERDUE":
      case "PAYMENT_DELETED":
        await cancelarPorFaltaDePagamento(admin, paymentId);
        break;
      case "PAYMENT_REFUNDED":
        await registrarEstorno(admin, paymentId);
        break;
    }
  } catch (e) {
    // Erro 500 faz o Asaas reenviar o evento depois.
    console.error(`Falha ao processar webhook ${evento.event}:`, e);
    return NextResponse.json({ erro: "Falha ao processar." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
