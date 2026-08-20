drop index if exists task_arrivals_current_idx;
create unique index task_arrivals_current_idx on public.task_arrivals (task_id) where is_current;
