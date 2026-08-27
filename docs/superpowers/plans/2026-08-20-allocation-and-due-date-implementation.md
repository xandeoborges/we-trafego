# Allocation Status and Due Date Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the "Aberta"/"Fechada" status badge with the task's due date, and replace the request-type column with an "ALOCADO"/"NÃO ALOCADO" indicator that permanently flips to ALOCADO (green) the first time the task's Taskrow pipeline step is observed as "Em Criação".

**Architecture:** Two new columns on `task_arrivals` (`allocated boolean`, `due_date date`). The Edge Function's pure decision logic (`decide.ts`) computes, per poll, whether the OR-combination of "was already allocated" and "is now in Em Criação" should be true — fully in JS/TS, no SQL-side expression needed, keeping it testable. A new arrival (task bounces back after leaving) starts `allocated` fresh at `false`, matching the existing `arrived_at` reset semantics.

**Tech Stack:** Supabase (Postgres migration, Edge Function TypeScript/Deno), React 19 + TypeScript frontend, existing `bun test` conventions.

## Global Constraints

- `allocated` starts `false`, becomes `true` permanently within a given arrival row the first time `pipelineStep.title === 'Em Criação'` is observed — never reverts within that same row, even if the step later changes.
- On a **new** arrival row (task leaves and comes back), `allocated` starts at `false` again — it does not inherit the previous arrival's value.
- `due_date` always reflects the current Taskrow `dueDate` on every poll (not "one-way" like `allocated`).
- `due_date` is stored as Postgres `date` (not `timestamptz`) — `dueDate` is a day, not an instant; storing it as a naive date type avoids reintroducing the timezone-shift bug class already fixed once in this project.
- Frontend displays the due date as `DD/MM` (no year); shows `—` when there's no due date.
- The `closed` column stays in the database (still updated by the poll) — only its UI display (the old Aberta/Fechada badge) is removed.
- Testes: `bun test`, cobertura em lógica pura (`decide.ts`, `taskrowClient.ts`, `constants.ts`), sem teste de UI.
- Projeto Supabase: `ecxtgqihsbyaquonemll`.

---

### Task 1: Schema migration

**Files:**
- Create: `supabase/migrations/20260821090000_add_allocation_and_due_date.sql`

**Interfaces:**
- Produces: columns `public.task_arrivals.allocated boolean not null default false` and `public.task_arrivals.due_date date` — consumed by Task 3 (Edge Function writes) and Task 4 (frontend reads).

- [ ] **Step 1: Write the migration file**

`supabase/migrations/20260821090000_add_allocation_and_due_date.sql`:

```sql
alter table public.task_arrivals
  add column allocated boolean not null default false,
  add column due_date date;
```

- [ ] **Step 2: Apply the migration**

Use `mcp__claude_ai_Supabase__apply_migration`:
- `project_id`: `ecxtgqihsbyaquonemll`
- `name`: `add_allocation_and_due_date`
- `query`: the exact SQL from Step 1

- [ ] **Step 3: Verify**

Use `mcp__claude_ai_Supabase__execute_sql`, `project_id: ecxtgqihsbyaquonemll`:
```sql
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_name = 'task_arrivals' and column_name in ('allocated', 'due_date');
```
Expected: two rows — `allocated` (`boolean`, not nullable, default `false`), `due_date` (`date`, nullable, no default). Existing rows should now show `allocated = false` for all of them (confirm with `select count(*) filter (where allocated) as allocated_count, count(*) as total from public.task_arrivals;` — expect `allocated_count = 0`).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260821090000_add_allocation_and_due_date.sql
git commit -m "Add allocated and due_date columns to task_arrivals"
```

---

### Task 2: Backend pure logic — pipeline step and due date

**Files:**
- Modify: `supabase/functions/poll-arrivals/taskrowClient.ts`
- Modify: `supabase/functions/poll-arrivals/taskrowClient.test.ts`
- Modify: `supabase/functions/poll-arrivals/decide.ts`
- Modify: `supabase/functions/poll-arrivals/decide.test.ts`

**Interfaces:**
- Consumes: nothing new from other tasks.
- Produces: `RawOwnedTask`/`OwnedTask` gain `pipelineStepTitle: string` and `dueDate: string | null`. `ArrivalRow` gains `allocated: boolean`. `NewArrivalRow` gains `allocated: boolean` and `dueDate: string | null`. The `touch` variant of `PollOperation` gains `allocated: boolean` (the already-OR'd final value) and `dueDate: string | null`. All consumed by Task 3's `index.ts`.

- [ ] **Step 1: Write the failing tests for `taskrowClient.ts`**

Replace `supabase/functions/poll-arrivals/taskrowClient.test.ts` in full:

```ts
import { describe, test, expect } from 'bun:test';
import { normalizeTaskrowDate, transformRawTask } from './taskrowClient';

describe('normalizeTaskrowDate', () => {
  test('appends -03:00 to an offset-less datetime string (the real Taskrow v2 format)', () => {
    expect(normalizeTaskrowDate('2026-08-20T11:33:59.673153')).toBe('2026-08-20T11:33:59.673153-03:00');
  });

  test('leaves a string that already has a Z suffix unchanged', () => {
    expect(normalizeTaskrowDate('2026-08-20T11:33:59.673Z')).toBe('2026-08-20T11:33:59.673Z');
  });

  test('leaves a string that already has an explicit offset unchanged', () => {
    expect(normalizeTaskrowDate('2026-08-20T11:33:59.673-03:00')).toBe('2026-08-20T11:33:59.673-03:00');
  });

  test('returns an empty string unchanged', () => {
    expect(normalizeTaskrowDate('')).toBe('');
  });
});

describe('transformRawTask', () => {
  const validRaw = {
    taskID: 2599055,
    taskTitle: 'TESTE DE ENVIO DE TAREFA',
    closed: false,
    creationDate: '2026-08-20T11:33:59.673153',
    owner: { userLogin: 'Deborah Klesl' },
    client: { clientDisplayName: 'Agência We' },
    requestType: { name: 'GERAL' },
    pipelineStep: { title: 'Em Criação' },
    dueDate: '2026-08-31T00:00:00',
  };

  test('maps a real Taskrow v2 task owned by a tracked person, normalizing its date', () => {
    expect(transformRawTask(validRaw)).toEqual({
      taskId: 2599055,
      taskTitle: 'TESTE DE ENVIO DE TAREFA',
      clientDisplayName: 'Agência We',
      requestTypeName: 'GERAL',
      ownerLogin: 'Deborah Klesl',
      closed: false,
      creationDate: '2026-08-20T11:33:59.673153-03:00',
      pipelineStepTitle: 'Em Criação',
      dueDate: '2026-08-31T00:00:00',
    });
  });

  test('returns null for a task owned by someone other than Deborah/Amanda', () => {
    expect(transformRawTask({ ...validRaw, owner: { userLogin: 'Outra Pessoa' } })).toBeNull();
  });

  test('returns null when creationDate is missing', () => {
    const { creationDate: _creationDate, ...rest } = validRaw;
    expect(transformRawTask(rest)).toBeNull();
  });

  test('returns null when creationDate is not a string', () => {
    expect(transformRawTask({ ...validRaw, creationDate: 12345 })).toBeNull();
  });

  test('defaults missing nested objects to empty strings, and dueDate to null when missing', () => {
    const result = transformRawTask({ taskID: 1, closed: true, creationDate: '2026-01-01T00:00:00', owner: { userLogin: 'Amanda Reis' } });
    expect(result?.clientDisplayName).toBe('');
    expect(result?.requestTypeName).toBe('');
    expect(result?.pipelineStepTitle).toBe('');
    expect(result?.dueDate).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/user/antigravity/we-trafego && bun test supabase/functions/poll-arrivals/taskrowClient.test.ts`
Expected: FAIL — the `transformRawTask` tests expect `pipelineStepTitle`/`dueDate` fields not yet produced.

- [ ] **Step 3: Update `taskrowClient.ts`**

Replace the whole file:

```ts
export interface RawOwnedTask {
  taskId: number;
  taskTitle: string;
  clientDisplayName: string;
  requestTypeName: string;
  ownerLogin: string;
  closed: boolean;
  creationDate: string;
  pipelineStepTitle: string;
  dueDate: string | null;
}

const OWNER_LOGINS = new Set(['Deborah Klesl', 'Amanda Reis']);

// Taskrow's v2 API returns `creationDate` with no timezone offset (e.g. "2026-08-20T11:33:59.673153"),
// already expressed in Brazil local time. Without an explicit offset, Postgres interprets the bare
// string using the database session's TimeZone (UTC on Supabase), silently shifting every timestamp
// by 3 hours. Normalize to an explicit -03:00 offset before it ever reaches the database.
export function normalizeTaskrowDate(raw: string): string {
  if (!raw) return raw;
  const hasOffset = /Z$|[+-]\d{2}:\d{2}$/.test(raw);
  return hasOffset ? raw : `${raw}-03:00`;
}

export function transformRawTask(raw: Record<string, unknown>): RawOwnedTask | null {
  const owner = (raw.owner as Record<string, unknown>) || {};
  const ownerLogin = String(owner.userLogin || '');
  if (!OWNER_LOGINS.has(ownerLogin)) return null;

  const rawCreationDate = raw.creationDate;
  if (typeof rawCreationDate !== 'string' || !rawCreationDate) return null;

  const client = (raw.client as Record<string, unknown>) || {};
  const requestType = (raw.requestType as Record<string, unknown>) || {};
  const pipelineStep = (raw.pipelineStep as Record<string, unknown>) || {};
  const rawDueDate = raw.dueDate;

  return {
    taskId: Number(raw.taskID),
    taskTitle: String(raw.taskTitle || ''),
    clientDisplayName: String(client.clientDisplayName || ''),
    requestTypeName: String(requestType.name || ''),
    ownerLogin,
    closed: !!raw.closed,
    creationDate: normalizeTaskrowDate(rawCreationDate),
    pipelineStepTitle: String(pipelineStep.title || ''),
    dueDate: typeof rawDueDate === 'string' && rawDueDate ? rawDueDate : null,
  };
}

export async function fetchOwnedTasks(taskrowUrl: string, taskrowApiKey: string): Promise<RawOwnedTask[]> {
  const result: RawOwnedTask[] = [];
  let nextToken: string | undefined;
  let page = 0;

  for (; page < 30; page++) {
    const params = new URLSearchParams({ sorting: 'Deliverable' });
    if (nextToken) params.set('nextToken', nextToken);

    const res = await fetch(`${taskrowUrl}/api/v2/tasks/taskPanel/listTasks?${params.toString()}`, {
      headers: { __identifier: taskrowApiKey, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Taskrow API error: ${res.status}`);

    const data = await res.json();
    if (!Array.isArray(data.tasks)) {
      throw new Error('Unexpected Taskrow response shape: "tasks" is not an array');
    }

    for (const raw of data.tasks as Record<string, unknown>[]) {
      const task = transformRawTask(raw);
      if (task) result.push(task);
    }

    nextToken = (data.nextToken as string) || undefined;
    if (!nextToken || data.tasks.length === 0) break;
  }

  if (page >= 30) {
    console.warn('fetchOwnedTasks: hit the 30-page cap — some tasks may be missing.');
  }

  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test supabase/functions/poll-arrivals/taskrowClient.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Write the failing tests for `decide.ts`**

Replace `supabase/functions/poll-arrivals/decide.test.ts` in full:

```ts
import { describe, test, expect } from 'bun:test';
import { decidePollOperations, type OwnedTask, type ArrivalRow } from './decide';

const NOW = '2026-08-20T12:05:00.000Z';

function task(overrides: Partial<OwnedTask>): OwnedTask {
  return {
    taskId: 21271,
    taskTitle: 'TESTE DE ENVIO DE TAREFA',
    clientDisplayName: 'Agência We',
    requestTypeName: 'GERAL',
    ownerLogin: 'Deborah Klesl',
    closed: false,
    creationDate: '2026-08-20T11:33:59.673Z',
    pipelineStepTitle: 'Não iniciada',
    dueDate: '2026-08-31',
    ...overrides,
  };
}

function row(overrides: Partial<ArrivalRow>): ArrivalRow {
  return {
    id: 1,
    taskId: 21271,
    ownerLogin: 'Deborah Klesl',
    isCurrent: true,
    allocated: false,
    ...overrides,
  };
}

describe('decidePollOperations', () => {
  test('inserts a new row with arrivedAt = creationDate and allocated = false for a task never tracked before, not yet in Em Criação', () => {
    const ops = decidePollOperations([task({})], [], NOW);
    expect(ops).toEqual([
      {
        type: 'insert',
        row: {
          taskId: 21271,
          taskTitle: 'TESTE DE ENVIO DE TAREFA',
          clientDisplayName: 'Agência We',
          requestTypeName: 'GERAL',
          ownerLogin: 'Deborah Klesl',
          closed: false,
          arrivedAt: '2026-08-20T11:33:59.673Z',
          lastSeenAt: NOW,
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('inserts a new row with allocated = true when the task is already in "Em Criação" on first sighting', () => {
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Em Criação' })], [], NOW);
    expect(ops).toEqual([
      {
        type: 'insert',
        row: {
          taskId: 21271,
          taskTitle: 'TESTE DE ENVIO DE TAREFA',
          clientDisplayName: 'Agência We',
          requestTypeName: 'GERAL',
          ownerLogin: 'Deborah Klesl',
          closed: false,
          arrivedAt: '2026-08-20T11:33:59.673Z',
          lastSeenAt: NOW,
          allocated: true,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('inserts a new row with arrivedAt = now for a task returning after being tracked before (no current row, but historical rows exist)', () => {
    const historicalRow = row({ id: 5, isCurrent: false });
    const ops = decidePollOperations([task({})], [historicalRow], NOW);
    expect(ops).toEqual([
      {
        type: 'insert',
        row: {
          taskId: 21271,
          taskTitle: 'TESTE DE ENVIO DE TAREFA',
          clientDisplayName: 'Agência We',
          requestTypeName: 'GERAL',
          ownerLogin: 'Deborah Klesl',
          closed: false,
          arrivedAt: NOW,
          lastSeenAt: NOW,
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('a new arrival after returning does not inherit the previous arrival\'s allocated = true — it starts fresh', () => {
    const historicalRow = row({ id: 5, isCurrent: false, allocated: true });
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Não iniciada' })], [historicalRow], NOW);
    expect(ops).toEqual([
      {
        type: 'insert',
        row: {
          taskId: 21271,
          taskTitle: 'TESTE DE ENVIO DE TAREFA',
          clientDisplayName: 'Agência We',
          requestTypeName: 'GERAL',
          ownerLogin: 'Deborah Klesl',
          closed: false,
          arrivedAt: NOW,
          lastSeenAt: NOW,
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('touches the current row (no new arrival) when the owner is unchanged, keeping allocated false while not yet in Em Criação', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: false });
    const ops = decidePollOperations([task({ closed: true, pipelineStepTitle: 'Não iniciada' })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: true, lastSeenAt: NOW, allocated: false, dueDate: '2026-08-31' },
    ]);
  });

  test('touch sets allocated = true the moment the task reaches "Em Criação"', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: false });
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Em Criação' })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: false, lastSeenAt: NOW, allocated: true, dueDate: '2026-08-31' },
    ]);
  });

  test('touch keeps allocated = true even after the task moves past "Em Criação" to another step', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: true });
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Finalizada', closed: true })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: true, lastSeenAt: NOW, allocated: true, dueDate: '2026-08-31' },
    ]);
  });

  test('touch always refreshes dueDate to the current value, unlike allocated', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: false });
    const ops = decidePollOperations([task({ dueDate: '2026-09-15' })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: false, lastSeenAt: NOW, allocated: false, dueDate: '2026-09-15' },
    ]);
  });

  test('closes the old row and inserts a new one when the owner swaps between the two tracked people, and the new row does not inherit the old owner\'s allocated status', () => {
    const currentRow = row({ id: 9, isCurrent: true, ownerLogin: 'Amanda Reis', allocated: true });
    const ops = decidePollOperations([task({ ownerLogin: 'Deborah Klesl', pipelineStepTitle: 'Não iniciada' })], [currentRow], NOW);
    expect(ops).toEqual([
      {
        type: 'close_and_insert',
        closeRowId: 9,
        lastSeenAt: NOW,
        row: {
          taskId: 21271,
          taskTitle: 'TESTE DE ENVIO DE TAREFA',
          clientDisplayName: 'Agência We',
          requestTypeName: 'GERAL',
          ownerLogin: 'Deborah Klesl',
          closed: false,
          arrivedAt: NOW,
          lastSeenAt: NOW,
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('closes a current row whose task is no longer owned by Deborah or Amanda', () => {
    const currentRow = row({ id: 11, taskId: 999, isCurrent: true });
    const ops = decidePollOperations([], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'close', rowId: 11, lastSeenAt: NOW },
    ]);
  });

  test('leaves already-closed historical rows alone when their task is not currently owned by Deborah/Amanda', () => {
    const historicalRow = row({ id: 13, taskId: 999, isCurrent: false });
    const ops = decidePollOperations([], [historicalRow], NOW);
    expect(ops).toEqual([]);
  });

  test('handles a mixed batch: one unchanged (now reaching Em Criação), one new, one leaving', () => {
    const unchanged = row({ id: 1, taskId: 100, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: true });
    const leaving = row({ id: 2, taskId: 200, isCurrent: true, ownerLogin: 'Amanda Reis' });
    const owned = [
      task({ taskId: 100, ownerLogin: 'Deborah Klesl', closed: false, pipelineStepTitle: 'Em Criação' }),
      task({ taskId: 300, ownerLogin: 'Amanda Reis', creationDate: '2026-08-20T09:00:00.000Z', pipelineStepTitle: 'Não iniciada' }),
    ];
    const ops = decidePollOperations(owned, [unchanged, leaving], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 1, closed: false, lastSeenAt: NOW, allocated: true, dueDate: '2026-08-31' },
      {
        type: 'insert',
        row: {
          taskId: 300,
          taskTitle: 'TESTE DE ENVIO DE TAREFA',
          clientDisplayName: 'Agência We',
          requestTypeName: 'GERAL',
          ownerLogin: 'Amanda Reis',
          closed: false,
          arrivedAt: '2026-08-20T09:00:00.000Z',
          lastSeenAt: NOW,
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
      { type: 'close', rowId: 2, lastSeenAt: NOW },
    ]);
  });
});
```

- [ ] **Step 6: Run tests to verify they fail**

Run: `bun test supabase/functions/poll-arrivals/decide.test.ts`
Expected: FAIL — new fields not yet produced by `decidePollOperations`.

- [ ] **Step 7: Update `decide.ts`**

Replace the whole file:

```ts
export interface OwnedTask {
  taskId: number;
  taskTitle: string;
  clientDisplayName: string;
  requestTypeName: string;
  ownerLogin: string;
  closed: boolean;
  creationDate: string;
  pipelineStepTitle: string;
  dueDate: string | null;
}

export interface ArrivalRow {
  id: number;
  taskId: number;
  ownerLogin: string;
  isCurrent: boolean;
  allocated: boolean;
}

export interface NewArrivalRow {
  taskId: number;
  taskTitle: string;
  clientDisplayName: string;
  requestTypeName: string;
  ownerLogin: string;
  closed: boolean;
  arrivedAt: string;
  lastSeenAt: string;
  allocated: boolean;
  dueDate: string | null;
}

export type PollOperation =
  | { type: 'insert'; row: NewArrivalRow }
  | { type: 'touch'; rowId: number; closed: boolean; lastSeenAt: string; allocated: boolean; dueDate: string | null }
  | { type: 'close'; rowId: number; lastSeenAt: string }
  | { type: 'close_and_insert'; closeRowId: number; lastSeenAt: string; row: NewArrivalRow };

const EM_CRIACAO = 'Em Criação';

export function decidePollOperations(
  ownedTasks: OwnedTask[],
  existingRows: ArrivalRow[],
  now: string
): PollOperation[] {
  const ops: PollOperation[] = [];
  const ownedIds = new Set(ownedTasks.map((t) => t.taskId));

  const rowsByTaskId = new Map<number, ArrivalRow[]>();
  for (const row of existingRows) {
    const list = rowsByTaskId.get(row.taskId) ?? [];
    list.push(row);
    rowsByTaskId.set(row.taskId, list);
  }

  for (const task of ownedTasks) {
    const rows = rowsByTaskId.get(task.taskId) ?? [];
    const currentRow = rows.find((r) => r.isCurrent) ?? null;
    const everSeen = rows.length > 0;
    const reachedEmCriacao = task.pipelineStepTitle === EM_CRIACAO;

    const newRow: NewArrivalRow = {
      taskId: task.taskId,
      taskTitle: task.taskTitle,
      clientDisplayName: task.clientDisplayName,
      requestTypeName: task.requestTypeName,
      ownerLogin: task.ownerLogin,
      closed: task.closed,
      arrivedAt: everSeen ? now : task.creationDate,
      lastSeenAt: now,
      allocated: reachedEmCriacao,
      dueDate: task.dueDate,
    };

    if (!currentRow) {
      ops.push({ type: 'insert', row: newRow });
    } else if (currentRow.ownerLogin === task.ownerLogin) {
      ops.push({
        type: 'touch',
        rowId: currentRow.id,
        closed: task.closed,
        lastSeenAt: now,
        allocated: currentRow.allocated || reachedEmCriacao,
        dueDate: task.dueDate,
      });
    } else {
      ops.push({ type: 'close_and_insert', closeRowId: currentRow.id, lastSeenAt: now, row: newRow });
    }
  }

  for (const row of existingRows) {
    if (row.isCurrent && !ownedIds.has(row.taskId)) {
      ops.push({ type: 'close', rowId: row.id, lastSeenAt: now });
    }
  }

  return ops;
}
```

Note: the "once true, stays true" rule for `allocated` is implemented entirely in this pure function (`currentRow.allocated || reachedEmCriacao`), not as a SQL-side expression — this keeps it fully unit-testable, an improvement over doing it as a raw `SET allocated = allocated OR $x` in the database layer.

- [ ] **Step 8: Run tests to verify they pass**

Run: `bun test supabase/functions/poll-arrivals/decide.test.ts`
Expected: PASS (12 tests).

- [ ] **Step 9: Run both test files together**

Run: `bun test supabase/functions/poll-arrivals/`
Expected: PASS (21 tests — 9 `taskrowClient.test.ts` + 12 `decide.test.ts`).

- [ ] **Step 10: Commit**

```bash
git add supabase/functions/poll-arrivals/taskrowClient.ts supabase/functions/poll-arrivals/taskrowClient.test.ts supabase/functions/poll-arrivals/decide.ts supabase/functions/poll-arrivals/decide.test.ts
git commit -m "Track pipeline step and due date in the poll-decision logic"
```

---

### Task 3: Edge Function orchestration and redeploy

**Files:**
- Modify: `supabase/functions/poll-arrivals/index.ts`

**Interfaces:**
- Consumes: the updated `ArrivalRow` (now with `allocated`), `PollOperation` (now with `allocated`/`dueDate` on `touch`, and `allocated`/`dueDate` on `NewArrivalRow`) from Task 2's `decide.ts`.
- Produces: a redeployed Edge Function writing `allocated`/`due_date` to `task_arrivals` on every poll — consumed by Task 5's end-to-end verification.

- [ ] **Step 1: Update `index.ts`**

Replace the whole file:

```ts
import { createClient } from 'npm:@supabase/supabase-js@2';
import { fetchOwnedTasks } from './taskrowClient.ts';
import { decidePollOperations, type ArrivalRow } from './decide.ts';

Deno.serve(async (_req) => {
  const taskrowUrl = Deno.env.get('TASKROW_URL') ?? 'https://we.taskrow.com';
  const taskrowApiKey = Deno.env.get('TASKROW_API_KEY') ?? '';

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  let ownedTasks;
  try {
    ownedTasks = await fetchOwnedTasks(taskrowUrl, taskrowApiKey);
  } catch (err) {
    console.error('Taskrow fetch failed:', err);
    return new Response(JSON.stringify({ error: 'taskrow fetch failed' }), { status: 502 });
  }

  const ownedIds = ownedTasks.map((t) => t.taskId);
  const idsFilter = ownedIds.length ? ownedIds.join(',') : '0';

  const { data: existingRowsRaw, error: selectError } = await supabase
    .from('task_arrivals')
    .select('id, task_id, owner_login, is_current, allocated')
    .or(`is_current.eq.true,task_id.in.(${idsFilter})`)
    .limit(5000);

  if (selectError) {
    console.error('Supabase select failed:', selectError);
    return new Response(JSON.stringify({ error: 'select failed' }), { status: 500 });
  }

  if ((existingRowsRaw ?? []).length >= 5000) {
    console.warn('task_arrivals select hit the 5000-row limit — some rows may be missing from this poll cycle.');
  }

  const existingRows: ArrivalRow[] = (existingRowsRaw ?? []).map((r) => ({
    id: r.id,
    taskId: r.task_id,
    ownerLogin: r.owner_login,
    isCurrent: r.is_current,
    allocated: r.allocated,
  }));

  if (ownedTasks.length === 0 && existingRows.some((r) => r.isCurrent)) {
    console.error('Taskrow returned zero owned tasks while current arrival rows exist — skipping this cycle to avoid mass-closing real data.');
    return new Response(JSON.stringify({ ok: false, skipped: true, reason: 'suspicious empty owned-tasks response' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const now = new Date().toISOString();
  const operations = decidePollOperations(ownedTasks, existingRows, now);

  let failedOps = 0;
  for (const op of operations) {
    if (op.type === 'insert') {
      const { error } = await supabase.from('task_arrivals').insert({
        task_id: op.row.taskId,
        task_title: op.row.taskTitle,
        client_display_name: op.row.clientDisplayName,
        request_type_name: op.row.requestTypeName,
        owner_login: op.row.ownerLogin,
        closed: op.row.closed,
        arrived_at: op.row.arrivedAt,
        last_seen_at: op.row.lastSeenAt,
        is_current: true,
        allocated: op.row.allocated,
        due_date: op.row.dueDate,
      });
      if (error) { console.error('insert failed for task', op.row.taskId, error); failedOps++; }
    } else if (op.type === 'touch') {
      const { error } = await supabase.from('task_arrivals')
        .update({ closed: op.closed, last_seen_at: op.lastSeenAt, allocated: op.allocated, due_date: op.dueDate })
        .eq('id', op.rowId);
      if (error) { console.error('touch failed for row', op.rowId, error); failedOps++; }
    } else if (op.type === 'close') {
      const { error } = await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.rowId);
      if (error) { console.error('close failed for row', op.rowId, error); failedOps++; }
    } else if (op.type === 'close_and_insert') {
      const { error: closeError } = await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.closeRowId);
      if (closeError) { console.error('close (in close_and_insert) failed for row', op.closeRowId, closeError); failedOps++; }
      const { error: insertError } = await supabase.from('task_arrivals').insert({
        task_id: op.row.taskId,
        task_title: op.row.taskTitle,
        client_display_name: op.row.clientDisplayName,
        request_type_name: op.row.requestTypeName,
        owner_login: op.row.ownerLogin,
        closed: op.row.closed,
        arrived_at: op.row.arrivedAt,
        last_seen_at: op.row.lastSeenAt,
        is_current: true,
        allocated: op.row.allocated,
        due_date: op.row.dueDate,
      });
      if (insertError) { console.error('insert (in close_and_insert) failed for task', op.row.taskId, insertError); failedOps++; }
    }
  }

  return new Response(JSON.stringify({ ok: true, operations: operations.length, failed: failedOps }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
```

- [ ] **Step 2: Redeploy**

Use `mcp__claude_ai_Supabase__deploy_edge_function`:
- `project_id`: `ecxtgqihsbyaquonemll`
- `name`: `poll-arrivals`
- `entrypoint_path`: `index.ts`
- `verify_jwt`: `true`
- `files`: all three files in the function directory — the updated `index.ts` above, and the current committed content of `taskrowClient.ts` and `decide.ts` from Task 2 (read them from the checkout, don't retype from memory).

Expected: deployment succeeds; `mcp__claude_ai_Supabase__list_edge_functions` with `project_id: ecxtgqihsbyaquonemll` shows `poll-arrivals` with an incremented version number, `status: ACTIVE`.

- [ ] **Step 3: Invoke manually and verify live**

```bash
curl -s -X POST "https://ecxtgqihsbyaquonemll.supabase.co/functions/v1/poll-arrivals" \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeHRncWloc2J5YXF1b25lbWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkxOTcsImV4cCI6MjA4OTQxNTE5N30.NwMV8hevMO9JLROhZMWpsbjkvzNHgdye4do7oYnEwL8" \
  -H "Content-Type: application/json"
```
Expected: `{"ok":true,"operations":<N>,"failed":0}`.

Then via `mcp__claude_ai_Supabase__execute_sql`, `project_id: ecxtgqihsbyaquonemll`:
```sql
select task_id, task_title, allocated, due_date, arrived_at
from public.task_arrivals
where is_current = true
order by arrived_at desc
limit 10;
```
Expected: rows now show real `due_date` values (not null for tasks that have one in Taskrow) and `allocated = true` for at least some rows — cross-check a couple of `task_id`s against the live Taskrow data pulled during design (e.g., task 2191859 "CANNES 2026" was in "Em Criação" — its row should show `allocated = true`).

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/poll-arrivals/index.ts
git commit -m "Write allocated and due_date to task_arrivals on every poll"
```

---

### Task 4: Frontend — allocation and due-date columns

**Files:**
- Modify: `src/lib/arrivals.ts`
- Modify: `src/lib/constants.ts`
- Modify: `src/lib/constants.test.ts`
- Modify: `src/lib/trafego.test.ts`
- Modify: `src/components/ArrivalBlockSection.tsx`

**Interfaces:**
- Produces: `Arrival` drops `RequestTypeName`/`Closed`, gains `Allocated: boolean` and `DueDate: Date | null`. `formatDueDate(d: Date): string` from `constants.ts`.

- [ ] **Step 1: Write the failing test for `formatDueDate`**

Add to `src/lib/constants.test.ts` (append after the existing `formatTime` block; add `formatDueDate` to the existing import line):

```ts
describe('formatDueDate', () => {
  test('formats as DD/MM', () => {
    expect(formatDueDate(new Date(2026, 7, 31))).toBe('31/08');
  });

  test('zero-pads single-digit day and month', () => {
    expect(formatDueDate(new Date(2026, 0, 5))).toBe('05/01');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/lib/constants.test.ts`
Expected: FAIL — `formatDueDate` not exported yet.

- [ ] **Step 3: Add `formatDueDate` to `src/lib/constants.ts`**

Append at the end of the file:

```ts
export function formatDueDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/lib/constants.test.ts`
Expected: PASS (6 tests — 4 existing + 2 new).

- [ ] **Step 5: Update `src/lib/arrivals.ts`**

Replace the whole file:

```ts
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string
);

export interface Arrival {
  ArrivalID: number;
  TaskID: number;
  TaskTitle: string;
  ClientDisplayName: string;
  OwnerUserLogin: string;
  ArrivedAt: Date | null;
  Allocated: boolean;
  DueDate: Date | null;
}

export async function fetchArrivals(): Promise<Arrival[]> {
  const { data, error } = await supabase
    .from('task_arrivals')
    .select('id, task_id, task_title, client_display_name, owner_login, arrived_at, allocated, due_date')
    .order('arrived_at', { ascending: false })
    .limit(5000);

  if (error) throw new Error(`Supabase error: ${error.message}`);

  return (data ?? []).map((row) => ({
    ArrivalID: row.id,
    TaskID: row.task_id,
    TaskTitle: row.task_title,
    ClientDisplayName: row.client_display_name,
    OwnerUserLogin: row.owner_login,
    ArrivedAt: row.arrived_at ? new Date(row.arrived_at) : null,
    Allocated: row.allocated,
    // due_date is a Postgres `date` (e.g. "2026-08-31"), no time/timezone component.
    // Appending 'T00:00:00' (no offset) makes JS parse it as local midnight, matching
    // how the rest of this app already treats naive date-time strings — a bare
    // date-only string like "2026-08-31" would instead parse as UTC midnight, which
    // can render as the *previous* day in Brazil (UTC-3).
    DueDate: row.due_date ? new Date(`${row.due_date}T00:00:00`) : null,
  }));
}
```

`RequestTypeName` and `Closed` are dropped from the type and the query entirely — neither is displayed anymore (the column that showed `RequestTypeName` now shows the allocation status; the badge that used `Closed` is removed in favor of the due date). The `closed` column still exists in the database and is still written by the Edge Function (Task 3) — only the frontend stops reading it, since nothing consumes it now.

- [ ] **Step 6: Update the `arrival()` fixture in `src/lib/trafego.test.ts`**

The only change needed in this file — none of the test bodies reference the removed/added fields directly, only the shared fixture does. Change just the fixture function (lines 5-17), leaving every `describe`/`test` block below it untouched:

```ts
function arrival(overrides: Partial<Arrival>): Arrival {
  return {
    ArrivalID: 1,
    TaskID: 1,
    TaskTitle: 'Tarefa de teste',
    ClientDisplayName: 'Cliente Teste',
    OwnerUserLogin: 'Deborah Klesl',
    ArrivedAt: new Date(2026, 7, 19, 9, 0, 0),
    Allocated: false,
    DueDate: null,
    ...overrides,
  };
}
```

- [ ] **Step 7: Run `trafego.test.ts` to verify it still passes**

Run: `bun test src/lib/trafego.test.ts`
Expected: PASS (15 tests, unchanged count — this was a fixture-only change).

- [ ] **Step 8: Update `src/components/ArrivalBlockSection.tsx`**

Replace the whole file:

```tsx
import type { Arrival } from '@/lib/arrivals';
import { ARRIVAL_BLOCK_LABEL, ARRIVAL_BLOCK_COLOR, formatTime, formatDueDate } from '@/lib/constants';
import type { ArrivalBlock } from '@/lib/trafego';
import { cn } from '@/lib/utils';

interface ArrivalBlockSectionProps {
  block: ArrivalBlock;
  tasks: Arrival[];
}

export default function ArrivalBlockSection({ block, tasks }: ArrivalBlockSectionProps) {
  const color = ARRIVAL_BLOCK_COLOR[block];

  return (
    <section className="glass-card mx-6 mb-6 overflow-hidden">
      <div
        className="flex items-center gap-2 px-5 py-3 border-b border-[hsl(var(--border))]"
        style={{ borderLeft: `4px solid ${color}` }}
      >
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        <h2 className="text-sm font-semibold">{ARRIVAL_BLOCK_LABEL[block]}</h2>
        <span className="text-xs text-muted-foreground">({tasks.length})</span>
      </div>

      {tasks.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">Nenhum job chegou neste período.</p>
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))]">
          {tasks.map((t) => (
            <li key={t.ArrivalID} className="flex items-center gap-4 px-5 py-3 text-sm">
              <span className="w-14 shrink-0 font-mono text-muted-foreground">
                {t.ArrivedAt ? formatTime(t.ArrivedAt) : '--:--'}
              </span>
              <span className="flex-1 min-w-0 truncate font-medium">{t.TaskTitle}</span>
              <span className="w-40 shrink-0 truncate text-muted-foreground">{t.ClientDisplayName}</span>
              <span
                className={cn(
                  'w-32 shrink-0 truncate font-medium',
                  t.Allocated ? 'text-[hsl(var(--success))]' : 'text-muted-foreground'
                )}
              >
                {t.Allocated ? 'ALOCADO' : 'NÃO ALOCADO'}
              </span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.OwnerUserLogin}</span>
              <span className="w-20 shrink-0 text-center font-mono text-muted-foreground">
                {t.DueDate ? formatDueDate(t.DueDate) : '—'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

- [ ] **Step 9: Run the full suite, build, and lint**

```bash
bun test && bun run build && bun run lint
```

Expected: `bun test` shows 42 tests passing (15 `trafego.test.ts` + 6 `constants.test.ts` + 9 `taskrowClient.test.ts` + 12 `decide.test.ts`). `bun run build` and `bun run lint` both succeed with no errors.

- [ ] **Step 10: Commit**

```bash
git add src/lib/arrivals.ts src/lib/constants.ts src/lib/constants.test.ts src/lib/trafego.test.ts src/components/ArrivalBlockSection.tsx
git commit -m "Show allocation status and due date instead of request type and open/closed badge"
```

---

### Task 5: End-to-end verification

**Files:** none (verification only).

- [ ] **Step 1: Run the full suite one more time from a clean state**

```bash
cd /Users/user/antigravity/we-trafego && bun install && bun test && bun run build && bun run lint
```

Expected: all green — 42 tests passing, build and lint clean.

- [ ] **Step 2: Manual smoke test against live Supabase data**

```bash
bun run dev
```

Open `http://localhost:8083`. Confirm: rows show a due date (`DD/MM` or `—`) where the status badge used to be, and "ALOCADO" (green) / "NÃO ALOCADO" (muted) where the request-type text used to be. If no literal browser is available in this environment, substitute the same curl-based check used in prior verification passes for this project — query the live table directly with the same shape the frontend uses:

```bash
curl -s "https://ecxtgqihsbyaquonemll.supabase.co/rest/v1/task_arrivals?select=task_id,task_title,allocated,due_date&is_current=eq.true&order=arrived_at.desc&limit=10" \
  -H "apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeHRncWloc2J5YXF1b25lbWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkxOTcsImV4cCI6MjA4OTQxNTE5N30.NwMV8hevMO9JLROhZMWpsbjkvzNHgdye4do7oYnEwL8" \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeHRncWloc2J5YXF1b25lbWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkxOTcsImV4cCI6MjA4OTQxNTE5N30.NwMV8hevMO9JLROhZMWpsbjkvzNHgdye4do7oYnEwL8"
```

Expected: JSON array with `allocated` (boolean) and `due_date` (date string or `null`) present and populated for at least some rows.

- [ ] **Step 3: No new production configuration needed**

No new environment variables were introduced by this feature (unlike the original arrival-tracking rollout) — the existing `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` already cover it. A normal deploy (the repository owner's manual Vercel flow) picks up the frontend change with no extra steps.
