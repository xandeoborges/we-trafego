alter table public.task_arrivals
  add column allocated boolean not null default false,
  add column due_date date;
