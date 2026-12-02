-- Staff home address (full), used for drive times; suburb stays as the short display form.
alter table staff add column if not exists address text not null default '';
