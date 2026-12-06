-- End-of-day report. After clocking off, the first name on the roster (slot 1) sends the trailer, the cash and
-- the EFT takings and any notes. It's required for that person only, and they're reminded until it's in.
-- Nobody else on the roster gets the step. Nothing here calls anyone a lead or supervisor: the slot is the rule.

alter table event_crew
  add column if not exists report_trailer text,
  add column if not exists report_cash numeric(10,2),
  add column if not exists report_eft numeric(10,2),
  add column if not exists report_eod_at timestamptz;

alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check
  check (kind in ('roster', 'availability', 'reminder', 'nudge', 'report', 'eod', 'other'));

-- The lowest slot number among the people who haven't declined.
create or replace function first_on_roster(ec event_crew) returns boolean
language sql stable set search_path = public as $$
  select ec.status <> 'declined'
     and ec.position = (select min(x.position) from event_crew x where x.event_id = ec.event_id and x.status <> 'declined')
$$;
revoke execute on function first_on_roster(event_crew) from public, anon, authenticated;

-- Staff RPC (link token is the key): save the end-of-day report. Cash and EFT must both be given (0 is fine).
-- Hours are optional and only used when the shift wasn't clocked.
create or replace function shift_eod(p_token text, p_trailer text, p_cash numeric, p_eft numeric, p_notes text default null,
                                     p_start time default null, p_end time default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c event_crew;
begin
  c := crew_by_token(p_token);
  if c.event_id is null then raise exception 'bad token'; end if;
  if c.status = 'declined' then raise exception 'You declined this shift'; end if;
  if p_cash is null or p_eft is null then raise exception 'Enter cash and EFT (0 is fine)'; end if;
  if p_cash < 0 or p_eft < 0 or p_cash > 1000000 or p_eft > 1000000 then raise exception 'bad amount'; end if;
  update event_crew set
      report_trailer = left(nullif(trim(p_trailer), ''), 120),
      report_cash = round(p_cash, 2), report_eft = round(p_eft, 2), report_sales = round(p_cash + p_eft, 2),
      report_notes = left(coalesce(p_notes, ''), 4000),
      report_start = coalesce(p_start, report_start), report_end = coalesce(p_end, report_end),
      report_eod_at = now(), report_submitted_at = coalesce(report_submitted_at, now()),
      status = case when status in ('sent', 'unsent') then 'confirmed' else status end
    where event_id = c.event_id and staff_id = c.staff_id returning * into c;
  return jsonb_build_object('at', c.report_eod_at, 'sales', c.report_sales);
end $$;
grant execute on function shift_eod(text, text, numeric, numeric, text, time, time) to anon, authenticated;

-- Feeds the staff app reads: the new fields and whether this person owes the end-of-day report.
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
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'roles', me.roles, 'trial', me.trial, 'min_to_warehouse', me.min_to_warehouse, 'link_token', me.link_token, 'photo_url', me.photo_url, 'chat_unread', (select count(*) from staff_chat c where c.staff_id = me.id and c.sender <> 'staff' and c.seen_at is null)),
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
        'trailer_name', event_trailer_names(e),
        'car_name', coalesce(e.car_custom, (select name from cars where id = e.car_id)),
        'potato', e.potato, 'generator', e.generator, 'priority_notes', e.priority_notes, 'map_url', e.map_url,
        'status', ec.status, 'token', ec.token, 'checklist', ec.checklist,
        'setup_urls', ec.photo_urls, 'packup_urls', ec.packup_urls, 'left_at', ec.left_at,
        'clock_on_at', ec.clock_on_at, 'clock_on_distance_m', ec.clock_on_distance_m,
        'clock_off_at', ec.clock_off_at, 'clock_off_distance_m', ec.clock_off_distance_m,
        'report_start', ec.report_start, 'report_end', ec.report_end, 'report_sales', ec.report_sales,
        'report_submitted_at', ec.report_submitted_at, 'report_notes', ec.report_notes,
        'report_trailer', ec.report_trailer, 'report_cash', ec.report_cash, 'report_eft', ec.report_eft, 'report_eod_at', ec.report_eod_at,
        'eod_required', first_on_roster(ec),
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
end $function$;

-- Automations: the first name is reminded about the end-of-day report; the old hours request skips them.
CREATE OR REPLACE FUNCTION public.run_automations()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n timestamp := mel_now();
  today date := n::date;
  out jsonb := '{}'::jsonb;
  c int;
  r record;
begin
  -- 1. Day-before reminder, once, at/after the configured time
  if coalesce((automation_setting('reminderDayBefore'))::boolean, true)
     and n::time >= coalesce((automation_setting('reminderTime') #>> '{}')::time, '16:00'::time) then
    c := 0;
    for r in
      select e.id event_id, e.title, e.leave_time, ec.staff_id, ec.token,
             coalesce(e.trailer_custom, t.name) trailer
      from events e
      join event_crew ec on ec.event_id = e.id
      left join trailers t on t.id = e.trailer_id
      where e.date = today + 1 and not e.cancelled and ec.status in ('sent', 'confirmed')
        and not exists (select 1 from messages m where m.event_id = e.id and m.to_staff = ec.staff_id and m.kind = 'reminder')
    loop
      insert into messages (to_staff, kind, body, event_id, status) values (
        r.staff_id, 'reminder',
        format('Reminder for tomorrow 👇 %s. LEAVE warehouse %s%s. Do the trailer check + send 2 setup photos: %s/s/%s',
               r.title, coalesce(to_char(r.leave_time, 'HH24:MI'), 'TBC'), case when r.trailer is not null then ' with ' || r.trailer else '' end, site_url(), r.token),
        r.event_id, 'queued');
      c := c + 1;
    end loop;
    out := out || jsonb_build_object('reminders', c);
  end if;

  -- 2. Report request after the event ends (+ delay minutes)
  if coalesce((automation_setting('reportAfter'))::boolean, true) then
    c := 0;
    for r in
      select e.id event_id, e.title, ec.staff_id, ec.token
      from events e join event_crew ec on ec.event_id = e.id
      where not e.cancelled and ec.status = 'confirmed' and ec.report_submitted_at is null and not first_on_roster(ec)
        and (e.date + e.end_time) + make_interval(mins => coalesce((automation_setting('reportDelay'))::int, 30)) <= n
        and e.date >= today - 7
        and not exists (select 1 from messages m where m.event_id = e.id and m.to_staff = ec.staff_id and m.kind = 'report')
    loop
      insert into messages (to_staff, kind, body, event_id, status) values (
        r.staff_id, 'report',
        format('How did %s go? Send your hours, sales and notes (30 sec): %s/r/%s', r.title, site_url(), r.token),
        r.event_id, 'queued');
      c := c + 1;
    end loop;
    out := out || jsonb_build_object('report_requests', c);
  end if;

  -- 3. Chase missing reports N hours after the request, at most once a day
  c := 0;
  for r in
    select e.id event_id, e.title, ec.staff_id, ec.token
    from events e join event_crew ec on ec.event_id = e.id
    where not e.cancelled and ec.status = 'confirmed' and ec.report_submitted_at is null and not first_on_roster(ec) and e.date >= today - 7
      and exists (select 1 from messages m where m.event_id = e.id and m.to_staff = ec.staff_id and m.kind = 'report'
                  and m.at + make_interval(hours => coalesce((automation_setting('chaseAfter'))::int, 12)) <= now())
      and not exists (select 1 from messages m where m.event_id = e.id and m.to_staff = ec.staff_id and m.kind = 'nudge' and m.at >= now() - interval '24 hours')
  loop
    insert into messages (to_staff, kind, body, event_id, status) values (
      r.staff_id, 'nudge',
      format('Still need your report for %s. 30 seconds: %s/r/%s', r.title, site_url(), r.token),
      r.event_id, 'queued');
    c := c + 1;
  end loop;
  out := out || jsonb_build_object('chasers', c);

  -- 3b. End-of-day report from the first name on the roster: trailer, cash and EFT. Asked once the shift is over
  --     (clock-off, or 30 min after the event ends), then again every 3 hours between 8 am and 10 pm until it's in.
  c := 0;
  for r in
    select e.id event_id, e.title, ec.staff_id, ec.token
    from events e join event_crew ec on ec.event_id = e.id
    where not e.cancelled and ec.status <> 'declined' and ec.report_eod_at is null
      and first_on_roster(ec)
      and e.date between today - 14 and today
      and (ec.clock_off_at is not null or (e.date + e.end_time) + interval '30 minutes' <= n)
      and n::time between '08:00'::time and '22:00'::time
      and not exists (select 1 from messages m where m.event_id = e.id and m.to_staff = ec.staff_id and m.kind = 'eod' and m.at >= now() - interval '3 hours')
  loop
    insert into messages (to_staff, kind, body, event_id, status) values (
      r.staff_id, 'eod',
      format('End-of-day report for %s please: trailer, cash and EFT. 30 seconds: %s/r/%s', r.title, site_url(), r.token),
      r.event_id, 'queued');
    c := c + 1;
  end loop;
  out := out || jsonb_build_object('eod_reminders', c);

  -- 4. Monday availability ask for the week after next Monday
  if coalesce((automation_setting('availMonday'))::boolean, true)
     and extract(isodow from today) = 1
     and n::time >= coalesce((automation_setting('availTime') #>> '{}')::time, '09:00'::time)
     and not exists (select 1 from availability_requests where week_start = today + 7) then
    insert into availability_requests (week_start, requested_at) values (today + 7, now());
    insert into messages (to_staff, kind, body, status)
      select s.id, 'availability',
             format('Hey %s 👋 Twista Bros here. When can you work next week (%s)? Tap to answer, takes 10 sec: %s/a/%s/%s',
                    split_part(s.name, ' ', 1), to_char(today + 7, 'DD Mon') || ' – ' || to_char(today + 13, 'DD Mon'), site_url(), today + 7, s.link_token),
             'queued'
      from staff s where s.active;
    out := out || jsonb_build_object('availability_asked', true);
  end if;

  -- 5. Nudge availability non-repliers after 48 h, once
  if coalesce((automation_setting('availNudge'))::boolean, true) then
    c := 0;
    for r in
      select ar.week_start, s.id staff_id, s.name, s.link_token
      from availability_requests ar cross join staff s
      where s.active and ar.requested_at + interval '48 hours' <= now() and ar.week_start > today
        and not exists (select 1 from availability a where a.week_start = ar.week_start and a.staff_id = s.id)
        and not exists (select 1 from messages m where m.to_staff = s.id and m.kind = 'nudge' and m.body like '%' || ar.week_start::text || '%')
    loop
      insert into messages (to_staff, kind, body, status) values (
        r.staff_id, 'nudge',
        format('Quick one %s — when can you work the week of %s? %s/a/%s/%s', split_part(r.name, ' ', 1), to_char(r.week_start, 'DD Mon'), site_url(), r.week_start, r.link_token),
        'queued');
      c := c + 1;
    end loop;
    out := out || jsonb_build_object('availability_nudges', c);
  end if;

  -- 6. Generator not back in the warehouse by midnight → text the lead of the last event that had it
  if coalesce((automation_setting('generatorMidnight'))::boolean, true) and n::time >= '23:55'::time then
    c := 0;
    for r in
      select q.id equipment_id, q.name, e.id event_id, e.title, ec.staff_id
      from equipment q
      join lateral (
        select e.* from events e where not e.cancelled and e.date = today and e.generator is not null and lower(e.generator) like '%' || lower(q.name) || '%'
        order by e.end_time desc limit 1
      ) e on true
      join lateral (
        select ec.* from event_crew ec join staff s on s.id = ec.staff_id where ec.event_id = e.id
        order by (s.roles @> array['drive']) desc, ec.position limit 1
      ) ec on true
      where q.kind = 'generator' and not q.returned
        and not exists (select 1 from messages m where m.event_id = e.id and m.to_staff = ec.staff_id and m.kind = 'other' and m.body like '%' || q.name || '%')
    loop
      insert into messages (to_staff, kind, body, event_id, status) values (
        r.staff_id, 'other',
        format('%s is still out after %s. It has to be back in the warehouse tonight — not left in the trailer or car.', r.name, r.title),
        r.event_id, 'queued');
      c := c + 1;
    end loop;
    out := out || jsonb_build_object('generator_alerts', c);
  end if;

  -- 7. Mark equipment as "out" when an event that uses it starts today (so returns can be tracked)
  update equipment q set returned = false, where_now = 'Out · ' || e.title
  from events e
  where q.kind = 'generator' and q.returned and not e.cancelled and e.date = today and e.generator is not null
    and lower(e.generator) like '%' || lower(q.name) || '%' and (e.date + coalesce(e.leave_time, e.start_time)) <= n;

  insert into settings (key, value) values ('automations_last_run', jsonb_build_object('at', now(), 'result', out))
    on conflict (key) do update set value = excluded.value;
  return out;
end $function$;
