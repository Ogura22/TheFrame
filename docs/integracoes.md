# Integrações do TheFrame

Referência técnica das integrações com Supabase, Vercel e Asaas. Para uma
explicação sem código (sócios, espaços), veja o documento "TheFrame —
Integrações" no Claude.

Última revisão: 2026-12-07.

## Visão geral

```
  localhost (npm run dev)          Vercel (goudcoworking.vercel.app)
  código da pasta local            código da branch master no GitHub
           │                                   │       ▲
           └───────────────┬───────────────────┘       │ webhook
                           ▼                           │
                 Supabase (um projeto só)        Asaas (Pix / cartão)
                 banco, auth, storage            split → carteira do espaço
```

- localhost e Vercel usam o **mesmo** projeto Supabase: dados criados em teste
  local aparecem no site.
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
  ordem.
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
6. Webhook:
   - `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` → `confirmarPagamento`
     (idempotente; se a reserva já expirou, só reativa se o horário estiver
     livre)
   - `PAYMENT_OVERDUE` / `PAYMENT_DELETED` → `cancelarPorFaltaDePagamento`
   - `PAYMENT_REFUNDED` → `registrarEstorno`
   - erro no processamento responde 500 e o Asaas reenvia depois
7. Reservas pendentes vencidas são canceladas e a cobrança é excluída no
   Asaas (`liberarReservasExpiradas`).

## Split e valores

```
total cobrado = sala + comissão (8% da sala) + taxa (2,99% da sala) + itens
carteira do espaço (split fixedValue) = sala + itens
plataforma = comissão + taxa − tarifa do Asaas
```

- Percentuais em `COMISSAO_PCT` e `TAXA_GATEWAY_PCT` (`src/lib/precos.ts`),
  iguais para todos os espaços. `espacos.comissao_percentual` **ainda não**
  é usado no cálculo.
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

- [ ] Conta real da plataforma aprovada no Asaas (definir CPF ou CNPJ)
- [ ] Site `https://goudcoworking.vercel.app` cadastrado na conta real da
      plataforma (*Minha Conta → Informações*). Um só, vale para todos os espaços; sem ele o Asaas recusa a URL de retorno (`callback.successUrl`)
- [ ] Split habilitado na conta real
- [ ] `ASAAS_API_KEY` de produção na Vercel
- [ ] `ASAAS_API_URL=https://api.asaas.com/v3` na Vercel
- [ ] Webhook no painel real: `https://goudcoworking.vercel.app/api/asaas/webhook`,
      eventos de cobrança, token = `ASAAS_WEBHOOK_TOKEN`
- [ ] `ASAAS_WEBHOOK_TOKEN` na Vercel
- [ ] Wallet ID real de cada espaço cadastrado
- [ ] Pagamento real de valor baixo testado de ponta a ponta

## Erros conhecidos

| Erro | Causa | Solução |
| --- | --- | --- |
| "Este espaço ainda não configurou o recebimento de pagamentos online." | `espacos.asaas_wallet_id` vazio | Cadastrar a Wallet ID no admin |
| "O email informado é inválido." | E-mail sem domínio completo (ex.: `teste3@teste3`) | Corrigido: `criarClienteAsaas` só envia e-mail válido |
| "A criação de Split de pagamento está desabilitada." | Split desligado na conta da plataforma | Habilitar na conta da plataforma, não na do espaço |
| "Contas de pessoa física (CPF) não podem criar subcontas" | Conta da plataforma é CPF | Criar a conta do espaço manualmente ou usar CNPJ |
| "Não há nenhum domínio configurado em sua conta." | Conta da plataforma sem site cadastrado (só acontece fora do localhost, onde o app envia URL de retorno) | Cadastrar `https://goudcoworking.vercel.app` em *Minha Conta → Informações* na conta da plataforma |
| Login funciona na Vercel e falha no localhost | `.env.local` com URL/chave de outro projeto Supabase | Copiar as variáveis da Vercel e reiniciar o `npm run dev` |
| Pagamento parado em "Aguardando" no localhost | Webhook não alcança o localhost | Esperado; testar na Vercel ou abrir "Minhas reservas" |
