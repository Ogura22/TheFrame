import "server-only";

// Cliente mínimo da API do Asaas (v3). Docs: https://docs.asaas.com
//
// Variáveis de ambiente:
//   ASAAS_API_KEY        chave da conta da plataforma. No .env.local, escreva
//                        com barra antes do cifrão: ASAAS_API_KEY=\$aact_...
//                        (sem a barra o Next.js trata "$aact..." como variável
//                        e a chave chega vazia). Na Vercel, cole sem a barra.
//   ASAAS_API_URL        opcional. O ambiente sai do prefixo da chave
//                        ($aact_prod_ → produção, $aact_hmlg_ → sandbox); se
//                        informada, precisa ser do mesmo ambiente da chave.
//   ASAAS_WEBHOOK_TOKEN  token configurado no webhook do painel do Asaas.

const URLS_ASAAS = {
  producao: "https://api.asaas.com/v3",
  sandbox: "https://api-sandbox.asaas.com/v3",
} as const;

export type AmbienteAsaas = keyof typeof URLS_ASAAS;

function ambienteDaChave(chave: string): AmbienteAsaas | null {
  if (chave.startsWith("$aact_prod_")) return "producao";
  if (chave.startsWith("$aact_hmlg_")) return "sandbox";
  return null;
}

/**
 * URL da API para a chave configurada. Chave e URL de ambientes diferentes
 * falham aqui, com mensagem clara, em vez de um "invalid_environment" do
 * Asaas no meio de um pagamento.
 */
function urlDaApi(chave: string) {
  const ambiente = ambienteDaChave(chave);
  const informada = process.env.ASAAS_API_URL?.trim().replace(/\/+$/, "");
  if (ambiente && informada && informada !== URLS_ASAAS[ambiente]) {
    throw new AsaasErro(
      `ASAAS_API_URL (${informada}) não é do mesmo ambiente da ASAAS_API_KEY (${ambiente}).`,
      500
    );
  }
  return informada || (ambiente ? URLS_ASAAS[ambiente] : URLS_ASAAS.sandbox);
}

export class AsaasErro extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

async function asaas<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const chave = process.env.ASAAS_API_KEY;
  if (!chave) throw new AsaasErro("ASAAS_API_KEY não configurada.", 500);

  const resposta = await fetch(`${urlDaApi(chave)}${caminho}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "TheFrame",
      access_token: chave,
      ...init.headers,
    },
    cache: "no-store",
  });

  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const descricao =
      (corpo as { errors?: { description?: string }[] } | null)?.errors?.[0]
        ?.description ?? `Erro ${resposta.status} no Asaas.`;
    throw new AsaasErro(descricao, resposta.status);
  }
  return corpo as T;
}

export interface ClienteAsaas {
  id: string;
}

function emailValido(email?: string | null) {
  return !!email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function criarClienteAsaas(dados: {
  nome: string;
  cpf: string;
  email?: string | null;
  celular?: string | null;
  referencia: string;
}) {
  return asaas<ClienteAsaas>("/customers", {
    method: "POST",
    body: JSON.stringify({
      name: dados.nome,
      cpfCnpj: dados.cpf,
      // E-mail é opcional no Asaas, mas um inválido (ex.: "a@b", sem domínio
      // completo) faz a criação do cliente falhar. Só envia se parecer válido.
      email: emailValido(dados.email) ? dados.email!.trim() : undefined,
      mobilePhone: dados.celular?.replace(/\D/g, "") || undefined,
      externalReference: dados.referencia,
      // Avisos de cobrança vão pelo próprio app, não por e-mail/SMS do Asaas.
      notificationDisabled: true,
    }),
  });
}

export type StatusCobrancaAsaas =
  | "PENDING"
  | "RECEIVED"
  | "CONFIRMED"
  | "OVERDUE"
  | "REFUNDED"
  | "RECEIVED_IN_CASH"
  | "REFUND_REQUESTED"
  | "REFUND_IN_PROGRESS"
  | "CHARGEBACK_REQUESTED"
  | "CHARGEBACK_DISPUTE"
  | "AWAITING_CHARGEBACK_REVERSAL"
  | "DUNNING_REQUESTED"
  | "DUNNING_RECEIVED"
  | "AWAITING_RISK_ANALYSIS";

export interface CobrancaAsaas {
  id: string;
  status: StatusCobrancaAsaas;
  invoiceUrl: string;
  externalReference: string | null;
}

export const STATUS_PAGO: StatusCobrancaAsaas[] = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];

export function criarCobrancaAsaas(dados: {
  clienteId: string;
  metodo: "pix" | "cartao";
  valor: number;
  vencimento: string; // YYYY-MM-DD
  descricao: string;
  referencia: string;
  carteiraEspaco: string;
  valorEspaco: number;
  urlRetorno?: string;
}) {
  return asaas<CobrancaAsaas>("/payments", {
    method: "POST",
    body: JSON.stringify({
      customer: dados.clienteId,
      billingType: dados.metodo === "pix" ? "PIX" : "CREDIT_CARD",
      value: dados.valor,
      dueDate: dados.vencimento,
      description: dados.descricao,
      externalReference: dados.referencia,
      split: [{ walletId: dados.carteiraEspaco, fixedValue: dados.valorEspaco }],
      ...(dados.urlRetorno && {
        callback: { successUrl: dados.urlRetorno, autoRedirect: true },
      }),
    }),
  });
}

export function consultarCobrancaAsaas(id: string) {
  return asaas<CobrancaAsaas>(`/payments/${encodeURIComponent(id)}`);
}

export function excluirCobrancaAsaas(id: string) {
  return asaas<{ deleted: boolean }>(`/payments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// ---------- Assinaturas (planos mensais) ----------

export interface AssinaturaAsaas {
  id: string;
  status: "ACTIVE" | "INACTIVE" | "EXPIRED";
  nextDueDate: string; // YYYY-MM-DD
  value: number;
}

export interface CobrancaAssinaturaAsaas extends CobrancaAsaas {
  dueDate: string;
  subscription?: string;
}

/**
 * Assinatura mensal no cartão. Sem os dados do cartão: o cliente paga a 1ª
 * cobrança na fatura do Asaas e as seguintes são cobradas no mesmo cartão.
 * O split leva ao espaço um valor fixo por mensalidade.
 */
export function criarAssinaturaAsaas(dados: {
  clienteId: string;
  valor: number;
  primeiroVencimento: string; // YYYY-MM-DD
  descricao: string;
  referencia: string;
  carteiraEspaco: string;
  valorEspaco: number;
  urlRetorno?: string;
}) {
  return asaas<AssinaturaAsaas>("/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      customer: dados.clienteId,
      billingType: "CREDIT_CARD",
      cycle: "MONTHLY",
      value: dados.valor,
      nextDueDate: dados.primeiroVencimento,
      description: dados.descricao,
      externalReference: dados.referencia,
      split: [{ walletId: dados.carteiraEspaco, fixedValue: dados.valorEspaco }],
      ...(dados.urlRetorno && {
        callback: { successUrl: dados.urlRetorno, autoRedirect: true },
      }),
    }),
  });
}

export function consultarAssinaturaAsaas(id: string) {
  return asaas<AssinaturaAsaas>(`/subscriptions/${encodeURIComponent(id)}`);
}

/**
 * Troca valor, descrição e split da assinatura. updatePendingPayments também
 * atualiza a cobrança do próximo mês que o Asaas já gerou (ele gera as
 * cobranças com até 40 dias de antecedência).
 */
export function atualizarAssinaturaAsaas(
  id: string,
  dados: { valor: number; descricao: string; carteiraEspaco: string; valorEspaco: number }
) {
  return asaas<AssinaturaAsaas>(`/subscriptions/${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify({
      value: dados.valor,
      description: dados.descricao,
      split: [{ walletId: dados.carteiraEspaco, fixedValue: dados.valorEspaco }],
      updatePendingPayments: true,
    }),
  });
}

/** Remove a assinatura; o Asaas também apaga as cobranças pendentes ou vencidas dela. */
export function removerAssinaturaAsaas(id: string) {
  return asaas<{ deleted: boolean }>(`/subscriptions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function cobrancasDaAssinaturaAsaas(id: string) {
  const r = await asaas<{ data: CobrancaAssinaturaAsaas[] }>(
    `/subscriptions/${encodeURIComponent(id)}/payments`
  );
  return r.data;
}
