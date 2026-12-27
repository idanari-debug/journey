-- v47: his machines and exercises, and the exact sets of a live workout. Only adds; nothing existing changes.
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  muscle text check (muscle in ('chest','back','shoulders','arms','legs','core')),
  per_side boolean not null default false,
  body boolean not null default false,
  photo text check (photo is null or (char_length(photo) <= 60000 and photo like 'data:image/jpeg;base64,%')),
  photo_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index exercises_user on public.exercises(user_id);
alter table public.exercises enable row level security;
create policy own_select on public.exercises for select to authenticated using ((select auth.uid()) = user_id);
create policy own_insert on public.exercises for insert to authenticated with check ((select auth.uid()) = user_id);
create policy own_update on public.exercises for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_delete on public.exercises for delete to authenticated using ((select auth.uid()) = user_id);
create policy require_two_step on public.exercises as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
revoke all on public.exercises from anon, authenticated;
grant select, insert, update, delete on public.exercises to authenticated;
create trigger t_exercises_upd before update on public.exercises for each row execute function public.set_updated_at();
alter table public.workouts add column sets_log jsonb
  constraint workouts_sets_log_check check (sets_log is null or (jsonb_typeof(sets_log) = 'array' and jsonb_array_length(sets_log) <= 60));
