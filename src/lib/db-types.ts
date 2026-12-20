// Tipos espelhando o schema do Supabase (supabase/migrations). Mantidos à
// mão por simplicidade neste estágio do projeto — dá pra trocar depois por
// `supabase gen types typescript` quando o schema estabilizar.

export type TipoPerfilDb = "super_admin" | "anfitriao" | "recepcao" | "cliente";
export type AprovacaoEspacoDb = "pendente" | "aprovado" | "rejeitado";
export type CheckoutTipoDb = "automatico" | "com_confirmacao";
export type StatusReservaDb = "confirmada" | "pendente" | "cancelada";
export type CategoriaItemDb = "material" | "produto" | "conveniencia";
export type TipoPlanoDb = "avulso" | "flex" | "fixo";
export type StatusAssinaturaDb = "pendente" | "ativa" | "inadimplente" | "cancelada";
export type TipoNotificacaoDb = "reserva" | "material" | "pagamento" | "reagendamento";
export type MetodoPagamento = "pix" | "cartao";

export interface EspacoDb {
  id: string;
  nome: string;
  documento: string;
  aprovacao: AprovacaoEspacoDb;
  telefone: string | null;
  email: string | null;
  endereco: string | null;
  cidade: string | null;
  checkout: CheckoutTipoDb;
  tipos_plano_habilitados: TipoPlanoDb[];
  comissao_percentual: number;
  asaas_wallet_id: string | null;
  /** Logomarca do espaço (bucket "marcas"), mostrada ao cliente. */
  logo_url: string | null;
  created_at: string;
}

export interface SalaDb {
  id: string;
  espaco_id: string;
  nome: string;
  capacidade: number;
  valor_hora: number;
  /** Até 3 URLs públicas (bucket "salas"); a primeira é a capa. */
  fotos: string[];
  /** Falso = desativada temporariamente (sem reservas novas). */
  ativa: boolean;
  created_at: string;
}

export interface PerfilDb {
  id: string;
  tipo: TipoPerfilDb;
  espaco_id: string | null;
  nome: string;
  especialidade: string | null;
  foto_url: string | null;
  cpf: string | null;
  registro_profissional: string | null;
  endereco_cobranca: string | null;
  cep: string | null;
  nacionalidade: string | null;
  estado_civil: string | null;
  rg: string | null;
  rg_orgao: string | null;
  celular: string | null;
  email: string | null;
  asaas_customer_id: string | null;
  created_at: string;
}

export interface ItemDb {
  id: string;
  espaco_id: string;
  nome: string;
  categoria: CategoriaItemDb;
  preco: number;
  estoque: number;
  imagem_url: string | null;
  created_at: string;
}

export interface ReservaDb {
  id: string;
  espaco_id: string;
  cliente_id: string;
  sala_id: string;
  dia: string;
  hora_inicio: string;
  hora_fim: string;
  valor: number;
  status: StatusReservaDb;
  pago: boolean;
  asaas_payment_id: string | null;
  pagamento_url: string | null;
  pagamento_metodo: MetodoPagamento | null;
  valor_total: number | null;
  expira_em: string | null;
  reagenda_de: string | null;
  cancelada_em: string | null;
  valor_estorno: number | null;
  estorno_realizado_em: string | null;
  /** Quem cancelou pelo app; nulo em cancelamentos automáticos. */
  cancelada_por: "cliente" | "anfitriao" | null;
  /** Horário reservado pelo próprio anfitrião, sem custo. */
  uso_interno: boolean;
  titulo: string | null;
  /** Horas cobertas pelo pacote do plano Flex (sem cobrança). */
  horas_plano: number;
  created_at: string;
}

export interface ReservaItemDb {
  id: string;
  reserva_id: string;
  item_id: string;
  quantidade: number;
  preco_unitario: number;
}

export interface PoliticaCancelamentoDb {
  espaco_id: string;
  horas_antecedencia_gratuita: number;
  percentual_cobrado_fora_prazo: number;
  reagendamento_requer_aprovacao: boolean;
}

export interface NotificacaoDb {
  id: string;
  espaco_id: string;
  tipo: TipoNotificacaoDb;
  titulo: string;
  descricao: string | null;
  lida: boolean;
  created_at: string;
}

export interface PlanoDb {
  id: string;
  espaco_id: string;
  tipo: TipoPlanoDb;
  nome: string;
  valor: number;
  horas_incluidas: number | null;
  recorrencia: {
    diaSemana: string;
    horaInicio: string;
    horaFim: string;
    sala: string;
  } | null;
  itens_inclusos_ids: string[] | null;
  horas_minimas: number;
  horas_antecedencia_remarcacao: number | null;
  ativo: boolean;
  created_at: string;
}

export interface AssinaturaDb {
  id: string;
  cliente_id: string;
  plano_id: string;
  horas_restantes: number | null;
  status: StatusAssinaturaDb;
  proxima_cobranca: string | null;
  /** Cancelamento agendado: o plano vale até esta data (fim do ciclo pago). */
  encerra_em: string | null;
  /** Troca agendada para o próximo ciclo. */
  proximo_plano_id: string | null;
  asaas_subscription_id: string | null;
  /** Fatura da 1ª mensalidade, enquanto pendente. */
  pagamento_url: string | null;
  created_at: string;
}

export interface ContratoDb {
  id: string;
  espaco_id: string;
  arquivo_url: string | null;
  texto_modelo: string | null;
  versao: number;
  publicado_por: string | null;
  created_at: string;
}

export const categoriasItemDb: Record<CategoriaItemDb, string> = {
  material: "Materiais",
  produto: "Produtos",
  conveniencia: "Conveniência",
};

export const tiposPlanoInfoDb: Record<TipoPlanoDb, { label: string; descricao: string }> = {
  avulso: { label: "Avulso", descricao: "Paga por reserva, sem compromisso mensal." },
  flex: { label: "Flex", descricao: "Pacote de horas mensal com valor/hora reduzido." },
  fixo: { label: "Fixo", descricao: "Assinatura mensal com horário recorrente reservado." },
};

export function comissaoLabelPorTipoDb(tipo: TipoPlanoDb) {
  if (tipo === "fixo") return "Sob consulta";
  return "8% + taxa de gateway, calculada no checkout de cada reserva";
}
