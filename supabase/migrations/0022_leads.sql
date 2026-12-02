-- Sales, stage 1: leads. Companies and the people at them.
-- Built so an agent can import in bulk without making duplicates:
--   people match on email (stored lower-case, unique),
--   companies match on website domain (unique), or on name when there is no domain.
-- Stage is one plain field (new, contacted, replied, won, lost). There is no pipeline board.

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  name_key text generated always as (lower(btrim(name))) stored,
  domain text unique,                -- e.g. brunswickps.vic.edu.au; filled from website when left blank
  website text,
  type text,                         -- free text: School, Council, Corporate, Event planner…
  suburb text,
  phone text,
  notes text,
  stage text not null default 'new' check (stage in ('new', 'contacted', 'replied', 'won', 'lost')),
  source text not null default 'manual' check (source in ('manual', 'agent', 'csv')),
  source_detail text,                -- e.g. 'agent:Grok' or the list it came from
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists companies_name_key on companies (name_key);

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies (id) on delete set null,
  first_name text not null default '',
  last_name text not null default '',
  name_key text generated always as (lower(btrim(first_name || ' ' || last_name))) stored,
  email text unique,                 -- stored lower-case; one person per address
  phone text,
  role text,                         -- job title
  notes text,
  stage text not null default 'new' check (stage in ('new', 'contacted', 'replied', 'won', 'lost')),
  do_not_email boolean not null default false,  -- unsubscribed or asked not to be contacted
  source text not null default 'manual' check (source in ('manual', 'agent', 'csv')),
  source_detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(btrim(first_name || last_name)) > 0 or email is not null)
);
create index if not exists people_company on people (company_id);
create index if not exists people_name_key on people (name_key);

-- Tidy values on the way in, so matching works however the data arrives.
create or replace function leads_normalise() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_table_name = 'people' then
    new.email := nullif(lower(btrim(new.email)), '');
    new.first_name := btrim(coalesce(new.first_name, ''));
    new.last_name := btrim(coalesce(new.last_name, ''));
  else
    new.name := btrim(new.name);
    new.website := nullif(btrim(new.website), '');
    -- 'https://www.Example.com.au/about' → 'example.com.au'
    new.domain := coalesce(nullif(btrim(new.domain), ''), new.website);
    new.domain := nullif(split_part(regexp_replace(lower(btrim(coalesce(new.domain, ''))), '^([a-z]+://)?(www\.)?', ''), '/', 1), '');
  end if;
  return new;
end $$;

drop trigger if exists companies_normalise on companies;
create trigger companies_normalise before insert or update on companies for each row execute function leads_normalise();
drop trigger if exists people_normalise on people;
create trigger people_normalise before insert or update on people for each row execute function leads_normalise();

do $$
declare t text;
begin
  foreach t in array array['companies', 'people']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- live updates in the app
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'companies') then
    alter publication supabase_realtime add table companies;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'people') then
    alter publication supabase_realtime add table people;
  end if;
end $$;
