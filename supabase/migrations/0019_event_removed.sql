-- Calendar events deleted in HQ are hidden, not deleted, so the calendar sync doesn't recreate them.
-- removed_at marks them; the sync skips any event with it set (cancelled alone gets reset by the sync).
alter table events add column if not exists removed_at timestamptz;
