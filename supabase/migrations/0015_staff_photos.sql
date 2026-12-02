-- Staff photos. Admin sets them from the Staff page; staff set their own from the staff app.
-- Files live in the public setup-photos bucket under staff/<staff id>/.
alter table staff add column if not exists photo_url text;

create or replace function staff_set_photo(p_staff_token text, p_url text)
returns text language plpgsql security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  if p_url is not null and p_url not like '%/storage/v1/object/public/setup-photos/staff/' || me.id || '/%' then
    raise exception 'bad photo';
  end if;
  update staff set photo_url = p_url where id = me.id;
  return p_url;
end $$;
grant execute on function staff_set_photo(text, text) to anon, authenticated;

-- staff_home and shift_view now include photo_url for me and the team.
CREATE OR REPLACE FUNCTION public.staff_home(p_staff_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me staff; today date := mel_today(); nxt date;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then return null; end if;
  nxt := date_trunc('week', today)::date + 7;
  return jsonb_build_object(
    'today', today,
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'roles', me.roles, 'trial', me.trial, 'min_to_warehouse', me.min_to_warehouse, 'link_token', me.link_token, 'photo_url', me.photo_url),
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
          select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'roles', s.roles, 'photo_url', s.photo_url, 'status', x.status,
                   'clock_on_at', x.clock_on_at) order by x.position, s.name), '[]'::jsonb)
          from event_crew x join staff s on s.id = x.staff_id where x.event_id = e.id
        )
      ) order by e.date, coalesce(e.leave_time, e.start_time)), '[]'::jsonb)
      from event_crew ec join events e on e.id = ec.event_id
      where ec.staff_id = me.id and not e.cancelled and e.date between today - 42 and today + 70
    )
  );
end $function$;

CREATE OR REPLACE FUNCTION public.shift_view(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c event_crew; e events; me staff; out jsonb;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then return null; end if;
  select * into e from events where id = c.event_id;
  select * into me from staff where id = c.staff_id;
  out := jsonb_build_object(
    'event', (to_jsonb(e) - 'management_notes') || jsonb_build_object(
      'trailer_name', coalesce(e.trailer_custom, (select name from trailers where id = e.trailer_id)),
      'car_name', coalesce(e.car_custom, (select name from cars where id = e.car_id)),
      'day_index', (select count(*) from events x where x.date = e.date and x.start_time <= e.start_time and not x.cancelled)
    ),
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'roles', me.roles, 'min_to_warehouse', me.min_to_warehouse, 'link_token', me.link_token, 'photo_url', me.photo_url),
    'crew', to_jsonb(c) - 'token',
    'team', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'roles', s.roles, 'photo_url', s.photo_url, 'status', ec.status) order by ec.position, s.name), '[]'::jsonb)
      from event_crew ec join staff s on s.id = ec.staff_id where ec.event_id = e.id
    )
  );
  return out;
end $function$;
