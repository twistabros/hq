-- TEMPORARY: open access without sign-in, requested while the app is being set up.
-- Anyone with the public key (i.e. anyone with the site URL) can read and write everything.
-- To close it again: run supabase/migrations/0006_close_access.sql (drops these policies)
-- and remove VITE_OPEN_ACCESS from the Vercel env.
do $$
declare t text;
begin
  foreach t in array array['staff','trailers','cars','equipment','events','event_crew','availability_requests','availability','messages','maintenance_log','settings']
  loop
    execute format('drop policy if exists open_access on %I', t);
    execute format('create policy open_access on %I for all to anon using (true) with check (true)', t);
  end loop;
end $$;
