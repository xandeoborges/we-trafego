# Rastreamento real de chegada (reatribuição) — Design

## Contexto

O we-trafego hoje usa `creationDate` da tarefa no Taskrow como "horário de chegada". Isso está errado num cenário real e comum: uma tarefa é criada para a Deborah, ela executa e devolve, e depois a **mesma tarefa** (mesmo `taskID`) volta para ela para um ajuste — só muda o responsável (`owner`) de novo, sem criar um registro novo no Taskrow. O painel continua mostrando o horário da criação original, não o do reenvio.

Exemplo real reportado: tarefa #21271 criada às 11h33, devolvida às 11h38, reenviada para a Deborah às 12h05 — mas o dashboard mostra 11h33.

Investigação confirmou:
- A API da Taskrow (`v2/tasks/taskPanel/listTasks`) não expõe nenhum campo de "última reatribuição" — só `creationDate` (imutável, fixo desde a criação), `dueDate`, `closingDate`, `standByDate`. Testado um conjunto de endpoints candidatos de histórico/timeline (`v1/Task/GetTaskHistory`, `v2/tasks/{id}/history`, etc.) — todos retornam 404.
- Confirmado pelo usuário: quando uma tarefa "volta pra ajuste", é a **mesma tarefa, mesmo número**, só o responsável muda de novo — não é uma tarefa/subtarefa nova.

Conclusão: não existe como derivar esse horário lendo o estado atual da Taskrow. A única forma é o próprio we-trafego observar mudanças de responsável ao longo do tempo e guardar esse histórico.

## Armazenamento: Supabase (tabela nova)

O projeto Supabase já usado por outros dashboards WE tem tabelas atualizadas 1x/dia (processo batch) — inadequadas para esse caso, que precisa de dados quase em tempo real. Solução: criar uma **tabela nova**, dedicada a este propósito, no mesmo projeto Supabase, mantida atualizada pelo próprio we-trafego (não pelo processo batch existente).

### Schema

```sql
create table task_arrivals (
  id                   bigint generated always as identity primary key,
  task_id              bigint not null,
  task_title           text not null,
  client_display_name  text not null,
  request_type_name    text not null,
  owner_login          text not null,       -- 'Deborah Klesl' | 'Amanda Reis'
  closed               boolean not null,
  arrived_at           timestamptz not null,
  last_seen_at         timestamptz not null,
  is_current           boolean not null default true
);
```

`task_arrivals` é um **log de eventos de chegada**, não uma linha mutável por tarefa. Cada vez que uma tarefa passa a ser da Deborah ou da Amanda (pela primeira vez, ou de novo depois de ter saído), nasce uma linha nova. Isso preserva a pesquisa histórica por data mesmo depois que a tarefa sai da mão delas — requisito já estabelecido antes desta mudança ("não é para gerenciar as tarefas abertas, e sim o dia e hora que elas entraram").

RLS: a chave pública (anon) usada pelo navegador tem permissão `SELECT` apenas nesta tabela — sem `INSERT`/`UPDATE`/`DELETE`, e sem acesso às demais tabelas do mesmo projeto Supabase. Escrita é feita só pela Edge Function, com a service role key.

## Captura: Supabase Edge Function agendada

Uma Edge Function (TypeScript/Deno) roda a cada 5 minutos, agendada nativamente pelo Supabase (`pg_cron` + `pg_net` chamando a URL da função — padrão documentado oficialmente, independente do plano da Vercel, que é Hobby/gratuito e só permite Cron Jobs 1x/dia).

### Lógica do poll (por execução)

1. Busca todas as tarefas da Taskrow (mesma paginação já usada: `v2/tasks/taskPanel/listTasks`, 100/página, até 30 páginas), filtra por `owner.userLogin ∈ {"Deborah Klesl", "Amanda Reis"}`.
2. Para cada tarefa filtrada, compara com a linha `is_current = true` existente para aquele `task_id` (se houver):
   - **Não existe linha `is_current`, e a tarefa nunca apareceu na tabela antes (nenhuma linha, nem histórica):** insere linha nova com `arrived_at = creationDate` da Taskrow (não temos histórico anterior — a criação é o melhor palpite disponível). Cobre tanto tarefas genuinamente novas quanto o primeiro poll depois do deploy (bootstrap automático, sem script de migração separado).
   - **Não existe linha `is_current`, mas já existem linhas históricas para esse `task_id`:** é uma chegada nova de verdade (voltou depois de ter saído) — insere linha nova com `arrived_at = agora`.
   - **Existe linha `is_current` com o mesmo `owner_login`:** nada mudou — atualiza só `last_seen_at` e `closed` (mantém `arrived_at`).
   - **Existe linha `is_current` mas com `owner_login` diferente** (trocou entre Deborah e Amanda): fecha a linha atual (`is_current = false`), insere linha nova com `arrived_at = agora` e o novo responsável.
3. Qualquer linha `is_current = true` cujo `task_id` **não apareceu** neste poll como pertencente à Deborah/Amanda (a tarefa foi devolvida/reatribuída para outra pessoa): fecha a linha (`is_current = false`, atualiza `last_seen_at`) — não apaga, fica registrada para a pesquisa histórica.

### Precisão

Como depende de checagem periódica (não existe evento em tempo real da Taskrow), o horário registrado pode ter até ~5 minutos de diferença do momento exato da reatribuição. Suficiente para decidir corretamente o bloco manhã/tarde na grande maioria dos casos; uma reatribuição bem em cima das 12h pode ocasionalmente cair no bloco errado. Limitação aceita — não há fonte de dado melhor disponível.

### Tratamento de erro

Se a chamada à Taskrow falhar num ciclo (rede instável, API fora do ar), a função registra o erro e não atualiza nada nesse ciclo — sem retry dentro do mesmo ciclo. O próximo poll (5 min depois) tenta de novo. Um atraso ocasional de alguns minutos não tem impacto prático no caso de uso.

### Credenciais

A API key da Taskrow fica guardada como segredo do lado do Supabase (nunca chega ao navegador nem à Vercel) — só a Edge Function tem acesso.

## Front-end: o que muda no we-trafego

**Sai do projeto:**
- `src/lib/taskrow.ts` (fetch/paginação/transformação da Taskrow) — não é mais chamado pelo navegador.
- `api/taskrow.ts` (proxy serverless da Vercel) e o proxy de dev em `vite.config.ts`.
- Variáveis `VITE_TASKROW_URL` / `VITE_TASKROW_API_KEY` na Vercel — não são mais necessárias no site.

**Entra:**
- `src/lib/arrivals.ts` — usa `@supabase/supabase-js` para buscar da tabela `task_arrivals` com a chave anon (somente leitura, restrita por RLS). Expõe um tipo (`Arrival`) equivalente ao antigo `TaskrowTask`, mas com `ArrivedAt` no lugar de `CreationDate`, mais os mesmos campos de exibição (`TaskTitle`, `ClientDisplayName`, `RequestTypeName`, `OwnerUserLogin`, `Closed`).
- Variáveis novas na Vercel: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

**Continua igual:**
- `src/lib/trafego.ts` (filtro por responsável/dia, classificação em bloco manhã/tarde, ordenação) — só passa a operar sobre `ArrivedAt` em vez de `CreationDate`; a lógica em si (limite das 12h, filtro por dia local, ordenação crescente) não muda.
- UI (`TrafegoPage.tsx`, `ArrivalBlockSection.tsx`, `DateControls.tsx`, `Header.tsx`) — mesma estrutura, mesmos blocos coloridos, mesmo seletor de data/responsável. O filtro de data e a lista continuam mostrando todos os registros de chegada do dia, ativos e históricos (encerrados), sem perder a pesquisa por dias anteriores.

**Sem fallback:** se o poll do Supabase parar por algum motivo, o painel mostra o último dado que conseguiu buscar (ou erro) — mesmo comportamento de hoje quando a Taskrow está fora do ar. Não será construído um caminho alternativo voltando a bater na Taskrow direto do navegador, para não duplicar a lógica de busca em dois lugares.

## Testes

A lógica de decisão do poll (Parte "Lógica do poll" acima) é isolada numa função pura testável com `bun test`: recebe a lista atual de tarefas Deborah/Amanda vinda da Taskrow + as linhas atuais da tabela (`is_current = true`) e devolve a lista de operações a aplicar (inserir linha nova, fechar linha, atualizar `last_seen_at`/`closed`) — sem depender da Edge Function rodando de verdade nem de uma conexão real ao Supabase. A Edge Function em si fica fina: busca Taskrow → chama essa função pura → aplica as operações retornadas no banco.

`src/lib/arrivals.ts` (fetch do Supabase) segue o padrão já estabelecido no projeto: sem teste de UI/integração, só a lógica pura ganha cobertura.

## Fora de escopo

- Retry automático dentro do mesmo ciclo de poll em caso de falha.
- Caminho alternativo (fallback) buscando a Taskrow diretamente caso o Supabase esteja indisponível.
- Qualquer alteração na regra de negócio já existente (limite das 12h, exclusão do grupo OPERAÇÕES do we-criacao, etc.) — esta mudança afeta só a fonte do horário de chegada.
- Notificação/alerta caso a Edge Function pare de rodar — não solicitado.
