-- Kriolu app — community moderation: delete your own posts, hide flagged items, review queue
-- Additive and safe to run on the live database. Run once in the Supabase SQL Editor (or as a migration).

-- ── 1. Owner proof and hiding ───────────────────────────
-- owner_hash is the SHA-256 of a random secret that only the author's device knows. It is public (it only identifies
-- "the same author"), but deleting needs the secret itself, which never leaves that device except to delete.
alter table public.community_posts   add column if not exists owner_hash text check (owner_hash is null or char_length(owner_hash) = 64);
alter table public.community_replies add column if not exists owner_hash text check (owner_hash is null or char_length(owner_hash) = 64);
-- hidden = removed after review: not shown to anyone, but kept so it can be restored
alter table public.community_posts   add column if not exists hidden boolean not null default false;
alter table public.community_posts   add column if not exists hidden_at timestamptz;
alter table public.community_replies add column if not exists hidden boolean not null default false;
alter table public.community_replies add column if not exists hidden_at timestamptz;

drop policy if exists "public read posts" on public.community_posts;
create policy "public read posts" on public.community_posts for select using (not hidden);
drop policy if exists "public read replies" on public.community_replies;
create policy "public read replies" on public.community_replies for select using (not hidden);

-- ── 2. Delete your own post or reply ────────────────────
-- Replaced since by community-delete-own.sql (no full database rights). If you run this file again, run that one after it.
-- Only the owner can: the secret must hash to the stored owner_hash (or the signed-in user must be the author).
create or replace function public.community_delete_own(p_kind text, p_id uuid, p_secret text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  h text := encode(sha256(convert_to(coalesce(p_secret, ''), 'utf8')), 'hex');
  n int := 0;
begin
  if coalesce(p_secret, '') = '' and auth.uid() is null then return false; end if;
  if p_kind = 'post' then
    delete from public.community_posts
     where id = p_id and ((owner_hash is not null and owner_hash = h) or (user_id is not null and user_id = auth.uid()));
  elsif p_kind = 'reply' then
    delete from public.community_replies
     where id = p_id and ((owner_hash is not null and owner_hash = h) or (user_id is not null and user_id = auth.uid()));
  else
    return false;
  end if;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.community_delete_own(text, uuid, text) from public;
grant execute on function public.community_delete_own(text, uuid, text) to anon, authenticated;

-- ── 3. Review queue (only the server's service key can read or write it) ──
create table if not exists public.community_moderation (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,                 -- 'post:<id>', 'reply:<id>' or 'content:<word>'
  item_type text not null check (item_type in ('post', 'reply', 'content')),
  item_id uuid,                                     -- the post or reply; null for a reported word or sentence
  item_text text not null,                          -- what was reported, as it was when reported
  author text,
  context text,                                     -- for a reported word: its meaning, example and the reporter's note
  report_count int not null default 1,
  ai_verdict text check (ai_verdict in ('ok', 'flag', 'error')),
  ai_issues text[] not null default '{}',          -- inappropriate, inaccurate, unsure, spam, personal_info
  ai_summary text,
  status text not null default 'new' check (status in ('new', 'awaiting_decision', 'removed', 'kept', 'confirmed', 'dismissed')),
  emailed_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists community_moderation_status_idx on public.community_moderation (status, created_at);
alter table public.community_moderation enable row level security;
-- no policies on purpose: the anon key cannot see or change anything here
