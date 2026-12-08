import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUS_PAGO, consultarCobrancaAsaas } from "@/lib/asaas";
import { cancelarPorFaltaDePagamento, confirmarPagamento } from "@/lib/pagamentos";

// Consulta o Asaas direto. Serve de garantia caso o webhook atrase ou não
// alcance o app (em localhost ele nunca chega).
export async function GET(request: NextRequest) {
  const reservaId = request.nextUrl.searchParams.get("reserva");
  if (!reservaId) return NextResponse.json({ erro: "Reserva não informada." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });

  const admin = createAdminClient();
  const { data: reserva } = await admin
    .from("reservas")
    .select("id, cliente_id, status, pago, asaas_payment_id, pagamento_url, expira_em")
    .eq("id", reservaId)
    .maybeSingle();
  if (!reserva || reserva.cliente_id !== user.id) {
    return NextResponse.json({ erro: "Reserva não encontrada." }, { status: 404 });
  }

  let { status, pago } = reserva;
  if (!pago && reserva.asaas_payment_id) {
    try {
      const cobranca = await consultarCobrancaAsaas(reserva.asaas_payment_id);
      if (STATUS_PAGO.includes(cobranca.status)) {
        const atualizada = await confirmarPagamento(admin, reserva.asaas_payment_id);
        if (atualizada) ({ status, pago } = atualizada);
      } else if (cobranca.status === "OVERDUE") {
        await cancelarPorFaltaDePagamento(admin, reserva.asaas_payment_id);
        status = "cancelada";
      }
    } catch (e) {
      console.error("Falha ao consultar cobrança no Asaas:", e);
    }
  }

  const expirada =
    !pago && status === "pendente" && !!reserva.expira_em && new Date(reserva.expira_em) < new Date();

  return NextResponse.json({
    status: expirada ? "cancelada" : status,
    pago,
    url: !pago && !expirada && status === "pendente" ? reserva.pagamento_url : null,
  });
}
