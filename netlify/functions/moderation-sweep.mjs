// Netlify scheduled function: every few hours it catches what the live path missed, for free (no AI call unless an item
// has not been checked yet): reports whose app never reached the server, items still waiting for their AI check
// (for example because the daily cap was reached), and flagged items whose email could not be sent before.

import { dbConfigured, env, sb, enqueue, reviewRow, aiChecksToday, sendEmail, emailFor } from './moderation-lib.mjs';

export default async () => {
  if (!dbConfigured()) return new Response('not set up');
  const out = { queued: 0, checked: 0, emailed: 0 };
  try {
    // 1. Recent reports that are not in the queue yet
    const since = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    for (const [table, col, type, content] of [['community_reports', 'post_id', 'post', 'community_posts'], ['community_reply_reports', 'reply_id', 'reply', 'community_replies']]) {
      const reps = await sb(`${table}?select=${col}&created_at=gte.${since}&limit=200`);
      const ids = [...new Set((reps || []).map((r) => r[col]))];
      for (const id of ids.slice(0, 50)) {
        const key = `${type}:${id}`;
        const have = await sb(`community_moderation?dedupe_key=eq.${encodeURIComponent(key)}&select=id&limit=1`);
        if (have.length) continue;
        const item = await sb(`${content}?id=eq.${id}&select=id,author,body&limit=1`);
        if (!item.length) continue;
        const count = (reps || []).filter((r) => r[col] === id).length;
        await enqueue({ dedupe_key: key, item_type: type, item_id: id, item_text: item[0].body, author: item[0].author, report_count: count });
        out.queued++;
      }
    }
    // 2. Items still waiting for their AI check, within the daily cap
    const cap = Number(env('MODERATION_DAILY_CAP')) || 60;
    let used = await aiChecksToday();
    const waiting = await sb('community_moderation?ai_verdict=is.null&status=eq.new&select=*&order=created_at.asc&limit=10');
    for (const row of waiting || []) {
      if (used >= cap) break;
      await reviewRow(row); used++; out.checked++;
    }
    // 3. Flagged items whose email never went out (email was not set up yet, or failed)
    const unsent = await sb('community_moderation?status=eq.awaiting_decision&emailed_at=is.null&select=*&limit=10');
    for (const row of unsent || []) {
      const sent = await sendEmail(emailFor(row));
      if (sent.sent) { await sb(`community_moderation?id=eq.${row.id}`, { method: 'PATCH', body: { emailed_at: new Date().toISOString() } }); out.emailed++; }
    }
  } catch (e) { console.error('moderation sweep failed', String((e && e.message) || e).slice(0, 300)); }
  console.log('moderation sweep', JSON.stringify(out));
  return new Response(JSON.stringify(out));
};

export const config = { schedule: '17 */3 * * *' };
