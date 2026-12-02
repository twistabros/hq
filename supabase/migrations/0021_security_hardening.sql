-- Security hardening (review of 2 Dec 2026).
--
-- 1. Internal functions were callable by anyone holding the public key (Supabase grants EXECUTE to
--    anon/authenticated by default). Lock them down, and stop new functions getting that default.
-- 2. Admin rights now need a confirmed email, not just a row in admin_users.
-- 3. Photo URLs saved through staff links must point at our own bucket, in that person's folder.
-- 4. Shift links stop working when the staff member is made inactive.
-- 5. Storage: anyone could overwrite or list every photo. Now anon can only add new files in the
--    expected folders; reading lists, replacing and deleting are admin-only. Public URLs still work.
-- 6. Size caps on what staff links can write.

-- ---------- 1. function privileges ----------
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

revoke execute on function run_automations() from public, anon, authenticated;
revoke execute on function handle_new_auth_user() from public, anon, authenticated;
revoke execute on function warehouse_distance(double precision, double precision) from public, anon, authenticated;
revoke execute on function crew_by_token(text), staff_by_token(text) from public, anon, authenticated;
revoke execute on function add_admin(text), remove_admin(text) from public, anon;
grant execute on function add_admin(text), remove_admin(text) to authenticated;
revoke execute on function is_admin() from public, anon;
grant execute on function is_admin() to authenticated;
-- the original single-URL photo RPC is no longer used by the app
revoke execute on function shift_photo(text, text) from public, anon, authenticated;

-- ---------- 2. admins need a confirmed email ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from admin_users a join auth.users u on u.id = a.user_id
    where a.user_id = auth.uid() and u.email_confirmed_at is not null
  );
$$;

-- ---------- 3. photo URL checks ----------
-- True when p_url is a public URL in our setup-photos bucket under p_prefix (e.g. '<event>/<staff>/').
create or replace function is_own_photo_url(p_url text, p_prefix text) returns boolean
language plpgsql immutable as $$
declare path text;
begin
  path := substring(p_url from '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/setup-photos/([A-Za-z0-9._/-]+)$');
  return path is not null and position('..' in path) = 0 and left(path, length(p_prefix)) = p_prefix
     and length(path) > length(p_prefix) and position('/' in substr(path, length(p_prefix) + 1)) = 0;
end $$;
revoke execute on function is_own_photo_url(text, text) from public, anon, authenticated;

-- ---------- 4. shift links die with the staff member ----------
create or replace function crew_by_token(p_token text)
returns event_crew language sql stable security definer set search_path = public as $$
  select ec.* from event_crew ec join staff s on s.id = ec.staff_id where ec.token = p_token and s.active;
$$;
revoke execute on function crew_by_token(text) from public, anon, authenticated;

create or replace function shift_respond(p_token text, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
declare c event_crew;
begin
  if p_answer not in ('confirmed', 'declined') then raise exception 'bad answer'; end if;
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  update event_crew set status = p_answer where event_id = c.event_id and staff_id = c.staff_id;
end $$;

create or replace function shift_tick(p_token text, p_item text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c event_crew;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  if p_item is null or length(p_item) > 100 then raise exception 'bad item'; end if;
  if p_on then
    if coalesce(array_length(c.checklist, 1), 0) >= 50 then raise exception 'checklist full'; end if;
    update event_crew set checklist = (select array_agg(distinct x) from unnest(checklist || p_item) x)
      where event_id = c.event_id and staff_id = c.staff_id;
  else
    update event_crew set checklist = array_remove(checklist, p_item) where event_id = c.event_id and staff_id = c.staff_id;
  end if;
end $$;

create or replace function shift_left(p_token text)
returns void language plpgsql security definer set search_path = public as $$
declare c event_crew;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  update event_crew set left_at = now() where event_id = c.event_id and staff_id = c.staff_id and left_at is null;
end $$;

create or replace function shift_report(p_token text, p_start time, p_end time, p_sales numeric, p_notes text, p_generator_back boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare c event_crew; e events;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  if p_sales is not null and (p_sales < 0 or p_sales > 1000000) then raise exception 'bad sales figure'; end if;
  update event_crew set report_start = p_start, report_end = p_end, report_sales = p_sales, report_notes = left(coalesce(p_notes, ''), 4000), report_submitted_at = now()
    where event_id = c.event_id and staff_id = c.staff_id;
  if p_generator_back then
    select * into e from events where id = c.event_id;
    update equipment set returned = true, where_now = 'Warehouse · bay A'
      where kind = 'generator' and e.generator is not null and lower(e.generator) like '%' || lower(name) || '%';
  end if;
end $$;

create or replace function shift_photo_slot(p_token text, p_stage text, p_slot int, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare c event_crew;
begin
  if p_stage not in ('setup', 'packup') or p_slot not in (1, 2) then raise exception 'bad photo slot'; end if;
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  if not is_own_photo_url(p_url, c.event_id || '/' || c.staff_id || '/') then raise exception 'bad photo'; end if;
  if p_stage = 'setup' then
    update event_crew set photo_urls = put_photo_slot(photo_urls, p_slot, p_url) where event_id = c.event_id and staff_id = c.staff_id;
  else
    update event_crew set packup_urls = put_photo_slot(packup_urls, p_slot, p_url) where event_id = c.event_id and staff_id = c.staff_id;
  end if;
end $$;

create or replace function staff_set_photo(p_staff_token text, p_url text)
returns text language plpgsql security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  if p_url is not null and not is_own_photo_url(p_url, 'staff/' || me.id || '/') then raise exception 'bad photo'; end if;
  update staff set photo_url = p_url where id = me.id;
  return p_url;
end $$;

-- ---------- 6. size caps on availability ----------
create or replace function availability_set(p_staff_token text, p_week date, p_days jsonb, p_usual jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  if p_week is null or extract(isodow from p_week) <> 1 or p_week not between mel_today() - 60 and mel_today() + 400 then raise exception 'bad week'; end if;
  if jsonb_typeof(p_days) <> 'object' or length(p_days::text) > 20000 then raise exception 'bad days'; end if;
  if p_usual is not null and length(p_usual::text) > 20000 then raise exception 'bad usual week'; end if;
  insert into availability (week_start, staff_id, days, replied_at) values (p_week, me.id, p_days, now())
    on conflict (week_start, staff_id) do update set days = excluded.days, replied_at = now();
  if p_usual is not null and jsonb_typeof(p_usual) = 'object' then
    update staff set usual_avail = coalesce(usual_avail, '{}'::jsonb) || (
      select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(p_usual) as x(k, v)
      where k in ('mon','tue','wed','thu','fri','sat','sun')
    ) where id = me.id;
  end if;
end $$;

-- staff-facing RPCs keep working without sign-in
grant execute on function shift_respond(text, text), shift_tick(text, text, boolean), shift_left(text),
  shift_report(text, time, time, numeric, text, boolean), shift_photo_slot(text, text, int, text),
  staff_set_photo(text, text), availability_set(text, date, jsonb, jsonb)
  to anon, authenticated;

-- ---------- 5. storage ----------
drop policy if exists "setup photos read" on storage.objects;
drop policy if exists "setup photos replace" on storage.objects;
drop policy if exists "setup photos upload" on storage.objects;
drop policy if exists "setup photos admin" on storage.objects;

-- New files only, and only where the app puts them: <event>/<staff>/(setup|packup)-<slot>-<ms>.<ext> or staff/<staff>/<ms>.<ext>
create policy "setup photos upload" on storage.objects for insert to anon, authenticated with check (
  bucket_id = 'setup-photos' and (
    name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/(setup|packup)-[12]-[0-9]{10,16}\.(jpg|png|webp|heic)$'
    or name ~ '^staff/[A-Za-z0-9_-]+/[0-9]{10,16}\.(jpg|png|webp|heic)$'
  )
);
-- Listing, replacing and deleting: admins only. (Viewing a photo uses its public URL, which needs no policy.)
create policy "setup photos admin" on storage.objects for all to authenticated
  using (bucket_id = 'setup-photos' and is_admin()) with check (bucket_id = 'setup-photos' and is_admin());
