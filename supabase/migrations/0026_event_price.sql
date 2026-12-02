-- Run sheet: selling price for the event, free text (e.g. "$12" or "$10 small / $15 large").
alter table events add column if not exists price text;
