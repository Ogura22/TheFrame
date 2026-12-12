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
}

export const statusStylesAgenda: Record<EventoAgenda["status"], string> = {
  confirmada: "border-primary/30 bg-primary/10 text-primary",
  pendente: "border-amber-400/50 bg-amber-400/15 text-amber-700",
  cancelada:
    "border-destructive/30 bg-destructive/10 text-destructive line-through opacity-60",
};

/** Estilo do evento no calendário (semana e mês). */
export function estiloEventoAgenda(e: EventoAgenda) {
  if (e.status === "cancelada" && e.canceladaPeloAnfitriao) {
    return "border-red-300 bg-red-50 text-red-700";
  }
  if (e.interno) {
    return "border-dashed border-zinc-400 bg-zinc-100 text-zinc-700";
  }
  return statusStylesAgenda[e.status];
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
