import { describe, test, expect } from 'bun:test';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival, getDistinctClients, filterByClient, OWNER_LOGINS } from './trafego';
import type { Arrival } from './arrivals';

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

describe('filterByOwners', () => {
  test('keeps only arrivals owned by Deborah Klesl, Amanda Reis or Maria Oliveira by default', () => {
    const arrivals = [
      arrival({ TaskID: 1, OwnerUserLogin: 'Deborah Klesl' }),
      arrival({ TaskID: 2, OwnerUserLogin: 'Amanda Reis' }),
      arrival({ TaskID: 3, OwnerUserLogin: 'Outra Pessoa' }),
      arrival({ TaskID: 4, OwnerUserLogin: 'Maria Oliveira' }),
    ];
    expect(filterByOwners(arrivals).map((a) => a.TaskID)).toEqual([1, 2, 4]);
  });

  test('accepts a custom login list', () => {
    const arrivals = [arrival({ TaskID: 1, OwnerUserLogin: 'Amanda Reis' })];
    expect(filterByOwners(arrivals, ['Amanda Reis']).map((a) => a.TaskID)).toEqual([1]);
    expect(filterByOwners(arrivals, ['Deborah Klesl'])).toEqual([]);
  });

  test('OWNER_LOGINS is fixed to Deborah Klesl, Amanda Reis and Maria Oliveira', () => {
    expect(OWNER_LOGINS).toEqual(['Deborah Klesl', 'Amanda Reis', 'Maria Oliveira']);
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
