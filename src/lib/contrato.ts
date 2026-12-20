// Contrato de locação: modelo com marcadores, preenchimento com os dados do
// cliente e o Anexo de Uso Eventual de cada reserva. Usado pela tela (para
// mostrar) e pelo servidor (para registrar o aceite) — os dois geram
// exatamente o mesmo texto.
//
// O modelo NUNCA traz dados pessoais no código: os da LOCADORA vêm do
// cadastro do espaço (nome, CNPJ, endereço) e os do LOCATÁRIO, do cadastro do
// cliente. O espaço pode publicar um texto próprio no painel.

import { formatarCpf } from "@/lib/cpf";
import { formatCurrency, formatDuracao } from "@/lib/mock-data";

// ---------------------------------------------------------------- marcadores

export interface DadosLocatario {
  nome: string;
  nacionalidade: string | null;
  estado_civil: string | null;
  especialidade: string | null;
  registro_profissional: string | null;
  rg: string | null;
  rg_orgao: string | null;
  cpf: string | null;
  endereco_cobranca: string | null;
  cep: string | null;
  email: string | null;
  celular: string | null;
}

export interface DadosEspacoContrato {
  nome: string;
  /** CNPJ ou CPF do responsável pelo espaço. */
  documento?: string | null;
  endereco: string | null;
  cidade: string | null;
}

export const MARCADORES: { chave: string; descricao: string }[] = [
  { chave: "locatario.nome", descricao: "Nome do cliente" },
  { chave: "locatario.nacionalidade", descricao: "Nacionalidade" },
  { chave: "locatario.estado_civil", descricao: "Estado civil" },
  { chave: "locatario.profissao", descricao: "Profissão" },
  { chave: "locatario.registro_profissional", descricao: "Registro profissional" },
  { chave: "locatario.rg", descricao: "RG" },
  { chave: "locatario.rg_orgao", descricao: "Órgão expedidor do RG" },
  { chave: "locatario.cpf", descricao: "CPF" },
  { chave: "locatario.endereco", descricao: "Endereço" },
  { chave: "locatario.cep", descricao: "CEP" },
  { chave: "locatario.email", descricao: "E-mail" },
  { chave: "locatario.celular", descricao: "Celular" },
  { chave: "espaco.nome", descricao: "Nome do espaço" },
  { chave: "espaco.documento", descricao: "CNPJ/CPF do espaço" },
  { chave: "espaco.endereco", descricao: "Endereço do espaço" },
  { chave: "espaco.cidade", descricao: "Cidade do espaço" },
];

/** Campos do cadastro que o contrato exige e que o cliente ainda não tem. */
export const CAMPOS_CONTRATO = [
  { campo: "nacionalidade", rotulo: "Nacionalidade" },
  { campo: "estado_civil", rotulo: "Estado civil" },
  { campo: "rg", rotulo: "RG" },
  { campo: "rg_orgao", rotulo: "Órgão expedidor do RG" },
  { campo: "cpf", rotulo: "CPF" },
  { campo: "especialidade", rotulo: "Profissão" },
  { campo: "endereco_cobranca", rotulo: "Endereço" },
  { campo: "cep", rotulo: "CEP" },
] as const;

export const ESTADOS_CIVIS = [
  "solteiro(a)",
  "casado(a)",
  "em união estável",
  "divorciado(a)",
  "separado(a)",
  "viúvo(a)",
];

export function camposContratoFaltando(perfil: Partial<DadosLocatario>) {
  return CAMPOS_CONTRATO.filter(({ campo }) => !perfil[campo]?.toString().trim());
}

export function formatarCep(valor: string) {
  const d = valor.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** "CNPJ nº 00.000.000/0000-00" ou "CPF nº 000.000.000-00". */
function formatarDocumento(valor: string) {
  const d = valor.replace(/\D/g, "");
  if (d.length === 14) {
    return `CNPJ nº ${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  if (d.length === 11) return `CPF nº ${formatarCpf(d)}`;
  return valor;
}

function valoresDosMarcadores(
  locatario: DadosLocatario,
  espaco: DadosEspacoContrato
): Record<string, string> {
  const t = (v: string | null | undefined) => v?.trim() ?? "";
  return {
    "locatario.nome": t(locatario.nome).toUpperCase(),
    "locatario.nacionalidade": t(locatario.nacionalidade),
    "locatario.estado_civil": t(locatario.estado_civil),
    "locatario.profissao": t(locatario.especialidade),
    "locatario.registro_profissional": t(locatario.registro_profissional),
    "locatario.rg": t(locatario.rg),
    "locatario.rg_orgao": t(locatario.rg_orgao),
    "locatario.cpf": locatario.cpf ? formatarCpf(locatario.cpf) : "",
    "locatario.endereco": t(locatario.endereco_cobranca),
    "locatario.cep": locatario.cep ? formatarCep(locatario.cep) : "",
    "locatario.email": t(locatario.email),
    "locatario.celular": t(locatario.celular),
    "espaco.nome": t(espaco.nome),
    "espaco.documento": formatarDocumento(t(espaco.documento)),
    "espaco.endereco": t(espaco.endereco),
    "espaco.cidade": t(espaco.cidade),
  };
}

/** Troca cada {{marcador}} pelo dado; marcador desconhecido fica visível. */
export function preencherContrato(
  modelo: string,
  locatario: DadosLocatario,
  espaco: DadosEspacoContrato
) {
  const valores = valoresDosMarcadores(locatario, espaco);
  return modelo
    .replace(/\r\n/g, "\n")
    .replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (inteiro, chave: string) =>
      chave in valores ? valores[chave] || "____" : inteiro
    )
    .trim();
}

/** Trechos que o espaço ainda precisa escrever antes de publicar. */
export function pendenciasDoModelo(modelo: string) {
  return modelo.match(/\[PREENCHA[^\]]*\]/g) ?? [];
}

export const LOCATARIO_EXEMPLO: DadosLocatario = {
  nome: "Maria Exemplo da Silva",
  nacionalidade: "brasileira",
  estado_civil: "solteiro(a)",
  especialidade: "biomédica",
  registro_profissional: "CRBM 00000",
  rg: "00.000.000-0",
  rg_orgao: "Detran-RJ",
  cpf: "00000000000",
  endereco_cobranca: "Rua Exemplo, 100 - Centro, Rio de Janeiro - RJ",
  cep: "20000000",
  email: "maria@exemplo.com",
  celular: "(21) 90000-0000",
};

// ---------------------------------------------------------------- anexo

export interface DadosAnexo {
  versaoContrato: number;
  sala: string;
  dia: string; // AAAA-MM-DD
  inicio: string; // HH:MM
  fim: string;
  horas: number;
  horasPlano: number;
  valorSala: number;
  comissao: number;
  itens: { nome: string; quantidade: number; preco: number }[];
  taxaProcessamento: number;
  formaPagamento: "pix" | "cartao" | null;
  total: number;
  horasCancelamentoGratuito: number;
  percentualRetido: number;
  /** Rótulo da linha do total (ex.: "Diferença paga neste reagendamento"). */
  rotuloTotal?: string;
  /** Linha extra logo abaixo do horário (ex.: origem de um reagendamento). */
  observacao?: string;
}

/** Anexo de Uso Eventual (Cláusula Décima Sétima), gerado por reserva. */
export function gerarAnexo(
  locatario: DadosLocatario,
  espaco: DadosEspacoContrato,
  a: DadosAnexo
) {
  const data = a.dia.split("-").reverse().join("/");
  const linhas = [
    "ANEXO DE USO EVENTUAL",
    ...(a.versaoContrato > 0
      ? [`Vinculado ao Contrato de Locação de Sala para Uso Comercial (versão ${a.versaoContrato}).`, ""]
      : [""]),
    `LOCATÁRIO: ${locatario.nome.toUpperCase()}${locatario.cpf ? `, CPF nº ${formatarCpf(locatario.cpf)}` : ""}`,
    `Espaço: ${espaco.nome}`,
    `Sala: ${a.sala}`,
    `Data: ${data}`,
    `Horário: ${a.inicio} às ${a.fim} (${formatDuracao(a.horas)})`,
    ...(a.observacao ? [a.observacao] : []),
    "",
    "VALORES",
  ];
  if (a.horasPlano > 0) {
    linhas.push(`Horas cobertas pelo plano: ${formatDuracao(a.horasPlano)} (incluso)`);
  }
  linhas.push(`Locação da sala: ${formatCurrency(a.valorSala)}`);
  if (a.comissao > 0) linhas.push(`Taxa de conveniência: ${formatCurrency(a.comissao)}`);
  for (const i of a.itens) {
    linhas.push(`${i.quantidade}x ${i.nome}: ${formatCurrency(i.preco * i.quantidade)}`);
  }
  if (a.taxaProcessamento > 0) {
    linhas.push(
      `Taxa de processamento (${a.formaPagamento === "cartao" ? "cartão" : "Pix"}): ${formatCurrency(a.taxaProcessamento)}`
    );
  }
  linhas.push(`${a.rotuloTotal ?? "Total"}: ${formatCurrency(a.total)}`);
  linhas.push(
    "",
    "CANCELAMENTO",
    `Cancelamento gratuito com pelo menos ${a.horasCancelamentoGratuito}h de antecedência. ` +
      (a.percentualRetido > 0
        ? `Fora desse prazo, o espaço retém ${a.percentualRetido}% do valor da sala e dos itens.`
        : "Fora desse prazo, não há retenção."),
    "",
    `As horas excedentes ao horário acima são cobradas pelo valor da hora da sala vigente na plataforma, por hora ou fração${a.versaoContrato > 0 ? ", conforme a Cláusula Quarta do contrato" : ""}.`
  );
  return linhas.join("\n");
}

// ---------------------------------------------------------------- modelo padrão

/**
 * Modelo inicial, adaptado do contrato da Clínica Goud ao funcionamento da
 * plataforma (reserva por hora, pagamento antecipado online, sala definida
 * no anexo de cada reserva). Vale como versão 1 de todo espaço até ele
 * publicar um texto próprio no painel.
 */
export const MODELO_PADRAO = `CONTRATO DE LOCAÇÃO DE SALA PARA USO COMERCIAL

{{espaco.nome}}, inscrita sob o {{espaco.documento}}, com sede em {{espaco.endereco}}, {{espaco.cidade}}, doravante denominada LOCADORA.

ADMINISTRAÇÃO DA LOCAÇÃO: A LOCADORA informa que a administração do espaço {{espaco.nome}} tratará com o LOCATÁRIO dos assuntos administrativos e operacionais relacionados a este contrato, nos limites previstos neste instrumento.

{{locatario.nome}}, {{locatario.nacionalidade}}, {{locatario.estado_civil}}, {{locatario.profissao}}, RG nº {{locatario.rg}}, expedido pelo {{locatario.rg_orgao}}, CPF nº {{locatario.cpf}}, residente em {{locatario.endereco}}, CEP {{locatario.cep}}, doravante denominado(a) LOCATÁRIO.

Firma-se o seguinte contrato de locação de sala para uso comercial.

CLÁUSULA PRIMEIRA: DO OBJETO DO CONTRATO
O objeto deste contrato é a cessão de uso, por hora, das salas do espaço {{espaco.nome}}, localizado em {{espaco.endereco}}, {{espaco.cidade}}. A sala, a data e o horário de cada utilização são definidos no Anexo de Uso Eventual de cada reserva (Cláusula Décima Sétima).
O imóvel conta com salas de atendimento e áreas de uso comum, como recepção, copa e lavabo, conforme a estrutura do espaço.
Parágrafo único. O presente instrumento é acompanhado do laudo de vistoria, o qual descreve detalhadamente o imóvel e o seu estado de conservação no momento de entrega deste ao LOCATÁRIO.

CLÁUSULA SEGUNDA: DO PRAZO DO USO
O presente contrato estabelece as condições gerais para utilização das salas pelo LOCATÁRIO, não garantindo qualquer direito de uso contínuo, renovação automática ou exclusividade.
A utilização ocorrerá por reservas independentes, feitas pelo LOCATÁRIO na plataforma eletrônica disponibilizada pela LOCADORA, e somente será confirmada após a quitação integral do valor da reserva.
Cada reserva constituirá uma contratação autônoma, limitada exclusivamente à sala, à data e ao horário indicados no respectivo Anexo de Uso Eventual, não gerando qualquer expectativa de permanência, renovação obrigatória ou direito adquirido à utilização das salas em datas futuras.
A LOCADORA poderá, a qualquer tempo, deixar de disponibilizar novas reservas ao LOCATÁRIO, independentemente de justificativa, desde que sejam quitados ou devolvidos os valores eventualmente devidos entre as partes, conforme previsto neste contrato.

CLÁUSULA TERCEIRA: DA VEDAÇÃO À SUBLOCAÇÃO, À CESSÃO DE LOCAÇÃO E AO EMPRÉSTIMO DO IMÓVEL A TERCEIROS
Os direitos de uso regulados neste contrato deverão ser exercidos exclusivamente pelo LOCATÁRIO, sendo vedada a sua transferência para terceiros, seja através da cessão de locação, da sublocação ou empréstimo.

CLÁUSULA QUARTA: DOS VALORES, DA FORMA DE PAGAMENTO E DA INADIMPLÊNCIA
O LOCATÁRIO compromete-se a pagar antecipadamente o valor de cada reserva, calculado pela plataforma de acordo com a sala, a duração e os itens escolhidos, e discriminado no respectivo Anexo de Uso Eventual.
O pagamento é feito pela plataforma eletrônica, por PIX ou cartão de crédito. O horário fica reservado por 30 (trinta) minutos aguardando o pagamento e só é confirmado após a sua compensação.
A quitação integral de todos os valores vencidos constitui condição indispensável para a liberação e manutenção da autorização de acesso do LOCATÁRIO ao condomínio e à sala.
O período contratado compreende exclusivamente a data e o horário de cada reserva.
É vedada a permanência do LOCATÁRIO nas dependências do espaço após o término do horário contratado, salvo autorização expressa da LOCADORA.
As horas excedentes eventualmente utilizadas serão registradas pela LOCADORA e cobradas pelo valor da hora da sala utilizada vigente na plataforma, por hora ou fração, devendo ser quitadas obrigatoriamente antes da saída do LOCATÁRIO do espaço.
Excepcionalmente, caso o pagamento das horas excedentes não seja realizado no mesmo dia, o respectivo valor deverá ser quitado, impreterivelmente, até o início da próxima reserva.
A ausência de pagamento das horas excedentes no prazo previsto caracterizará inadimplência, autorizando a suspensão imediata do acesso do LOCATÁRIO ao condomínio e à sala, independentemente de qualquer aviso, notificação judicial ou extrajudicial.
Persistindo a inadimplência até o início da reserva seguinte, a LOCADORA poderá rescindir imediatamente a autorização de uso das salas, independentemente de qualquer formalidade adicional.
Os cancelamentos e eventuais reembolsos seguem a política de cancelamento vigente exibida na plataforma no momento da reserva e registrada no respectivo Anexo de Uso Eventual.
Na hipótese de rescisão por inadimplência, será realizado encontro de contas entre os valores pagos antecipadamente e todos os valores devidos pelo LOCATÁRIO, incluindo reservas efetivamente utilizadas, horas excedentes, danos, multas e demais obrigações previstas neste contrato. Havendo saldo credor em favor do LOCATÁRIO, este será restituído conforme a política de cancelamento vigente. Permanecendo saldo devedor, o LOCATÁRIO continuará responsável pelo pagamento da diferença.
A suspensão do acesso e a eventual rescisão da autorização de uso não impedem a LOCADORA de promover a cobrança judicial ou extrajudicial dos valores eventualmente remanescentes.

CLÁUSULA QUINTA: DOS DEVERES DA LOCADORA
São deveres da LOCADORA:
I - Entregar ao LOCATÁRIO a sala reservada em estado de servir ao uso a que se destina;
II - Garantir, durante o tempo de locação, o uso pacífico da sala reservada;
III - Manter, durante o tempo de locação, a forma e o destino do imóvel;
IV - Disponibilizar ao LOCATÁRIO, pela plataforma, o recibo discriminado das importâncias pagas, vedada a quitação genérica.

CLÁUSULA SEXTA: DOS DEVERES DO LOCATÁRIO
O LOCATÁRIO está obrigado a devolver o imóvel, equipamentos e utensílios, tais como móveis, equipamentos, eletrodomésticos e utensílios disponibilizados nas salas e nas áreas comuns, nas condições em que os recebeu, limpos, conservados e em pleno funcionamento. Em casos de danos causados, o LOCATÁRIO deverá realizar a imediata reparação.
São deveres do LOCATÁRIO:
I - Pagar pontualmente o valor de cada reserva e das horas excedentes;
II - Levar imediatamente ao conhecimento da LOCADORA o surgimento de qualquer dano ou defeito cuja reparação a esta incumba, bem como as eventuais turbações de terceiros;
III - Não modificar a forma interna ou externa do imóvel sem o consentimento prévio e por escrito da LOCADORA.

CLÁUSULA SÉTIMA: DA RESPONSABILIDADE POR DANOS E REPAROS
O LOCATÁRIO compromete-se a utilizar o imóvel, equipamentos e utensílios disponibilizados pela LOCADORA de forma adequada e conforme sua finalidade original. Caso ocorra qualquer dano decorrente de mau uso, negligência ou uso indevido, o LOCATÁRIO será responsável pela reparação ou substituição do item danificado, devendo restituí-lo nas mesmas condições em que o recebeu. A constatação de eventuais danos será feita mediante inspeção pela LOCADORA, que notificará o LOCATÁRIO para providenciar o reparo no prazo máximo de 7 (sete) dias. Caso o LOCATÁRIO não realize a reparação dentro do prazo estipulado, a LOCADORA poderá efetuar o reparo diretamente, sendo os custos integralmente repassados ao LOCATÁRIO.

CLÁUSULA OITAVA: DA MANUTENÇÃO PREVENTIVA E REPAROS POR USO REGULAR
A LOCADORA se responsabiliza pela manutenção preventiva e corretiva dos equipamentos e utensílios disponibilizados, desde que os danos sejam decorrentes do uso normal e esperado dos mesmos. Caso ocorra qualquer falha ou defeito resultante do desgaste natural ou de vícios do próprio equipamento, a LOCADORA providenciará o reparo ou a substituição sem qualquer custo para o LOCATÁRIO. O LOCATÁRIO deverá comunicar imediatamente à LOCADORA qualquer problema detectado nos equipamentos para que a manutenção seja realizada em tempo hábil, evitando prejuízos à operação do espaço.

CLÁUSULA NONA: DO MONITORAMENTO POR CÂMERAS
O LOCATÁRIO declara estar ciente e de acordo que todas as áreas comuns do espaço são monitoradas por câmeras de segurança 24 horas por dia, visando a segurança do ambiente, a integridade dos equipamentos e a fiscalização do uso adequado das instalações. O monitoramento será utilizado, se necessário, para esclarecer eventuais ocorrências, como danos a equipamentos, descumprimento das regras contratuais ou qualquer outro fato relevante para a locação. Caso seja identificado, por meio das imagens, que um dano foi causado por mau uso, negligência ou uso indevido, o LOCATÁRIO será responsável pelo reparo ou substituição do item conforme previsto na Cláusula Sétima. As imagens captadas pelo sistema de segurança serão armazenadas por um período mínimo de 30 (trinta) dias e poderão ser utilizadas como prova em eventuais disputas ou esclarecimentos entre as partes. O LOCATÁRIO poderá solicitar acesso às gravações caso necessário, mediante justificativa e dentro do prazo de armazenamento das imagens. O monitoramento respeita a privacidade dos profissionais e pacientes, sendo restrito às áreas comuns e não abrangendo locais como banheiros.

CLÁUSULA DÉCIMA: DA OBRIGAÇÃO DE SUPORTE À VIDA E PRIMEIROS SOCORROS
O LOCATÁRIO declara estar ciente de que, para a realização de atendimentos odontológicos, estéticos ou cirúrgicos, é obrigatória a capacitação em primeiros socorros, suporte básico de vida e manejo de emergências médicas, devendo portar todos os insumos necessários para o atendimento emergencial de seus pacientes.
Parágrafo primeiro. Conforme a Resolução do Conselho Federal de Odontologia (CFO) e a RDC nº 50/2002 da ANVISA, a disponibilidade de oxigênio medicinal e desfibrilador externo automático (DEA) não constitui exigência legal para consultórios odontológicos que não realizam procedimentos sob sedação ou anestesia geral. Tais equipamentos são de caráter facultativo, recomendados apenas em clínicas que utilizem técnicas de sedação e ambientes hospitalares.
Parágrafo segundo. Diante disso, a LOCADORA não é obrigada a fornecer oxigênio ou desfibrilador, sendo de responsabilidade exclusiva do LOCATÁRIO portar e manter, em todas as ocasiões de atendimento, seu próprio kit de emergência, incluindo, mas não se limitando a: adrenalina injetável; corticoides injetáveis; anti-histamínicos; glicose; demais medicações de uso emergencial indicadas em protocolos odontológicos; e materiais auxiliares necessários ao suporte imediato de vida.
Parágrafo terceiro. O espaço poderá dispor apenas de recursos básicos de primeiros socorros, utilizados de forma complementar, sem que isso substitua ou exima o LOCATÁRIO da obrigação de possuir seu kit completo e atualizado.
Parágrafo quarto. O não cumprimento desta cláusula, bem como a ausência do material obrigatório ou da capacitação mínima em primeiros socorros, será considerado descumprimento contratual grave, podendo ensejar a rescisão imediata do contrato, sem prejuízo da responsabilização civil e ética do profissional.

CLÁUSULA DÉCIMA PRIMEIRA: DA RESPONSABILIDADE POR AUXILIARES OU OUTROS PROFISSIONAIS
Caso o LOCATÁRIO leve consigo auxiliar, colega de profissão ou qualquer outro profissional para atuar em conjunto durante os atendimentos, este será considerado sob total responsabilidade do LOCATÁRIO, tanto em relação a condutas clínicas quanto a eventuais danos causados a pacientes, equipamentos, materiais, instalações ou terceiros.
O LOCATÁRIO se compromete a responder integralmente por quaisquer prejuízos, infrações legais, éticas ou sanitárias decorrentes das ações ou omissões do referido acompanhante ou profissional, isentando a LOCADORA e o espaço {{espaco.nome}} de qualquer responsabilidade.

CLÁUSULA DÉCIMA SEGUNDA: DO USO TEMPORÁRIO DO ARMÁRIO
Durante as reservas, a LOCADORA disponibilizará ao LOCATÁRIO um armário de uso temporário, em local indicado pela LOCADORA, exclusivamente para armazenamento de itens pessoais e materiais de uso profissional durante o período em que estiver utilizando o espaço.
Uso e esvaziamento: o armário deverá ser utilizado apenas durante o horário da reserva do LOCATÁRIO, sendo obrigatória a retirada de todos os pertences ao final do expediente. Não será permitido o armazenamento de qualquer item entre os dias de uso, salvo autorização expressa da LOCADORA.
Proibições: é vedado o armazenamento de substâncias vencidas, ilegais, perigosas, inflamáveis ou de qualquer outro material que represente risco à saúde, segurança ou integridade das pessoas e do ambiente.
Responsabilidade: o LOCATÁRIO é responsável pela conservação e uso adequado do armário durante o período em que o estiver utilizando, devendo zelar por sua integridade e comunicar imediatamente à LOCADORA qualquer dano ou anormalidade constatada.
Isenção de responsabilidade e penalidades: o espaço {{espaco.nome}} e sua responsável técnica não se responsabilizam por quaisquer objetos deixados no local fora do horário de uso, nem por danos, perdas, extravios ou consequências decorrentes do uso indevido do armário. Em especial, caso o LOCATÁRIO armazene produtos vencidos, proibidos ou em desacordo com a legislação sanitária vigente, será o único responsável por tais irregularidades, inclusive perante a vigilância sanitária e demais órgãos de fiscalização. Caso o espaço seja autuado, advertido ou multado em decorrência de tais infrações, o LOCATÁRIO se compromete a arcar integralmente com os custos, sanções ou prejuízos decorrentes, isentando totalmente o espaço e sua responsável técnica de qualquer responsabilidade.
Acesso pela LOCADORA: a LOCADORA poderá acessar o armário a qualquer momento após o expediente do LOCATÁRIO, especialmente para vistoria, limpeza ou manutenção do ambiente.

CLÁUSULA DÉCIMA TERCEIRA: DO USO DAS SALAS
O LOCATÁRIO terá direito ao uso exclusivamente da sala indicada no Anexo de Uso Eventual de cada reserva, durante o horário nele previsto, sendo vedado o uso das demais salas do espaço sem reserva própria.

CLÁUSULA DÉCIMA QUARTA: DA RESCISÃO POR DESCUMPRIMENTO CONTRATUAL
A LOCADORA poderá dar como rescindido o presente contrato de pleno direito, independentemente de qualquer interpelação judicial, sem que assista ao LOCATÁRIO direito a qualquer indenização ou reclamação, quando, a seu critério, ocorrer o descumprimento de qualquer cláusula deste contrato.

CLÁUSULA DÉCIMA QUINTA: DO NÃO VÍNCULO EMPREGATÍCIO
As partes declaram, expressamente, que este contrato tem por objeto unicamente a cessão de uso de espaço físico por parte da LOCADORA ao LOCATÁRIO, inexistindo entre as partes qualquer vínculo empregatício, societário, hierárquico, técnico ou de subordinação. O LOCATÁRIO atuará de forma autônoma e independente, sendo o único e exclusivo responsável pela condução de seus atendimentos, agendamentos, definição de valores, métodos de trabalho, materiais utilizados e pela relação direta com seus clientes e pacientes. A LOCADORA não possui qualquer ingerência sobre a atividade exercida pelo LOCATÁRIO, tampouco acesso aos materiais, equipamentos ou instrumentos de trabalho por ele armazenados no espaço cedido, os quais permanecerão sob sua exclusiva guarda, responsabilidade e controle.
Parágrafo primeiro. O LOCATÁRIO reconhece que deverá observar todas as exigências legais relativas à sua atividade profissional, incluindo, mas não se limitando, à regularidade perante o respectivo Conselho de Classe, bem como possuir todas as autorizações e habilitações necessárias para a prestação de seus serviços, isentando a LOCADORA de qualquer responsabilidade nesse sentido.
Parágrafo segundo. Fica expressamente estabelecido que o espaço {{espaco.nome}} e sua responsável técnica não respondem, em nenhuma hipótese, por atos profissionais, danos, omissões, falhas técnicas, condutas éticas ou qualquer atendimento realizado pelo LOCATÁRIO, seja perante pacientes, órgãos fiscalizadores, conselhos de classe ou o Poder Judiciário.
Parágrafo terceiro. Em caso de envolvimento indevido do espaço {{espaco.nome}} ou de sua responsável técnica em processos judiciais, administrativos ou éticos em decorrência de condutas do LOCATÁRIO, este se compromete a tomar todas as medidas necessárias para a imediata exclusão do espaço do polo passivo da demanda, além de arcar com todos os custos e prejuízos eventualmente gerados, inclusive honorários advocatícios fixados em juízo, multas, perdas e danos.

CLÁUSULA DÉCIMA SEXTA: DA PROIBIÇÃO DE USO DA IDENTIDADE DO ESPAÇO
É expressamente proibido ao LOCATÁRIO utilizar o nome, logotipo, identidade visual, endereço, redes sociais, canais de contato ou qualquer elemento que identifique o espaço {{espaco.nome}} como responsável pelos atendimentos realizados pelo profissional locatário.
Parágrafo primeiro. O LOCATÁRIO não poderá utilizar prontuários, receituários, atestados, laudos ou qualquer outro documento que contenha o nome, logotipo ou informações institucionais do espaço {{espaco.nome}}, seja em papel, meio digital ou eletrônico.
Parágrafo segundo. É vedado ao LOCATÁRIO solicitar ou incentivar que seus pacientes realizem avaliações públicas (como no Google, redes sociais ou outras plataformas) vinculando tais atendimentos ao espaço {{espaco.nome}}, sendo esse ato considerado indevido e passível de responsabilização contratual.
Parágrafo terceiro. É vedado ao LOCATÁRIO tirar fotos, gravar vídeos ou divulgar imagens contendo a logomarca, fachada, placas ou quaisquer elementos visuais que remetam à identidade do espaço {{espaco.nome}}, salvo mediante autorização prévia, expressa e por escrito da LOCADORA.
O descumprimento de qualquer item desta cláusula poderá ensejar a rescisão imediata do contrato, sem prejuízo das medidas judiciais cabíveis para reparação de danos à imagem e à reputação do espaço.

CLÁUSULA DÉCIMA SÉTIMA: DOS ANEXOS DE USO EVENTUAL
A cada reserva, as condições específicas, como sala, data, horário, duração, valores e política de cancelamento, são registradas automaticamente pela plataforma em documento complementar denominado Anexo de Uso Eventual.
O LOCATÁRIO aceita eletronicamente o anexo ao confirmar cada reserva, servindo esse aceite como concordância com as condições pactuadas para aquela utilização específica.
Cada anexo aceito terá validade jurídica vinculada a este contrato, dispensando a necessidade de novo instrumento contratual a cada utilização, e ficará disponível ao LOCATÁRIO na plataforma.

CLÁUSULA DÉCIMA OITAVA: DAS FUNÇÕES DA RECEPCIONISTA
A recepcionista contratada para atuar nas dependências do espaço responde exclusivamente à LOCADORA.
Fica expressamente estabelecido que a referida recepcionista não possui qualquer vínculo de subordinação ou obrigação funcional perante os profissionais autônomos que utilizam as salas, sendo vedada qualquer forma de comando, ordem ou gestão direta por parte destes.
Parágrafo único. É expressamente vedada a marcação de agenda pela recepcionista para os profissionais autônomos locatários das salas.

CLÁUSULA DÉCIMA NONA: DO ACESSO AO CONDOMÍNIO E À SALA FORA DO HORÁRIO
O acesso ao condomínio e à sala pelo LOCATÁRIO fora do horário reservado só será permitido mediante autorização prévia e envio de e-mail à administração do condomínio pela LOCADORA.
Parágrafo único. É vedada a entrada nas dependências do espaço sem a presença da recepcionista.

CLÁUSULA VIGÉSIMA: DO ENCERRAMENTO DA AUTORIZAÇÃO DE USO
A utilização das salas prevista neste contrato não gera direito adquirido, expectativa de continuidade, renovação automática ou exclusividade em favor do LOCATÁRIO.
A LOCADORA poderá, a qualquer tempo, deixar de disponibilizar novas reservas ao LOCATÁRIO, independentemente de justificativa, desde que sejam observadas as obrigações financeiras pendentes entre as partes.
A autorização de uso poderá, ainda, ser encerrada imediatamente pela LOCADORA nas seguintes hipóteses:
I - inadimplência de qualquer obrigação prevista neste contrato;
II - descumprimento de qualquer cláusula contratual;
III - utilização da sala em desacordo com a finalidade contratada;
IV - prática de ato que coloque em risco a segurança, a reputação, o funcionamento do espaço, seus profissionais, pacientes ou colaboradores;
V - prática de qualquer conduta que torne inconveniente, incompatível ou prejudicial a continuidade da utilização do espaço, a critério fundamentado da LOCADORA, considerando a segurança, a organização, o funcionamento do espaço, o relacionamento com pacientes, colaboradores, demais profissionais ou a preservação da imagem e reputação do espaço {{espaco.nome}}.
O encerramento da autorização de uso previsto nesta cláusula não dará direito ao LOCATÁRIO a qualquer indenização, lucros cessantes, perdas e danos ou expectativa de renovação da utilização das salas, permanecendo apenas o direito ao recebimento de eventual saldo credor apurado no encontro de contas previsto neste contrato.

E, por estarem de pleno acordo, as partes firmam o presente contrato de forma digital, por meio da plataforma eletrônica disponibilizada pela LOCADORA, cujo aceite eletrônico tem a mesma validade jurídica que a assinatura física, conforme a Medida Provisória nº 2.200-2/2001 e demais legislações aplicáveis.
O registro de aceite eletrônico realizado pelo LOCATÁRIO, com data, hora e IP de acesso, passa a integrar o presente instrumento, dispensando a necessidade de vias físicas assinadas.`;

/**
 * Anexo de um reagendamento: o horário novo, o valor da sala depois da troca
 * e, se a duração aumentou, a diferença paga agora (comissão e taxa só sobre
 * as horas a mais). Mesma conta no checkout e no servidor.
 */
export function anexoDoReagendamento(r: {
  sala: string;
  dia: string;
  inicio: string;
  fim: string;
  horas: number;
  horasPlano: number;
  novoValorSala: number;
  /** Data e horário da reserva antes da troca. */
  original: { dia: string; inicio: string; fim: string };
  diferenca: { comissao: number; taxaGateway: number; totalGeral: number } | null;
  metodo: "pix" | "cartao" | null;
}): Omit<DadosAnexo, "versaoContrato" | "horasCancelamentoGratuito" | "percentualRetido"> {
  return {
    sala: r.sala,
    dia: r.dia,
    inicio: r.inicio,
    fim: r.fim,
    horas: r.horas,
    horasPlano: r.horasPlano,
    valorSala: r.novoValorSala,
    comissao: r.diferenca?.comissao ?? 0,
    itens: [],
    taxaProcessamento: r.diferenca?.taxaGateway ?? 0,
    formaPagamento: r.diferenca ? r.metodo : null,
    total: r.diferenca?.totalGeral ?? 0,
    rotuloTotal: "Diferença paga neste reagendamento",
    observacao: `Reagendamento da reserva de ${r.original.dia.split("-").reverse().join("/")}, ${r.original.inicio.slice(0, 5)} às ${r.original.fim.slice(0, 5)}.`,
  };
}
