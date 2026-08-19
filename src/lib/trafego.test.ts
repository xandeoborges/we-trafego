import { describe, test, expect } from 'bun:test';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival, OWNER_LOGINS } from './trafego';
import type { TaskrowTask } from './taskrow';

function task(overrides: Partial<TaskrowTask>): TaskrowTask {
  return {
    TaskID: 1,
    TaskTitle: 'Tarefa de teste',
    ClientDisplayName: 'Cliente Teste',
    RequestTypeName: 'Campanha',
    OwnerUserLogin: 'Deborah Klesl',
    CreationDate: new Date(2026, 7, 19, 9, 0, 0),
    Closed: false,
    ...overrides,
  };
}

describe('filterByOwners', () => {
  test('keeps only tasks owned by Deborah Klesl or Amanda Reis by default', () => {
    const tasks = [
      task({ TaskID: 1, OwnerUserLogin: 'Deborah Klesl' }),
      task({ TaskID: 2, OwnerUserLogin: 'Amanda Reis' }),
      task({ TaskID: 3, OwnerUserLogin: 'Outra Pessoa' }),
    ];
    expect(filterByOwners(tasks).map((t) => t.TaskID)).toEqual([1, 2]);
  });

  test('accepts a custom login list', () => {
    const tasks = [task({ TaskID: 1, OwnerUserLogin: 'Amanda Reis' })];
    expect(filterByOwners(tasks, ['Amanda Reis']).map((t) => t.TaskID)).toEqual([1]);
    expect(filterByOwners(tasks, ['Deborah Klesl'])).toEqual([]);
  });

  test('OWNER_LOGINS is fixed to Deborah Klesl and Amanda Reis', () => {
    expect(OWNER_LOGINS).toEqual(['Deborah Klesl', 'Amanda Reis']);
  });
});

describe('filterByDay', () => {
  test('keeps only tasks created on the given local day', () => {
    const day = new Date(2026, 7, 19);
    const tasks = [
      task({ TaskID: 1, CreationDate: new Date(2026, 7, 19, 0, 0, 0) }),
      task({ TaskID: 2, CreationDate: new Date(2026, 7, 19, 23, 59, 59) }),
      task({ TaskID: 3, CreationDate: new Date(2026, 7, 18, 23, 59, 59) }),
      task({ TaskID: 4, CreationDate: new Date(2026, 7, 20, 0, 0, 0) }),
    ];
    expect(filterByDay(tasks, day).map((t) => t.TaskID)).toEqual([1, 2]);
  });

  test('drops tasks with no creation date', () => {
    const tasks = [task({ TaskID: 1, CreationDate: null })];
    expect(filterByDay(tasks, new Date(2026, 7, 19))).toEqual([]);
  });
});

describe('getArrivalBlock', () => {
  test('11:59:59 falls in "manha"', () => {
    expect(getArrivalBlock(task({ CreationDate: new Date(2026, 7, 19, 11, 59, 59) }))).toBe('manha');
  });

  test('12:00:00 falls in "tarde"', () => {
    expect(getArrivalBlock(task({ CreationDate: new Date(2026, 7, 19, 12, 0, 0) }))).toBe('tarde');
  });

  test('00:00:00 falls in "manha"', () => {
    expect(getArrivalBlock(task({ CreationDate: new Date(2026, 7, 19, 0, 0, 0) }))).toBe('manha');
  });

  test('returns null when there is no creation date', () => {
    expect(getArrivalBlock(task({ CreationDate: null }))).toBeNull();
  });
});

describe('sortByArrival', () => {
  test('sorts tasks ascending by CreationDate', () => {
    const tasks = [
      task({ TaskID: 1, CreationDate: new Date(2026, 7, 19, 14, 0, 0) }),
      task({ TaskID: 2, CreationDate: new Date(2026, 7, 19, 9, 0, 0) }),
      task({ TaskID: 3, CreationDate: new Date(2026, 7, 19, 11, 30, 0) }),
    ];
    expect(sortByArrival(tasks).map((t) => t.TaskID)).toEqual([2, 3, 1]);
  });

  test('does not mutate the input array', () => {
    const tasks = [
      task({ TaskID: 1, CreationDate: new Date(2026, 7, 19, 14, 0, 0) }),
      task({ TaskID: 2, CreationDate: new Date(2026, 7, 19, 9, 0, 0) }),
    ];
    sortByArrival(tasks);
    expect(tasks.map((t) => t.TaskID)).toEqual([1, 2]);
  });
});
