-- Outbox: a bot (e.g. GrokBot logged into a WhatsApp number) delivers HQ's queued messages.
-- get_outbox claims queued rows; mark_sent records the outcome. Everything queued before a sender existed is expired
-- so the first bot to connect doesn't blast weeks of old reminders.

alter table messages add column if not exists sent_at timestamptz;
alter table messages add column if not exists error text;
alter table messages add column if not exists claimed_at timestamptz;
alter table messages add column if not exists claimed_by text;

alter table messages drop constraint if exists messages_status_check;
alter table messages add constraint messages_status_check check (status in ('queued', 'sent', 'failed', 'simulated', 'expired'));
create index if not exists messages_outbox_idx on messages (status, at desc) where status = 'queued';

-- nothing written before this migration ever reached anyone: close it out
update messages set status = 'expired', error = 'queued before a sender was connected' where status in ('queued', 'simulated') and at < now();
