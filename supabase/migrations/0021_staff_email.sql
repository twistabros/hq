-- Staff email + "Email their link".
alter table staff add column if not exists email text not null default '';
alter table staff add column if not exists link_emailed_at timestamptz;

-- Secrets the app needs server-side (the email service key). No policies: only the service role
-- (edge functions) can read it. Admins write through email_settings_set, and never read it back.
create table if not exists app_secrets (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;

-- settings.email holds the non-secret part: from, reply_to, and the key's last 4 so the page can show it's set.
create or replace function email_settings_set(p_api_key text, p_from text, p_reply_to text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur jsonb; k text := nullif(nullif(trim(coalesce(p_api_key, '')), ''), '-');
begin
  if not is_admin() then raise exception 'admins only'; end if;
  select value into cur from settings where key = 'email';
  cur := coalesce(cur, '{}'::jsonb);
  if k is not null then
    insert into app_secrets (key, value) values ('resend_api_key', k)
      on conflict (key) do update set value = excluded.value, updated_at = now();
    cur := cur || jsonb_build_object('key_last4', right(k, 4));
  end if;
  if trim(coalesce(p_api_key, '')) = '-' then  -- remove the key
    delete from app_secrets where key = 'resend_api_key';
    cur := cur - 'key_last4';
  end if;
  cur := cur || jsonb_build_object('from', trim(coalesce(p_from, '')), 'reply_to', trim(coalesce(p_reply_to, '')));
  insert into settings (key, value) values ('email', cur) on conflict (key) do update set value = excluded.value;
  return cur;
end $$;
revoke all on function email_settings_set(text, text, text) from public, anon;
grant execute on function email_settings_set(text, text, text) to authenticated;
