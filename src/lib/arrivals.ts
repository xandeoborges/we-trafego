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
  RequestTypeName: string;
  OwnerUserLogin: string;
  ArrivedAt: Date | null;
  Closed: boolean;
}

export async function fetchArrivals(): Promise<Arrival[]> {
  const { data, error } = await supabase
    .from('task_arrivals')
    .select('id, task_id, task_title, client_display_name, request_type_name, owner_login, closed, arrived_at')
    .order('arrived_at', { ascending: false })
    .limit(5000);

  if (error) throw new Error(`Supabase error: ${error.message}`);

  return (data ?? []).map((row) => ({
    ArrivalID: row.id,
    TaskID: row.task_id,
    TaskTitle: row.task_title,
    ClientDisplayName: row.client_display_name,
    RequestTypeName: row.request_type_name,
    OwnerUserLogin: row.owner_login,
    ArrivedAt: row.arrived_at ? new Date(row.arrived_at) : null,
    Closed: row.closed,
  }));
}
