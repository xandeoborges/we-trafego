import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string
);

export interface Arrival {
  ArrivalID: number;
  TaskID: number;
  TaskTitle: string;
  ClientDisplayName: string;
  OwnerUserLogin: string;
  ArrivedAt: Date | null;
  Allocated: boolean;
  DueDate: Date | null;
}

export async function fetchArrivals(): Promise<Arrival[]> {
  const { data, error } = await supabase
    .from('task_arrivals')
    .select('id, task_id, task_title, client_display_name, owner_login, arrived_at, allocated, due_date')
    .order('arrived_at', { ascending: false })
    .limit(5000);

  if (error) throw new Error(`Supabase error: ${error.message}`);

  return (data ?? []).map((row) => ({
    ArrivalID: row.id,
    TaskID: row.task_id,
    TaskTitle: row.task_title,
    ClientDisplayName: row.client_display_name,
    OwnerUserLogin: row.owner_login,
    ArrivedAt: row.arrived_at ? new Date(row.arrived_at) : null,
    Allocated: row.allocated,
    // due_date is a Postgres `date` (e.g. "2026-08-31"), no time/timezone component.
    // Appending 'T00:00:00' (no offset) makes JS parse it as local midnight, matching
    // how the rest of this app already treats naive date-time strings — a bare
    // date-only string like "2026-08-31" would instead parse as UTC midnight, which
    // can render as the *previous* day in Brazil (UTC-3).
    DueDate: row.due_date ? new Date(`${row.due_date}T00:00:00`) : null,
  }));
}
