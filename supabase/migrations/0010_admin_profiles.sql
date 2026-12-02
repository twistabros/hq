-- Admin profiles: a name and phone beside the auth user, plus an RPC to remove an admin cleanly.
alter table admin_users add column if not exists name text not null default '';
alter table admin_users add column if not exists phone text not null default '';

-- Admins can read/update their own row (admin_all already covers admins; this keeps it explicit for self-edits).
drop policy if exists admin_self on admin_users;
create policy admin_self on admin_users for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Remove an admin: drops them from the allowlist and from admin_users. Can't remove yourself.
create or replace function remove_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not an admin'; end if;
  if lower(p_email) = lower((select email from admin_users where user_id = auth.uid())) then raise exception 'you cannot remove yourself'; end if;
  update settings set value = (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements_text(value) e where lower(e) <> lower(p_email)) where key = 'admin_emails';
  delete from admin_users where lower(email) = lower(p_email);
end $$;

create or replace function add_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not an admin'; end if;
  update settings set value = value || to_jsonb(lower(trim(p_email))) where key = 'admin_emails'
    and not exists (select 1 from jsonb_array_elements_text(value) e where lower(e) = lower(trim(p_email)));
  insert into admin_users (user_id, email) select u.id, u.email from auth.users u where lower(u.email) = lower(trim(p_email)) on conflict do nothing;
end $$;

grant execute on function remove_admin(text), add_admin(text) to authenticated;
