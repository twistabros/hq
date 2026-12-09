-- Some setups never need power: Small Trailer, 1 Fryer, 2 Fryer, B1, B2, Toys Marquee. Everything else needs a generator
-- unless the venue supplies power (typed on the event as "Venue power" / "No"). Each event decides from its own trailers.

alter table trailers add column if not exists needs_generator boolean not null default true;
update trailers set needs_generator = false where id in ('small', '1fryer', '2fryer', 'b1', 'b2', 'toys');

-- Does at least one trailer on the event need power? Typed trailers count as needing it unless the name matches a
-- fleet trailer that doesn't. An event with no trailer yet is unknown → true.
create or replace function event_generator_needed(e events) returns boolean language sql stable as $$
  with slots as (
    select coalesce(nullif(e.trailer_custom, ''), e.trailer_id) as x
    union all
    select case when x like 'custom:%' then substr(x, 8) else x end from unnest(coalesce(e.trailer_extra, '{}'::text[])) as u(x)
  ), known as (
    select s.x, (select t.needs_generator from trailers t where t.id = s.x or lower(trim(t.name)) = lower(trim(s.x)) limit 1) as needs
    from slots s where s.x is not null and s.x <> ''
  )
  select case when not exists (select 1 from known) then true else exists (select 1 from known where coalesce(needs, true)) end
$$;

-- What staff see on the Generator line: what was typed, else "Not needed" when no trailer on the event needs power.
create or replace function event_generator(e events) returns text language sql stable as $$
  select coalesce(e.generator, case when not event_generator_needed(e) then 'Not needed' end)
$$;

-- staff_home: swap the raw column for the display value (the function body is long; patch it in place)
do $$
declare f text;
begin
  select pg_get_functiondef(p.oid) into f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'staff_home';
  if f is null then raise exception 'staff_home missing'; end if;
  if position('''generator'', e.generator' in f) = 0 then raise exception 'staff_home: generator field not found'; end if;
  execute replace(f, '''generator'', e.generator', '''generator'', event_generator(e)');
end $$;

-- shift_view: to_jsonb(e) carries the raw column; override the key
create or replace function shift_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c event_crew; e events; me staff; out jsonb;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then return null; end if;
  select * into e from events where id = c.event_id;
  select * into me from staff where id = c.staff_id;
  out := jsonb_build_object(
    'event', (to_jsonb(e) - 'management_notes') || jsonb_build_object(
      'generator', event_generator(e),
      'trailer_name', event_trailer_names(e),
      'car_name', coalesce(e.car_custom, (select name from cars where id = e.car_id)),
      'day_index', (select count(*) from events x where x.date = e.date and x.start_time <= e.start_time and not x.cancelled)
    ),
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'roles', me.roles, 'min_to_warehouse', me.min_to_warehouse, 'link_token', me.link_token, 'photo_url', me.photo_url),
    'crew', (to_jsonb(c) - 'token') || jsonb_build_object('eod_required', first_on_roster(c)),
    'team', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'roles', s.roles, 'photo_url', s.photo_url, 'status', ec.status) order by ec.position, s.name), '[]'::jsonb)
      from event_crew ec join staff s on s.id = ec.staff_id where ec.event_id = e.id
    )
  );
  return out;
end $$;
