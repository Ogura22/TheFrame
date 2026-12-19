// Cálculo do valor da reserva. Usado na tela (para mostrar) e no servidor
// (para cobrar) — os dois precisam chegar exatamente no mesmo número.
//
// Quem recebe o quê:
//   - espaço (split): sala + itens, cheios;
//   - plataforma: comissão de 8% sobre a sala, cheia;
//   - Asaas: a tarifa dele, repassada ao cliente como "taxa de processamento",
//     calculada sobre o TOTAL da cobrança e conforme a forma de pagamento.
// Assim o Asaas nunca recusa o split por falta de saldo e a tarifa sobre os
// itens não come a comissão.

import type { MetodoPagamento } from "@/lib/db-types";

export const COMISSAO_PCT = 0.08;

interface Tarifa {
  /** Percentual sobre o valor da cobrança. */
  pct: number;
  /** Valor fixo por cobrança, em reais. */
  fixo: number;
}

/**
 * Tarifas do Asaas de produção para recebimento à vista. Promoções têm data
 * de validade e caem sozinhas para a tarifa padrão depois dela.
 * Pix: R$ 1,99 até confirmar a tarifa real da conta (valor líquido da 1ª
 * cobrança real); se for menor, basta ajustar aqui.
 */
const TARIFAS_ASAAS: Record<
  MetodoPagamento,
  { padrao: Tarifa; promocoes: (Tarifa & { ate: string })[] }
> = {
  pix: { padrao: { pct: 0, fixo: 1.99 }, promocoes: [] },
  cartao: {
    padrao: { pct: 0.0299, fixo: 0.49 },
    promocoes: [{ pct: 0.0199, fixo: 0.49, ate: "2027-03-14" }],
  },
};

/** Data de hoje no fuso de Brasília (AAAA-MM-DD), no navegador e no servidor. */
function hojeEmBrasilia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export function tarifaAsaas(metodo: MetodoPagamento, hoje = hojeEmBrasilia()): Tarifa {
  const { padrao, promocoes } = TARIFAS_ASAAS[metodo];
  return promocoes.find((p) => hoje <= p.ate) ?? padrao;
}

export function horasEntre(a: string, b: string) {
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  return (h2 * 60 + m2 - (h1 * 60 + m1)) / 60;
}

export function centavos(valor: number) {
  return Math.round(valor * 100) / 100;
}

/** Arredonda para cima no centavo (a tarifa nunca pode ficar a descoberto). */
function centavosParaCima(valor: number) {
  return Math.ceil(valor * 100 - 1e-6) / 100;
}

export interface ItemCobrado {
  preco: number;
  quantidade: number;
}

export function calcularReserva(
  horas: number,
  valorHora: number,
  itens: ItemCobrado[] = [],
  metodo: MetodoPagamento = "pix"
) {
  const valorBase = centavos(horas * valorHora);
  const comissao = centavos(valorBase * COMISSAO_PCT);
  const itensTotal = centavos(
    itens.reduce((acc, i) => acc + i.preco * i.quantidade, 0)
  );
  // O que vai para a carteira do espaço no split: a sala e os itens.
  const valorEspaco = centavos(valorBase + itensTotal);
  const semTarifa = centavos(valorEspaco + comissao);

  // Nada a cobrar (ex.: tudo coberto pelo plano): não há cobrança no Asaas.
  if (semTarifa <= 0) {
    return {
      valorBase, comissao, itensTotal, valorEspaco,
      taxaGateway: 0, locacao: 0, totalGeral: 0,
    };
  }

  // Total tal que, descontada a tarifa do Asaas sobre ele, sobrem
  // espaço + comissão: total − (total × pct + fixo) ≥ semTarifa.
  const { pct, fixo } = tarifaAsaas(metodo);
  const totalGeral = centavosParaCima((semTarifa + fixo) / (1 - pct));
  const taxaGateway = centavos(totalGeral - semTarifa);
  // Sala + comissão: o que a locação custa antes de itens e taxa.
  const locacao = centavos(valorBase + comissao);

  return { valorBase, comissao, itensTotal, valorEspaco, taxaGateway, locacao, totalGeral };
}
