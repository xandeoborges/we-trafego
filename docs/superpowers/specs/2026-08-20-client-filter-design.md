# Filtro de cliente — Design

## Contexto

O cabeçalho do we-trafego já tem um filtro por responsável (Deborah/Amanda/ambas) ao lado do seletor de data. Falta um filtro equivalente por cliente, no mesmo cabeçalho.

## Escopo da lista de clientes

A lista de clientes do dropdown é derivada dos dados já filtrados por responsável e por dia (não uma lista fixa de todos os clientes já vistos historicamente) — decisão explícita do usuário: a lista deve refletir só o que está relevante ao que já está na tela, mesmo que isso signifique ela mudar de tamanho a cada troca de data/responsável.

## Lógica pura (`src/lib/trafego.ts`)

- `getDistinctClients(arrivals: Arrival[]): string[]` — nomes de cliente (`ClientDisplayName`) distintos presentes na lista informada, ordenados alfabeticamente (`localeCompare` com locale `pt-BR`, mesmo padrão já usado em `getColorForString`/ordenação de outros projetos WE).
- `filterByClient(arrivals: Arrival[], client: string | null): Arrival[]` — filtra por `ClientDisplayName === client`; `client === null` retorna a lista sem alteração (equivalente a "todos os clientes").

## Pipeline (`src/pages/TrafegoPage.tsx`)

Ordem: `filterByOwners` → `filterByDay` → (deriva `availableClients` via `getDistinctClients` sobre esse resultado) → `filterByClient` → `sortByArrival` → separação em blocos manhã/tarde.

**Reset automático:** se o cliente atualmente selecionado no estado não estiver mais presente em `availableClients` (porque a data ou o responsável mudou), o filtro de cliente volta para `null` ("Todos os clientes") automaticamente — evita deixar o usuário preso num filtro que esvazia a tela sem explicação.

## UI (`src/components/DateControls.tsx`)

Um novo `<select>`, ao lado do filtro de responsável já existente, mesmo estilo visual (`bg-[hsl(var(--card))] border ...`), com `aria-label="Filtrar por cliente"`. Opção padrão: "Todos os clientes" (valor `null`). As demais opções vêm de `availableClients`, passado como prop pelo `TrafegoPage.tsx` (não é um valor fixo como `OWNER_LOGINS`, já que clientes variam com os dados).

## Testes

`bun test` cobre `getDistinctClients` (ordenação alfabética, remoção de duplicatas, lista vazia) e `filterByClient` (filtra por cliente exato, `null` retorna tudo sem alteração) em `src/lib/trafego.test.ts` — mesmo padrão de cobertura já usado para `filterByOwners`/`filterByDay`.

## Fora de escopo

- Persistir o filtro de cliente selecionado entre sessões/reloads.
- Busca/autocomplete por texto no lugar do dropdown — a lista de clientes tende a ser pequena (escopo diário já filtrado), um `<select>` simples é suficiente.
