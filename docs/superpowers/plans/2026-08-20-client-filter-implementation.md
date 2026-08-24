# Client Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a client filter dropdown to the we-trafego header, next to the existing owner filter, scoped to the clients present in the currently selected day/owner.

**Architecture:** Two new pure functions in `src/lib/trafego.ts` (`getDistinctClients`, `filterByClient`), a new `<select>` in `DateControls.tsx`, and pipeline/state wiring in `TrafegoPage.tsx` — including an auto-reset effect so the client filter doesn't get stuck on a value that's disappeared from the list after a date/owner change.

**Tech Stack:** React 19 + TypeScript, existing `bun test` conventions.

## Global Constraints

- Lista de clientes derivada dos dados já filtrados por responsável e por dia (não uma lista fixa/histórica).
- `client === null` significa "todos os clientes" em todas as funções/props.
- Se o cliente selecionado sair da lista disponível (mudança de data/responsável), o filtro volta automaticamente para `null`.
- Testes: `bun test`, cobertura só em lógica pura (`trafego.ts`), sem teste de UI — mesmo padrão do projeto.

---

### Task 1: Client filter — logic, UI, and wiring

**Files:**
- Modify: `src/lib/trafego.ts`
- Modify: `src/lib/trafego.test.ts`
- Modify: `src/components/DateControls.tsx`
- Modify: `src/pages/TrafegoPage.tsx`

**Interfaces:**
- Produces: `getDistinctClients(arrivals: Arrival[]): string[]`, `filterByClient(arrivals: Arrival[], client: string | null): Arrival[]` from `trafego.ts`. `DateControlsProps` gains `client: string | null`, `onClientChange: (client: string | null) => void`, `availableClients: string[]`.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/trafego.test.ts` (append these two `describe` blocks after the existing `sortByArrival` block; add `getDistinctClients, filterByClient` to the existing import line from `./trafego`):

```ts
describe('getDistinctClients', () => {
  test('returns distinct client names sorted alphabetically', () => {
    const arrivals = [
      arrival({ ClientDisplayName: 'Zeta' }),
      arrival({ ClientDisplayName: 'Agência We' }),
      arrival({ ClientDisplayName: 'Zeta' }),
    ];
    expect(getDistinctClients(arrivals)).toEqual(['Agência We', 'Zeta']);
  });

  test('returns an empty array for an empty list', () => {
    expect(getDistinctClients([])).toEqual([]);
  });
});

describe('filterByClient', () => {
  test('keeps only arrivals for the given client', () => {
    const arrivals = [
      arrival({ TaskID: 1, ClientDisplayName: 'Agência We' }),
      arrival({ TaskID: 2, ClientDisplayName: 'Outro Cliente' }),
    ];
    expect(filterByClient(arrivals, 'Agência We').map((a) => a.TaskID)).toEqual([1]);
  });

  test('returns everything unchanged when client is null', () => {
    const arrivals = [arrival({ TaskID: 1 }), arrival({ TaskID: 2 })];
    expect(filterByClient(arrivals, null)).toEqual(arrivals);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/user/antigravity/we-trafego && bun test src/lib/trafego.test.ts`
Expected: FAIL — `getDistinctClients`/`filterByClient` are not exported from `./trafego` yet.

- [ ] **Step 3: Add the two functions to `src/lib/trafego.ts`**

Append at the end of the file:

```ts
export function getDistinctClients(arrivals: Arrival[]): string[] {
  const names = new Set(arrivals.map((a) => a.ClientDisplayName));
  return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function filterByClient(arrivals: Arrival[], client: string | null): Arrival[] {
  if (client === null) return arrivals;
  return arrivals.filter((a) => a.ClientDisplayName === client);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test src/lib/trafego.test.ts`
Expected: PASS (15 tests — 11 existing + 4 new).

- [ ] **Step 5: Update `src/components/DateControls.tsx`**

Replace the whole file:

```tsx
import { toYMD, fromYMD } from '@/lib/constants';
import { OWNER_LOGINS } from '@/lib/trafego';

interface DateControlsProps {
  date: Date;
  onDateChange: (d: Date) => void;
  owner: string | null;
  onOwnerChange: (login: string | null) => void;
  client: string | null;
  onClientChange: (client: string | null) => void;
  availableClients: string[];
}

export default function DateControls({
  date,
  onDateChange,
  owner,
  onOwnerChange,
  client,
  onClientChange,
  availableClients,
}: DateControlsProps) {
  const isToday = toYMD(date) === toYMD(new Date());

  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-4">
      <input
        type="date"
        value={toYMD(date)}
        onChange={(e) => onDateChange(fromYMD(e.target.value))}
        aria-label="Selecionar data"
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      />
      <button
        onClick={() => onDateChange(new Date())}
        disabled={isToday}
        className="text-sm px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-muted-foreground hover:text-foreground hover:bg-[hsl(0_0%_100%/0.04)] disabled:opacity-40 disabled:cursor-default transition-colors"
      >
        Hoje
      </button>
      <select
        value={owner ?? 'todas'}
        onChange={(e) => onOwnerChange(e.target.value === 'todas' ? null : e.target.value)}
        aria-label="Filtrar por responsável"
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      >
        <option value="todas">Ambas</option>
        {OWNER_LOGINS.map((login) => (
          <option key={login} value={login}>{login}</option>
        ))}
      </select>
      <select
        value={client ?? 'todos'}
        onChange={(e) => onClientChange(e.target.value === 'todos' ? null : e.target.value)}
        aria-label="Filtrar por cliente"
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      >
        <option value="todos">Todos os clientes</option>
        {availableClients.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </div>
  );
}
```

- [ ] **Step 6: Update `src/pages/TrafegoPage.tsx`**

Replace the whole file:

```tsx
import { useEffect, useMemo, useState } from 'react';
import { useArrivals } from '@/hooks/useArrivals';
import {
  filterByOwners,
  filterByDay,
  filterByClient,
  getDistinctClients,
  getArrivalBlock,
  sortByArrival,
} from '@/lib/trafego';
import type { Arrival } from '@/lib/arrivals';
import { toYMD } from '@/lib/constants';
import Header from '@/components/Header';
import DateControls from '@/components/DateControls';
import ArrivalBlockSection from '@/components/ArrivalBlockSection';

const TRACKING_START_DATE = new Date(2026, 7, 20);

export default function TrafegoPage() {
  const { data, isLoading, isError } = useArrivals();
  const [date, setDate] = useState(new Date());
  const [owner, setOwner] = useState<string | null>(null);
  const [client, setClient] = useState<string | null>(null);

  const ofDay = useMemo(() => {
    const arrivals = data ?? [];
    const owned = filterByOwners(arrivals, owner ? [owner] : undefined);
    return filterByDay(owned, date);
  }, [data, date, owner]);

  const availableClients = useMemo(() => getDistinctClients(ofDay), [ofDay]);

  useEffect(() => {
    if (client !== null && !availableClients.includes(client)) {
      setClient(null);
    }
  }, [availableClients, client]);

  const { manha, tarde } = useMemo(() => {
    const ofClient = sortByArrival(filterByClient(ofDay, client));

    const manha: Arrival[] = [];
    const tarde: Arrival[] = [];
    for (const a of ofClient) {
      const block = getArrivalBlock(a);
      if (block === 'manha') manha.push(a);
      else if (block === 'tarde') tarde.push(a);
    }
    return { manha, tarde };
  }, [ofDay, client]);

  const isBeforeTrackingStart = toYMD(date) < toYMD(TRACKING_START_DATE);

  return (
    <div className="min-h-screen">
      <Header />
      <DateControls
        date={date}
        onDateChange={setDate}
        owner={owner}
        onOwnerChange={setOwner}
        client={client}
        onClientChange={setClient}
        availableClients={availableClients}
      />

      {isLoading && <p className="px-6 py-6 text-sm text-muted-foreground">Carregando jobs…</p>}
      {isError && (
        <p className="px-6 py-6 text-sm text-[hsl(var(--destructive))]">
          Erro ao atualizar dados — mostrando os últimos dados carregados.
        </p>
      )}
      {isBeforeTrackingStart && !isLoading && (
        <p className="px-6 pb-4 text-xs text-muted-foreground/70">
          O rastreamento de chegadas começou em 20/08/2026 — datas anteriores a essa podem aparecer incompletas.
        </p>
      )}

      {!isLoading && (
        <>
          <ArrivalBlockSection block="manha" tasks={manha} />
          <ArrivalBlockSection block="tarde" tasks={tarde} />
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 7: Run the full suite, build, and lint**

```bash
bun test && bun run build && bun run lint
```

Expected: `bun test` shows 35 tests passing (15 `trafego.test.ts` + 4 `constants.test.ts` + 9 `taskrowClient.test.ts` + 7 `decide.test.ts`). `bun run build` and `bun run lint` both succeed with no errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/trafego.ts src/lib/trafego.test.ts src/components/DateControls.tsx src/pages/TrafegoPage.tsx
git commit -m "Add client filter to the header, scoped to the currently filtered day/owner"
```
