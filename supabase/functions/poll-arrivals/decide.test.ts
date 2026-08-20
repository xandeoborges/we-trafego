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
