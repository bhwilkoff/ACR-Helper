// Keeps a sign-in alive through a long meeting without a second Google window
// (Ben, 2026-12-25). Google gives a renewal key (refresh token) only to a
// holder of the app's client secret, so this does that one job:
//
//   POST /token  { code, verifier }  -> { access_token, expires_in, scope, renew }
//   POST /renew  { renew }           -> { access_token, expires_in }
//
// `renew` is Google's refresh token sealed with a key only this Worker has. It
// lives in the person's own panel, in memory, and is refused after 12 hours.
// Nothing is stored or logged here, and no spreadsheet data ever passes through.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const RENEW_FOR_MS = 12 * 60 * 60 * 1000;

const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function key(secret) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('acr-renew|' + secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(secret, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(secret), new TextEncoder().encode(JSON.stringify(value)));
  return b64(iv) + '.' + b64(box);
}
export async function unseal(secret, text) {
  const [iv, box] = String(text).split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(secret), unb64(box));
  return JSON.parse(new TextDecoder().decode(plain));
}

async function google(env, fields) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(Object.assign({ client_id: env.CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET }, fields)),
  });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
}

export async function handle(request, env, now = Date.now()) {
  const headers = {
    'Access-Control-Allow-Origin': env.ORIGIN,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  };
  const answer = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
  if (request.headers.get('Origin') !== env.ORIGIN) return answer(403, { error: 'origin' });
  if (request.method === 'OPTIONS') return answer(204, null);
  if (request.method !== 'POST') return answer(405, { error: 'method' });
  // 401 makes the panel drop its renewal key, so only a grant Google has
  // ended gets one; a passing fault at Google is worth trying again.
  const refused = g => answer(g.body.error === 'invalid_grant' ? 401 : 502, { error: g.body.error || 'unavailable' });
  const path = new URL(request.url).pathname;
  let body;
  try { body = JSON.parse((await request.text()).slice(0, 4000)); } catch (_) { return answer(400, { error: 'body' }); }

  if (path === '/token') {
    if (!body.code || !body.verifier) return answer(400, { error: 'body' });
    const g = await google(env, { grant_type: 'authorization_code', code: String(body.code), code_verifier: String(body.verifier), redirect_uri: env.REDIRECT_URI });
    if (!g.ok) return refused(g);
    const out = { access_token: g.body.access_token, expires_in: g.body.expires_in, scope: g.body.scope || '' };
    if (g.body.refresh_token) out.renew = await seal(env.SESSION_SECRET, { t: g.body.refresh_token, until: now + RENEW_FOR_MS });
    return answer(200, out);
  }
  if (path === '/renew') {
    let held;
    try { held = await unseal(env.SESSION_SECRET, body.renew); } catch (_) { return answer(401, { error: 'renew' }); }
    if (!(held.until > now)) return answer(401, { error: 'expired' });
    const g = await google(env, { grant_type: 'refresh_token', refresh_token: held.t });
    if (!g.ok) return refused(g);
    return answer(200, { access_token: g.body.access_token, expires_in: g.body.expires_in });
  }
  return answer(404, { error: 'path' });
}

// Supabase pauses a free project whose database sits idle for a week, and this
// app only uses its message relay (decision 025). Throws, so a failed run shows.
export async function ping(env) {
  const get = (url, headers) => fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  // The project's address and public key have one home: the app's own config.
  const config = await (await get(env.ORIGIN + '/assets/config.js')).text();
  const [, url] = config.match(/supabaseUrl: '([^']+)'/) || [];
  const [, key] = config.match(/supabaseKey: '([^']+)'/) || [];
  if (!url || !key) throw new Error('ping: no Supabase address in config.js');
  const r = await get(url + '/rest/v1/rpc/ping', { apikey: key });
  if (!r.ok) throw new Error('ping ' + r.status);
}

// The account's five cron triggers are taken, so one Durable Object wakes itself.
export const EVERY_MS = 4 * 3600e3;
export class KeepAwake {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  // Starts the alarm if none is set; never moves one that is.
  async fetch() {
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + 5000);
    return new Response(null, { status: 204 });
  }
  async alarm() {
    // The next one first, so a failed ping never ends the chain.
    await this.ctx.storage.setAlarm(Date.now() + EVERY_MS);
    await ping(this.env);
  }
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/awake') {
      return env.KEEP.get(env.KEEP.idFromName('one')).fetch(request);
    }
    return handle(request, env);
  },
};
