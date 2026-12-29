-- v49: names an exercise had before a rename or a merge, so its history stays with it. Only adds.
alter table public.exercises add column aka jsonb not null default '[]'::jsonb
  constraint exercises_aka_check check (jsonb_typeof(aka) = 'array' and jsonb_array_length(aka) <= 40);
