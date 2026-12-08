// Cálculo do valor da reserva. Usado na tela (para mostrar) e no servidor
// (para cobrar) — os dois precisam chegar exatamente no mesmo número.

export const COMISSAO_PCT = 0.08;
export const TAXA_GATEWAY_PCT = 0.0299;

export function horasEntre(a: string, b: string) {
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  return (h2 * 60 + m2 - (h1 * 60 + m1)) / 60;
}

export function centavos(valor: number) {
  return Math.round(valor * 100) / 100;
}

export interface ItemCobrado {
  preco: number;
  quantidade: number;
}

export function calcularReserva(
  horas: number,
  valorHora: number,
  itens: ItemCobrado[] = []
) {
  const valorBase = centavos(horas * valorHora);
  const comissao = centavos(valorBase * COMISSAO_PCT);
  const taxaGateway = centavos(valorBase * TAXA_GATEWAY_PCT);
  const total = centavos(valorBase + comissao + taxaGateway);
  const itensTotal = centavos(
    itens.reduce((acc, i) => acc + i.preco * i.quantidade, 0)
  );
  const totalGeral = centavos(total + itensTotal);
  // O que vai para a carteira da clínica no split: a sala e os itens.
  // Comissão + taxa ficam com a plataforma (e pagam a tarifa do Asaas).
  const valorClinica = centavos(valorBase + itensTotal);

  return { valorBase, comissao, taxaGateway, total, itensTotal, totalGeral, valorClinica };
}
