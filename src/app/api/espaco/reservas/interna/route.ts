import { NextResponse, type NextRequest } from "next/server";
import { equipeLogada } from "@/lib/equipe-espaco";
import {
  FINS_RESERVA as FINS,
  HORARIOS_RESERVA as HORARIOS,
  existeConflito,
  hojeBrasil,
  liberarReservasExpiradas,
} from "@/lib/pagamentos";

// Reserva de uso interno: o anfitrião ocupa um horário da própria agenda,
// sem cobrança. O horário fica indisponível para os clientes como qualquer
// outra reserva.
//
// POST { salaId, dia, inicio, fim, titulo? }

interface Pedido {
  salaId?: string;
  dia?: string;
  inicio?: string;
  fim?: string;
  titulo?: string;
}

function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export async function POST(request: NextRequest) {
  const equipe = await equipeLogada();
  if (!equipe) return erro("Acesso restrito à equipe do espaço.", 403);
  const { admin, userId, espacoId } = equipe;

  const pedido = (await request.json().catch(() => null)) as Pedido | null;
  if (
    !pedido?.salaId ||
    !pedido.dia ||
    !/^\d{4}-\d{2}-\d{2}$/.test(pedido.dia) ||
    !pedido.inicio ||
    !pedido.fim ||
    !HORARIOS.includes(pedido.inicio) ||
    !FINS.includes(pedido.fim) ||
    pedido.fim <= pedido.inicio
  ) {
    return erro("Dados da reserva inválidos.");
  }
  if (pedido.dia < hojeBrasil()) return erro("Escolha uma data a partir de hoje.");
  const titulo = pedido.titulo?.trim().slice(0, 80) || null;

  const { data: sala } = await admin
    .from("salas")
    .select("id, espaco_id, ativa")
    .eq("id", pedido.salaId)
    .maybeSingle();
  if (!sala || sala.espaco_id !== espacoId) return erro("Sala não encontrada.", 404);
  if (!sala.ativa) return erro("Esta sala está desativada. Reative-a em Salas para reservar.");

  await liberarReservasExpiradas(admin, sala.id, pedido.dia);
  if (
    await existeConflito(admin, {
      salaId: sala.id,
      dia: pedido.dia,
      inicio: pedido.inicio,
      fim: pedido.fim,
    })
  ) {
    return erro("Já existe uma reserva nesse horário. Escolha outro.", 409);
  }

  const { data: reserva, error } = await admin
    .from("reservas")
    .insert({
      espaco_id: espacoId,
      cliente_id: userId,
      sala_id: sala.id,
      dia: pedido.dia,
      hora_inicio: pedido.inicio,
      hora_fim: pedido.fim,
      valor: 0,
      valor_total: 0,
      status: "confirmada",
      pago: true,
      uso_interno: true,
      titulo,
    })
    .select("*")
    .single();
  if (error || !reserva) {
    console.error("Falha ao criar reserva interna:", error);
    return erro(`Não foi possível reservar: ${error?.message ?? "erro desconhecido"}`, 500);
  }

  return NextResponse.json({ reserva });
}
