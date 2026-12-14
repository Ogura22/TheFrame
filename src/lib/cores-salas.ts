import type { CSSProperties } from "react";

export interface CorSala {
  /** Fundo claro do evento. */
  bg: string;
  /** Texto e borda (contraste AA sobre bg). */
  fg: string;
  /** Fundo do avatar. */
  av: string;
}

// Uma cor por sala, na ordem de cadastro. Mesma paleta em todas as visões.
export const CORES_SALA: CorSala[] = [
  { bg: "#E8EEFC", fg: "#1E3A8A", av: "#C7D5F8" },
  { bg: "#FDEBDD", fg: "#9A3412", av: "#F8CFAF" },
  { bg: "#E2F3EE", fg: "#115E59", av: "#BFE3D8" },
  { bg: "#F3E8FD", fg: "#6B21A8", av: "#E0C8F8" },
  { bg: "#FDF6D8", fg: "#854D0E", av: "#F5E3A3" },
  { bg: "#FCE7EF", fg: "#9D174D", av: "#F7C6D8" },
];

/** Cor de cada sala pela posição na lista (a mesma ordem da tela de Salas). */
export function mapaCoresSalas(salas: { id: string }[]) {
  const m = new Map<string, CorSala>();
  salas.forEach((s, i) => m.set(s.id, CORES_SALA[i % CORES_SALA.length]));
  return m;
}

// Uso interno: neutro e listrado, para não confundir com reservas de clientes.
export const COR_INTERNO: CorSala = { bg: "#F4F4F5", fg: "#3F3F46", av: "#E4E4E7" };
export const FUNDO_INTERNO =
  "repeating-linear-gradient(135deg, #F4F4F5 0 6px, #E9E9EC 6px 12px)";

// Cancelada pelo anfitrião: vermelho claro.
export const COR_CANCELADA: CorSala = { bg: "#FEF2F2", fg: "#B91C1C", av: "#FECACA" };

/** Estilo inline de um evento (paga, aguardando pagamento ou uso interno). */
export function estiloCorEvento(
  cor: CorSala,
  opcoes: { aguardando?: boolean; interno?: boolean; cancelada?: boolean } = {}
): CSSProperties {
  if (opcoes.cancelada) {
    return {
      background: COR_CANCELADA.bg,
      color: COR_CANCELADA.fg,
      border: `1px solid ${COR_CANCELADA.av}`,
    };
  }
  if (opcoes.interno) {
    return { background: FUNDO_INTERNO, color: COR_INTERNO.fg, border: "1px solid #D4D4D8" };
  }
  if (opcoes.aguardando) {
    return { background: "var(--card)", color: cor.fg, border: `1.5px dashed ${cor.fg}` };
  }
  return { background: cor.bg, color: cor.fg, border: "1px solid transparent" };
}
