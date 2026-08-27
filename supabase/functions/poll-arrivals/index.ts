import { createClient } from 'npm:@supabase/supabase-js@2';
import { fetchOwnedTasks } from './taskrowClient.ts';
import { decidePollOperations, buildInsertPayload, buildTouchPayload, type ArrivalRow } from './decide.ts';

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
    .select('id, task_id, owner_login, is_current, allocated')
    .or(`is_current.eq.true,task_id.in.(${idsFilter})`)
    .limit(5000);

  if (selectError) {
    console.error('Supabase select failed:', selectError);
    return new Response(JSON.stringify({ error: 'select failed' }), { status: 500 });
  }

  if ((existingRowsRaw ?? []).length >= 5000) {
    console.warn('task_arrivals select hit the 5000-row limit — some rows may be missing from this poll cycle.');
  }

  const existingRows: ArrivalRow[] = (existingRowsRaw ?? []).map((r) => ({
    id: r.id,
    taskId: r.task_id,
    ownerLogin: r.owner_login,
    isCurrent: r.is_current,
    allocated: r.allocated,
  }));

  if (ownedTasks.length === 0 && existingRows.some((r) => r.isCurrent)) {
    console.error('Taskrow returned zero owned tasks while current arrival rows exist — skipping this cycle to avoid mass-closing real data.');
    return new Response(JSON.stringify({ ok: false, skipped: true, reason: 'suspicious empty owned-tasks response' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const now = new Date().toISOString();
  const operations = decidePollOperations(ownedTasks, existingRows, now);

  let failedOps = 0;
  for (const op of operations) {
    if (op.type === 'insert') {
      const { error } = await supabase.from('task_arrivals').insert(buildInsertPayload(op.row));
      if (error) { console.error('insert failed for task', op.row.taskId, error); failedOps++; }
    } else if (op.type === 'touch') {
      const { error } = await supabase.from('task_arrivals')
        .update(buildTouchPayload(op))
        .eq('id', op.rowId);
      if (error) { console.error('touch failed for row', op.rowId, error); failedOps++; }
    } else if (op.type === 'close') {
      const { error } = await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.rowId);
      if (error) { console.error('close failed for row', op.rowId, error); failedOps++; }
    } else if (op.type === 'close_and_insert') {
      const { error: closeError } = await supabase.from('task_arrivals')
        .update({ is_current: false, last_seen_at: op.lastSeenAt })
        .eq('id', op.closeRowId);
      if (closeError) { console.error('close (in close_and_insert) failed for row', op.closeRowId, closeError); failedOps++; }
      const { error: insertError } = await supabase.from('task_arrivals').insert(buildInsertPayload(op.row));
      if (insertError) { console.error('insert (in close_and_insert) failed for task', op.row.taskId, insertError); failedOps++; }
    }
  }

  return new Response(JSON.stringify({ ok: true, operations: operations.length, failed: failedOps }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
