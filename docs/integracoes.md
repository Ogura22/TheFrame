# Integrações do TheFrame

Referência técnica das integrações com Supabase, Vercel e Asaas. Para uma
explicação sem código (sócios, espaços), veja o documento "TheFrame —
Integrações" no Claude. A documentação do projeto também fica no Notion
(página "TheFrame").

Última revisão: 2026-12-19.

## Visão geral

```
  localhost (npm run dev)          Vercel (goudcoworking.vercel.app)
  código da pasta local            código da branch master no GitHub
           │                                   │       ▲
           ▼                                   ▼       │ webhook
  Supabase de TESTES              Supabase de PRODUÇÃO │
  Asaas sandbox                   Asaas produção ──────┘
                                  (Pix / cartão, split → carteira do espaço)
```

- São **dois** projetos Supabase: o `.env.local` aponta para o de testes; a
  Vercel (Production) usa o de produção, que é o projeto antigo. Dados criados
  no localhost não aparecem no site.
- Migrations novas precisam ser rodadas **nos dois** bancos.
- A Vercel publica sozinha a cada push na `master`.
- O webhook do Asaas só alcança a Vercel. No localhost, a confirmação de
  pagamento depende da consulta manual (`/api/pagamentos/status`).

## Variáveis de ambiente

Ficam em `.env.local` (fora do Git) e em *Vercel → Settings → Environment
Variables*. O Next só lê o `.env.local` ao iniciar: depois de alterar,
reinicie o `npm run dev`.

| Variável | Uso |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL da API do Supabase (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave pública (`sb_publishable_...`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave de servidor (`sb_secret_...`). Só no servidor |
| `ASAAS_API_KEY` | Chave da conta da **plataforma** no Asaas. No `.env.local`, escreva `\$aact_...` (com a barra); na Vercel, sem a barra |
| `ASAAS_API_URL` | Opcional. Vazio = sandbox (`https://api-sandbox.asaas.com/v3`). Produção: `https://api.asaas.com/v3` |
| `APP_URL` | Só na Vercel: `https://goudcoworking.vercel.app` (mesmo domínio cadastrado no Asaas). Base da URL de retorno após o pagamento; se o Asaas recusar o domínio, o app cobra sem retorno automático |
| `ASAAS_WEBHOOK_TOKEN` | Token configurado no webhook do painel do Asaas; o app compara com o header `asaas-access-token` |

## Supabase

- **Migrations** ficam em `supabase/migrations/` e **não** são aplicadas pela
  Vercel. Cada arquivo novo deve ser rodado no *SQL Editor* do Supabase, em
  ordem, no banco de testes e no de produção.
- Scripts avulsos (não são migrations, rodam uma vez à mão) ficam em
  `supabase/scripts/`.
- `20261207120000_pagamentos_asaas.sql`
  - colunas `espacos.asaas_wallet_id`, `perfis.asaas_customer_id`,
    `reservas.asaas_payment_id / pagamento_url / pagamento_metodo /
    valor_total / expira_em`
  - trigger `trava_pagamento_reserva`: um cliente não consegue marcar a
    própria reserva como paga/confirmada pelo navegador
- `20261207130000_seguranca_perfis_horarios_ocupados.sql`
  - `handle_new_user` lê o tipo do usuário de `raw_app_meta_data` (não do
    metadata enviado pelo navegador no signUp)
  - trigger `protege_campos_perfil`: usuário comum não altera tipo/espaço
  - função `horarios_ocupados(sala, dia, ignorar)`: devolve só início/fim das
    reservas ativas da sala, sem dados de quem reservou; só para usuários da
    mesmo espaço

- `20261209120000_renomeia_clinica_para_espaco.sql` (rebrand)
  - `clinicas` vira `espacos`, `clinica_id` vira `espaco_id` em todas as
    tabelas, o papel `clinica_admin` vira `anfitriao` e `minha_clinica()` vira
    `meu_espaco()`; recria `handle_new_user`, `protege_campos_perfil` e
    `horarios_ocupados` com os nomes novos
  - **Aplicar junto com o deploy desta versão**: o site que ainda usa os nomes
    antigos quebra assim que a migration roda (o Supabase é o mesmo para
    localhost e Vercel)
- `20261209130000_espaco_aprovacao.sql`
  - `espacos.aprovacao` (`pendente` / `aprovado` / `rejeitado`); espaços
    existentes ficam `aprovado`; `cnpj` vira `documento` (CNPJ ou CPF)
  - trigger `protege_aprovacao_espaco`: só super admin (ou service role) muda
    a aprovação
- `20261211*`: fotos das salas, RLS só para a equipe do espaço, logomarca do
  espaço (white label), cadastro de cliente completo
- `20261212*`: anfitrião cancela qualquer reserva e reserva sem custo; sala
  ativa/inativa
- `20261215120000_assinaturas_asaas.sql`
  - assinaturas de planos cobradas pelo Asaas: status `pendente` /
    `ativa` / `inadimplente` / `cancelada`, `asaas_subscription_id`,
    `encerra_em` (cancelamento no fim do ciclo), `proximo_plano_id` (troca
    agendada), `ultimo_pagamento_id`
  - só o servidor cria e altera assinaturas (fechado o insert pelo cliente)
- `20261219120000_permissoes_data_api.sql`
  - GRANTs para `anon` / `authenticated` / `service_role` no schema `public`.
    Projetos Supabase novos não dão mais essas permissões sozinhos e o app
    recebe `permission denied` (42501). Inofensivo nos projetos antigos.

Script `supabase/scripts/virada-asaas-producao.sql`: rodado **uma vez** no
Supabase de produção ao trocar o Asaas de sandbox para produção (cancela
reservas pendentes e assinaturas do sandbox e limpa IDs do sandbox). Nunca
rodar no banco de testes.

## Cadastro de anfitrião

`/cadastro/anfitriao` chama a Server Action `cadastrarAnfitriao`
([src/app/cadastro/anfitriao/actions.ts](../src/app/cadastro/anfitriao/actions.ts)):
cria o espaço como `pendente`, cria o usuário e grava `tipo` e `espaco_id` no
`app_metadata` (só a service role escreve ali). Até o super admin aprovar em
*Admin → Espaços*, o anfitrião vê a tela "Cadastro em análise".

## Asaas: fluxo de pagamento da reserva

Arquivos principais:

| Arquivo | Papel |
| --- | --- |
| [src/lib/asaas.ts](../src/lib/asaas.ts) | Cliente da API (clientes, cobranças, consulta, exclusão) |
| [src/lib/precos.ts](../src/lib/precos.ts) | Cálculo do valor, usado pela tela e pelo servidor |
| [src/lib/pagamentos.ts](../src/lib/pagamentos.ts) | Conflito de horário, expiração, confirmação, estorno |
| [src/app/api/pagamentos/reserva/route.ts](../src/app/api/pagamentos/reserva/route.ts) | Cria reserva pendente + cobrança |
| [src/app/api/pagamentos/status/route.ts](../src/app/api/pagamentos/status/route.ts) | Consulta o Asaas (garantia se o webhook atrasar) |
| [src/app/api/asaas/webhook/route.ts](../src/app/api/asaas/webhook/route.ts) | Recebe os eventos do Asaas |
| [src/app/cliente/pagamento/page.tsx](../src/app/cliente/pagamento/page.tsx) | Tela de retorno após pagar |

Passo a passo:

1. Cliente escolhe sala, horário, itens e método (Pix ou cartão). CPF é
   obrigatório para o Asaas e é pedido se faltar no perfil.
2. `POST /api/pagamentos/reserva` recalcula o valor no servidor
   (`calcularReserva`), checa conflito e libera reservas vencidas.
3. Cria a reserva com `status = pendente`, `pago = false` e
   `expira_em = agora + 30 min` (`MINUTOS_SEGURANDO_HORARIO`).
4. Cria o cliente no Asaas na primeira vez (`perfis.asaas_customer_id`) e a
   cobrança com split para `espacos.asaas_wallet_id`.
5. O cliente paga na tela do Asaas (`pagamento_url`).
6. Webhook (cobranças avulsas; mensalidades de plano, que trazem
   `payment.subscription`, seguem o fluxo da seção de assinaturas):
   - `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` → `confirmarPagamento`
     (idempotente; se a reserva já expirou, só reativa se o horário estiver
     livre)
   - `PAYMENT_OVERDUE` / `PAYMENT_DELETED` → `cancelarPorFaltaDePagamento`
   - `PAYMENT_REFUNDED` → `registrarEstorno`
   - erro no processamento responde 500 e o Asaas reenvia depois
7. Reservas pendentes vencidas são canceladas e a cobrança é excluída no
   Asaas (`liberarReservasExpiradas`).

## Asaas: assinaturas de planos

Arquivos: [src/lib/assinaturas.ts](../src/lib/assinaturas.ts),
`src/app/api/planos/{assinar,cancelar,status}`.

- Mensalidade **só no cartão de crédito**, recorrência mensal no Asaas.
- Split: o cliente paga o preço do plano e o espaço recebe **92%**
  (`fixedValue`); os 8% da plataforma são descontados, não somados.
- Troca e cancelamento valem **no fim do ciclo pago**, sem estorno
  (`encerra_em`, `proximo_plano_id`).
- O Asaas gera a próxima mensalidade cerca de 40 dias antes. Ao cancelar, o
  app remove a assinatura e apaga a cobrança futura já gerada.
- Webhook com `payment.subscription`:
  - `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` → ativa ou renova o ciclo
  - `PAYMENT_OVERDUE` → `inadimplente` (cliente volta às regras do avulso)
  - `PAYMENT_REFUNDED` → registra o estorno da assinatura
- Plano Fixo: "preço sob consulta"; horário recorrente automático fica para a
  etapa 2.

## Split e valores da reserva

```
espaço (split fixedValue)  = sala + itens, cheios
plataforma                 = comissão (8% da sala), cheia
taxa de processamento      = tarifa do Asaas, repassada ao cliente,
                             calculada sobre o TOTAL da cobrança
total cobrado              = (espaço + comissão + tarifa fixa) / (1 − tarifa %)
```

Tarifas por forma de pagamento (`TARIFAS_ASAAS` em `src/lib/precos.ts`):

| Forma | Tarifa | Observação |
| --- | --- | --- |
| Pix | R$ 1,99 | Provisória: ajustar pelo valor líquido da 1ª cobrança real |
| Cartão | 1,99% + R$ 0,49 | Promoção até 2027-03-14; depois cai sozinha para 2,99% + R$ 0,49 |

- O total é arredondado para cima no centavo, para a tarifa nunca deixar o
  split sem saldo.
- Se nada há a cobrar (tudo coberto pelo plano), não se cria cobrança no
  Asaas.
- `COMISSAO_PCT` (8%) vale para todos os espaços. O campo
  `espacos.comissao_percentual` do Admin **é ignorado** no cálculo.
- O Split precisa estar habilitado na conta da **plataforma**
  (*Integrações → Segurança → Habilitar Split de pagamento*, confirmação por
  SMS/Token). A conta do espaço só recebe.
- A Wallet ID do espaço tem que ser de **outra** conta Asaas: não é possível
  fazer split para a própria conta que emite a cobrança.
- Conta da plataforma pessoa física (CPF) não cria subcontas via API
  (`POST /accounts` → 403). Com CNPJ, o app poderia criar a conta do espaço e
  obter a Wallet ID automaticamente.

## Cadastrar um espaço

1. O espaço abre conta no Asaas.
2. Copia a Wallet ID em *Integrações* (formato `0b8a1c2d-...`).
3. Admin do app: *Espaços* → espaço → **Wallet ID do Asaas** → salvar.

## Checklist sandbox → produção

Virada iniciada em 2026-12-19.

- [x] Supabase de testes separado (`.env.local`); produção fica com o projeto
      antigo (Vercel)
- [x] `ASAAS_API_KEY` de produção (conta do The Frame) na Vercel Production
- [x] Webhook no painel real: `https://goudcoworking.vercel.app/api/asaas/webhook`,
      eventos de cobrança, token novo = `ASAAS_WEBHOOK_TOKEN` na Vercel
- [x] `APP_URL` na Vercel
- [x] `supabase/scripts/virada-asaas-producao.sql` rodado no banco de produção
- [x] Wallet ID de produção do Goud cadastrada
- [x] Chave Pix aleatória criada na conta Asaas
- [ ] Confirmar `ASAAS_API_URL=https://api.asaas.com/v3`, Split habilitado e
      site `https://goudcoworking.vercel.app` cadastrado (*Minha Conta →
      Informações*) na conta real
- [ ] **1ª cobrança real**: a fatura abriu sem forma de pagamento ("Não há
      formas de pagamento disponíveis"). Testar reserva nova depois da chave
      Pix; se continuar, checar a aprovação da conta com o Asaas
- [ ] Ajustar a tarifa do Pix em `precos.ts` pelo valor líquido
- [ ] Migrar a conta Asaas do CPF pessoal para **CNPJ** (o CPF aparece nas
      faturas)
- [ ] SMTP próprio no Supabase de produção (adiado; precisa de domínio).
      Sem ele, o cadastro de cliente real falha ao enviar a confirmação
- [ ] Validação de dados reais no cadastro (CPF único, celular etc.)

Não divulgar para clientes antes do SMTP e da conta em CNPJ.

## Erros conhecidos

| Erro | Causa | Solução |
| --- | --- | --- |
| "Este espaço ainda não configurou o recebimento de pagamentos online." | `espacos.asaas_wallet_id` vazio | Cadastrar a Wallet ID no admin |
| "O email informado é inválido." | E-mail sem domínio completo (ex.: `teste3@teste3`) | Corrigido: `criarClienteAsaas` só envia e-mail válido |
| "A criação de Split de pagamento está desabilitada." | Split desligado na conta da plataforma | Habilitar na conta da plataforma, não na do espaço |
| "Contas de pessoa física (CPF) não podem criar subcontas" | Conta da plataforma é CPF | Criar a conta do espaço manualmente ou usar CNPJ |
| "Não há nenhum domínio configurado em sua conta." | Conta da plataforma sem site cadastrado (só acontece fora do localhost, onde o app envia URL de retorno) | Cadastrar `https://goudcoworking.vercel.app` em *Minha Conta → Informações* na conta da plataforma |
| Login funciona na Vercel e falha no localhost | São bancos diferentes: o usuário de produção não existe no Supabase de testes (ou o `.env.local` tem URL e chave de projetos diferentes) | Criar o usuário no banco de testes; conferir que URL e chaves do `.env.local` são do mesmo projeto e reiniciar o `npm run dev` |
| `permission denied` (42501), até no próprio perfil | Projeto Supabase novo sem GRANTs na Data API | Rodar `20261219120000_permissoes_data_api.sql` |
| "Não há formas de pagamento disponíveis" na fatura | 1ª cobrança real em produção; em investigação (chave Pix / aprovação da conta) | Ver checklist de produção |
| Pagamento parado em "Aguardando" no localhost | Webhook não alcança o localhost | Esperado; testar na Vercel ou abrir "Minhas reservas" |
