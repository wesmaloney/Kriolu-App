// Netlify function: deletes the signed-in person's account (Settings, Account, "Delete my account").
//
// Only the person themselves can do it: the request must carry their own sign-in token, the sign-in service says whose
// token it is, and that account, and no other, is deleted. Nothing in the request can name an account.
//
// What goes: the saved copy of their progress, the posts and replies they wrote while signed in (with their copies in the
// review queue), their likes and reports, and the account itself with its email address. What stays: progress on the
// person's own phone, and posts written while signed out, which are not tied to an account.
//
// Uses SUPABASE_SERVICE_ROLE_KEY, already set for the moderation functions (see moderation-lib.mjs).

import { env, dbConfigured, sb, SB_URL } from './moderation-lib.mjs';

const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
const json = (status, body, extra) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(extra || {}) } });
const sameSite = (req, origin) => { try { return new URL(origin).host === new URL(req.url).host; } catch (e) { return false; } };
function originAllowed(req) {
  const origin = req.headers.get('origin');
  if (!origin || origin === 'null') return false;
  if (sameSite(req, origin)) return true;
  if (APP_ORIGINS.includes(origin) && env('ALLOW_APP_ORIGINS') !== 'false') return true;
  const own = [env('URL'), env('DEPLOY_URL'), env('DEPLOY_PRIME_URL')].filter(Boolean).map((x) => x.replace(/\/$/, ''));
  const extra = (env('ALLOWED_ORIGINS') || '').split(',').map((x) => x.trim().replace(/\/$/, '')).filter(Boolean);
  return own.includes(origin) || extra.includes(origin);
}
function cors(req) {
  const origin = req.headers.get('origin');
  if (!originAllowed(req) || sameSite(req, origin)) return null;
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function auth(path, token, method = 'GET') {
  return fetch(SB_URL() + '/auth/v1/' + path, {
    method,
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(15000),
  });
}

async function handle(req) {
  if (!originAllowed(req)) return json(403, { error: 'Not allowed from this site' });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (!dbConfigured()) return json(503, { error: 'Deleting accounts is not set up on this site' });
  const token = (/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers.get('authorization') || '') || [])[1];
  if (!token) return json(401, { error: 'Please sign in again' });
  const raw = await req.text();
  let b; try { b = JSON.parse(raw.slice(0, 200)); } catch (e) { b = null; }
  if (!b || b.confirm !== 'delete my account') return json(400, { error: 'Not confirmed' });

  try {
    const who = await auth('user', token);
    if (who.status === 401 || who.status === 403) return json(401, { error: 'Please sign in again' });
    if (!who.ok) throw new Error('sign-in service ' + who.status);
    const id = String((await who.json()).id || '');
    // The service key is a valid token too, but not a person's: no id, so it stops here
    if (!UUID.test(id)) return json(401, { error: 'Please sign in again' });

    // The account goes last, so a failure on the way leaves the person signed in and able to try again
    const gone = [];
    for (const table of ['community_replies', 'community_posts']) {
      const rows = await sb(`${table}?user_id=eq.${id}&select=id`, { method: 'DELETE', prefer: 'return=representation' });
      for (const r of rows || []) if (UUID.test(r.id)) gone.push(r.id);
    }
    for (let i = 0; i < gone.length; i += 100) await sb(`community_moderation?item_id=in.(${gone.slice(i, i + 100).join(',')})`, { method: 'DELETE' });
    // Progress, likes and reports go with the account (on delete cascade)
    const del = await auth('admin/users/' + id, env('SUPABASE_SERVICE_ROLE_KEY'), 'DELETE');
    if (!del.ok && del.status !== 404) throw new Error('delete ' + del.status);
    return json(200, { ok: true });
  } catch (e) {
    console.error('delete-account failed', String((e && e.message) || e).slice(0, 200));
    return json(502, { error: 'Could not delete the account right now' });
  }
}

export default async (req) => {
  const c = cors(req);
  if (req.method === 'OPTIONS') {
    if (!c) return json(403, { error: 'Not allowed from this site' });
    return new Response(null, { status: 204, headers: { ...c, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '600' } });
  }
  const res = await handle(req);
  if (c) for (const k in c) res.headers.set(k, c[k]);
  return res;
};

export const config = {
  path: '/api/delete-account',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 5 },
};
