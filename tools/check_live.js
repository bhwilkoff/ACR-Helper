// Can the committee hold a call right now? Run daily (.github/workflows/live.yml)
// so a paused realtime project or a refused sign-in secret is seen before a
// meeting, not in it. No spreadsheet data is read.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
globalThis.window = globalThis;
for (const f of ['assets/config.js', 'assets/realtime.js']) eval(fs.readFileSync(path.join(root, f), 'utf8'));
const SITE = 'https://acr.humanshaped.org';
const timed = () => ({ signal: AbortSignal.timeout(20000) });

async function pages() {
  for (const p of ['/addon/', '/addon/stage/', '/assets/config.js']) {
    const r = await fetch(SITE + p, timed());
    if (!r.ok) throw new Error(`${p} answered ${r.status}`);
  }
}

// A made-up code is refused as invalid_grant only while Google accepts the
// helper's client secret; a bad secret answers invalid_client.
async function signIn() {
  const r = await fetch(ACR_CONFIG.authUrl + '/token', Object.assign({
    method: 'POST', headers: { Origin: SITE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'health-check', verifier: 'health-check' }),
  }, timed()));
  const { error } = await r.json();
  if (error !== 'invalid_grant') throw new Error(`answered ${r.status} ${error}`);
}

// Two panels: what one sends, the other must receive.
function channel() {
  return new Promise((resolve, reject) => {
    const topic = 'health-' + Math.random().toString(36).slice(2);
    const a = ACRRealtime.connect(topic), b = ACRRealtime.connect(topic);
    const done = err => { clearInterval(send); clearTimeout(limit); a.close(); b.close(); err ? reject(err) : resolve(); };
    const limit = setTimeout(() => done(new Error(`no message crossed (${a.state}, ${a.lastError}; ${b.state}, ${b.lastError})`)), 30000);
    b.subscribe(text => { if (text === topic) done(); });
    const send = setInterval(() => { if (a.state === 'joined' && b.state === 'joined') a.send(topic); }, 500);
  });
}

// One retry, so a passing network fault does not send an email.
async function twice(check) {
  try { await check(); }
  catch (_) { await new Promise(r => setTimeout(r, 30000)); await check(); }
}

(async () => {
  let failed = 0;
  for (const [name, check] of [['live pages', pages], ['sign-in helper', signIn], ['live channel', channel]]) {
    try { await twice(check); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  process.exit(failed ? 1 : 0);
})();
