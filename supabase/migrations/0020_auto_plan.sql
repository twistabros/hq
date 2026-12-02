-- What the calendar sync filled in by itself, per field, with why (e.g. {"trailer":"free that day","car":"tows large, free that day"}).
-- A field listed here is never auto-filled again, so admin changes stick.
alter table events add column if not exists auto_plan jsonb;
