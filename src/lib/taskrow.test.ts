import { describe, test, expect } from 'bun:test';
import { buildTaskrowPath, parseTaskrowDate, transformTask } from './taskrow';

describe('buildTaskrowPath', () => {
  test('builds a bare path with no query string when params is empty', () => {
    expect(buildTaskrowPath('v2/tasks/taskPanel/listTasks', {})).toBe('/api/v2/tasks/taskPanel/listTasks');
  });

  test('appends a query string built from params', () => {
    expect(
      buildTaskrowPath('v2/tasks/taskPanel/listTasks', { sorting: 'Deliverable', nextToken: 'WzEwMF0' })
    ).toBe('/api/v2/tasks/taskPanel/listTasks?sorting=Deliverable&nextToken=WzEwMF0');
  });
});

describe('parseTaskrowDate', () => {
  test('parses a plain ISO datetime string (the actual v2 API format)', () => {
    const d = parseTaskrowDate('2025-08-04T12:10:09.5108814');
    expect(d).not.toBeNull();
    expect(d?.getFullYear()).toBe(2025);
    expect(d?.getMonth()).toBe(7);
    expect(d?.getDate()).toBe(4);
    expect(d?.getHours()).toBe(12);
    expect(d?.getMinutes()).toBe(10);
  });

  test('parses the legacy /Date("...")/ wrapper format', () => {
    const d = parseTaskrowDate('/Date("2025-08-04T12:10:09.510")/');
    expect(d).not.toBeNull();
    expect(d?.getFullYear()).toBe(2025);
  });

  test('returns null for null, undefined, empty string, or non-string values', () => {
    expect(parseTaskrowDate(null)).toBeNull();
    expect(parseTaskrowDate(undefined)).toBeNull();
    expect(parseTaskrowDate('')).toBeNull();
    expect(parseTaskrowDate(12345)).toBeNull();
    expect(parseTaskrowDate({})).toBeNull();
  });

  test('returns null for an unparseable string', () => {
    expect(parseTaskrowDate('not a date')).toBeNull();
  });
});

describe('transformTask', () => {
  // Real (trimmed) response shape captured from GET v2/tasks/taskPanel/listTasks
  const rawTask = {
    taskID: 2191859,
    taskTitle: 'CANNES 2026',
    closed: false,
    creationDate: '2025-08-04T12:10:09.5108814',
    owner: { userLogin: 'Deborah Klesl' },
    client: { clientDisplayName: 'Agência We' },
    requestType: { name: 'Campanha' },
  };

  test('maps a real Taskrow v2 task response into TaskrowTask', () => {
    const task = transformTask(rawTask);
    expect(task).toEqual({
      TaskID: 2191859,
      TaskTitle: 'CANNES 2026',
      ClientDisplayName: 'Agência We',
      RequestTypeName: 'Campanha',
      OwnerUserLogin: 'Deborah Klesl',
      CreationDate: parseTaskrowDate('2025-08-04T12:10:09.5108814'),
      Closed: false,
    });
  });

  test('defaults missing nested objects to empty strings instead of throwing', () => {
    const task = transformTask({ taskID: 1, closed: true });
    expect(task.TaskTitle).toBe('');
    expect(task.ClientDisplayName).toBe('');
    expect(task.RequestTypeName).toBe('');
    expect(task.OwnerUserLogin).toBe('');
    expect(task.CreationDate).toBeNull();
    expect(task.Closed).toBe(true);
  });
});
