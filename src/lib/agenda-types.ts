import {
  CORES_SALA,
  COR_CANCELADA,
  COR_INTERNO,
  estiloCorEvento,
  type CorSala,
} from "@/lib/cores-salas";

export type ModoVisaoAgenda = "dia" | "semana" | "mes";

export interface EventoAgenda {
  id: string;
  dia: string; // YYYY-MM-DD
  horaInicio: string; // HH:MM
  horaFim: string; // HH:MM
  titulo: string;
  subtitulo?: string;
  status: "confirmada" | "pendente" | "cancelada";
  /**
   * Cancelada pelo anfitrião: continua no calendário (em vermelho, marcada
   * como cancelada) para o cliente saber e combinar o estorno. As demais
   * canceladas somem do calendário.
   */
  canceladaPeloAnfitriao?: boolean;
  /** Horário de uso interno do anfitrião (sem custo). */
  interno?: boolean;
  /** Cor da sala (mesma da visão Dia). Sem cor, usa a primeira da paleta. */
  cor?: CorSala;
  /** Reserva ainda sem pagamento: contorno tracejado. */
  aguardando?: boolean;
}

/** Cores do evento no calendário (semana e mês), iguais às da visão Dia. */
export function estiloEventoAgenda(e: EventoAgenda) {
  const cancelada = e.status === "cancelada";
  const cor = cancelada ? COR_CANCELADA : e.interno ? COR_INTERNO : (e.cor ?? CORES_SALA[0]);
  return {
    cor,
    style: estiloCorEvento(cor, {
      cancelada,
      interno: e.interno,
      aguardando: e.aguardando ?? e.status === "pendente",
    }),
  };
}

/** Selo curto do evento: Cancelada, Interno, Aguardando ou nada. */
export function seloEventoAgenda(e: EventoAgenda) {
  if (e.status === "cancelada") return "Cancelada";
  if (e.interno) return "Interno";
  if (e.aguardando ?? e.status === "pendente") return "Aguardando";
  return null;
}

/** Eventos que aparecem no calendário. */
export function eventoVisivel(e: EventoAgenda) {
  return e.status !== "cancelada" || !!e.canceladaPeloAnfitriao;
}

/**
 * Data no formato YYYY-MM-DD pelo fuso local do navegador.
 * Não use toISOString(): ele converte para UTC e, no Brasil, depois das 21h
 * já devolve o dia seguinte.
 */
export function toISODate(d: Date) {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

/**
 * Filtro PostgREST (use em `.or(...)`, junto com `.neq("status", "cancelada")`)
 * das reservas que ocupam o horário: confirmadas, pendentes sem prazo (ex.:
 * reagendamento aguardando aprovação) e pendentes cujo prazo de pagamento
 * ainda não venceu.
 */
export function filtroReservaAtiva() {
  return `status.eq.confirmada,expira_em.is.null,expira_em.gt.${new Date().toISOString()}`;
}

/** Segunda-feira da semana que contém a data informada. */
export function inicioDaSemana(d: Date) {
  const data = new Date(d);
  const diaSemana = data.getDay(); // 0 = domingo
  const deslocamento = diaSemana === 0 ? -6 : 1 - diaSemana;
  data.setDate(data.getDate() + deslocamento);
  data.setHours(0, 0, 0, 0);
  return data;
}

export function adicionarDias(d: Date, dias: number) {
  const nova = new Date(d);
  nova.setDate(nova.getDate() + dias);
  return nova;
}

/** Primeiro dia (podendo ser do mês anterior) da grade de 6 semanas do mês. */
export function inicioGradeMes(d: Date) {
  const primeiroDoMes = new Date(d.getFullYear(), d.getMonth(), 1);
  return inicioDaSemana(primeiroDoMes);
}
