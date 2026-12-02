-- Staff never see the organiser's management notes: drop them from what a shift link can load.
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
    'event', (to_jsonb(e) - 'management_notes') || jsonb_build_object(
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
