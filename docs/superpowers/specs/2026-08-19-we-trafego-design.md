# we-trafego — Design

## Contexto

A Deborah Klesl e a Amanda Reis (ambas do grupo de aprovação `OPERAÇÕES` no Taskrow, área de Tráfego) recebem jobs ao longo do dia e precisam organizá-los por ordem de chegada para planejar o trabalho. Hoje não existe uma visão dedicada a isso — o dashboard we-criacao inclusive exclui o grupo `OPERAÇÕES` de propósito, por não ser um núcleo criativo.

Este projeto é um novo dashboard independente, `we-trafego`, que reaproveita a mesma API Taskrow e as mesmas credenciais do we-criacao, mas com um propósito único: listar os jobs que entraram para a Deborah e a Amanda, em ordem de chegada, com data e hora, agrupados visualmente em dois blocos por horário de entrada.

## Regra de negócio

- **Responsáveis (fixo):** tarefas cujo `owner.userLogin` seja exatamente `"Deborah Klesl"` ou `"Amanda Reis"`. Não é dinâmico por grupo de aprovação — é uma lista fixa de duas pessoas.
- **Data de chegada:** `creationDate` da tarefa no Taskrow (mesmo campo já usado pelo we-criacao). É o que define tanto o filtro de dia quanto o horário exibido.
- **Filtro de dia:** um seletor de data (padrão: hoje) mostra todas as tarefas cujo `creationDate` cai naquele dia — abertas ou fechadas, já que o objetivo é registrar quando a tarefa entrou, não gerenciar o status atual dela. O status (aberta/fechada) aparece como badge informativo na linha, mas não filtra a lista.
- **Blocos por horário de entrada**, dentro do dia selecionado:
  - **Bloco Manhã** (`creationDate` com hora local < 12h): job alocado para o mesmo dia.
  - **Bloco Tarde** (`creationDate` com hora local ≥ 12h): job alocado para a manhã do dia seguinte.
  - Cada bloco tem uma cor de destaque distinta e consistente em toda a interface.
- **Ordenação:** dentro de cada bloco, tarefas em ordem crescente de `creationDate` (ordem de chegada).

## Arquitetura

Projeto novo e independente (não uma página dentro do we-criacao), mesma stack: React 19 + TypeScript + Vite, gerenciado com `bun`. Reaproveita a estrutura de acesso à API do we-criacao:

- `api/taskrow.ts` — função serverless da Vercel, proxy para a Taskrow API server-side (mesmo allowlist de paths), usada em produção.
- `vite.config.ts` — proxy de dev `/taskrow-api` injetando o header `__identifier` com a API key, para uso local.
- `.env` (não versionado) — `VITE_TASKROW_URL`, `VITE_TASKROW_API_KEY`, mesmas credenciais do we-criacao (projeto Taskrow é o mesmo; só o consumo muda).

### Data flow

1. **`src/lib/taskrow.ts`** — portado do we-criacao: busca todas as tarefas da empresa via `GET v2/tasks/taskPanel/listTasks` (paginado, 100/página via `nextToken`, até 30 páginas) e transforma em `TaskrowTask[]`. Mesma função `parseTaskrowDate`, mesmo parsing de `Complexity`/`RequestTypeClassificationName` mantidos por consistência de tipo, ainda que não sejam o foco central da UI aqui. **Não** porta a lógica de núcleo/cargo/capacidade (`buildNucleoDirectory`, `getCargoWeight`, `COMPLEXITY_WEIGHT`, `BASE_CAPACITY_BY_WINDOW`) — não se aplica a este dashboard.
2. **`src/lib/trafego.ts`** (novo) — funções puras específicas deste dashboard:
   - `OWNER_LOGINS = ['Deborah Klesl', 'Amanda Reis']` — lista fixa.
   - `filterByOwners(tasks, logins)` — filtra por `OwnerUserLogin`.
   - `filterByDay(tasks, date)` — filtra por `CreationDate` caindo no mesmo dia local que `date`.
   - `getArrivalBlock(task)` → `'manha' | 'tarde'` — hora local do `CreationDate` < 12 ou ≥ 12.
   - `sortByArrival(tasks)` — ordena por `CreationDate` ascendente.
3. **`src/hooks/useTaskrowData.ts`** — React Query wrapper em torno de `fetchTaskrowTasks`, 5 min de stale time + refetch automático (mesmo padrão do we-criacao).
4. **`src/pages/TrafegoPage.tsx`** — página única:
   - Header: date picker (padrão hoje, com botão "Hoje" para resetar) + filtro opcional por pessoa (Deborah / Amanda / ambas).
   - Duas seções empilhadas, "Bloco Manhã" e "Bloco Tarde", cada uma com cor de destaque própria (definida em `src/lib/constants.ts`, reaproveitando `getColorForString`/paleta do we-criacao como referência de estilo, mas com duas cores fixas e neutras — não a escala verde/amarelo/vermelho de severidade, que não se aplica aqui).
   - Cada bloco renderiza uma lista de linhas (não cards de kanban): horário (`HH:mm`), título da tarefa, cliente, tipo de solicitação, responsável, badge de status (aberta/fechada).
   - Estado vazio por bloco ("Nenhum job chegou neste período").

### Testes

`bun test` (bun test runner, mesmo padrão do we-criacao — cobertura só em `src/lib/`, sem teste de UI/componentes):
- `filterByOwners`: inclui só Deborah/Amanda, ignora outros owners.
- `filterByDay`: inclui só tarefas do dia informado (casos de borda: início/fim do dia, timezone local).
- `getArrivalBlock`: hora exatamente 12:00:00 cai em "tarde" (`>= 12`); 11:59:59 cai em "manha".
- `sortByArrival`: ordena corretamente tarefas fora de ordem.

### Deployment

Novo projeto na Vercel (equipe `ale-borges-projects`, mesmo padrão do we-criacao), auto-deploy do `main` via integração GitHub. Variáveis de ambiente de produção configuradas manualmente no dashboard da Vercel (mesmos valores do we-criacao).

## Fora de escopo

- Lógica de workload/capacidade (núcleo, cargo, complexidade ponderada) — não se aplica a este dashboard de lista de chegada.
- Filtro dinâmico por `ApprovalGroup` — responsáveis são fixos (Deborah Klesl, Amanda Reis), decisão explícita do usuário mesmo sabendo que ambas pertencem ao grupo `OPERAÇÕES`.
- Deep-link para a tarefa no Taskrow — não há padrão estabelecido no we-criacao para isso; pode ser adicionado depois se pedido.
- Views de swimlane/kanban/calendário — este dashboard é intencionalmente uma lista simples.
