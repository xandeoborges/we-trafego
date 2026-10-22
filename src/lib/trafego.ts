import type { Arrival } from './arrivals';

export const OWNER_LOGINS = ['Deborah Klesl', 'Amanda Reis', 'Maria Oliveira'] as const;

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

export function getDistinctClients(arrivals: Arrival[]): string[] {
  const names = new Set(arrivals.map((a) => a.ClientDisplayName));
  return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function filterByClient(arrivals: Arrival[], client: string | null): Arrival[] {
  if (client === null) return arrivals;
  return arrivals.filter((a) => a.ClientDisplayName === client);
}
