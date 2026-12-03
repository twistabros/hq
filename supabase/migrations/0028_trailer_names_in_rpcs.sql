-- Rewrite the three staff-facing functions so 'trailer_name' lists every trailer on the event.
-- (Done by patching the live definitions so other recent changes to these functions are kept.)
do $$
declare r record; src text;
begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('shift_view', 'my_shifts', 'staff_home')
  loop
    src := pg_get_functiondef(r.oid);
    src := replace(src, 'coalesce(e.trailer_custom, (select name from trailers where id = e.trailer_id))', 'event_trailer_names(e)');
    execute src;
  end loop;
end $$;
