import { describe, test, expect } from 'bun:test';
import {
  decidePollOperations,
  buildInsertPayload,
  buildTouchPayload,
  type OwnedTask,
  type ArrivalRow,
  type NewArrivalRow,
  type PollOperation,
} from './decide';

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
    pipelineStepTitle: 'Não iniciada',
    dueDate: '2026-08-31',
    ...overrides,
  };
}

function row(overrides: Partial<ArrivalRow>): ArrivalRow {
  return {
    id: 1,
    taskId: 21271,
    ownerLogin: 'Deborah Klesl',
    isCurrent: true,
    allocated: false,
    ...overrides,
  };
}

describe('decidePollOperations', () => {
  test('inserts a new row with arrivedAt = creationDate and allocated = false for a task never tracked before, not yet in Em Criação', () => {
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
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('inserts a new row with allocated = true when the task is already in "Em Criação" on first sighting', () => {
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Em Criação' })], [], NOW);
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
          allocated: true,
          dueDate: '2026-08-31',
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
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('a new arrival after returning does not inherit the previous arrival\'s allocated = true — it starts fresh', () => {
    const historicalRow = row({ id: 5, isCurrent: false, allocated: true });
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Não iniciada' })], [historicalRow], NOW);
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
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
    ]);
  });

  test('touches the current row (no new arrival) when the owner is unchanged, keeping allocated false while not yet in Em Criação', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: false });
    const ops = decidePollOperations([task({ closed: true, pipelineStepTitle: 'Não iniciada' })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: true, lastSeenAt: NOW, allocated: false, dueDate: '2026-08-31' },
    ]);
  });

  test('touch sets allocated = true the moment the task reaches "Em Criação"', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: false });
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Em Criação' })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: false, lastSeenAt: NOW, allocated: true, dueDate: '2026-08-31' },
    ]);
  });

  test('touch keeps allocated = true even after the task moves past "Em Criação" to another step', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: true });
    const ops = decidePollOperations([task({ pipelineStepTitle: 'Finalizada', closed: true })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: true, lastSeenAt: NOW, allocated: true, dueDate: '2026-08-31' },
    ]);
  });

  test('touch always refreshes dueDate to the current value, unlike allocated', () => {
    const currentRow = row({ id: 7, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: false });
    const ops = decidePollOperations([task({ dueDate: '2026-09-15' })], [currentRow], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 7, closed: false, lastSeenAt: NOW, allocated: false, dueDate: '2026-09-15' },
    ]);
  });

  test('closes the old row and inserts a new one when the owner swaps between the two tracked people, and the new row does not inherit the old owner\'s allocated status', () => {
    const currentRow = row({ id: 9, isCurrent: true, ownerLogin: 'Amanda Reis', allocated: true });
    const ops = decidePollOperations([task({ ownerLogin: 'Deborah Klesl', pipelineStepTitle: 'Não iniciada' })], [currentRow], NOW);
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
          allocated: false,
          dueDate: '2026-08-31',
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

  test('handles a mixed batch: one unchanged (now reaching Em Criação), one new, one leaving', () => {
    const unchanged = row({ id: 1, taskId: 100, isCurrent: true, ownerLogin: 'Deborah Klesl', allocated: true });
    const leaving = row({ id: 2, taskId: 200, isCurrent: true, ownerLogin: 'Amanda Reis' });
    const owned = [
      task({ taskId: 100, ownerLogin: 'Deborah Klesl', closed: false, pipelineStepTitle: 'Em Criação' }),
      task({ taskId: 300, ownerLogin: 'Amanda Reis', creationDate: '2026-08-20T09:00:00.000Z', pipelineStepTitle: 'Não iniciada' }),
    ];
    const ops = decidePollOperations(owned, [unchanged, leaving], NOW);
    expect(ops).toEqual([
      { type: 'touch', rowId: 1, closed: false, lastSeenAt: NOW, allocated: true, dueDate: '2026-08-31' },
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
          allocated: false,
          dueDate: '2026-08-31',
        },
      },
      { type: 'close', rowId: 2, lastSeenAt: NOW },
    ]);
  });
});

describe('buildInsertPayload', () => {
  test('maps a NewArrivalRow into the exact snake_case insert payload', () => {
    const row: NewArrivalRow = {
      taskId: 1,
      taskTitle: 'Título',
      clientDisplayName: 'Cliente',
      requestTypeName: 'GERAL',
      ownerLogin: 'Deborah Klesl',
      closed: false,
      arrivedAt: '2026-08-27T12:00:00-03:00',
      lastSeenAt: '2026-08-27T12:05:00.000Z',
      allocated: true,
      dueDate: '2026-08-31',
    };
    expect(buildInsertPayload(row)).toEqual({
      task_id: 1,
      task_title: 'Título',
      client_display_name: 'Cliente',
      request_type_name: 'GERAL',
      owner_login: 'Deborah Klesl',
      closed: false,
      arrived_at: '2026-08-27T12:00:00-03:00',
      last_seen_at: '2026-08-27T12:05:00.000Z',
      is_current: true,
      allocated: true,
      due_date: '2026-08-31',
    });
  });
});

describe('buildTouchPayload', () => {
  test('maps a touch operation into the exact snake_case update payload', () => {
    const op: Extract<PollOperation, { type: 'touch' }> = {
      type: 'touch',
      rowId: 7,
      closed: true,
      lastSeenAt: '2026-08-27T12:05:00.000Z',
      allocated: true,
      dueDate: '2026-08-31',
    };
    expect(buildTouchPayload(op)).toEqual({
      closed: true,
      last_seen_at: '2026-08-27T12:05:00.000Z',
      allocated: true,
      due_date: '2026-08-31',
    });
  });
});
