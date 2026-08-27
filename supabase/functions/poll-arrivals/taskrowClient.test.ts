import { describe, test, expect } from 'bun:test';
import { normalizeTaskrowDate, transformRawTask } from './taskrowClient';

describe('normalizeTaskrowDate', () => {
  test('appends -03:00 to an offset-less datetime string (the real Taskrow v2 format)', () => {
    expect(normalizeTaskrowDate('2026-08-20T11:33:59.673153')).toBe('2026-08-20T11:33:59.673153-03:00');
  });

  test('leaves a string that already has a Z suffix unchanged', () => {
    expect(normalizeTaskrowDate('2026-08-20T11:33:59.673Z')).toBe('2026-08-20T11:33:59.673Z');
  });

  test('leaves a string that already has an explicit offset unchanged', () => {
    expect(normalizeTaskrowDate('2026-08-20T11:33:59.673-03:00')).toBe('2026-08-20T11:33:59.673-03:00');
  });

  test('returns an empty string unchanged', () => {
    expect(normalizeTaskrowDate('')).toBe('');
  });
});

describe('transformRawTask', () => {
  const validRaw = {
    taskID: 2599055,
    taskTitle: 'TESTE DE ENVIO DE TAREFA',
    closed: false,
    creationDate: '2026-08-20T11:33:59.673153',
    owner: { userLogin: 'Deborah Klesl' },
    client: { clientDisplayName: 'Agência We' },
    requestType: { name: 'GERAL' },
    pipelineStep: { title: 'Em Criação' },
    dueDate: '2026-08-31T00:00:00',
  };

  test('maps a real Taskrow v2 task owned by a tracked person, normalizing its date', () => {
    expect(transformRawTask(validRaw)).toEqual({
      taskId: 2599055,
      taskTitle: 'TESTE DE ENVIO DE TAREFA',
      clientDisplayName: 'Agência We',
      requestTypeName: 'GERAL',
      ownerLogin: 'Deborah Klesl',
      closed: false,
      creationDate: '2026-08-20T11:33:59.673153-03:00',
      pipelineStepTitle: 'Em Criação',
      dueDate: '2026-08-31',
    });
  });

  test('returns null for a task owned by someone other than Deborah/Amanda', () => {
    expect(transformRawTask({ ...validRaw, owner: { userLogin: 'Outra Pessoa' } })).toBeNull();
  });

  test('returns null when creationDate is missing', () => {
    const { creationDate: _creationDate, ...rest } = validRaw;
    expect(transformRawTask(rest)).toBeNull();
  });

  test('returns null when creationDate is not a string', () => {
    expect(transformRawTask({ ...validRaw, creationDate: 12345 })).toBeNull();
  });

  test('defaults missing nested objects to empty strings, and dueDate to null when missing', () => {
    const result = transformRawTask({ taskID: 1, closed: true, creationDate: '2026-01-01T00:00:00', owner: { userLogin: 'Amanda Reis' } });
    expect(result?.clientDisplayName).toBe('');
    expect(result?.requestTypeName).toBe('');
    expect(result?.pipelineStepTitle).toBe('');
    expect(result?.dueDate).toBeNull();
  });

  test('rejects a malformed dueDate instead of passing it through', () => {
    expect(transformRawTask({ ...validRaw, dueDate: 'not-a-date' })?.dueDate).toBeNull();
    expect(transformRawTask({ ...validRaw, dueDate: 12345 })?.dueDate).toBeNull();
  });
});
