import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assinaturaAtual, sincronizarAssinatura } from "@/lib/assinaturas";

// Confere a assinatura do cliente direto no Asaas. Garantia para quando o
// webhook atrasa ou não alcança o app (em localhost ele nunca chega).
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });

  const admin = createAdminClient();
  const atual = await assinaturaAtual(admin, user.id);
  if (atual && atual.status !== "ativa") {
    await sincronizarAssinatura(admin, atual).catch((e) =>
      console.error("Falha ao consultar assinatura no Asaas:", e)
    );
  }
  const depois = await assinaturaAtual(admin, user.id);
  return NextResponse.json({ status: depois?.status ?? null, url: depois?.pagamento_url ?? null });
}
