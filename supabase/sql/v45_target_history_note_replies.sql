-- v45 (22.12): (1) target_history: which targets were in force from which day, so a day keeps the score it earned;
-- (2) coach_notes: a visible answer to every note. Additive only. Run before the three functions.
create table public.target_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  from_day date not null,
  targets jsonb not null check (jsonb_typeof(targets) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, from_day)
);
alter table public.target_history enable row level security;
revoke all on public.target_history from public, anon, authenticated;
grant select on public.target_history to authenticated;
grant all on public.target_history to service_role;
create policy own_select on public.target_history for select to authenticated using ((select auth.uid()) = user_id);
create policy require_two_step on public.target_history as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- Written only by this trigger, whoever changes the targets (the app, the coach, a chat). The last change of a day wins.
create or replace function public.log_targets() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' and new.targets is not distinct from old.targets then return new; end if;
  insert into target_history (user_id, from_day, targets)
  values (new.user_id, (now() at time zone 'Asia/Jerusalem')::date, coalesce(new.targets, '{}'::jsonb))
  on conflict (user_id, from_day) do update set targets = excluded.targets, updated_at = now();
  return new;
end $$;
revoke execute on function public.log_targets() from public, anon, authenticated;
create trigger t_settings_targets after insert or update of targets on public.settings for each row execute function public.log_targets();

alter table public.coach_notes add column reply text check (char_length(reply) <= 600);
alter table public.coach_notes add column status text check (status in ('accepted', 'declined', 'waiting'));
alter table public.coach_notes add column replied_at timestamptz;
