import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AsaasErro, atualizarAssinaturaAsaas } from "@/lib/asaas";
import {
  assinaturaAtual,
  criarAssinaturaComRetorno,
  removerNoAsaas,
  sincronizarAssinatura,
  valorEspacoDoPlano,
} from "@/lib/assinaturas";
import { cpfValido, formatarReais, garantirClienteAsaas, hojeBrasil } from "@/lib/pagamentos";
import type { PlanoDb } from "@/lib/db-types";

// Assinar um plano pago (Flex) ou trocar de plano.
// - Sem plano pago: cria a assinatura no Asaas (cartão, mensal) e devolve a
//   fatura da 1ª mensalidade. O plano só vale depois do pagamento.
// - Com plano pago: a troca vale no próximo ciclo. A assinatura do Asaas
//   passa a cobrar o novo valor a partir da próxima mensalidade; sem estorno.
//
// POST { planoId, cpf? }

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

function dataBr(iso: string | null) {
  return iso ? iso.split("-").reverse().join("/") : "o fim do ciclo";
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Sessão expirada. Faça login de novo.", 401);

  const corpo = (await request.json().catch(() => null)) as
    | { planoId?: string; cpf?: string }
    | null;
  if (!corpo?.planoId) return erro("Plano não informado.");

  const admin = createAdminClient();
  const { data: perfil } = await admin
    .from("perfis")
    .select("id, tipo, espaco_id, nome, email, celular, cpf, asaas_customer_id")
    .eq("id", user.id)
    .single();
  if (!perfil || perfil.tipo !== "cliente") return erro("Apenas clientes assinam planos.", 403);

  const { data: planoDb } = await admin
    .from("planos")
    .select("*, espacos(asaas_wallet_id)")
    .eq("id", corpo.planoId)
    .maybeSingle();
  const plano = planoDb as (PlanoDb & { espacos: { asaas_wallet_id: string | null } | null }) | null;
  if (!plano || plano.espaco_id !== perfil.espaco_id || !plano.ativo) {
    return erro("Plano não encontrado.", 404);
  }
  if (plano.tipo === "avulso") return erro("Para voltar ao avulso, cancele o plano atual.");
  if (plano.tipo === "fixo") return erro("O plano Fixo é sob consulta: fale com o espaço.");
  if (!(plano.valor > 0)) return erro("Este plano não tem mensalidade configurada.");

  const carteira = plano.espacos?.asaas_wallet_id;
  if (!carteira) return erro("Este espaço ainda não configurou o recebimento de pagamentos online.");

  const descricao = `Plano ${plano.nome}`;
  const atual = await assinaturaAtual(admin, user.id);

  // ---------- Já tem plano pago: troca no próximo ciclo ----------
  if (atual?.status === "ativa") {
    if (atual.encerra_em) {
      return erro(
        `Seu plano foi cancelado e vale até ${dataBr(atual.encerra_em)}. Depois dessa data você pode assinar outro plano.`
      );
    }
    const voltandoAoAtual = atual.plano_id === plano.id;
    if (voltandoAoAtual && !atual.proximo_plano_id) return erro("Você já assina este plano.");

    try {
      await atualizarAssinaturaAsaas(atual.asaas_subscription_id!, {
        valor: plano.valor,
        descricao,
        carteiraEspaco: carteira,
        valorEspaco: valorEspacoDoPlano(plano.valor),
      });
    } catch (e) {
      console.error("Falha ao trocar o plano no Asaas:", e);
      return erro("Não foi possível trocar de plano agora. Tente novamente.", 502);
    }
    await admin
      .from("assinaturas")
      .update({ proximo_plano_id: voltandoAoAtual ? null : plano.id })
      .eq("id", atual.id);

    return NextResponse.json({
      modo: voltandoAoAtual ? "mantido" : "agendado",
      aPartirDe: atual.proxima_cobranca,
      mensagem: voltandoAoAtual
        ? "Troca desfeita: você continua no plano atual."
        : `A partir de ${dataBr(atual.proxima_cobranca)} seu plano passa a ser ${plano.nome} (${formatarReais(plano.valor)}/mês).`,
    });
  }

  // ---------- Sem plano pago ----------
  // Assinatura que não chegou a ser paga (ou em atraso) dá lugar à nova.
  if (atual) {
    if (atual.status === "pendente" && atual.plano_id === plano.id) {
      // Mesmo plano aguardando pagamento: devolve a fatura que já existe.
      await sincronizarAssinatura(admin, atual).catch(() => undefined);
      const { data: fresca } = await admin
        .from("assinaturas")
        .select("status, pagamento_url")
        .eq("id", atual.id)
        .single();
      if (fresca?.status === "ativa") return NextResponse.json({ modo: "ativa" });
      if (fresca?.pagamento_url) {
        return NextResponse.json({ modo: "pagamento", url: fresca.pagamento_url });
      }
    }
    try {
      await removerNoAsaas(atual.asaas_subscription_id);
    } catch (e) {
      console.error("Falha ao remover assinatura anterior no Asaas:", e);
      return erro("Não foi possível trocar de plano agora. Tente novamente.", 502);
    }
    await admin.from("assinaturas").update({ status: "cancelada" }).eq("id", atual.id);
  }

  let cpf = perfil.cpf?.replace(/\D/g, "") ?? "";
  if (!cpf) {
    cpf = corpo.cpf?.replace(/\D/g, "") ?? "";
    if (!cpfValido(cpf)) return erro("Informe um CPF válido para assinar.");
    await admin.from("perfis").update({ cpf }).eq("id", perfil.id);
  }

  const { data: nova, error: erroNova } = await admin
    .from("assinaturas")
    .insert({ cliente_id: user.id, plano_id: plano.id, status: "pendente" })
    .select("id")
    .single();
  if (erroNova || !nova) {
    console.error("Falha ao criar assinatura:", erroNova);
    return erro("Não foi possível iniciar a assinatura.", 500);
  }

  try {
    const clienteAsaas = await garantirClienteAsaas(admin, perfil, cpf);
    const assinatura = await criarAssinaturaComRetorno(
      {
        clienteId: clienteAsaas,
        valor: plano.valor,
        primeiroVencimento: hojeBrasil(),
        descricao,
        referencia: nova.id,
        carteiraEspaco: carteira,
        valorEspaco: valorEspacoDoPlano(plano.valor),
      },
      request.nextUrl.origin
    );
    await admin
      .from("assinaturas")
      .update({ asaas_subscription_id: assinatura.id })
      .eq("id", nova.id);

    // A 1ª mensalidade (vencimento hoje) é gerada na criação; às vezes leva
    // um instante para aparecer na listagem.
    const { data: criada } = await admin.from("assinaturas").select("*").eq("id", nova.id).single();
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      await sincronizarAssinatura(admin, { ...criada, planos: null }).catch(() => undefined);
      const { data: fresca } = await admin
        .from("assinaturas")
        .select("pagamento_url")
        .eq("id", nova.id)
        .single();
      if (fresca?.pagamento_url) {
        return NextResponse.json({ modo: "pagamento", url: fresca.pagamento_url });
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    return NextResponse.json({
      modo: "pagamento",
      url: null,
      mensagem: "Assinatura criada. A cobrança aparece em instantes nesta tela.",
    });
  } catch (e) {
    await admin.from("assinaturas").delete().eq("id", nova.id);
    console.error("Falha ao criar assinatura no Asaas:", e);
    return erro(
      e instanceof AsaasErro && e.status < 500
        ? `Assinatura recusada pelo Asaas: ${e.message}`
        : "Não foi possível iniciar a assinatura. Tente novamente.",
      502
    );
  }
}
