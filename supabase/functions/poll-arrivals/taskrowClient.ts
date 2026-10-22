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

const OWNER_LOGINS = new Set(['Deborah Klesl', 'Amanda Reis', 'Maria Oliveira']);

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
  const dueDate = typeof rawDueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDueDate)
    ? rawDueDate.slice(0, 10)
    : null;

  return {
    taskId: Number(raw.taskID),
    taskTitle: String(raw.taskTitle || ''),
    clientDisplayName: String(client.clientDisplayName || ''),
    requestTypeName: String(requestType.name || ''),
    ownerLogin,
    closed: !!raw.closed,
    creationDate: normalizeTaskrowDate(rawCreationDate),
    pipelineStepTitle: String(pipelineStep.title || ''),
    dueDate,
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
