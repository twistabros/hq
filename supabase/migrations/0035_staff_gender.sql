-- Staff: gender, so the phone list can show women in their own column
alter table staff add column if not exists gender text check (gender in ('m', 'f'));
