-- Staff app v2: clock on/off with location, front/inside setup photos, pack-up photos,
-- and one call that loads everything the staff home needs.

alter table event_crew
  add column if not exists clock_on_at timestamptz,
  add column if not exists clock_on_lat double precision,
  add column if not exists clock_on_lng double precision,
  add column if not exists clock_on_accuracy real,
  add column if not exists clock_on_distance_m int,
  add column if not exists clock_off_at timestamptz,
  add column if not exists clock_off_lat double precision,
  add column if not exists clock_off_lng double precision,
  add column if not exists clock_off_accuracy real,
  add column if not exists clock_off_distance_m int,
  add column if not exists packup_urls text[] not null default '{}';

-- Melbourne "today"
create or replace function mel_today() returns date
language sql stable as $$ select (now() at time zone 'Australia/Melbourne')::date $$;

-- Metres from the warehouse pin (settings.warehouse.lat/lng). Null when no pin is set or no fix.
create or replace function warehouse_distance(p_lat double precision, p_lng double precision) returns int
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; wlat double precision; wlng double precision;
begin
  if p_lat is null or p_lng is null then return null; end if;
  select value into w from settings where key = 'warehouse';
  wlat := nullif(w ->> 'lat', '')::double precision;
  wlng := nullif(w ->> 'lng', '')::double precision;
  if wlat is null or wlng is null then return null; end if;
  return round(2 * 6371000 * asin(sqrt(
    power(sin(radians(p_lat - wlat) / 2), 2) +
    cos(radians(wlat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - wlng) / 2), 2)
  )))::int;
end $$;

-- Put a url in photo slot 1 or 2, keeping slot order ('' marks an empty slot 1).
create or replace function put_photo_slot(arr text[], slot int, url text) returns text[]
language plpgsql immutable as $$
declare a text[] := array[coalesce(arr[1], ''), coalesce(arr[2], '')];
begin
  a[slot] := url;
  if a[2] = '' then
    return case when a[1] = '' then '{}'::text[] else array[a[1]] end;
  end if;
  return a;
end $$;

create or replace function photo_count(arr text[]) returns int
language sql immutable as $$ select count(*)::int from unnest(coalesce(arr, '{}')) x where x <> '' $$;

-- Setup (slot 1 = front, 2 = inside) or pack-up (2 × inside the trailer) photo.
create or replace function shift_photo_slot(p_token text, p_stage text, p_slot int, p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_stage not in ('setup', 'packup') or p_slot not in (1, 2) then raise exception 'bad photo slot'; end if;
  if p_stage = 'setup' then
    update event_crew set photo_urls = put_photo_slot(photo_urls, p_slot, p_url) where token = p_token;
  else
    update event_crew set packup_urls = put_photo_slot(packup_urls, p_slot, p_url) where token = p_token;
  end if;
  if not found then raise exception 'bad token'; end if;
end $$;

-- Clock on (at the warehouse) or off (back at the warehouse, after both pack-up photos).
-- Clocking off also fills in the report (hours from the clock, sales and notes) so the
-- admin reports and the report automations keep working.
create or replace function shift_clock(
  p_token text, p_action text,
  p_lat double precision default null, p_lng double precision default null, p_accuracy real default null,
  p_sales numeric default null, p_notes text default null, p_generator_back boolean default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare c event_crew; e events; d int;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  select * into e from events where id = c.event_id;
  if e.date not between mel_today() - 1 and mel_today() then raise exception 'This shift isn''t today'; end if;
  if c.status = 'declined' then raise exception 'You declined this shift'; end if;
  d := warehouse_distance(p_lat, p_lng);

  if p_action = 'on' then
    if c.clock_on_at is null then
      update event_crew set clock_on_at = now(), clock_on_lat = p_lat, clock_on_lng = p_lng, clock_on_accuracy = p_accuracy, clock_on_distance_m = d,
        status = case when status in ('sent', 'unsent') then 'confirmed' else status end
        where token = p_token returning * into c;
    end if;
    return jsonb_build_object('at', c.clock_on_at, 'distance_m', c.clock_on_distance_m);
  elsif p_action = 'off' then
    if c.clock_on_at is null then raise exception 'Clock on first'; end if;
    if photo_count(c.packup_urls) < 2 then raise exception 'Take both pack-up photos first'; end if;
    if c.clock_off_at is null then
      update event_crew set clock_off_at = now(), clock_off_lat = p_lat, clock_off_lng = p_lng, clock_off_accuracy = p_accuracy, clock_off_distance_m = d,
        report_start = (clock_on_at at time zone 'Australia/Melbourne')::time,
        report_end = (now() at time zone 'Australia/Melbourne')::time,
        report_sales = coalesce(p_sales, report_sales),
        report_notes = coalesce(nullif(p_notes, ''), report_notes, ''),
        report_submitted_at = coalesce(report_submitted_at, now())
        where token = p_token returning * into c;
      if p_generator_back then
        update equipment set returned = true, where_now = 'Warehouse · bay A'
          where kind = 'generator' and e.generator is not null and lower(e.generator) like '%' || lower(name) || '%';
      end if;
    end if;
    return jsonb_build_object('at', c.clock_off_at, 'distance_m', c.clock_off_distance_m);
  end if;
  raise exception 'bad action';
end $$;

-- Everything the staff home needs: me, my shifts (6 weeks back, 10 ahead) with their team,
-- and whether next week's availability has been asked for / answered.
create or replace function staff_home(p_staff_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff; today date := mel_today(); nxt date;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then return null; end if;
  nxt := date_trunc('week', today)::date + 7;
  return jsonb_build_object(
    'today', today,
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'roles', me.roles, 'trial', me.trial, 'min_to_warehouse', me.min_to_warehouse, 'link_token', me.link_token),
    'next_week', jsonb_build_object(
      'week_start', nxt,
      'asked', exists (select 1 from availability_requests where week_start = nxt),
      'replied', exists (select 1 from availability where week_start = nxt and staff_id = me.id)
    ),
    'shifts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'event_id', e.id, 'title', e.title, 'date', e.date, 'start_time', e.start_time, 'end_time', e.end_time,
        'arrival', e.arrival, 'closing', e.closing, 'leave_time', e.leave_time,
        'venue', e.venue, 'address', e.address, 'suburb', e.suburb, 'km', e.km, 'mins', e.mins,
        'trailer_name', coalesce(e.trailer_custom, (select name from trailers where id = e.trailer_id)),
        'car_name', coalesce(e.car_custom, (select name from cars where id = e.car_id)),
        'potato', e.potato, 'generator', e.generator, 'priority_notes', e.priority_notes, 'map_url', e.map_url,
        'status', ec.status, 'token', ec.token, 'checklist', ec.checklist,
        'setup_urls', ec.photo_urls, 'packup_urls', ec.packup_urls, 'left_at', ec.left_at,
        'clock_on_at', ec.clock_on_at, 'clock_on_distance_m', ec.clock_on_distance_m,
        'clock_off_at', ec.clock_off_at, 'clock_off_distance_m', ec.clock_off_distance_m,
        'report_start', ec.report_start, 'report_end', ec.report_end, 'report_sales', ec.report_sales,
        'report_submitted_at', ec.report_submitted_at,
        'team', (
          select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'roles', s.roles, 'status', x.status,
                   'clock_on_at', x.clock_on_at) order by x.position, s.name), '[]'::jsonb)
          from event_crew x join staff s on s.id = x.staff_id where x.event_id = e.id
        )
      ) order by e.date, coalesce(e.leave_time, e.start_time)), '[]'::jsonb)
      from event_crew ec join events e on e.id = ec.event_id
      where ec.staff_id = me.id and not e.cancelled and e.date between today - 42 and today + 70
    )
  );
end $$;

grant execute on function shift_photo_slot(text, text, int, text),
  shift_clock(text, text, double precision, double precision, real, numeric, text, boolean),
  staff_home(text) to anon, authenticated;
