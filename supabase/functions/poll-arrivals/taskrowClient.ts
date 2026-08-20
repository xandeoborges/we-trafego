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
