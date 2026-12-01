-- Reverses 0005_open_access.sql: back to admins-only. Not applied automatically.
do $$
declare t text;
begin
  foreach t in array array['staff','trailers','cars','equipment','events','event_crew','availability_requests','availability','messages','maintenance_log','settings']
  loop
    execute format('drop policy if exists open_access on %I', t);
  end loop;
end $$;
