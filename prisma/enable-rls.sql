-- Turns on Row Level Security for the meal site's tables.
-- Run once in the Supabase SQL Editor.
--
-- The site connects as the postgres role, which owns these tables and skips
-- RLS, so the site keeps working. Supabase's public API (anon key) can no
-- longer read or change them. Safe to run more than once.

alter table public."Member" enable row level security;
alter table public."Menu" enable row level security;
