-- Base crew is 2 per event; admins add slots when an event needs more.
alter table events alter column needed_crew set default 2;
-- Events still on the old default (3) with no deliberate change move to 2. Two-van events (4+) and
-- anything an admin raised stay as they are.
update events set needed_crew = 2 where needed_crew = 3 and not cancelled;
