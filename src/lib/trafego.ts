import type { TaskrowTask } from './taskrow';

export const OWNER_LOGINS = ['Deborah Klesl', 'Amanda Reis'] as const;

export function filterByOwners(
  tasks: TaskrowTask[],
  logins: readonly string[] = OWNER_LOGINS
): TaskrowTask[] {
  const set = new Set(logins);
  return tasks.filter((t) => set.has(t.OwnerUserLogin));
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

export function filterByDay(tasks: TaskrowTask[], day: Date): TaskrowTask[] {
  return tasks.filter((t) => t.CreationDate !== null && isSameLocalDay(t.CreationDate, day));
}

export type ArrivalBlock = 'manha' | 'tarde';

export function getArrivalBlock(task: TaskrowTask): ArrivalBlock | null {
  if (!task.CreationDate) return null;
  return task.CreationDate.getHours() < 12 ? 'manha' : 'tarde';
}

export function sortByArrival(tasks: TaskrowTask[]): TaskrowTask[] {
  return [...tasks].sort((a, b) => {
    const at = a.CreationDate?.getTime() ?? 0;
    const bt = b.CreationDate?.getTime() ?? 0;
    return at - bt;
  });
}
