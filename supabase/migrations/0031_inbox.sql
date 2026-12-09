-- Inbox: a live copy of the business mailbox (Gmail, via the sync-gmail edge function) so HQ works as a CRM.
-- Threads are matched to people / companies in Leads, enquiries are parsed out of the email, and a thread can be
-- turned into (or linked to) an event. Replies the bots send from the same mailbox come in as direction 'out'.

create table if not exists mail_threads (
  id text primary key,                               -- Gmail thread id
  subject text not null default '',
  snippet text not null default '',
  first_at timestamptz,
  last_at timestamptz not null default now(),
  last_from text,                                    -- email of whoever wrote last
  last_from_name text,
  last_direction text check (last_direction in ('in', 'out')),
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  contact_email text,                                -- the outside party
  contact_name text,
  person_id uuid references people (id) on delete set null,
  company_id uuid references companies (id) on delete set null,
  stage text not null default 'new' check (stage in ('new', 'replied', 'quoted', 'booked', 'done', 'ignore')),
  stage_set_by text,                                 -- 'auto' | 'admin' | 'agent:<name>' – manual stages survive the sync
  event_id text references events (id) on delete set null,
  enquiry jsonb not null default '{}'::jsonb,        -- {name, phone, email, date, suburb, crowd, org, details, manual}
  notes text not null default '',
  message_count int not null default 0,
  unread boolean not null default true,
  labels text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mail_threads_last_at on mail_threads (last_at desc);
create index if not exists mail_threads_person on mail_threads (person_id);
create index if not exists mail_threads_company on mail_threads (company_id);
create index if not exists mail_threads_event on mail_threads (event_id);

create table if not exists mail_messages (
  id text primary key,                               -- Gmail message id
  thread_id text not null references mail_threads (id) on delete cascade,
  at timestamptz not null,
  direction text not null check (direction in ('in', 'out')),
  from_email text,
  from_name text,
  to_emails text[] not null default '{}',
  cc_emails text[] not null default '{}',
  subject text not null default '',
  snippet text not null default '',
  body text not null default '',                     -- plain text, quoted history trimmed
  has_attachments boolean not null default false,
  labels text[] not null default '{}'
);
create index if not exists mail_messages_thread on mail_messages (thread_id, at);

-- people can now come from the inbox
alter table people drop constraint if exists people_source_check;
alter table people add constraint people_source_check check (source in ('manual', 'agent', 'csv', 'email'));
alter table companies drop constraint if exists companies_source_check;
alter table companies add constraint companies_source_check check (source in ('manual', 'agent', 'csv', 'email'));

create or replace function mail_threads_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists mail_threads_touch on mail_threads;
create trigger mail_threads_touch before update on mail_threads for each row execute function mail_threads_touch();

do $$
declare t text;
begin
  foreach t in array array['mail_threads', 'mail_messages']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'mail_threads') then
    alter publication supabase_realtime add table mail_threads;
  end if;
end $$;

-- Connect / disconnect the mailbox. The Google refresh token goes in app_secrets (never readable from the app);
-- what the app can see lives in settings.inbox: {email, connected_at, history_id, last_sync_at, last_error, threads}.
create or replace function inbox_connect(p_refresh_token text, p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur jsonb;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if coalesce(trim(p_refresh_token), '') = '' then raise exception 'Google did not return a refresh token – try again and tick every permission'; end if;
  insert into app_secrets (key, value) values ('gmail_refresh_token', trim(p_refresh_token))
    on conflict (key) do update set value = excluded.value, updated_at = now();
  select value into cur from settings where key = 'inbox';
  cur := coalesce(cur, '{}'::jsonb) - 'history_id' - 'last_error'
         || jsonb_build_object('email', lower(trim(p_email)), 'connected_at', now());
  insert into settings (key, value) values ('inbox', cur) on conflict (key) do update set value = excluded.value;
  return cur;
end $$;
revoke all on function inbox_connect(text, text) from public, anon;
grant execute on function inbox_connect(text, text) to authenticated;

create or replace function inbox_disconnect()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  delete from app_secrets where key = 'gmail_refresh_token';
  update settings set value = (value - 'history_id' - 'connected_at' - 'last_error') || jsonb_build_object('disconnected_at', now()) where key = 'inbox';
end $$;
revoke all on function inbox_disconnect() from public, anon;
grant execute on function inbox_disconnect() to authenticated;
