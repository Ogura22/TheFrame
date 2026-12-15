import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { centavos } from "@/lib/precos";
import { excluirCobrancaAsaas } from "@/lib/asaas";
import { formatarQuando, formatarReais, hojeBrasil } from "@/lib/pagamentos";
import { ajustarHorasPlano } from "@/lib/assinaturas";

// Cancelamento de uma reserva paga pelo cliente, segundo a política da
// espaço (politicas_cancelamento):
// - com a antecedência mínima ou mais: estorno integral;
// - fora do prazo: o espaço retém percentual_cobrado_fora_prazo.
// A base é o que o espaço recebeu (sala + itens); comissão e taxa da
// plataforma não entram. O estorno é combinado com o espaço: o app só
// calcula, guarda e avisa.
//
// GET  ?reserva=<id>  → prévia para o modal
// POST { reservaId }  → cancela

type Admin = ReturnType<typeof createAdminClient>;

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

async function carregar(admin: Admin, reservaId: string, clienteId: string) {
  const { data: reserva } = await admin
    .from("reservas")
    .select("id, espaco_id, cliente_id, dia, hora_inicio, hora_fim, valor, status, pago, horas_plano")
    .eq("id", reservaId)
    .maybeSingle();
  if (!reserva || reserva.cliente_id !== clienteId) return { falha: erro("Reserva não encontrada.", 404) };
  if (reserva.status === "cancelada") return { falha: erro("Esta reserva já foi cancelada.") };
  if (!reserva.pago) return { falha: erro("Só é possível cancelar por aqui reservas já pagas.") };
  if (reserva.dia < hojeBrasil()) return { falha: erro("Esta reserva já passou.") };

  const [{ data: politica }, { data: itens }] = await Promise.all([
    admin
      .from("politicas_cancelamento")
      .select("horas_antecedencia_gratuita, percentual_cobrado_fora_prazo")
      .eq("espaco_id", reserva.espaco_id)
      .maybeSingle(),
    admin.from("reserva_itens").select("quantidade, preco_unitario").eq("reserva_id", reserva.id),
  ]);

  // Mesmos padrões da tabela e da tela de política do espaço.
  const horasLimite = politica?.horas_antecedencia_gratuita ?? 48;
  const percentualRetido = Math.min(Math.max(politica?.percentual_cobrado_fora_prazo ?? 100, 0), 100);

  // Horário da reserva no fuso de Brasília (o servidor roda em UTC).
  const inicio = new Date(`${reserva.dia}T${reserva.hora_inicio.slice(0, 5)}:00-03:00`);
  const horasAte = (inicio.getTime() - Date.now()) / 3_600_000;
  if (horasAte <= 0) return { falha: erro("Esta reserva já começou.") };

  const valorItens = (itens ?? []).reduce((s, i) => s + i.quantidade * i.preco_unitario, 0);
  const valorPago = centavos(reserva.valor + valorItens);
  const dentroDoPrazo = horasAte >= horasLimite;
  const valorEstorno = dentroDoPrazo ? valorPago : centavos(valorPago * (1 - percentualRetido / 100));

  return {
    reserva,
    previa: { valorPago, valorEstorno, dentroDoPrazo, horasLimite, percentualRetido },
  };
}

async function usuarioLogado() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function GET(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return erro("Sessão expirada. Faça login de novo.", 401);
  const reservaId = request.nextUrl.searchParams.get("reserva");
  if (!reservaId) return erro("Reserva não informada.");

  const resultado = await carregar(createAdminClient(), reservaId, user.id);
  if (resultado.falha) return resultado.falha;
  return NextResponse.json(resultado.previa);
}

export async function POST(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return erro("Sessão expirada. Faça login de novo.", 401);
  const corpo = (await request.json().catch(() => null)) as { reservaId?: string } | null;
  if (!corpo?.reservaId) return erro("Reserva não informada.");

  const admin = createAdminClient();
  const resultado = await carregar(admin, corpo.reservaId, user.id);
  if (resultado.falha) return resultado.falha;
  const { reserva, previa } = resultado;

  const { error } = await admin
    .from("reservas")
    .update({
      status: "cancelada",
      cancelada_em: new Date().toISOString(),
      cancelada_por: "cliente",
      valor_estorno: previa.valorEstorno,
    })
    .eq("id", reserva.id);
  if (error) {
    console.error("Falha ao cancelar reserva:", error);
    return erro(`Não foi possível cancelar: ${error.message}`, 500);
  }

  // Horas do plano Flex voltam ao pacote quando cancela dentro do prazo.
  if (previa.dentroDoPrazo && reserva.horas_plano > 0) {
    await ajustarHorasPlano(admin, reserva.cliente_id, -reserva.horas_plano);
  }

  // Um reagendamento com diferença ainda não paga deixa de valer.
  const { data: pendentes } = await admin
    .from("reservas")
    .update({ status: "cancelada" })
    .eq("reagenda_de", reserva.id)
    .eq("status", "pendente")
    .eq("pago", false)
    .select("asaas_payment_id");
  await Promise.allSettled(
    (pendentes ?? [])
      .map((r) => r.asaas_payment_id as string | null)
      .filter((id): id is string => !!id)
      .map((id) => excluirCobrancaAsaas(id))
  );

  const quando = formatarQuando(reserva.dia, reserva.hora_inicio, reserva.hora_fim);
  await admin.from("notificacoes").insert({
    espaco_id: reserva.espaco_id,
    tipo: "reserva",
    titulo: "Reserva cancelada pelo cliente",
    descricao:
      previa.valorEstorno > 0
        ? `Reserva de ${quando} cancelada ${previa.dentroDoPrazo ? "dentro" : "fora"} do prazo. Estorno devido ao cliente: ${formatarReais(previa.valorEstorno)} (de ${formatarReais(previa.valorPago)}). O cliente deve entrar em contato.`
        : `Reserva de ${quando} cancelada fora do prazo. Pela política, não há estorno.`,
  });

  return NextResponse.json(previa);
}
