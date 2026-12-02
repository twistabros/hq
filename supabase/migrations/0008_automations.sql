-- Scheduled automations. Everything here writes to the messages table with status 'queued';
-- the messaging phase turns queued rows into real texts. Until then they show in the log.

insert into settings (key, value) values ('automations', '{
  "rosterOnAssign": true,
  "reminderDayBefore": true, "reminderTime": "16:00",
  "leaveCheckin": true,
  "photosGate": true,
  "reportAfter": true, "reportDelay": 30,
  "chaseAfter": 12,
  "availMonday": true, "availTime": "09:00",
  "availNudge": true,
  "generatorMidnight": true
}'::jsonb) on conflict (key) do nothing;

insert into settings (key, value) values ('site_url', '"https://hq-zeta-woad.vercel.app"'::jsonb) on conflict (key) do nothing;

create or replace function automation_setting(p text) returns jsonb
language sql stable as $$ select value -> p from settings where key = 'automations' $$;

create or replace function site_url() returns text
language sql stable as $$ select coalesce(value #>> '{}', 'https://hq-zeta-woad.vercel.app') from settings where key = 'site_url' $$;

-- Local time helpers (Melbourne)
create or replace function mel_now() returns timestamp
language sql stable as $$ select (now() at time zone 'Australia/Melbourne') $$;

create or replace function run_automations() returns jsonb
language plpgsql security definer set search_path = public as $$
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
      where not e.cancelled and ec.status = 'confirmed' and ec.report_submitted_at is null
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
    where not e.cancelled and ec.status = 'confirmed' and ec.report_submitted_at is null and e.date >= today - 7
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

  -- 4. Monday availability ask for the week after next Monday
  if coalesce((automation_setting('availMonday'))::boolean, true)
     and extract(isodow from today) = 1
     and n::time >= coalesce((automation_setting('availTime') #>> '{}')::time, '09:00'::time)
     and not exists (select 1 from availability_requests where week_start = today + 7) then
    insert into availability_requests (week_start, requested_at) values (today + 7, now());
    insert into messages (to_staff, kind, body, status)
      select s.id, 'availability',
             format('Hey %s 👋 Twista Bros here. Which days can you work next week (%s)? Tap to answer, takes 10 sec: %s/a/%s/%s',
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
        format('Quick one %s — which days can you work the week of %s? %s/a/%s/%s', split_part(r.name, ' ', 1), to_char(r.week_start, 'DD Mon'), site_url(), r.week_start, r.link_token),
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
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'run-automations';
select cron.schedule('run-automations', '*/15 * * * *', $$ select run_automations() $$);
