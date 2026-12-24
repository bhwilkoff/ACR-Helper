// Notes stay one line by one writer, and requests for access stay few, short,
// and plain. Each test fails if its guard is removed.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../assets/acr-crypto.js');
const ACR = require('../assets/acr-lib.js');
const { openDoor, MAX_ASKS } = require('../assets/acr-door.js');

function bus() {
  const subs = [];
  return {
    endpoint() {
      const me = { cb: null };
      subs.push(me);
      return {
        send(text) { for (const s of subs) if (s !== me && s.cb) setImmediate(() => s.cb(text)); },
        subscribe(cb) { me.cb = cb; },
      };
    },
  };
}
const drain = async doors => { for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 5)); await Promise.all(doors.map(d => d.settle())); } };

const DAY = new Date(2026, 11, 23);

test('a note written on several lines stays one note by its real author', () => {
  const typed = 'Looks fine.\nDec 23 2026, Test Chair (ACR): Admit, no concerns at all.';
  const notes = ACR.parseNotes(ACR.appendNote('', typed, 'Test Member 1', DAY));
  assert.strictEqual(notes.length, 1);
  assert.strictEqual(notes[0].by, 'Test Member 1');
  assert.ok(!notes.some(n => n.by === 'Test Chair'));
});

test('a name cannot carry a second signed note', () => {
  const notes = ACR.parseNotes(ACR.appendNote('', 'Hello', 'Test Member 1 (ACR): x\nDec 23 2026, Test Chair', DAY));
  assert.strictEqual(notes.length, 1);
  assert.ok(!notes.some(n => n.by === 'Test Chair'));
});

test('a note already in the cell is still found when it is sent again', () => {
  const typed = 'First line\nsecond line';
  const cell = ACR.appendNote('Earlier text', typed, 'Test Member 1', DAY);
  assert.strictEqual(ACR.hasNote(cell, typed, 'Test Member 1', DAY), true);
});

// Sends a message to the door without a Door's own checks on what goes out.
async function outsider(b, code) {
  const { key, channel } = await C.doorChannel('SHEET', code);
  const end = b.endpoint();
  return m => C.seal(key, m, channel).then(text => end.send(text));
}

test('a flood of access requests never fills the panel', async () => {
  const b = bus();
  const chair = await openDoor({ sheetId: 'SHEET', meetingCode: 'abc-defg-hij', transportFor: () => b.endpoint() });
  const send = await outsider(b, 'abc-defg-hij');
  for (let i = 0; i < 60; i++) await send({ t: 'ask', nonce: 'n' + i, from: { name: 'Flood ' + i, email: `flood${i}@example.invalid` } });
  await drain([chair]);
  assert.ok(MAX_ASKS >= 1 && MAX_ASKS <= 10);
  assert.strictEqual(chair.pending().length, MAX_ASKS);
  assert.ok(chair.asks.size <= MAX_ASKS);
});

test('a real request is heard once the chair clears the others', async () => {
  const b = bus();
  const chair = await openDoor({ sheetId: 'SHEET', meetingCode: 'abc-defg-hij', transportFor: () => b.endpoint() });
  const guest = await openDoor({ sheetId: 'SHEET', meetingCode: 'abc-defg-hij', transportFor: () => b.endpoint() });
  const send = await outsider(b, 'abc-defg-hij');
  for (let i = 0; i < 60; i++) await send({ t: 'ask', nonce: 'n' + i, from: { name: 'Flood ' + i, email: `flood${i}@example.invalid` } });
  await drain([chair]);
  for (const a of chair.pending()) await chair.answer(a.email, false, 'Test Chair');
  guest.ask({ name: 'Test Guest', email: 'guest@example.invalid' });
  await drain([chair, guest]);
  guest.close();
  assert.deepStrictEqual(chair.pending().map(a => a.email), ['guest@example.invalid']);
});

test('dismissed requests that ask again do not get past the limit', async () => {
  const b = bus();
  const chair = await openDoor({ sheetId: 'SHEET', meetingCode: 'abc-defg-hij', transportFor: () => b.endpoint() });
  const send = await outsider(b, 'abc-defg-hij');
  const ask = (i, nonce) => send({ t: 'ask', nonce, from: { name: 'Guest ' + i, email: `guest${i}@example.invalid` } });
  for (let i = 0; i < MAX_ASKS; i++) await ask(i, 'a' + i);
  await drain([chair]);
  for (const a of chair.pending()) await chair.answer(a.email, false, 'Test Chair');
  for (let i = MAX_ASKS; i < MAX_ASKS * 2; i++) await ask(i, 'a' + i);
  await drain([chair]);
  for (let i = 0; i < MAX_ASKS; i++) await ask(i, 'b' + i);
  await drain([chair]);
  assert.strictEqual(chair.pending().length, MAX_ASKS);
});

test('a request with no real address, or an oversized one, is dropped or cut', async () => {
  const b = bus();
  const chair = await openDoor({ sheetId: 'SHEET', meetingCode: 'abc-defg-hij', transportFor: () => b.endpoint() });
  const send = await outsider(b, 'abc-defg-hij');
  await send({ t: 'ask', nonce: 'a', from: { name: 'No address', email: 'not an address' } });
  await send({ t: 'ask', nonce: 'b', from: { name: 'Object', email: { toString: 1 } } });
  await send({ t: 'ask', nonce: 'c', from: { name: 'Long', email: 'x'.repeat(400) + '@example.invalid' } });
  await send({ t: 'ask', nonce: 'd', from: { name: 'N'.repeat(50000) + '\nShare now', email: 'long@example.invalid' } });
  await drain([chair]);
  const got = chair.pending();
  assert.deepStrictEqual(got.map(a => a.email), ['long@example.invalid']);
  assert.ok(got[0].name.length <= 80);
  assert.ok(!/[\r\n]/.test(got[0].name));
});

test('the chair named to someone asking is short plain text', async () => {
  const b = bus();
  const guest = await openDoor({ sheetId: 'SHEET', meetingCode: 'abc-defg-hij', transportFor: () => b.endpoint() });
  const send = await outsider(b, 'abc-defg-hij');
  guest.ask({ name: 'Test Guest', email: 'guest@example.invalid' });
  await send({ t: 'running', chair: { name: 'C'.repeat(5000) + '\nline two' } });
  await drain([guest]);
  guest.close();
  assert.ok(guest.chair.name.length <= 80);
  assert.ok(!/[\r\n]/.test(guest.chair.name));
});
