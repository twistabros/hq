-- Staff: date of birth (HQ shows the age next to it)
alter table staff add column if not exists dob date;
