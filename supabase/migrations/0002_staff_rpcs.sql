-- Staff never log in. Every text message carries a link with a token; these
-- functions are the only thing a token can reach, and each one checks it.

create or replace function crew_by_token(p_token text)
returns event_crew language sql stable security definer set search_path = public as $$
  select * from event_crew where token = p_token;
$$;

create or replace function staff_by_token(p_token text)
returns staff language sql stable security definer set search_path = public as $$
  select * from staff where link_token = p_token and active;
$$;

-- Everything the shift page needs, in one call.
create or replace function shift_view(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c event_crew; e events; me staff; out jsonb;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then return null; end if;
  select * into e from events where id = c.event_id;
  select * into me from staff where id = c.staff_id;
  out := jsonb_build_object(
    'event', to_jsonb(e) || jsonb_build_object(
      'trailer_name', coalesce(e.trailer_custom, (select name from trailers where id = e.trailer_id)),
      'car_name', coalesce(e.car_custom, (select name from cars where id = e.car_id)),
      'day_index', (select count(*) from events x where x.date = e.date and x.start_time <= e.start_time and not x.cancelled)
    ),
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'roles', me.roles, 'min_to_warehouse', me.min_to_warehouse, 'link_token', me.link_token),
    'crew', to_jsonb(c) - 'token',
    'team', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'roles', s.roles, 'status', ec.status) order by ec.position, s.name), '[]'::jsonb)
      from event_crew ec join staff s on s.id = ec.staff_id where ec.event_id = e.id
    )
  );
  return out;
end $$;

create or replace function shift_respond(p_token text, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_answer not in ('confirmed', 'declined') then raise exception 'bad answer'; end if;
  update event_crew set status = p_answer where token = p_token;
end $$;

create or replace function shift_tick(p_token text, p_item text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_on then
    update event_crew set checklist = (select array_agg(distinct x) from unnest(checklist || p_item) x) where token = p_token;
  else
    update event_crew set checklist = array_remove(checklist, p_item) where token = p_token;
  end if;
end $$;

create or replace function shift_photo(p_token text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update event_crew set photo_urls = (photo_urls || p_url)[1:2] where token = p_token;
end $$;

create or replace function shift_report(p_token text, p_start time, p_end time, p_sales numeric, p_notes text, p_generator_back boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare c event_crew; e events;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  update event_crew set report_start = p_start, report_end = p_end, report_sales = p_sales, report_notes = coalesce(p_notes, ''), report_submitted_at = now()
    where token = p_token;
  if p_generator_back then
    select * into e from events where id = c.event_id;
    update equipment set returned = true, where_now = case kind when 'generator' then 'Warehouse · bay A' else 'Warehouse · shelf 2' end
      where kind = 'generator' and e.generator is not null and lower(e.generator) like '%' || lower(name) || '%';
  end if;
end $$;

create or replace function shift_left(p_token text)
returns void language sql security definer set search_path = public as $$
  update event_crew set left_at = now() where token = p_token and left_at is null;
$$;

-- "My shifts" page: upcoming, to confirm, reports owing.
create or replace function my_shifts(p_staff_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then return null; end if;
  return jsonb_build_object(
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'link_token', me.link_token),
    'shifts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'event_id', e.id, 'title', e.title, 'date', e.date, 'start_time', e.start_time, 'end_time', e.end_time,
        'leave_time', e.leave_time,
        'trailer_name', coalesce(e.trailer_custom, (select name from trailers where id = e.trailer_id)),
        'status', ec.status, 'token', ec.token,
        'report_submitted', ec.report_submitted_at is not null,
        'others', (select coalesce(jsonb_agg(split_part(s2.name, ' ', 1)), '[]'::jsonb) from event_crew ec2 join staff s2 on s2.id = ec2.staff_id where ec2.event_id = e.id and ec2.staff_id <> me.id)
      ) order by e.date, e.start_time), '[]'::jsonb)
      from event_crew ec join events e on e.id = ec.event_id
      where ec.staff_id = me.id and not e.cancelled and e.date >= current_date - 21
    )
  );
end $$;

create or replace function availability_view(p_staff_token text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then return null; end if;
  return jsonb_build_object(
    'me', jsonb_build_object('id', me.id, 'name', me.name),
    'days', (select days from availability where staff_id = me.id and week_start = p_week),
    'rostered', (
      select coalesce(jsonb_object_agg(e.date, e.title), '{}'::jsonb)
      from event_crew ec join events e on e.id = ec.event_id
      where ec.staff_id = me.id and e.date >= p_week and e.date < p_week + 7 and not e.cancelled
    )
  );
end $$;

create or replace function availability_set(p_staff_token text, p_week date, p_days jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  insert into availability (week_start, staff_id, days, replied_at) values (p_week, me.id, p_days, now())
    on conflict (week_start, staff_id) do update set days = excluded.days, replied_at = now();
end $$;

grant execute on function shift_view(text), shift_respond(text, text), shift_tick(text, text, boolean), shift_photo(text, text),
  shift_report(text, time, time, numeric, text, boolean), shift_left(text), my_shifts(text), availability_view(text, date), availability_set(text, date, jsonb)
  to anon, authenticated;
revoke execute on function crew_by_token(text), staff_by_token(text) from public, anon;
