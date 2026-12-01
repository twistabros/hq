-- Admins: anyone who signs in with an email on the allowlist becomes an admin automatically.
insert into settings (key, value) values ('admin_emails', '["hello@twistabros.com.au"]'::jsonb)
  on conflict (key) do update set value = excluded.value;

create or replace function handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from settings s, jsonb_array_elements_text(s.value) e
    where s.key = 'admin_emails' and lower(e) = lower(new.email)
  ) then
    insert into admin_users (user_id, email) values (new.id, new.email) on conflict do nothing;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_auth_user();

-- Also promote any allowlisted user that already exists.
insert into admin_users (user_id, email)
select u.id, u.email from auth.users u
where exists (select 1 from settings s, jsonb_array_elements_text(s.value) e where s.key = 'admin_emails' and lower(e) = lower(u.email))
on conflict do nothing;
