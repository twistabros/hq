-- Twista Bros HQ · schema v1
-- Ids are short text slugs (seeded) or gen_random_uuid()::text (new rows) so the
-- front end can keep using plain string ids everywhere.

create extension if not exists pgcrypto;

-- ---------- admins ----------
create table if not exists admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text,
  created_at timestamptz not null default now()
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admin_users where user_id = auth.uid());
$$;

-- ---------- people & fleet ----------
create table if not exists staff (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  phone text not null default '',
  suburb text not null default '',
  km_to_warehouse int not null default 0,
  min_to_warehouse int not null default 0,
  roles text[] not null default '{}',
  since text not null default '',
  licence text not null default '',
  usual_days text not null default '',
  notes text not null default '',
  active boolean not null default true,
  trial boolean not null default false,
  reliability int,
  link_token text not null unique default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists trailers (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  other_brand boolean not null default false,
  gas_checked date,
  oil_checked date,
  oil_events_since int not null default 0,
  tyres_checked date,
  rego_due date,
  gas_compliance date,
  status text not null default 'ready' check (status in ('ready', 'gas-due', 'service')),
  note text,
  sort int not null default 0
);

create table if not exists cars (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  tows text not null default 'large' check (tows in ('large', 'small', 'none')),
  rego_due date,
  service_km int not null default 0,
  odometer int not null default 0,
  tyres text not null default 'ok' check (tyres in ('ok', 'worn')),
  fuel_card text not null default '',
  sort int not null default 0
);

create table if not exists equipment (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  kind text not null check (kind in ('generator', 'lights')),
  detail text not null default '',
  where_now text not null default 'Warehouse',
  returned boolean not null default true,
  fuel text,
  service text not null default 'ok' check (service in ('ok', 'due')),
  note text
);

-- ---------- events (from Google Calendar, or entered by hand) ----------
create table if not exists events (
  id text primary key default gen_random_uuid()::text,
  gcal_id text unique,
  source text not null default 'manual' check (source in ('manual', 'gcal', 'demo')),
  title text not null,
  date date not null,
  start_time time not null,
  end_time time not null,
  venue text not null default '',
  address text not null default '',
  suburb text not null default '',
  km int not null default 0,
  mins int not null default 0,
  type text not null default 'Market',
  crowd int,
  arrival time,
  closing time,
  needed_crew int not null default 3,
  -- run sheet
  leave_time time,
  trailer_id text references trailers (id) on delete set null,
  trailer_custom text,
  car_id text references cars (id) on delete set null,
  car_custom text,
  potato int,
  lights text,
  generator text,
  priority_notes text not null default '',
  management_notes text not null default '',
  map_url text,
  roster_sent_at timestamptz,
  multi_day_of text references events (id) on delete set null,
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists events_date_idx on events (date);

create table if not exists event_crew (
  event_id text not null references events (id) on delete cascade,
  staff_id text not null references staff (id) on delete cascade,
  status text not null default 'unsent' check (status in ('unsent', 'sent', 'confirmed', 'declined')),
  position int not null default 0,
  checklist text[] not null default '{}',
  photo_urls text[] not null default '{}',
  report_start time,
  report_end time,
  report_sales numeric(10, 2),
  report_notes text,
  report_submitted_at timestamptz,
  left_at timestamptz,
  token text not null unique default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now(),
  primary key (event_id, staff_id)
);
create index if not exists event_crew_staff_idx on event_crew (staff_id);

-- ---------- availability ----------
create table if not exists availability_requests (
  week_start date primary key,
  requested_at timestamptz not null default now()
);

create table if not exists availability (
  week_start date not null,
  staff_id text not null references staff (id) on delete cascade,
  days jsonb not null default '{}'::jsonb,
  replied_at timestamptz not null default now(),
  primary key (week_start, staff_id)
);

-- ---------- messages & logs ----------
create table if not exists messages (
  id text primary key default gen_random_uuid()::text,
  at timestamptz not null default now(),
  to_staff text references staff (id) on delete set null,
  to_all boolean not null default false,
  kind text not null check (kind in ('roster', 'availability', 'reminder', 'nudge', 'report', 'other')),
  body text not null,
  event_id text references events (id) on delete set null,
  channel text not null default 'sms',
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'simulated'))
);
create index if not exists messages_event_idx on messages (event_id);

create table if not exists maintenance_log (
  id text primary key default gen_random_uuid()::text,
  at date not null default current_date,
  what text not null,
  target text not null,
  by text not null default '',
  cost numeric(10, 2),
  note text
);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);

-- ---------- updated_at ----------
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists staff_touch on staff;
create trigger staff_touch before update on staff for each row execute function touch_updated_at();
drop trigger if exists events_touch on events;
create trigger events_touch before update on events for each row execute function touch_updated_at();

-- ---------- row level security: admins only, staff go through RPCs ----------
do $$
declare t text;
begin
  foreach t in array array['admin_users','staff','trailers','cars','equipment','events','event_crew','availability_requests','availability','messages','maintenance_log','settings']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- ---------- realtime ----------
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;
alter publication supabase_realtime add table events, event_crew, staff, trailers, cars, equipment, availability, availability_requests, messages, maintenance_log;
