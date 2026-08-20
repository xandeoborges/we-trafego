create table public.task_arrivals (
  id                   bigint generated always as identity primary key,
  task_id              bigint not null,
  task_title           text not null,
  client_display_name  text not null,
  request_type_name    text not null,
  owner_login          text not null,
  closed               boolean not null,
  arrived_at           timestamptz not null,
  last_seen_at         timestamptz not null,
  is_current           boolean not null default true
);

create index task_arrivals_current_idx on public.task_arrivals (task_id) where is_current;
create index task_arrivals_arrived_at_idx on public.task_arrivals (arrived_at);

alter table public.task_arrivals enable row level security;

create policy "Allow public read access"
  on public.task_arrivals
  for select
  to anon
  using (true);
