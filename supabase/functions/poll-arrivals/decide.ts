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

export interface InsertPayload {
  task_id: number;
  task_title: string;
  client_display_name: string;
  request_type_name: string;
  owner_login: string;
  closed: boolean;
  arrived_at: string;
  last_seen_at: string;
  is_current: true;
  allocated: boolean;
  due_date: string | null;
}

export function buildInsertPayload(row: NewArrivalRow): InsertPayload {
  return {
    task_id: row.taskId,
    task_title: row.taskTitle,
    client_display_name: row.clientDisplayName,
    request_type_name: row.requestTypeName,
    owner_login: row.ownerLogin,
    closed: row.closed,
    arrived_at: row.arrivedAt,
    last_seen_at: row.lastSeenAt,
    is_current: true,
    allocated: row.allocated,
    due_date: row.dueDate,
  };
}

export interface TouchPayload {
  closed: boolean;
  last_seen_at: string;
  allocated: boolean;
  due_date: string | null;
}

export function buildTouchPayload(op: Extract<PollOperation, { type: 'touch' }>): TouchPayload {
  return {
    closed: op.closed,
    last_seen_at: op.lastSeenAt,
    allocated: op.allocated,
    due_date: op.dueDate,
  };
}
