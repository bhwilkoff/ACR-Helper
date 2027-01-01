const test = require('node:test');
const assert = require('node:assert');

const env = { CLIENT_ID: 'id', ORIGIN: 'https://acr.example', REDIRECT_URI: 'https://acr.example/cb', GOOGLE_CLIENT_SECRET: 'TEST-client', SESSION_SECRET: 'TEST-session' };
const post = (path, body, origin = env.ORIGIN) => new Request('https://w.example' + path, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body) });

async function withGoogle(answer, fn) {
  const real = global.fetch;
  const sent = [];
  global.fetch = async (url, o) => { sent.push(Object.fromEntries(o.body)); return new Response(JSON.stringify(answer), { status: answer.error ? 400 : 200 }); };
  try { await fn(sent); } finally { global.fetch = real; }
}

test('a code becomes a token and a renewal key the browser cannot read', async () => {
  const { handle } = await import('../worker/src/index.mjs');
  await withGoogle({ access_token: 'a1', expires_in: 3600, scope: 's', refresh_token: 'TEST-refresh' }, async sent => {
    const r = await (await handle(post('/token', { code: 'c', verifier: 'v' }), env, 1000)).json();
    assert.strictEqual(r.access_token, 'a1');
    assert.ok(r.renew && !r.renew.includes('TEST-refresh') && !JSON.stringify(r).includes('TEST-client'));
    assert.strictEqual(sent[0].code_verifier, 'v');
    const again = await handle(post('/renew', { renew: r.renew }), env, 2000);
    assert.strictEqual(again.status, 200);
    assert.strictEqual(sent[1].refresh_token, 'TEST-refresh');
    // Refused after 12 hours, without asking Google.
    assert.strictEqual((await handle(post('/renew', { renew: r.renew }), env, 1000 + 13 * 3600e3)).status, 401);
    assert.strictEqual(sent.length, 2);
  });
});

test('other sites, made-up renewal keys, and Google refusals get nothing', async () => {
  const { handle } = await import('../worker/src/index.mjs');
  await withGoogle({ error: 'invalid_grant' }, async sent => {
    assert.strictEqual((await handle(post('/token', { code: 'c', verifier: 'v' }, 'https://evil.example'), env)).status, 403);
    assert.strictEqual((await handle(post('/renew', { renew: 'abc.def' }), env)).status, 401);
    assert.strictEqual(sent.length, 0);
    assert.strictEqual((await handle(post('/token', { code: 'c', verifier: 'v' }), env)).status, 401);
  });
});

test('a passing fault at Google keeps the renewal key usable', async () => {
  const { handle, seal } = await import('../worker/src/index.mjs');
  const renew = await seal(env.SESSION_SECRET, { t: 'TEST-refresh', until: 10000 });
  await withGoogle({ error: 'internal_failure' }, async () => {
    assert.strictEqual((await handle(post('/renew', { renew }), env, 1)).status, 502);
  });
  await withGoogle({ error: 'invalid_grant' }, async () => {
    assert.strictEqual((await handle(post('/renew', { renew }), env, 1)).status, 401);
  });
});

test('the scheduled ping asks the database in the app config, and a refusal is an error', async () => {
  const { ping } = await import('../worker/src/index.mjs');
  const config = require('node:fs').readFileSync(require('node:path').join(__dirname, '../assets/config.js'), 'utf8');
  const real = global.fetch;
  const asked = [];
  let status = 200;
  global.fetch = async (url, o) => {
    asked.push([url, o.headers && o.headers.apikey]);
    return new Response(url.endsWith('config.js') ? config : '', { status: url.endsWith('config.js') ? 200 : status });
  };
  try {
    await ping({ ORIGIN: 'https://acr.example' });
    assert.strictEqual(asked[0][0], 'https://acr.example/assets/config.js');
    assert.match(asked[1][0], /^https:\/\/[a-z]+\.supabase\.co\/rest\/v1\/rpc\/ping$/);
    assert.ok(asked[1][1]);
    status = 404;
    await assert.rejects(ping({ ORIGIN: 'https://acr.example' }), /ping 404/);
  } finally { global.fetch = real; }
});

test('the alarm starts once and sets the next one before it pings', async () => {
  const { KeepAwake, EVERY_MS } = await import('../worker/src/index.mjs');
  let at = null, sets = 0;
  const storage = { getAlarm: async () => at, setAlarm: async t => { at = t; sets++; } };
  const real = global.fetch;
  global.fetch = async () => { throw new Error('down'); };
  try {
    const keep = new KeepAwake({ storage }, { ORIGIN: 'https://acr.example' });
    await keep.fetch();
    await keep.fetch();
    assert.strictEqual(sets, 1);
    const before = Date.now();
    await assert.rejects(keep.alarm(), /down/);
    assert.ok(at >= before + EVERY_MS);
  } finally { global.fetch = real; }
});
