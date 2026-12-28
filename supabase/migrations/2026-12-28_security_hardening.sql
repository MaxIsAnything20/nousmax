-- Security hardening for NousMax (run once in the Supabase SQL editor).
--
-- 1. Billing columns on public.profiles can only be changed by the server.
--    The browser upserts its own profile row (display name, daily goal,
--    leaderboard opt-in). Without this, a signed-in user could also send
--    { plan: 'pro' } in that upsert and unlock Pro for free.
--
-- 2. public.study_events becomes append-only for users. They can still read
--    and add their own events, but can no longer delete or edit them, which
--    would reset the free daily limit and fake streaks.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Protect billing columns
-- ---------------------------------------------------------------------------
create or replace function public.protect_billing_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  -- Only requests made with a user's (or anonymous) token are restricted.
  -- The webhook uses the service-role key, and the SQL editor has no JWT,
  -- so both can still change billing fields.
  if jwt_role in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.plan                 := 'free';
      new.subscription_status  := null;
      new.lmsq_subscription_id := null;
      new.lmsq_customer_id     := null;
      new.renews_at            := null;
    else
      new.plan                 := old.plan;
      new.subscription_status  := old.subscription_status;
      new.lmsq_subscription_id := old.lmsq_subscription_id;
      new.lmsq_customer_id     := old.lmsq_customer_id;
      new.renews_at            := old.renews_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_billing_columns on public.profiles;
create trigger protect_billing_columns
  before insert or update on public.profiles
  for each row execute function public.protect_billing_columns();

-- ---------------------------------------------------------------------------
-- 2. Make study_events append-only for users
-- ---------------------------------------------------------------------------
drop policy if exists "own_rows" on public.study_events;
drop policy if exists "study_events_select_own" on public.study_events;
drop policy if exists "study_events_insert_own" on public.study_events;

create policy "study_events_select_own" on public.study_events
  for select using (auth.uid() = user_id);

create policy "study_events_insert_own" on public.study_events
  for insert with check (auth.uid() = user_id);

-- No update or delete policy: with RLS on, those are denied for users.

-- ---------------------------------------------------------------------------
-- Check it worked (run while signed in as a normal user in the app, or use
-- the "Run as" role switcher in the SQL editor):
--   update public.profiles set plan = 'pro' where id = auth.uid();
--   select plan from public.profiles where id = auth.uid();   -- still 'free'
--   delete from public.study_events where user_id = auth.uid(); -- 0 rows
-- ---------------------------------------------------------------------------
