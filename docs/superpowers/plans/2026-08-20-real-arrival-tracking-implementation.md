# Real Arrival (Reassignment) Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `creationDate`-based arrival tracking with a real reassignment-tracking system: a scheduled Supabase Edge Function polls Taskrow every 5 minutes, detects when a task becomes owned by Deborah Klesl or Amanda Reis (including a task bouncing back to the same person a second time), and logs each such event with its real timestamp — which the we-trafego frontend then reads instead of talking to Taskrow directly.

**Architecture:** A new Supabase table (`task_arrivals`) is an append-only log of arrival events (not one mutable row per task) — each time a task starts being owned by Deborah/Amanda, a new row is created; when it leaves, the row is closed (`is_current = false`) but never deleted, preserving historical search. A Supabase Edge Function, scheduled via `pg_cron`/`pg_net`, does the polling. The frontend drops its direct Taskrow integration entirely and reads only from Supabase (read-only, RLS-restricted anon key).

**Tech Stack:** Supabase (Postgres table + RLS, Edge Function in Deno/TypeScript, `pg_cron`/`pg_net`/Vault for scheduling), `@supabase/supabase-js` (frontend), existing React 19 + TypeScript + Vite + bun stack.

## Global Constraints

- Responsáveis fixos: `owner_login` exatamente `"Deborah Klesl"` ou `"Amanda Reis"` — mesma regra de sempre, agora aplicada no poll em vez de no fetch direto.
- `task_arrivals` é um log de eventos (append-only), não uma linha por tarefa — necessário para não perder a pesquisa histórica quando uma tarefa sai da mão da Deborah/Amanda.
- Regra de nova chegada: sem linha `is_current=true` E a tarefa nunca apareceu antes na tabela → `arrived_at = creationDate` da Taskrow. Sem linha `is_current=true` mas já existem linhas históricas → `arrived_at = agora`. Linha `is_current=true` com mesmo responsável → só atualiza `last_seen_at`/`closed`. Linha `is_current=true` com responsável diferente → fecha a antiga, abre uma nova com `arrived_at = agora`.
- Poll a cada 5 minutos, agendado nativamente no Supabase (`pg_cron`+`pg_net`) — não depende do plano da Vercel (Hobby, sem Cron Jobs frequentes).
- Bloco "manha": hora local do `arrived_at` < 12. Bloco "tarde": hora local ≥ 12. Regra inalterada — só a fonte do horário muda.
- Sem retry dentro do mesmo ciclo de poll em caso de falha na Taskrow; sem fallback do front-end voltando a bater na Taskrow direto.
- Credenciais da Taskrow (`TASKROW_URL`, `TASKROW_API_KEY`) ficam só no lado do Supabase (segredo da Edge Function) — nunca chegam ao navegador nem à Vercel.
- Testes: `bun test`, cobertura só em lógica pura (mesmo padrão do projeto) — a função de decisão do poll é pura e testável sem tocar o banco.
- Projeto Supabase: `ecxtgqihsbyaquonemll` ("We Taskrow"), URL `https://ecxtgqihsbyaquonemll.supabase.co`, região `sa-east-1`.

---

### Task 1: Supabase table and RLS policy

**Files:**
- Create: `supabase/migrations/20260820120000_create_task_arrivals.sql`

**Interfaces:**
- Produces: table `public.task_arrivals` with columns `id, task_id, task_title, client_display_name, request_type_name, owner_login, closed, arrived_at, last_seen_at, is_current` — consumed by Task 3 (Edge Function writes) and Task 5 (frontend reads via `@supabase/supabase-js`).

- [ ] **Step 1: Write the migration file**

`supabase/migrations/20260820120000_create_task_arrivals.sql`:

```sql
create table public.task_arrivals (
  id                   bigint generated always as identity primary key,
  task_id              bigint not null,
  task_title           text not null,
  client_display_name  text not null,
  request_type_name    text not null,
  owner_login          text not null,
  closed               boolean not null,
  arrived_at           timestamptz not null,
  last_seen_at         timestamptz not null,
  is_current           boolean not null default true
);

create index task_arrivals_current_idx on public.task_arrivals (task_id) where is_current;
create index task_arrivals_arrived_at_idx on public.task_arrivals (arrived_at);

alter table public.task_arrivals enable row level security;

create policy "Allow public read access"
  on public.task_arrivals
  for select
  to anon
  using (true);
```

- [ ] **Step 2: Apply the migration**

Use the `mcp__claude_ai_Supabase__apply_migration` tool:
- `project_id`: `ecxtgqihsbyaquonemll`
- `name`: `create_task_arrivals`
- `query`: the exact SQL from Step 1

- [ ] **Step 3: Verify the table and policy exist**

Use `mcp__claude_ai_Supabase__list_tables` with `project_id: ecxtgqihsbyaquonemll`, `schemas: ["public"]`, `verbose: true`.
Expected: `public.task_arrivals` appears with `rls_enabled: true` and the 10 columns listed above.

Then use `mcp__claude_ai_Supabase__execute_sql` with `project_id: ecxtgqihsbyaquonemll` and query:
```sql
select policyname, cmd, roles from pg_policies where tablename = 'task_arrivals';
```
Expected: one row — `policyname = 'Allow public read access'`, `cmd = 'SELECT'`, `roles = {anon}`.

Also run `mcp__claude_ai_Supabase__get_advisors` with `project_id: ecxtgqihsbyaquonemll`, `type: security` — expected: no new advisory naming `task_arrivals` (confirms RLS is correctly configured, not just enabled-but-policy-less).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260820120000_create_task_arrivals.sql
git commit -m "Add task_arrivals table with public read-only RLS policy"
```

---

### Task 2: Poll-decision pure logic

**Files:**
- Create: `supabase/functions/poll-arrivals/decide.ts`
- Test: `supabase/functions/poll-arrivals/decide.test.ts`

**Interfaces:**
- Consumes: nothing (pure, standalone — deliberately has zero imports from Deno-specific code, so it can run under both `bun test` and the Deno Edge Function runtime).
- Produces: `OwnedTask`, `ArrivalRow`, `NewArrivalRow`, `PollOperation` types and `decidePollOperations(ownedTasks: OwnedTask[], existingRows: ArrivalRow[], now: string): PollOperation[]` — consumed by Task 3's `index.ts` orchestration.

- [ ] **Step 1: Write the failing tests**

`supabase/functions/poll-arrivals/decide.test.ts`:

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
    ...overrides,
  };
}

function row(overrides: Partial<ArrivalRow>): ArrivalRow {
  return {
    id: 1,
    taskId: 21271,
    ownerLogin: 'Deborah Klesl',
    isCurrent: true,
    ...overrides,
  };
}

describe('decidePollOperations', () => {
  test('inserts a new row with arrivedAt = creationDate for a task never tracked before', () => {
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
        },
      },
    ]);
  });

  test('touches the current row (no new arrival) when the owner is unchanged', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl' });
    const ops = decidePollOperations([task({ closed: true })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: true, lastSeenAt: NOW },
    ]);
  });

  test('closes the old row and inserts a new one when the owner swaps between the two tracked people', () => {
    const currentRow = row({ id: 9, isCurrent: true, ownerLogin: 'Amanda Reis' });
    const ops = decidePollOperations([task({ ownerLogin: 'Deborah Klesl' })], [currentRow], NOW);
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

  test('handles a mixed batch: one unchanged, one new, one leaving', () => {
    const unchanged = row({ id: 1, taskId: 100, isCurrent: true, ownerLogin: 'Deborah Klesl' });
    const leaving = row({ id: 2, taskId: 200, isCurrent: true, ownerLogin: 'Amanda Reis' });
    const owned = [
      task({ taskId: 100, ownerLogin: 'Deborah Klesl', closed: false }),
      task({ taskId: 300, ownerLogin: 'Amanda Reis', creationDate: '2026-08-20T09:00:00.000Z' }),
    ];
    const ops = decidePollOperations(owned, [unchanged, leaving], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 1, closed: false, lastSeenAt: NOW },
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
        },
      },
      { type: 'close', rowId: 2, lastSeenAt: NOW },
    ]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/user/antigravity/we-trafego && bun test supabase/functions/poll-arrivals/decide.test.ts`
Expected: FAIL — `./decide` module does not exist yet.

- [ ] **Step 3: Write `decide.ts`**

```ts
export interface OwnedTask {
  taskId: number;
  taskTitle: string;
  clientDisplayName: string;
  requestTypeName: string;
  ownerLogin: string;
  closed: boolean;
  creationDate: string;
}

export interface ArrivalRow {
  id: number;
  taskId: number;
  ownerLogin: string;
  isCurrent: boolean;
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
}

export type PollOperation =
  | { type: 'insert'; row: NewArrivalRow }
  | { type: 'touch'; rowId: number; closed: boolean; lastSeenAt: string }
  | { type: 'close'; rowId: number; lastSeenAt: string }
  | { type: 'close_and_insert'; closeRowId: number; lastSeenAt: string; row: NewArrivalRow };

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

    const newRow: NewArrivalRow = {
      taskId: task.taskId,
      taskTitle: task.taskTitle,
      clientDisplayName: task.clientDisplayName,
      requestTypeName: task.requestTypeName,
      ownerLogin: task.ownerLogin,
      closed: task.closed,
      arrivedAt: everSeen ? now : task.creationDate,
      lastSeenAt: now,
    };

    if (!currentRow) {
      ops.push({ type: 'insert', row: newRow });
    } else if (currentRow.ownerLogin === task.ownerLogin) {
      ops.push({ type: 'touch', rowId: currentRow.id, closed: task.closed, lastSeenAt: now });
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

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test supabase/functions/poll-arrivals/decide.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/poll-arrivals/decide.ts supabase/functions/poll-arrivals/decide.test.ts
git commit -m "Add pure poll-decision logic for arrival tracking"
```

---

### Task 3: Edge Function — Taskrow client and orchestration

**Files:**
- Create: `supabase/functions/poll-arrivals/taskrowClient.ts`
- Create: `supabase/functions/poll-arrivals/index.ts`

**Interfaces:**
- Consumes: `decidePollOperations`, `OwnedTask`, `ArrivalRow`, `PollOperation` from Task 2's `decide.ts` (same directory, relative import).
- Produces: a deployed, invocable Edge Function at `https://ecxtgqihsbyaquonemll.supabase.co/functions/v1/poll-arrivals` — consumed by Task 4 (the cron schedule calls this URL).

- [ ] **Step 1: Write `taskrowClient.ts`**

```ts
export interface RawOwnedTask {
  taskId: number;
  taskTitle: string;
  clientDisplayName: string;
  requestTypeName: string;
  ownerLogin: string;
  closed: boolean;
  creationDate: string;
}

const OWNER_LOGINS = new Set(['Deborah Klesl', 'Amanda Reis']);

export async function fetchOwnedTasks(taskrowUrl: string, taskrowApiKey: string): Promise<RawOwnedTask[]> {
  const result: RawOwnedTask[] = [];
  let nextToken: string | undefined;

  for (let page = 0; page < 30; page++) {
    const params = new URLSearchParams({ sorting: 'Deliverable' });
    if (nextToken) params.set('nextToken', nextToken);

    const res = await fetch(`${taskrowUrl}/api/v2/tasks/taskPanel/listTasks?${params.toString()}`, {
      headers: { __identifier: taskrowApiKey, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Taskrow API error: ${res.status}`);

    const data = await res.json();
    const tasks = (data.tasks as Record<string, unknown>[]) || [];

    for (const raw of tasks) {
      const owner = (raw.owner as Record<string, unknown>) || {};
      const ownerLogin = String(owner.userLogin || '');
      if (!OWNER_LOGINS.has(ownerLogin)) continue;

      const client = (raw.client as Record<string, unknown>) || {};
      const requestType = (raw.requestType as Record<string, unknown>) || {};

      result.push({
        taskId: Number(raw.taskID),
        taskTitle: String(raw.taskTitle || ''),
        clientDisplayName: String(client.clientDisplayName || ''),
        requestTypeName: String(requestType.name || ''),
        ownerLogin,
        closed: !!raw.closed,
        creationDate: String(raw.creationDate || ''),
      });
    }

    nextToken = (data.nextToken as string) || undefined;
    if (!nextToken || tasks.length === 0) break;
  }

  return result;
}
```

Note: the Taskrow v2 API returns `creationDate` as a plain ISO string (no `/Date("...")/` wrapper) — confirmed by inspecting real API responses during design. No date-parsing needed here; the string is passed straight through to `decidePollOperations` and then into a `timestamptz` column, which Postgres parses natively.

- [ ] **Step 2: Write `index.ts`**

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
    .select('id, task_id, owner_login, is_current')
    .or(`is_current.eq.true,task_id.in.(${idsFilter})`);

  if (selectError) {
    console.error('Supabase select failed:', selectError);
    return new Response(JSON.stringify({ error: 'select failed' }), { status: 500 });
  }

  const existingRows: ArrivalRow[] = (existingRowsRaw ?? []).map((r) => ({
    id: r.id,
    taskId: r.task_id,
    ownerLogin: r.owner_login,
    isCurrent: r.is_current,
  }));

  const now = new Date().toISOString();
  const operations = decidePollOperations(ownedTasks, existingRows, now);

  for (const op of operations) {
    if (op.type === 'insert') {
      await supabase.from('task_arrivals').insert({
        task_id: op.row.taskId,
        task_title: op.row.taskTitle,
        client_display_name: op.row.clientDisplayName,
        request_type_name: op.row.requestTypeName,
        owner_login: op.row.ownerLogin,
        closed: op.row.closed,
        arrived_at: op.row.arrivedAt,
        last_seen_at: op.row.lastSeenAt,
        is_current: true,
      });
    } else if (op.type === 'touch') {
      await supabase.from('task_arrivals')
        .update({ closed: op.closed, last_seen_at: op.lastSeenAt })
        .eq('id', op.rowId);
    } else if (op.type === 'close') {
      await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.rowId);
    } else if (op.type === 'close_and_insert') {
      await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.closeRowId);
      await supabase.from('task_arrivals').insert({
        task_id: op.row.taskId,
        task_title: op.row.taskTitle,
        client_display_name: op.row.clientDisplayName,
        request_type_name: op.row.requestTypeName,
        owner_login: op.row.ownerLogin,
        closed: op.row.closed,
        arrived_at: op.row.arrivedAt,
        last_seen_at: op.row.lastSeenAt,
        is_current: true,
      });
    }
  }

  return new Response(JSON.stringify({ ok: true, operations: operations.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
```

- [ ] **Step 3: Deploy the function**

Use `mcp__claude_ai_Supabase__deploy_edge_function`:
- `project_id`: `ecxtgqihsbyaquonemll`
- `name`: `poll-arrivals`
- `entrypoint_path`: `index.ts`
- `verify_jwt`: `true`
- `files`: the three files — `index.ts`, `taskrowClient.ts`, and `decide.ts` (all three, exact contents from Task 2 Step 3 and this task's Steps 1-2), each as `{ name: "<filename>", content: "<full file content>" }`

Expected: deployment succeeds, function slug `poll-arrivals` appears via `mcp__claude_ai_Supabase__list_edge_functions` with `project_id: ecxtgqihsbyaquonemll`.

- [ ] **Step 4: Set the Taskrow secrets (manual step — no tool can do this)**

This step requires the repository owner to act — there is no MCP tool that sets Edge Function secrets. Ask them to do ONE of:

**Option A — Supabase Dashboard:** open the project (`https://supabase.com/dashboard/project/ecxtgqihsbyaquonemll`) → Edge Functions → Secrets (or Project Settings → Edge Functions → Secrets) → add:
- `TASKROW_URL` = `https://we.taskrow.com`
- `TASKROW_API_KEY` = (the same value currently in `we-trafego/.env` as `VITE_TASKROW_API_KEY`)

**Option B — Supabase CLI** (if installed and logged in): `npx supabase secrets set TASKROW_URL=https://we.taskrow.com TASKROW_API_KEY=<the key> --project-ref ecxtgqihsbyaquonemll`

Do not proceed to Step 5 until this is confirmed done.

- [ ] **Step 5: Verify by invoking the function directly (before any cron exists)**

```bash
curl -s -X POST "https://ecxtgqihsbyaquonemll.supabase.co/functions/v1/poll-arrivals" \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeHRncWloc2J5YXF1b25lbWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkxOTcsImV4cCI6MjA4OTQxNTE5N30.NwMV8hevMO9JLROhZMWpsbjkvzNHgdye4do7oYnEwL8" \
  -H "Content-Type: application/json"
```

Expected: `{"ok":true,"operations":<some number greater than 0>}` (the anon key above is public/safe to use as a bearer token — it's the project's publishable key, not a secret).

Then verify rows landed, via `mcp__claude_ai_Supabase__execute_sql` with `project_id: ecxtgqihsbyaquonemll`:
```sql
select task_id, task_title, owner_login, arrived_at, is_current from public.task_arrivals order by arrived_at desc limit 10;
```
Expected: rows for tasks currently owned by Deborah Klesl / Amanda Reis, with `arrived_at` matching their real `creationDate` (this is the very first poll, so every row is a fresh "never seen before" insert).

If Step 5 returns an error instead of `{"ok":true,...}`, check the function logs via `mcp__claude_ai_Supabase__query_logs` with `project_id: ecxtgqihsbyaquonemll` and `sql: "select timestamp, event_message from logs where source = 'function_edge_logs' order by timestamp desc limit 20"` before proceeding.

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/poll-arrivals/taskrowClient.ts supabase/functions/poll-arrivals/index.ts
git commit -m "Add poll-arrivals Edge Function (Taskrow client + orchestration)"
```

---

### Task 4: Schedule the poll every 5 minutes

**Files:**
- Create: `supabase/migrations/20260820120100_schedule_poll_arrivals.sql`

**Interfaces:**
- Consumes: the deployed `poll-arrivals` function from Task 3.
- Produces: a running `pg_cron` job — nothing downstream depends on this programmatically, but Task 6's end-to-end verification depends on it actually running.

- [ ] **Step 1: Create the Vault secrets (ad-hoc — do NOT save this as a committed migration file, since it contains the literal key value)**

Run via `mcp__claude_ai_Supabase__execute_sql`, `project_id: ecxtgqihsbyaquonemll`:

```sql
select vault.create_secret('https://ecxtgqihsbyaquonemll.supabase.co', 'we_trafego_project_url');
select vault.create_secret('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeHRncWloc2J5YXF1b25lbWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkxOTcsImV4cCI6MjA4OTQxNTE5N30.NwMV8hevMO9JLROhZMWpsbjkvzNHgdye4do7oYnEwL8', 'we_trafego_anon_key');
```

(The second value is the project's public anon key, safe to use as the cron job's bearer token — it is not a secret in the traditional sense, but it's still stored in Vault here for tidiness and to keep the SQL in the committed migration file free of literal values.) Names are prefixed `we_trafego_` since this Supabase project is shared with other WE dashboards — avoid colliding with any secret another project might create later.

- [ ] **Step 2: Write the committed migration (references Vault by name only — no literal secret values)**

`supabase/migrations/20260820120100_schedule_poll_arrivals.sql`:

```sql
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'poll-arrivals-every-5-min',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'we_trafego_project_url') || '/functions/v1/poll-arrivals',
    headers := jsonb_build_object(
      'Content-type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'we_trafego_anon_key')
    )
  );
  $$
);
```

- [ ] **Step 3: Apply the migration**

Use `mcp__claude_ai_Supabase__apply_migration`:
- `project_id`: `ecxtgqihsbyaquonemll`
- `name`: `schedule_poll_arrivals`
- `query`: the exact SQL from Step 2

- [ ] **Step 4: Verify the schedule exists**

Via `mcp__claude_ai_Supabase__execute_sql`, `project_id: ecxtgqihsbyaquonemll`:
```sql
select jobname, schedule, active from cron.job where jobname = 'poll-arrivals-every-5-min';
```
Expected: one row, `schedule = '*/5 * * * *'`, `active = true`.

- [ ] **Step 5: Verify it actually runs and writes data**

Wait at least 6 minutes (to guarantee at least one scheduled run has fired), then check:
```sql
select jobid, status, return_message, start_time from cron.job_run_details
  where jobid = (select jobid from cron.job where jobname = 'poll-arrivals-every-5-min')
  order by start_time desc limit 3;
```
Expected: at least one row with `status = 'succeeded'`.

Then:
```sql
select count(*), max(last_seen_at) from public.task_arrivals;
```
Expected: `max(last_seen_at)` is recent (within the last ~6 minutes), confirming the scheduled run actually updated rows, not just the manual Task 3 Step 5 invocation.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260820120100_schedule_poll_arrivals.sql
git commit -m "Schedule poll-arrivals Edge Function every 5 minutes via pg_cron"
```

---

### Task 5: Frontend — swap Taskrow-direct fetching for Supabase-backed arrivals

This task is one unit because the files are tightly coupled — removing the old Taskrow fetch layer and wiring in the new Supabase one must happen together, or the build breaks in between.

**Files:**
- Create: `src/lib/arrivals.ts`
- Modify: `src/lib/trafego.ts`
- Modify: `src/lib/trafego.test.ts`
- Create: `src/hooks/useArrivals.ts`
- Delete: `src/hooks/useTaskrowData.ts`
- Modify: `src/components/Header.tsx`
- Modify: `src/components/ArrivalBlockSection.tsx`
- Modify: `src/pages/TrafegoPage.tsx`
- Delete: `src/lib/taskrow.ts`
- Delete: `src/lib/taskrow.test.ts`
- Delete: `api/taskrow.ts`
- Delete: `api/tsconfig.json`
- Modify: `vite.config.ts`
- Modify: `package.json`
- Modify: `.env` (local only, gitignored — not committed)

**Interfaces:**
- Consumes: nothing from earlier tasks in code (the Supabase table schema from Task 1 is what `arrivals.ts`'s query maps to).
- Produces: `Arrival` type (`ArrivalID: number`, `TaskID: number`, `TaskTitle: string`, `ClientDisplayName: string`, `RequestTypeName: string`, `OwnerUserLogin: string`, `ArrivedAt: Date | null`, `Closed: boolean`) and `fetchArrivals(): Promise<Arrival[]>` from `arrivals.ts`; `useArrivals()` hook — nothing downstream in this plan depends on these beyond this task's own UI wiring.

- [ ] **Step 1: Add the `@supabase/supabase-js` dependency**

Edit `package.json` — add to `dependencies` (alphabetical, matching existing style):

```json
    "@supabase/supabase-js": "^2.45.4",
```

(Insert it as the first line under `"dependencies": {`, before `"@tanstack/react-query"`.)

Run: `bun install`
Expected: succeeds, `@supabase/supabase-js` appears in `bun.lock`.

- [ ] **Step 2: Write `src/lib/arrivals.ts`**

```ts
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

export interface Arrival {
  ArrivalID: number;
  TaskID: number;
  TaskTitle: string;
  ClientDisplayName: string;
  RequestTypeName: string;
  OwnerUserLogin: string;
  ArrivedAt: Date | null;
  Closed: boolean;
}

export async function fetchArrivals(): Promise<Arrival[]> {
  const { data, error } = await supabase
    .from('task_arrivals')
    .select('id, task_id, task_title, client_display_name, request_type_name, owner_login, closed, arrived_at')
    .order('arrived_at', { ascending: true });

  if (error) throw new Error(`Supabase error: ${error.message}`);

  return (data ?? []).map((row) => ({
    ArrivalID: row.id,
    TaskID: row.task_id,
    TaskTitle: row.task_title,
    ClientDisplayName: row.client_display_name,
    RequestTypeName: row.request_type_name,
    OwnerUserLogin: row.owner_login,
    ArrivedAt: row.arrived_at ? new Date(row.arrived_at) : null,
    Closed: row.closed,
  }));
}
```

- [ ] **Step 3: Update `src/lib/trafego.ts`**

Replace the whole file:

```ts
import type { Arrival } from './arrivals';

export const OWNER_LOGINS = ['Deborah Klesl', 'Amanda Reis'] as const;

export function filterByOwners(
  arrivals: Arrival[],
  logins: readonly string[] = OWNER_LOGINS
): Arrival[] {
  const set = new Set(logins);
  return arrivals.filter((a) => set.has(a.OwnerUserLogin));
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

export function filterByDay(arrivals: Arrival[], day: Date): Arrival[] {
  return arrivals.filter((a) => a.ArrivedAt !== null && isSameLocalDay(a.ArrivedAt, day));
}

export type ArrivalBlock = 'manha' | 'tarde';

export function getArrivalBlock(arrival: Arrival): ArrivalBlock | null {
  if (!arrival.ArrivedAt) return null;
  return arrival.ArrivedAt.getHours() < 12 ? 'manha' : 'tarde';
}

export function sortByArrival(arrivals: Arrival[]): Arrival[] {
  return [...arrivals].sort((a, b) => {
    const at = a.ArrivedAt?.getTime() ?? 0;
    const bt = b.ArrivedAt?.getTime() ?? 0;
    return at - bt;
  });
}
```

- [ ] **Step 4: Update `src/lib/trafego.test.ts`**

Replace the whole file (same test cases as before, just renamed types/fields — `TaskrowTask` → `Arrival`, `CreationDate` → `ArrivedAt`, plus `ArrivalID` added to the fixture):

```ts
import { describe, test, expect } from 'bun:test';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival, OWNER_LOGINS } from './trafego';
import type { Arrival } from './arrivals';

function arrival(overrides: Partial<Arrival>): Arrival {
  return {
    ArrivalID: 1,
    TaskID: 1,
    TaskTitle: 'Tarefa de teste',
    ClientDisplayName: 'Cliente Teste',
    RequestTypeName: 'Campanha',
    OwnerUserLogin: 'Deborah Klesl',
    ArrivedAt: new Date(2026, 7, 19, 9, 0, 0),
    Closed: false,
    ...overrides,
  };
}

describe('filterByOwners', () => {
  test('keeps only arrivals owned by Deborah Klesl or Amanda Reis by default', () => {
    const arrivals = [
      arrival({ TaskID: 1, OwnerUserLogin: 'Deborah Klesl' }),
      arrival({ TaskID: 2, OwnerUserLogin: 'Amanda Reis' }),
      arrival({ TaskID: 3, OwnerUserLogin: 'Outra Pessoa' }),
    ];
    expect(filterByOwners(arrivals).map((a) => a.TaskID)).toEqual([1, 2]);
  });

  test('accepts a custom login list', () => {
    const arrivals = [arrival({ TaskID: 1, OwnerUserLogin: 'Amanda Reis' })];
    expect(filterByOwners(arrivals, ['Amanda Reis']).map((a) => a.TaskID)).toEqual([1]);
    expect(filterByOwners(arrivals, ['Deborah Klesl'])).toEqual([]);
  });

  test('OWNER_LOGINS is fixed to Deborah Klesl and Amanda Reis', () => {
    expect(OWNER_LOGINS).toEqual(['Deborah Klesl', 'Amanda Reis']);
  });
});

describe('filterByDay', () => {
  test('keeps only arrivals on the given local day', () => {
    const day = new Date(2026, 7, 19);
    const arrivals = [
      arrival({ TaskID: 1, ArrivedAt: new Date(2026, 7, 19, 0, 0, 0) }),
      arrival({ TaskID: 2, ArrivedAt: new Date(2026, 7, 19, 23, 59, 59) }),
      arrival({ TaskID: 3, ArrivedAt: new Date(2026, 7, 18, 23, 59, 59) }),
      arrival({ TaskID: 4, ArrivedAt: new Date(2026, 7, 20, 0, 0, 0) }),
    ];
    expect(filterByDay(arrivals, day).map((a) => a.TaskID)).toEqual([1, 2]);
  });

  test('drops arrivals with no ArrivedAt', () => {
    const arrivals = [arrival({ TaskID: 1, ArrivedAt: null })];
    expect(filterByDay(arrivals, new Date(2026, 7, 19))).toEqual([]);
  });
});

describe('getArrivalBlock', () => {
  test('11:59:59 falls in "manha"', () => {
    expect(getArrivalBlock(arrival({ ArrivedAt: new Date(2026, 7, 19, 11, 59, 59) }))).toBe('manha');
  });

  test('12:00:00 falls in "tarde"', () => {
    expect(getArrivalBlock(arrival({ ArrivedAt: new Date(2026, 7, 19, 12, 0, 0) }))).toBe('tarde');
  });

  test('00:00:00 falls in "manha"', () => {
    expect(getArrivalBlock(arrival({ ArrivedAt: new Date(2026, 7, 19, 0, 0, 0) }))).toBe('manha');
  });

  test('returns null when there is no ArrivedAt', () => {
    expect(getArrivalBlock(arrival({ ArrivedAt: null }))).toBeNull();
  });
});

describe('sortByArrival', () => {
  test('sorts arrivals ascending by ArrivedAt', () => {
    const arrivals = [
      arrival({ TaskID: 1, ArrivedAt: new Date(2026, 7, 19, 14, 0, 0) }),
      arrival({ TaskID: 2, ArrivedAt: new Date(2026, 7, 19, 9, 0, 0) }),
      arrival({ TaskID: 3, ArrivedAt: new Date(2026, 7, 19, 11, 30, 0) }),
    ];
    expect(sortByArrival(arrivals).map((a) => a.TaskID)).toEqual([2, 3, 1]);
  });

  test('does not mutate the input array', () => {
    const arrivals = [
      arrival({ TaskID: 1, ArrivedAt: new Date(2026, 7, 19, 14, 0, 0) }),
      arrival({ TaskID: 2, ArrivedAt: new Date(2026, 7, 19, 9, 0, 0) }),
    ];
    sortByArrival(arrivals);
    expect(arrivals.map((a) => a.TaskID)).toEqual([1, 2]);
  });
});
```

- [ ] **Step 5: Run the updated business-logic tests**

Run: `bun test src/lib/trafego.test.ts`
Expected: PASS (11 tests) — same count as before, since the logic itself didn't change, only the type/field names.

- [ ] **Step 6: Write `src/hooks/useArrivals.ts` and delete `src/hooks/useTaskrowData.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { fetchArrivals, type Arrival } from '@/lib/arrivals';

export function useArrivals() {
  return useQuery<Arrival[], Error>({
    queryKey: ['arrivals'],
    queryFn: fetchArrivals,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
}
```

```bash
rm src/hooks/useTaskrowData.ts
```

- [ ] **Step 7: Update `src/components/Header.tsx`**

Replace the whole file:

```tsx
import { RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useArrivals } from '@/hooks/useArrivals';
import wetrackLogo from '@/assets/wetrack.jpg';

export default function Header() {
  const qc = useQueryClient();
  const { dataUpdatedAt } = useArrivals();

  return (
    <header className="flex items-center justify-between px-6 py-4 bg-[hsl(240_20%_7%)] border-b border-[hsl(var(--border))]">
      <div className="flex items-center gap-3">
        <img src={wetrackLogo} alt="WTrack" className="h-8 w-auto rounded" />
        <h1 className="text-lg font-semibold">WE Tráfego</h1>
      </div>
      <div className="flex flex-col items-end gap-1">
        <button
          onClick={() => qc.invalidateQueries({ queryKey: ['arrivals'] })}
          className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors"
        >
          <RefreshCw size={13} />
          Atualizar dados
        </button>
        {dataUpdatedAt > 0 && (
          <p className="text-[11px] text-muted-foreground/60">
            Última atualização às{' '}
            {new Date(dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>
    </header>
  );
}
```

- [ ] **Step 8: Update `src/components/ArrivalBlockSection.tsx`**

Replace the whole file:

```tsx
import type { Arrival } from '@/lib/arrivals';
import { ARRIVAL_BLOCK_LABEL, ARRIVAL_BLOCK_COLOR, formatTime } from '@/lib/constants';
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
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.RequestTypeName}</span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.OwnerUserLogin}</span>
              <span
                className={cn(
                  'w-20 shrink-0 text-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                  t.Closed
                    ? 'bg-[hsl(var(--success)/0.15)] text-[hsl(var(--success))]'
                    : 'bg-[hsl(var(--warning)/0.15)] text-[hsl(var(--warning))]'
                )}
              >
                {t.Closed ? 'Fechada' : 'Aberta'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

Note: the React `key` changed from `t.TaskID` to `t.ArrivalID` — with the new append-only log, the same `TaskID` can legitimately appear twice in the same day's list (a task that bounced back to Deborah/Amanda twice in one day), so `TaskID` is no longer unique among siblings. `ArrivalID` (the `task_arrivals.id` primary key) is unique per arrival event and is the correct key.

- [ ] **Step 9: Update `src/pages/TrafegoPage.tsx`**

Replace the whole file. Note this also **removes** the "past-date data may be incomplete" caveat that a previous change added — that caveat warned about the Taskrow API dropping old closed tasks, which no longer applies now that `task_arrivals` is our own permanent event log, not a live Taskrow query:

```tsx
import { useMemo, useState } from 'react';
import { useArrivals } from '@/hooks/useArrivals';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival } from '@/lib/trafego';
import type { Arrival } from '@/lib/arrivals';
import Header from '@/components/Header';
import DateControls from '@/components/DateControls';
import ArrivalBlockSection from '@/components/ArrivalBlockSection';

export default function TrafegoPage() {
  const { data, isLoading, isError } = useArrivals();
  const [date, setDate] = useState(new Date());
  const [owner, setOwner] = useState<string | null>(null);

  const { manha, tarde } = useMemo(() => {
    const arrivals = data ?? [];
    const owned = filterByOwners(arrivals, owner ? [owner] : undefined);
    const ofDay = sortByArrival(filterByDay(owned, date));

    const manha: Arrival[] = [];
    const tarde: Arrival[] = [];
    for (const a of ofDay) {
      const block = getArrivalBlock(a);
      if (block === 'manha') manha.push(a);
      else if (block === 'tarde') tarde.push(a);
    }
    return { manha, tarde };
  }, [data, date, owner]);

  return (
    <div className="min-h-screen">
      <Header />
      <DateControls date={date} onDateChange={setDate} owner={owner} onOwnerChange={setOwner} />

      {isLoading && <p className="px-6 py-6 text-sm text-muted-foreground">Carregando jobs…</p>}
      {isError && (
        <p className="px-6 py-6 text-sm text-[hsl(var(--destructive))]">
          Erro ao atualizar dados — mostrando os últimos dados carregados.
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

- [ ] **Step 10: Remove the old Taskrow-direct fetch layer**

```bash
rm src/lib/taskrow.ts src/lib/taskrow.test.ts api/taskrow.ts api/tsconfig.json
rmdir api 2>/dev/null || true
```

- [ ] **Step 11: Simplify `vite.config.ts`** (drop the Taskrow dev proxy — the browser no longer talks to Taskrow at all)

Replace the whole file:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig({
  server: {
    host: '::',
    port: 8083,
  },
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
});
```

- [ ] **Step 12: Update local `.env`** (gitignored, not committed)

Replace its contents:

```
VITE_SUPABASE_URL=https://ecxtgqihsbyaquonemll.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeHRncWloc2J5YXF1b25lbWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkxOTcsImV4cCI6MjA4OTQxNTE5N30.NwMV8hevMO9JLROhZMWpsbjkvzNHgdye4do7oYnEwL8
```

- [ ] **Step 13: Run the full test suite, build, and lint**

```bash
bun test
bun run build
bun run lint
```

Expected: `bun test` shows PASS with 11 tests (the `trafego.test.ts` suite only now — `taskrow.test.ts` is deleted, and `decide.test.ts` lives under `supabase/functions/` so it's picked up separately by `bun test`'s recursive discovery; total across the whole repo should be 18 — 11 + 7). `bun run build` and `bun run lint` both succeed with no errors (no leftover references to deleted files).

- [ ] **Step 14: Commit**

```bash
git add -A
git commit -m "Swap Taskrow-direct fetching for Supabase-backed arrival tracking"
```

---

### Task 6: End-to-end verification and deploy configuration

**Files:** none (verification and configuration guidance only).

- [ ] **Step 1: Run the full suite one more time from a clean state**

```bash
cd /Users/user/antigravity/we-trafego && bun install && bun test && bun run build && bun run lint
```

Expected: all green — 18 tests passing (11 `trafego.test.ts` + 7 `decide.test.ts`), build and lint clean.

- [ ] **Step 2: Manual smoke test against real, live-tracked data**

```bash
bun run dev
```

Open `http://localhost:8083`. Confirm: today's arrivals for Deborah Klesl / Amanda Reis load from Supabase (not Taskrow — check the browser Network tab shows requests to `ecxtgqihsbyaquonemll.supabase.co`, not `taskrow.com`), split correctly into the two blocks, date picker and owner filter still work. If task #21271 (the example from the bug report) is still open, confirm it now shows its real reassignment time rather than 11:33.

- [ ] **Step 3: Vercel production configuration (manual — the repository owner deploys manually, per their stated preference)**

Tell the repository owner to update the `we-trafego` Vercel project's environment variables (Production, Preview, and Development) before the next deploy:
- **Remove:** `VITE_TASKROW_URL`, `VITE_TASKROW_API_KEY` (no longer used — the browser never talks to Taskrow now).
- **Add:** `VITE_SUPABASE_URL` = `https://ecxtgqihsbyaquonemll.supabase.co`, `VITE_SUPABASE_ANON_KEY` = (the same anon key used in `.env`, Task 5 Step 12).

After that, a normal deploy (git push / manual redeploy) picks up the new build with no Taskrow dependency in the client bundle.
