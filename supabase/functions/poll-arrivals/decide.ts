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
