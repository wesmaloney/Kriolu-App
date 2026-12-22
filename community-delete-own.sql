-- Kriolu app — delete your own post or reply, without a function that has full database rights
-- Additive and safe to run on the live database, and safe to run twice. Run once in the Supabase SQL
-- Editor (or as a migration), AFTER community-moderation.sql: it replaces the function made there.
--
-- Why: community_delete_own was SECURITY DEFINER, so whoever called it ran it with the owner's rights,
-- past row level security (Supabase security warnings 0028 and 0029). It now runs with the caller's own
-- rights, and the two policies below are what decide. The app calls it exactly as before.
--
-- It stays open to signed-out people on purpose: posting does not need an account yet, so asking for one
-- here would leave most authors unable to delete what they wrote.

-- ── 1. Only the author can delete ───────────────────────
-- Author = the device whose secret hashes to owner_hash, or the signed-in account that wrote it.
-- app.owner_secret is set by the function below, for that one request only. Without it nobody matches.
drop policy if exists "authors delete their own posts" on public.community_posts;
create policy "authors delete their own posts" on public.community_posts for delete to anon, authenticated
  using (
    owner_hash = encode(sha256(convert_to(nullif(current_setting('app.owner_secret', true), ''), 'utf8')), 'hex')
    or user_id = (select auth.uid())
  );

drop policy if exists "authors delete their own replies" on public.community_replies;
create policy "authors delete their own replies" on public.community_replies for delete to anon, authenticated
  using (
    owner_hash = encode(sha256(convert_to(nullif(current_setting('app.owner_secret', true), ''), 'utf8')), 'hex')
    or user_id = (select auth.uid())
  );

-- ── 2. The function, now with the caller's own rights ───
-- The author check is repeated here so that it also holds for a caller that skips the policies (the service key).
create or replace function public.community_delete_own(p_kind text, p_id uuid, p_secret text)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  h text := encode(sha256(convert_to(nullif(p_secret, ''), 'utf8')), 'hex');   -- null without a secret, so it matches nothing
  n int := 0;
begin
  if p_kind is null or p_kind not in ('post', 'reply') then return false; end if;
  if h is null and auth.uid() is null then return false; end if;
  perform set_config('app.owner_secret', coalesce(p_secret, ''), true);
  if p_kind = 'post' then
    delete from public.community_posts where id = p_id and (owner_hash = h or user_id = auth.uid());
  else
    delete from public.community_replies where id = p_id and (owner_hash = h or user_id = auth.uid());
  end if;
  get diagnostics n = row_count;
  perform set_config('app.owner_secret', '', true);
  return n > 0;
end;
$$;
revoke all on function public.community_delete_own(text, uuid, text) from public;
grant execute on function public.community_delete_own(text, uuid, text) to anon, authenticated;
