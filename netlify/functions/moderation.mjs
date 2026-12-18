// Netlify function: the page behind the link in a review email. Shows what was flagged and lets the owner decide:
//   a post or reply: "Remove it" (hides it; nobody sees it, and it can be restored) or "Keep it" (shows it again)
//   a reported word or sentence: "Confirm the problem" or "Dismiss"
// The link is signed (see moderation-lib.mjs), so only someone holding an email link can open it, and the decision is
// a button press (POST), never a plain link click, so mail scanners that open links cannot decide anything.

import { env, sb, dbConfigured, verifySig, signId, esc } from './moderation-lib.mjs';

const page = (status, title, body) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:Arial,sans-serif;background:#faf4ea;color:#222;margin:0;padding:20px}main{max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:20px;box-shadow:0 2px 12px rgba(0,0,0,.08)}
blockquote{margin:12px 0;padding:10px 14px;background:#f4f4f4;border-left:4px solid #c2451a;white-space:pre-wrap}.m{color:#666;font-size:14px}button{border:0;border-radius:8px;padding:13px 18px;font-size:16px;font-weight:bold;cursor:pointer;margin:6px 8px 0 0;color:#fff}
.rm{background:#c2451a}.ok{background:#0a4d68}.tag{display:inline-block;background:#eee;border-radius:99px;padding:3px 10px;font-size:13px;margin-right:6px}</style></head><body><main>${body}</main></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' } });

const STATUS_WORDS = { new: 'not checked yet', awaiting_decision: 'waiting for your decision', removed: 'removed (hidden)', kept: 'kept (visible)', confirmed: 'problem confirmed', dismissed: 'dismissed' };
const TABLES = { post: 'community_posts', reply: 'community_replies' };

function view(row, note) {
  const isContent = row.item_type === 'content';
  const what = row.item_type === 'post' ? 'Post' : row.item_type === 'reply' ? 'Reply' : 'Reported word or sentence';
  const t = signId(row.id);
  const buttons = isContent
    ? `<button class="rm" name="decision" value="confirm">Confirm the problem</button><button class="ok" name="decision" value="dismiss">Dismiss</button>`
    : `<button class="rm" name="decision" value="remove">Remove it</button><button class="ok" name="decision" value="keep">Keep it</button>`;
  return `<h2 style="margin-top:0">${esc(what)}</h2>
    ${note ? `<p style="background:#e7f4ee;border-radius:8px;padding:10px 12px"><b>${esc(note)}</b></p>` : ''}
    <div>${(row.ai_issues || []).map((i) => `<span class="tag">${esc(i)}</span>`).join('')}<span class="tag">${esc(STATUS_WORDS[row.status] || row.status)}</span><span class="tag">${row.report_count} report${row.report_count === 1 ? '' : 's'}</span></div>
    <blockquote>${esc(row.item_text)}</blockquote>
    ${row.author ? `<div class="m">By ${esc(row.author)}</div>` : ''}${row.context ? `<div class="m">${esc(row.context)}</div>` : ''}
    <p><b>AI note:</b> ${esc(row.ai_summary || 'none')}</p>
    <form method="post" action="/api/moderation"><input type="hidden" name="id" value="${esc(row.id)}"><input type="hidden" name="t" value="${esc(t)}">${buttons}</form>
    <p class="m">${isContent ? 'Confirming only marks it for fixing in the lesson; nothing in the app changes by itself.' : 'Removing hides it for everyone and can be undone here at any time.'}</p>`;
}

export default async (req) => {
  if (!dbConfigured() || !env('MODERATION_SECRET')) return page(503, 'Not set up', '<h2>Review is not set up yet</h2><p>The site needs its review settings first.</p>');
  const url = new URL(req.url);
  try {
    if (req.method === 'GET') {
      const id = url.searchParams.get('id') || '', t = url.searchParams.get('t') || '';
      if (!/^[0-9a-f-]{36}$/i.test(id) || !verifySig(id, t)) return page(403, 'Not allowed', '<h2>This link is not valid</h2>');
      const rows = await sb(`community_moderation?id=eq.${id}&select=*&limit=1`);
      if (!rows.length) return page(404, 'Not found', '<h2>That item was not found</h2>');
      return page(200, 'Kriolu review', view(rows[0]));
    }
    if (req.method === 'POST') {
      // Refuse a request that a browser says came from another site. The page sends no referrer (see page()), and a browser
      // then labels its own form post "Origin: null", so that label is accepted: the signed link below is what keeps outsiders
      // from deciding anything, because only someone holding the email link has it.
      const origin = req.headers.get('origin'), fetchSite = req.headers.get('sec-fetch-site');
      if (fetchSite === 'cross-site') return page(403, 'Not allowed', '<h2>Not allowed</h2>');
      if (origin && origin !== 'null') { let same = false; try { same = new URL(origin).host === url.host; } catch (e) {} if (!same) return page(403, 'Not allowed', '<h2>Not allowed</h2>'); }
      const form = new URLSearchParams(await req.text());
      const id = form.get('id') || '', t = form.get('t') || '', decision = form.get('decision') || '';
      if (!/^[0-9a-f-]{36}$/i.test(id) || !verifySig(id, t)) return page(403, 'Not allowed', '<h2>This link is not valid</h2>');
      const rows = await sb(`community_moderation?id=eq.${id}&select=*&limit=1`);
      if (!rows.length) return page(404, 'Not found', '<h2>That item was not found</h2>');
      const row = rows[0], now = new Date().toISOString();
      let status, note;
      if (row.item_type === 'content') {
        if (decision === 'confirm') { status = 'confirmed'; note = 'Marked as a real problem to fix in the lesson.'; }
        else if (decision === 'dismiss') { status = 'dismissed'; note = 'Dismissed.'; }
        else return page(400, 'Bad request', '<h2>Unknown choice</h2>');
      } else {
        const hide = decision === 'remove';
        if (!hide && decision !== 'keep') return page(400, 'Bad request', '<h2>Unknown choice</h2>');
        await sb(`${TABLES[row.item_type]}?id=eq.${row.item_id}`, { method: 'PATCH', body: { hidden: hide, hidden_at: hide ? now : null } });
        status = hide ? 'removed' : 'kept';
        note = hide ? 'Removed: it is hidden for everyone.' : 'Kept: it is visible.';
      }
      const up = await sb(`community_moderation?id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation', body: { status, decided_at: now, updated_at: now } });
      return page(200, 'Kriolu review', view(up[0] || { ...row, status }, note));
    }
    return page(405, 'Not allowed', '<h2>Not allowed</h2>');
  } catch (e) {
    console.error('moderation page failed', String((e && e.message) || e).slice(0, 300));
    return page(502, 'Try again', '<h2>Something went wrong</h2><p>Please try again in a moment.</p>');
  }
};

export const config = { path: '/api/moderation' };
