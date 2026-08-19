const API_BASE = '/taskrow-api';

export function buildTaskrowPath(path: string, params: Record<string, string>): string {
  const qs = new URLSearchParams(params).toString();
  return `/api/${path}${qs ? `?${qs}` : ''}`;
}

function resolveUrl(path: string, params: Record<string, string>): string {
  if (import.meta.env.DEV) {
    return `${API_BASE}${buildTaskrowPath(path, params)}`;
  }
  const qs = new URLSearchParams(params).toString();
  return `/api/taskrow?path=${encodeURIComponent(path)}${qs ? `&${qs}` : ''}`;
}

export function parseTaskrowDate(ds: string | null | undefined): Date | null {
  if (!ds) return null;
  const match = ds.match(/\/Date\("([^"]+)"\)\//);
  if (match) {
    const d = new Date(match[1]);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(ds);
  return isNaN(d.getTime()) ? null : d;
}

export interface TaskrowTask {
  TaskID: number;
  TaskTitle: string;
  ClientDisplayName: string;
  RequestTypeName: string;
  OwnerUserLogin: string;
  CreationDate: Date | null;
  Closed: boolean;
}

function transformTask(raw: Record<string, unknown>): TaskrowTask {
  const owner = (raw.owner as Record<string, unknown>) || {};
  const client = (raw.client as Record<string, unknown>) || {};
  const requestType = (raw.requestType as Record<string, unknown>) || {};

  return {
    TaskID: Number(raw.taskID),
    TaskTitle: String(raw.taskTitle || ''),
    ClientDisplayName: String(client.clientDisplayName || ''),
    RequestTypeName: String(requestType.name || ''),
    OwnerUserLogin: String(owner.userLogin || ''),
    CreationDate: parseTaskrowDate(raw.creationDate as string | null),
    Closed: !!raw.closed,
  };
}

async function fetchAllV2Tasks(): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  let nextToken: string | undefined;

  for (let page = 0; page < 30; page++) {
    const params: Record<string, string> = { sorting: 'Deliverable' };
    if (nextToken) params.nextToken = nextToken;

    const url = resolveUrl('v2/tasks/taskPanel/listTasks', params);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Taskrow API error: ${res.status}`);

    const data = await res.json();
    const tasks = (data.tasks as Record<string, unknown>[]) || [];
    all.push(...tasks);

    nextToken = (data.nextToken as string) || undefined;
    if (!nextToken || tasks.length === 0) break;
  }

  return all;
}

export async function fetchTaskrowTasks(): Promise<TaskrowTask[]> {
  const rawAll = await fetchAllV2Tasks();
  return rawAll.map(transformTask);
}
