import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assinaturaAtual, removerNoAsaas } from "@/lib/assinaturas";
import { hojeBrasil } from "@/lib/pagamentos";

// Cancela o plano pago (volta ao avulso) no fim do ciclo, sem estorno.
// A assinatura do Asaas é removida já: assim a mensalidade seguinte, que o
// Asaas gera com até 40 dias de antecedência, é apagada e não é cobrada.
// O plano continua valendo até proxima_cobranca.
//
// POST

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Sessão expirada. Faça login de novo.", 401);

  const admin = createAdminClient();
  const atual = await assinaturaAtual(admin, user.id);
  if (!atual) return erro("Você não tem plano pago.");
  if (atual.encerra_em) return erro("Seu plano já está cancelado.");

  try {
    await removerNoAsaas(atual.asaas_subscription_id);
  } catch (e) {
    console.error("Falha ao remover assinatura no Asaas:", e);
    return erro("Não foi possível cancelar agora. Tente novamente.", 502);
  }

  // Ainda não paga (ou em atraso): não há ciclo pago a respeitar.
  if (atual.status !== "ativa") {
    await admin.from("assinaturas").update({ status: "cancelada" }).eq("id", atual.id);
    return NextResponse.json({ modo: "cancelada" });
  }

  const encerraEm = atual.proxima_cobranca ?? hojeBrasil();
  await admin
    .from("assinaturas")
    .update({ encerra_em: encerraEm, proximo_plano_id: null })
    .eq("id", atual.id);

  const { data: cliente } = await admin.from("perfis").select("nome").eq("id", user.id).maybeSingle();
  if (atual.planos) {
    await admin.from("notificacoes").insert({
      espaco_id: atual.planos.espaco_id,
      tipo: "pagamento",
      titulo: "Plano cancelado pelo cliente",
      descricao: `${cliente?.nome ?? "Cliente"} cancelou o plano ${atual.planos.nome}. Vale até ${encerraEm.split("-").reverse().join("/")}.`,
    });
  }

  return NextResponse.json({ modo: "agendado", encerraEm });
}
