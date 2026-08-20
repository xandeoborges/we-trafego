import { createClient } from 'npm:@supabase/supabase-js@2';
import { fetchOwnedTasks } from './taskrowClient.ts';
import { decidePollOperations, type ArrivalRow } from './decide.ts';

Deno.serve(async (_req) => {
  const taskrowUrl = Deno.env.get('TASKROW_URL') ?? 'https://we.taskrow.com';
  const taskrowApiKey = Deno.env.get('TASKROW_API_KEY') ?? '';

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  let ownedTasks;
  try {
    ownedTasks = await fetchOwnedTasks(taskrowUrl, taskrowApiKey);
  } catch (err) {
    console.error('Taskrow fetch failed:', err);
    return new Response(JSON.stringify({ error: 'taskrow fetch failed' }), { status: 502 });
  }

  const ownedIds = ownedTasks.map((t) => t.taskId);
  const idsFilter = ownedIds.length ? ownedIds.join(',') : '0';

  const { data: existingRowsRaw, error: selectError } = await supabase
    .from('task_arrivals')
    .select('id, task_id, owner_login, is_current')
    .or(`is_current.eq.true,task_id.in.(${idsFilter})`);

  if (selectError) {
    console.error('Supabase select failed:', selectError);
    return new Response(JSON.stringify({ error: 'select failed' }), { status: 500 });
  }

  const existingRows: ArrivalRow[] = (existingRowsRaw ?? []).map((r) => ({
    id: r.id,
    taskId: r.task_id,
    ownerLogin: r.owner_login,
    isCurrent: r.is_current,
  }));

  const now = new Date().toISOString();
  const operations = decidePollOperations(ownedTasks, existingRows, now);

  for (const op of operations) {
    if (op.type === 'insert') {
      await supabase.from('task_arrivals').insert({
        task_id: op.row.taskId,
        task_title: op.row.taskTitle,
        client_display_name: op.row.clientDisplayName,
        request_type_name: op.row.requestTypeName,
        owner_login: op.row.ownerLogin,
        closed: op.row.closed,
        arrived_at: op.row.arrivedAt,
        last_seen_at: op.row.lastSeenAt,
        is_current: true,
      });
    } else if (op.type === 'touch') {
      await supabase.from('task_arrivals')
        .update({ closed: op.closed, last_seen_at: op.lastSeenAt })
        .eq('id', op.rowId);
    } else if (op.type === 'close') {
      await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.rowId);
    } else if (op.type === 'close_and_insert') {
      await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.closeRowId);
      await supabase.from('task_arrivals').insert({
        task_id: op.row.taskId,
        task_title: op.row.taskTitle,
        client_display_name: op.row.clientDisplayName,
        request_type_name: op.row.requestTypeName,
        owner_login: op.row.ownerLogin,
        closed: op.row.closed,
        arrived_at: op.row.arrivedAt,
        last_seen_at: op.row.lastSeenAt,
        is_current: true,
      });
    }
  }

  return new Response(JSON.stringify({ ok: true, operations: operations.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
