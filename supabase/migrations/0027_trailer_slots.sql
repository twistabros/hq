-- More than one trailer per event. Slot 1 stays in trailer_id / trailer_custom; slots 2+ live in
-- trailer_extra as a list of trailer ids or 'custom:<name>' entries, in slot order.
alter table events add column if not exists trailer_extra text[] not null default '{}';

-- Staff pages: show every trailer on the event.
create or replace function event_trailer_names(e events) returns text
language sql stable as $$
  select nullif(array_to_string(array_remove(array[
    coalesce(e.trailer_custom, (select name from trailers where id = e.trailer_id))
  ] || (
    select coalesce(array_agg(coalesce(
      case when x like 'custom:%' then substr(x, 8) end,
      (select name from trailers t where t.id = x)
    ) order by ord), '{}'::text[])
    from unnest(e.trailer_extra) with ordinality as u(x, ord)
  ), null), ' + '), '')
$$;
