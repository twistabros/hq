-- Availability with exact times, and a usual week.
-- availability.days[date] can now also hold {slot, from, to} entries, e.g. {"slot":"afternoon","from":"12:00","to":"15:00"}.
-- staff.usual_avail is the person's usual answer per day of the week ('mon' … 'sun'). Each time they send a
-- week, the days they answered become their usual, and future weeks they haven't answered start from it.
alter table staff add column if not exists usual_avail jsonb not null default '{}'::jsonb;

create or replace function availability_view(p_staff_token text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then return null; end if;
  return jsonb_build_object(
    'me', jsonb_build_object('id', me.id, 'name', me.name),
    'days', (select days from availability where staff_id = me.id and week_start = p_week),
    'usual', me.usual_avail,
    'rostered', (
      select coalesce(jsonb_object_agg(e.date, e.title), '{}'::jsonb)
      from event_crew ec join events e on e.id = ec.event_id
      where ec.staff_id = me.id and e.date >= p_week and e.date < p_week + 7 and not e.cancelled
    )
  );
end $$;

drop function if exists availability_set(text, date, jsonb);
create or replace function availability_set(p_staff_token text, p_week date, p_days jsonb, p_usual jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare me staff;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  insert into availability (week_start, staff_id, days, replied_at) values (p_week, me.id, p_days, now())
    on conflict (week_start, staff_id) do update set days = excluded.days, replied_at = now();
  if p_usual is not null and jsonb_typeof(p_usual) = 'object' then
    update staff set usual_avail = coalesce(usual_avail, '{}'::jsonb) || (
      select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(p_usual) as x(k, v)
      where k in ('mon','tue','wed','thu','fri','sat','sun')
    ) where id = me.id;
  end if;
end $$;
grant execute on function availability_view(text, date), availability_set(text, date, jsonb, jsonb) to anon, authenticated;
