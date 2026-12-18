-- Kriolu app — community replies
-- Lets people reply to each other's posts. Additive: nothing existing is changed, so older versions of the app keep
-- working. Run once in the Supabase SQL Editor (or as a migration).

-- ── TABLES ──────────────────────────────────────────────
create table if not exists public.community_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author text not null default 'You' check (char_length(author) between 1 and 60),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  device_id text not null check (char_length(device_id) between 8 and 64),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists community_replies_post_idx   on public.community_replies (post_id, created_at);
create index if not exists community_replies_user_idx   on public.community_replies (user_id);
create index if not exists community_replies_device_idx on public.community_replies (device_id, created_at);

-- Reports on replies are write-only from the client, like community_reports (only the dashboard can read them)
create table if not exists public.community_reply_reports (
  id uuid primary key default gen_random_uuid(),
  reply_id uuid not null references public.community_replies(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 64),
  user_id uuid default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists community_reply_reports_one_per_device on public.community_reply_reports (reply_id, device_id);
create index if not exists community_reply_reports_user_idx on public.community_reply_reports (user_id);

-- ── ROW LEVEL SECURITY ──────────────────────────────────
alter table public.community_replies enable row level security;
alter table public.community_reply_reports enable row level security;

create policy "public read replies"   on public.community_replies for select using (true);
create policy "public insert replies" on public.community_replies for insert with check (true);
create policy "public insert reply reports" on public.community_reply_reports for insert with check (true);

-- ── SAME WORD FILTER AS POSTS (it reads new.body, so the one function serves both tables) ──
create trigger community_replies_filter_trigger
before insert on public.community_replies
for each row execute function public.community_posts_filter();

-- ── RATE LIMIT: 1 reply per 10 seconds per device ───────
create or replace function public.community_replies_rate_limit() returns trigger as $$
begin
  if exists (
    select 1 from public.community_replies
    where device_id = new.device_id
      and created_at > now() - interval '10 seconds'
  ) then
    raise exception 'Please wait a moment before replying again';
  end if;
  return new;
end;
$$ language plpgsql set search_path = public, pg_temp;

create trigger community_replies_rate_limit_trigger
before insert on public.community_replies
for each row execute function public.community_replies_rate_limit();

-- ── REALTIME ────────────────────────────────────────────
alter publication supabase_realtime add table public.community_replies;

-- ── If sign-in for the community is switched on later ───────────────────────
-- Tighten the two insert policies above the same way community-signin-2-contract.sql does for posts, likes and reports
-- (require auth.uid() = user_id), and set COMMUNITY_REQUIRES_SIGNIN = true in index.html.
