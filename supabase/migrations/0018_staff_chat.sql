-- Staff chat: "Message Twista Bros" in the staff app. Staff write here; the connected Grok agent
-- (via the Agent API: get_staff_inbox / reply_to_staff) or an admin answers.
create table if not exists staff_chat (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null references staff(id) on delete cascade,
  at timestamptz not null default now(),
  sender text not null check (sender in ('staff', 'agent', 'admin')),
  sender_name text,
  body text not null check (length(btrim(body)) between 1 and 2000),
  handled_at timestamptz,   -- staff messages: when they were answered (or marked as needing no answer)
  seen_at timestamptz       -- replies: when the staff member opened the chat after it arrived
);
create index if not exists staff_chat_staff_at on staff_chat (staff_id, at);
create index if not exists staff_chat_open on staff_chat (at) where sender = 'staff' and handled_at is null;
alter table staff_chat enable row level security;
drop policy if exists admin_all on staff_chat;
create policy admin_all on staff_chat for all to authenticated using (is_admin()) with check (is_admin());

-- The staff member's thread (last 200). Opening it marks replies as seen.
create or replace function chat_view(p_staff_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff; out jsonb;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'at', c.at, 'sender', c.sender, 'sender_name', c.sender_name, 'body', c.body, 'handled', c.handled_at is not null) order by c.at), '[]'::jsonb)
    into out from (select * from staff_chat where staff_id = me.id order by at desc limit 200) c;
  update staff_chat set seen_at = now() where staff_id = me.id and sender <> 'staff' and seen_at is null;
  return out;
end $$;

-- Send a message. At most 30 an hour, so a stuck phone can't flood the agent.
create or replace function chat_send(p_staff_token text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff; row staff_chat; hook text;
begin
  me := staff_by_token(p_staff_token);
  if me.id is null then raise exception 'bad token'; end if;
  if coalesce(length(btrim(p_body)), 0) = 0 then raise exception 'empty message'; end if;
  if (select count(*) from staff_chat where staff_id = me.id and sender = 'staff' and at > now() - interval '1 hour') >= 30 then
    raise exception 'too many messages, try again soon';
  end if;
  insert into staff_chat (staff_id, sender, sender_name, body) values (me.id, 'staff', me.name, left(btrim(p_body), 2000)) returning * into row;
  -- wake the agent if a webhook is set (Account → Agent API → Staff messages)
  hook := (select value->>'webhook_url' from settings where key = 'agent_inbox');
  if hook ~ '^https://' then
    begin
      perform net.http_post(
        url := hook,
        body := jsonb_build_object('type', 'staff_message', 'id', row.id, 'at', row.at, 'staff_id', me.id, 'staff_name', me.name,
          'staff_phone', me.phone, 'body', row.body,
          'how_to_reply', 'Call the HQ Agent API tool reply_to_staff with this staff_id. get_staff_inbox lists everything waiting.'),
        headers := jsonb_build_object('Content-Type', 'application/json')
      );
    exception when others then null;  -- never block a staff message on the webhook
    end;
  end if;
  return jsonb_build_object('id', row.id, 'at', row.at, 'sender', row.sender, 'sender_name', row.sender_name, 'body', row.body, 'handled', false);
end $$;

grant execute on function chat_view(text), chat_send(text, text) to anon, authenticated;

-- staff_home: me.chat_unread = replies not opened yet (badge on Message Twista Bros).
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
