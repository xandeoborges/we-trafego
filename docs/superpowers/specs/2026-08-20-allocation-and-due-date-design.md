# Alocação por etapa e prazo no lugar do status — Design

## Contexto

Na lista de chegadas, cada linha hoje mostra: horário, título, cliente, tipo de solicitação, responsável e uma badge "Aberta"/"Fechada" (derivada de `closed`). Pedido: substituir a badge de status pelo prazo (`dueDate`) da tarefa, e substituir a coluna de tipo de solicitação por um indicador textual "NÃO ALOCADO"/"ALOCADO" — que vira "ALOCADO" (verde) assim que a tarefa entra na etapa "Em Criação" na Taskrow, permanecendo assim, mesmo que a etapa mude depois.

Investigação confirmou, com dados reais das tarefas da Deborah/Amanda: os valores de `pipelineStep.title` observados são `"Não iniciada"`, `"Em Criação"`, `"Aprovação Interna"` e `"Finalizada"`; o campo `dueDate` sempre vem com horário zerado (`T00:00:00`), ou seja, é conceitualmente uma data, não um instante.

## Regra de negócio: "Alocado"

- Um novo campo booleano `allocated` (padrão `false`) é adicionado a cada linha de `task_arrivals`.
- A cada checagem da Edge Function (5 em 5 min), se a etapa atual (`pipelineStep.title`) da tarefa for exatamente `"Em Criação"`, `allocated` passa a `true` — e permanece `true` para sempre nessa mesma linha de chegada, independentemente de a etapa mudar depois (ex.: para `"Finalizada"`). Implementado como `allocated = allocated OR novo_valor` diretamente no `UPDATE`, sem precisar ler o valor atual antes.
- Numa **nova chegada** (a tarefa volta a ser da Deborah/Amanda depois de ter saído — mesma semântica já usada para `arrived_at`), o campo `allocated` da nova linha começa em `false`: uma nova chegada é um novo item na fila, que precisa ser alocado de novo, não herda o estado da chegada anterior.
- Qualquer outra etapa (`"Não iniciada"`, `"Aprovação Interna"`, `"Finalizada"` sem nunca ter passado por `"Em Criação"`) mantém `allocated = false`.

## Regra de negócio: prazo (`due_date`)

- Novo campo `due_date` (tipo `date` — não `timestamptz`, para não reintroduzir a mesma classe de bug de fuso horário já corrigida numa mudança anterior; prazo é uma data, não um instante).
- Atualizado a cada checagem, refletindo sempre o valor atual de `dueDate` na Taskrow (ao contrário de `allocated`, este campo não é "uma via" — se o prazo mudar na Taskrow, atualiza aqui também).

## Schema (`task_arrivals`)

Nova migração adicionando duas colunas:
```sql
alter table public.task_arrivals
  add column allocated boolean not null default false,
  add column due_date date;
```
(`due_date` é nullable — uma tarefa sem prazo definido na Taskrow fica com `null`.)

## Captura (Edge Function)

- `taskrowClient.ts`: `RawOwnedTask` ganha `pipelineStepTitle: string` e `dueDate: string | null` (extraídos de `raw.pipelineStep.title` e `raw.dueDate`).
- `decide.ts`: `OwnedTask` ganha os mesmos dois campos. Cada operação (`insert`, `touch`, `close_and_insert`) passa a carregar `reachedEmCriacao: boolean` (comparação simples e sem estado: `pipelineStepTitle === 'Em Criação'` desse poll) e `dueDate: string | null` — a lógica pura não precisa saber o histórico de `allocated`; quem aplica o "OR permanente" é a camada de escrita no banco.
- `index.ts`:
  - `insert` (chegada nova, própria ou reaparecendo): grava `allocated: reachedEmCriacao`, `due_date: dueDate`.
  - `touch` (mesma posse, sem chegada nova): `update ... set allocated = allocated OR $reachedEmCriacao, due_date = $dueDate, closed = $closed, last_seen_at = $lastSeenAt`.
  - `close`/a metade "close" de `close_and_insert`: sem mudança nesses dois campos — a linha fica congelada como estava (mesmo comportamento já existente para `closed`).

## Front-end

- `src/lib/arrivals.ts`: `Arrival` ganha `Allocated: boolean` e `DueDate: Date | null` (parseado só como data, sem componente de hora relevante). O campo `Closed` deixa de ser buscado/exposto pelo front-end — continua existindo na tabela (não custa manter), só para de ser consumido pela UI, já que a badge que o usava está sendo removida.
- `src/components/ArrivalBlockSection.tsx`:
  - A coluna que hoje mostra `RequestTypeName` passa a mostrar texto simples: `"ALOCADO"` (cor verde, `hsl(var(--success))`) quando `Allocated` é `true`, ou `"NÃO ALOCADO"` (cor neutra, mesma usada no resto do texto secundário da linha) quando `false`. Não é mais uma badge/pill — texto plano, como as outras colunas de texto da linha.
  - A badge "Aberta"/"Fechada" é removida. No lugar, mostra o prazo formatado como `DD/MM` (ex.: `31/08`) a partir de `DueDate`; se `DueDate` for `null`, mostra `"—"`.

## Testes

`decide.ts` ganha cobertura para: `reachedEmCriacao` corretamente calculado a partir de `pipelineStepTitle === 'Em Criação'` (incluindo os outros três valores observados na Taskrow: `"Não iniciada"`, `"Aprovação Interna"`, `"Finalizada"`, todos `false`); `dueDate` passado adiante sem transformação. A semântica "OR permanente" e "reseta em nova chegada" vive na camada SQL do `index.ts`, então não é testável por `bun test` isoladamente — fica coberta por verificação ao vivo (mesmo padrão já usado nas tarefas anteriores desse projeto: aplicar a migração, invocar a função manualmente, e conferir os dados reais na tabela).

## Fora de escopo

- Remover a coluna `closed` do banco — só a exibição na UI é removida, o campo continua sendo rastreado.
- Mostrar o ano no prazo (`DD/MM/AAAA`) — decisão explícita do usuário por `DD/MM`, mais compacto.
- Qualquer lógica adicional baseada em outras etapas (`"Aprovação Interna"`, etc.) além da checagem por `"Em Criação"` — não solicitado.
