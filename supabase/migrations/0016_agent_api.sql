-- Agent API: API keys for bots (GrokBot etc.) that call the agent-api edge function.
-- Keys are shown once on creation; only a sha256 hash is stored.
-- Scopes: read (query anything), write (assign / edit / create), message (text staff).

create table if not exists agent_keys (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  prefix text not null,              -- first chars of the key, so admins can tell keys apart
  key_hash text not null unique,     -- hex sha256 of the full key
  scopes text[] not null default '{read}' check (scopes <@ array['read', 'write', 'message']),
  active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create table if not exists agent_audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  key_id text references agent_keys (id) on delete set null,
  key_name text,
  tool text not null,
  args jsonb not null default '{}'::jsonb,
  ok boolean not null,
  error text
);
create index if not exists agent_audit_at_idx on agent_audit (at desc);

alter table messages add column if not exists sent_by text;  -- e.g. 'agent:GrokBot'; null = app / automations

do $$
declare t text;
begin
  foreach t in array array['agent_keys', 'agent_audit']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- Admin-only: mint a key. Returns the plaintext key, which is never stored.
create or replace function create_agent_key(p_name text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare k text; row agent_keys;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name required'; end if;
  k := 'hq_' || encode(gen_random_bytes(24), 'hex');
  insert into agent_keys (name, prefix, key_hash, scopes, created_by)
  values (trim(p_name), left(k, 10), encode(digest(k, 'sha256'), 'hex'), p_scopes,
          (select email from admin_users where user_id = auth.uid()))
  returning * into row;
  return jsonb_build_object('id', row.id, 'name', row.name, 'scopes', row.scopes, 'key', k);
end $$;

revoke execute on function create_agent_key(text, text[]) from public, anon;
grant execute on function create_agent_key(text, text[]) to authenticated;
