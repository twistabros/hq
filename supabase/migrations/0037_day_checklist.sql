-- Management to-do list per day, shown above event 1 on the day view. Staff never see it.
create table if not exists day_checklist (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  text text not null,
  done boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists day_checklist_date on day_checklist (date);
alter table day_checklist enable row level security;
drop policy if exists admin_all on day_checklist;
create policy admin_all on day_checklist for all to authenticated using (is_admin()) with check (is_admin());
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'day_checklist') then
    alter publication supabase_realtime add table day_checklist;
  end if;
end $$;
select 'ok';
