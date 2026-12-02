-- Roles simplified to what matters on the day: drive, english.
update staff set roles = (case when 'tows' = any(roles) or 'lead' = any(roles) or 'drive' = any(roles) then array['drive','english'] else array['english'] end)::text[]
  where not (roles <@ array['drive','english']::text[]);
-- generator alert goes to the driver first
create or replace function run_automations_driver_hint() returns void language sql as $$ select 1 $$;
