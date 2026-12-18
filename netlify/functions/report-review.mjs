// Netlify function: the app calls this right after someone reports a post or reply, or flags a word or sentence.
// It puts the item in the review queue and runs the check (see moderation-lib.mjs). The page never waits for it.
//
// For a post or reply it only accepts ids that really have a report in the database, so it cannot be used to
// make the AI read arbitrary text. A flagged word or sentence has no database record, so it is capped by size and by
// a daily limit.

import { env, dbConfigured, sb, enqueue, reviewRow, aiChecksToday } from './moderation-lib.mjs';

const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
const json = (status, body, extra) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(extra || {}) } });
const sameSite = (req, origin) => { try { return new URL(origin).host === new URL(req.url).host; } catch (e) { return false; } };
function originAllowed(req) {
  let origin = req.headers.get('origin');
  if (!origin || origin === 'null') { try { origin = req.headers.get('referer') ? new URL(req.headers.get('referer')).origin : ''; } catch (e) { origin = ''; } }
  if (!origin) return false;
  if (sameSite(req, origin)) return true;
  if (APP_ORIGINS.includes(origin) && env('ALLOW_APP_ORIGINS') !== 'false') return true;
  const own = [env('URL'), env('DEPLOY_URL'), env('DEPLOY_PRIME_URL')].filter(Boolean).map((x) => x.replace(/\/$/, ''));
  const extra = (env('ALLOWED_ORIGINS') || '').split(',').map((x) => x.trim().replace(/\/$/, '')).filter(Boolean);
  return own.includes(origin) || extra.includes(origin);
}
function cors(req) {
  const origin = req.headers.get('origin');
  if (!origin || origin === 'null' || sameSite(req, origin) || !originAllowed(req)) return null;
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' };
}

const hits = new Map();
function overCap(ip) {
  const now = Date.now(), recent = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  recent.push(now); hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 3600000)) hits.delete(k);
  return recent.length > 30;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

async function handle(req, context) {
  if (!originAllowed(req)) return json(403, { error: 'Not allowed from this site' });
  if (req.method === 'GET') return json(200, { configured: dbConfigured() });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' }, { Allow: 'GET, POST' });
  if (!dbConfigured()) return json(503, { error: 'Review is not set up on this site' });
  const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || 'unknown';
  if (overCap(ip)) return json(429, { error: 'Too many reports, please slow down' }, { 'Retry-After': '120' });

  const raw = await req.text();
  if (raw.length > 4000) return json(413, { error: 'Too large' });
  let b; try { b = JSON.parse(raw); } catch (e) { return json(400, { error: 'Invalid JSON' }); }
  if (!b || typeof b !== 'object') return json(400, { error: 'Invalid request' });

  try {
    let item;
    if (b.type === 'post' || b.type === 'reply') {
      if (!UUID.test(String(b.id))) return json(400, { error: 'Invalid id' });
      const table = b.type === 'post' ? 'community_posts' : 'community_replies';
      const reports = b.type === 'post' ? `community_reports?post_id=eq.${b.id}&select=id&limit=100` : `community_reply_reports?reply_id=eq.${b.id}&select=id&limit=100`;
      const [found, rep] = await Promise.all([sb(`${table}?id=eq.${b.id}&select=id,author,body&limit=1`), sb(reports)]);
      if (!found.length || !rep.length) return json(404, { error: 'Nothing reported there' });
      item = { dedupe_key: `${b.type}:${b.id}`, item_type: b.type, item_id: b.id, item_text: found[0].body, author: found[0].author, report_count: rep.length };
    } else if (b.type === 'content') {
      const key = clip(b.key, 120), meaning = clip(b.translation, 200), example = clip(b.example, 300), note = clip(b.note, 200);
      if (!key) return json(400, { error: 'Nothing to review' });
      const lang = b.lang === 'portuguese' ? 'Portuguese' : 'Kriolu';
      item = { dedupe_key: 'content:' + lang.toLowerCase() + ':' + key.toLowerCase(), item_type: 'content', item_text: key, context: `${lang} course. Meaning shown: ${meaning || '-'}. Example: ${example || '-'}. Reporter's note: ${note || '-'}` };
    } else return json(400, { error: 'Unknown type' });

    const { row, isNew } = await enqueue(item);
    // The AI runs once per item, and no more than the daily cap; anything over the cap waits for the next sweep
    if (isNew && !row.ai_verdict && (await aiChecksToday()) < (Number(env('MODERATION_DAILY_CAP')) || 60)) await reviewRow(row);
    return json(200, { ok: true });
  } catch (e) {
    console.error('report-review failed', String((e && e.message) || e).slice(0, 300));
    return json(502, { error: 'Could not queue that right now' });
  }
}

export default async (req, context) => {
  if (req.method === 'OPTIONS') {
    const c = cors(req);
    if (!c) return json(403, { error: 'Not allowed from this site' });
    return new Response(null, { status: 204, headers: { ...c, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') || 'Content-Type', 'Access-Control-Max-Age': '600' } });
  }
  const res = await handle(req, context);
  const c = cors(req);
  if (c) for (const k in c) res.headers.set(k, c[k]);
  return res;
};

export const config = {
  path: '/api/report-review',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 20 },
};
