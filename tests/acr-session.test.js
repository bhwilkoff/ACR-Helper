const test = require('node:test');
const assert = require('node:assert');
const C = require('../assets/acr-crypto.js');
const { Session, CHAIR_GONE_MS } = require('../assets/acr-session.js');

function bus() {
  const subs = [];
  const wire = [];
  return {
    wire,
    endpoint() {
      const me = { cb: null };
      subs.push(me);
      return {
        send(text) { wire.push(text); for (const s of subs) if (s !== me && s.cb) setImmediate(() => s.cb(text)); },
        subscribe(cb) { me.cb = cb; },
      };
    },
  };
}

// WebCrypto finishes on another thread, so give it time, not only turns.
async function drain(sessions) {
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 4));
    await Promise.all(sessions.map(s => s.settle()));
  }
}

async function room(n, opts = {}) {
  const keyB64 = C.newGroupKey();
  const groupKey = await C.importGroupKey(keyB64);
  const channel = await C.channelName(keyB64, 'abc-defg-hij');
  const b = bus();
  const people = [];
  for (let i = 0; i < n; i++) {
    const me = { name: i === 0 ? 'Test Chair' : 'Test Member ' + i, email: `t${i}@example.invalid` };
    people.push(new Session(Object.assign({ me, groupKey, channel, transport: b.endpoint() }, opts)));
  }
  return { b, people, groupKey, channel, keyB64 };
}

const APP = { tab: 'Early Action', sheetRow: 4, id: '2026-TEST-0004', n: 4, total: 12 };

test('group envelope round-trips and is bound to key and channel', async () => {
  const k = await C.importGroupKey(C.newGroupKey());
  const k2 = await C.importGroupKey(C.newGroupKey());
  const box = await C.seal(k, { a: 1 }, 'acr-x');
  assert.deepStrictEqual(await C.open(k, box, 'acr-x'), { a: 1 });
  await assert.rejects(C.open(k, box, 'acr-y'));
  await assert.rejects(C.open(k2, box, 'acr-x'));
});

test('channel name depends on key and meeting, never shows either', async () => {
  const key = C.newGroupKey();
  const a = await C.channelName(key, 'abc-defg-hij');
  assert.notStrictEqual(a, await C.channelName(key, 'zzz-zzzz-zzz'));
  assert.notStrictEqual(a, await C.channelName(C.newGroupKey(), 'abc-defg-hij'));
  assert.ok(!a.includes('abc-defg'));
  assert.match(a, /^acr-[0-9a-f]{32}$/);
});

test('a sealed vote opens only with the chair key', async () => {
  const chair = await C.newChairKeys();
  const other = await C.newChairKeys();
  const s = await C.sealVote(chair.publicJwk, { choice: 'Admit' }, 'sid|r1');
  assert.deepStrictEqual(await C.openVote(chair.privateKey, s, 'sid|r1'), { choice: 'Admit' });
  await assert.rejects(C.openVote(other.privateKey, s, 'sid|r1'));
  await assert.rejects(C.openVote(chair.privateKey, s, 'sid|r2'));
});

test('a bad group key is refused', async () => {
  await assert.rejects(C.importGroupKey(btoa('short')));
});

test('votes stay hidden until reveal; the wire carries no names or choices', async () => {
  const { b, people } = await room(3);
  const [chair, m1, m2] = people;
  await chair.start(APP);
  await m1.join(); await m2.join();
  await drain(people);
  assert.strictEqual(m1.view().n, 4);
  await m1.vote('Admit'); await m2.vote('Reject'); await chair.vote('Waitlist');
  await drain(people);
  for (const p of people) {
    const v = p.view();
    assert.deepStrictEqual(v.voters, ['Test Chair', 'Test Member 1', 'Test Member 2']);
    assert.strictEqual(v.revealed, null);
    assert.strictEqual(v.present, 3);
  }
  for (const w of b.wire) assert.ok(!/Admit|Reject|Waitlist|Test Member|Early Action|example\.invalid/.test(w), 'plaintext on the wire');
  await chair.reveal();
  await drain(people);
  assert.deepStrictEqual(m2.view().revealed, [
    { name: 'Test Chair', choice: 'Waitlist', chair: true },
    { name: 'Test Member 1', choice: 'Admit' },
    { name: 'Test Member 2', choice: 'Reject' },
  ]);
});

test('a member who changes their vote counts once, with the last choice', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await m1.vote('Admit'); await drain(people);
  await m1.vote('Discuss'); await drain(people);
  await chair.reveal(); await drain(people);
  assert.deepStrictEqual(m1.view().revealed, [{ name: 'Test Member 1', choice: 'Discuss' }]);
});

test('moving on or voting again clears votes; a stale vote is ignored', async () => {
  const { people, b } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await m1.vote('Admit'); await drain(people);
  const staleVote = b.wire[b.wire.length - 2];
  await chair.goTo({ tab: 'Early Action', sheetRow: 5, n: 5, total: 12 });
  await drain(people);
  assert.strictEqual(m1.view().myVote, null);
  assert.deepStrictEqual(m1.view().voters, []);
  chair.transport.send; // replay the old round's vote into the chair
  await chair._receive(staleVote);
  assert.deepStrictEqual(chair.view().voters, []);
  await m1.vote('Reject'); await drain(people);
  await chair.voteAgain(); await drain(people);
  assert.deepStrictEqual(m1.view().voters, []);
});

test('a late joiner catches up', async () => {
  const { people } = await room(3);
  const [chair, m1, late] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await chair.goTo({ tab: 'Early Action', sheetRow: 9, n: 9, total: 12 }); await drain(people);
  await late.join(); await drain(people);
  assert.strictEqual(late.view().n, 9);
});

test('someone without the group key reads nothing', async () => {
  const { people, b, channel } = await room(2);
  const outsiderKey = await C.importGroupKey(C.newGroupKey());
  const outsider = new Session({ me: { name: 'X', email: 'x@example.invalid' }, groupKey: outsiderKey, channel, transport: b.endpoint() });
  await people[0].start(APP); await drain([...people, outsider]);
  assert.strictEqual(outsider.view(), null);
});

test('only the chair can reveal, move, or record', async () => {
  const { people } = await room(2);
  await people[0].start(APP); await people[1].join(); await drain(people);
  await assert.rejects(people[1].reveal());
  await assert.rejects(people[1].goTo(APP));
  await assert.rejects(people[1].recorded('Admit'));
});

test('presence counts people seen in the last 45 seconds', async () => {
  let t = 1000;
  const { people } = await room(3, { now: () => t });
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  assert.strictEqual(m1.view().present, 3);
  t += 50000;
  await m1.heartbeat(); await drain(people);
  await chair.heartbeat(); await drain(people);
  assert.strictEqual(m1.view().present, 2);
});

test('members who opened before the chair started are counted', async () => {
  const { people } = await room(3);
  const [chair, m1, m2] = people;
  await m1.join(); await m2.join(); await drain(people);
  await chair.start(APP); await drain(people);
  assert.strictEqual(m1.view().present, 3);
});

test('any member can add a note: the chair panel writes it with their name, and every panel re-reads the row', async () => {
  const { people } = await room(3);
  const written = [];
  const [chair, m1, m2] = people;
  chair.onNote = async n => { if (n.text === 'refuse') throw new Error('No'); written.push(n); };
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  const before = m2.view().rowRev;
  const done = m1.sendNote({ tab: APP.tab, applicant: APP.id, text: '  Strong essays  ' });
  await drain(people);
  await done;
  assert.deepStrictEqual(written, [{ tab: APP.tab, applicant: APP.id, text: 'Strong essays', resend: false, from: { email: 't1@example.invalid', name: 'Test Member 1' } }]);
  assert.strictEqual(m2.view().rowRev, before + 1);
  const refused = assert.rejects(m2.sendNote({ tab: APP.tab, applicant: APP.id, text: 'refuse' }), /No/);
  await drain(people);
  await refused;
  await assert.rejects(m1.noted());
  await assert.rejects(chair.sendNote({ tab: APP.tab, sheetRow: APP.sheetRow, text: 'x' }));
  await chair.noted(); await drain(people);
  assert.strictEqual(m1.view().rowRev, before + 2);
});

test('the chair hands the chair to a member: votes carry over sealed, and the new chair has every control', async () => {
  const { people } = await room(3);
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  await m2.vote('Reject'); await chair.vote('Admit'); await drain(people);
  await chair.handOver({ email: 't1@example.invalid', name: 'Test Member 1' }); await drain(people);
  for (const p of people) assert.strictEqual(p.view().chair.email, 't1@example.invalid');
  assert.strictEqual(chair.view().isChair, false);
  assert.strictEqual(m1.view().isChair, true);
  assert.deepStrictEqual(m2.view().voters, ['Test Chair', 'Test Member 2']);
  await assert.rejects(chair.reveal());
  await m1.vote('Waitlist'); await drain(people);
  await m1.reveal(); await drain(people);
  assert.deepStrictEqual(chair.view().revealed, [
    { name: 'Test Chair', choice: 'Admit' }, { name: 'Test Member 1', choice: 'Waitlist', chair: true }, { name: 'Test Member 2', choice: 'Reject' }]);
  await m1.recorded('Waitlist'); await drain(people);
  assert.strictEqual(m2.view().recorded, 'Waitlist');
  await m1.goTo({ tab: APP.tab, sheetRow: 5, n: 5, total: 12 }); await drain(people);
  assert.strictEqual(chair.view().sheetRow, 5);
  await m1.handOver({ email: 't0@example.invalid', name: 'Test Chair' }); await drain(people);
  assert.strictEqual(chair.view().isChair, true);
  assert.strictEqual(m2.view().chair.name, 'Test Chair');
});

test('a member who cannot take the chair declines, and the chair stays chair', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  m1.onOffer = async () => 'their account can only comment on the spreadsheet';
  await chair.start(APP); await m1.join(); await drain(people);
  await chair.handOver({ email: 't1@example.invalid', name: 'Test Member 1' });
  assert.strictEqual(chair.view().offer.email, 't1@example.invalid');
  await drain(people);
  assert.strictEqual(chair.view().isChair, true);
  assert.strictEqual(chair.view().offer, null);
  assert.match(chair.view().offerError, /Test Member 1 can't take the chair: their account can only comment/);
  assert.strictEqual(m1.view().isChair, false);
});

test('only the chair can offer the chair, and an offer from anyone else is ignored', async () => {
  const { people } = await room(3);
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  await assert.rejects(m1.handOver({ email: 't2@example.invalid', name: 'Test Member 2' }));
  await m1._send({ t: 'offer', sid: m1.st.sid, to: { email: 't2@example.invalid', name: 'x' }, from: m1.me }); await drain(people);
  assert.strictEqual(m2.pendingKeys, null);
  assert.strictEqual(chair.view().isChair, true);
});

test('the shared state names the applicant by Unique ID', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  assert.strictEqual(m1.view().id, '2026-TEST-0004');
  await chair.goTo({ tab: APP.tab, sheetRow: 5, id: '2026-TEST-0005', n: 5, total: 12 }); await drain(people);
  assert.strictEqual(m1.view().id, '2026-TEST-0005');
});

test('a silent chair is noticed, and a new session is then accepted even from a slow clock', async () => {
  let t = 1000000;
  const { people } = await room(3, { now: () => t });
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  t += 60000;
  await chair.heartbeat(); await drain(people);
  t += 60000;
  assert.strictEqual(m1.view().chairGone, false, 'a heartbeat counts as being heard');
  t += CHAIR_GONE_MS;
  assert.strictEqual(m1.view().chairGone, true);
  // m2 never saw a state from this clock: it starts "earlier" than the old chair.
  m2.st = null; m2.now = () => 5;
  await m2.start(APP); await drain(people);
  assert.strictEqual(m1.view().chair.email, 't2@example.invalid');
  assert.strictEqual(m1.view().chairGone, false);
});

test('while the chair is heard, an older session cannot take the call', async () => {
  const { people } = await room(3);
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  m2.st = null; m2.now = () => 5;
  await m2.start(APP); await drain(people);
  assert.strictEqual(m1.view().chair.email, 't0@example.invalid');
});

test('whoever saw the last review can start the next one, whatever their clock says', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  m1.now = () => 5;
  await m1.start(APP); await drain(people);
  assert.strictEqual(chair.view().isChair, false);
  assert.strictEqual(chair.view().chair.email, 't1@example.invalid');
});

test('a vote shows as in only once the chair has it, and a lost one is sent again', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  const send = m1.transport.send;
  m1.transport.send = () => {};
  await m1.vote('Admit'); await drain(people);
  assert.strictEqual(m1.view().myVote, 'Admit');
  assert.strictEqual(m1.view().myVoteIn, false);
  m1.transport.send = send;
  await m1.heartbeat(); await drain(people);
  assert.strictEqual(m1.view().myVoteIn, true);
  assert.deepStrictEqual(chair.view().voters, ['Test Member 1']);
});

test('a slow note write does not delay the answer to someone joining', async () => {
  const { people } = await room(3);
  const [chair, m1, late] = people;
  let release;
  chair.onNote = () => new Promise(r => { release = r; });
  await chair.start(APP); await m1.join(); await drain(people);
  const note = m1.sendNote({ tab: APP.tab, applicant: APP.id, text: 'x' });
  for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 4));
  await late.join();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 4)); await late.queue; await chair.queue; }
  assert.strictEqual(late.view().n, 4);
  release(); await drain(people); await note;
});

test('a note sent again with the same id is written once', async () => {
  const { people } = await room(2, { noteWaitMs: 400 });
  const [chair, m1] = people;
  let writes = 0, release;
  chair.onNote = () => new Promise(r => { writes++; release = r; });
  await chair.start(APP); await m1.join(); await drain(people);
  const note = { tab: APP.tab, applicant: APP.id, text: 'x', noteId: 'n1' };
  const first = assert.rejects(m1.sendNote(note), /has not confirmed the note/);
  for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 4));
  await first;
  const again = m1.sendNote(Object.assign({ resend: true }, note));
  for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 4));
  release(); await drain(people);
  const third = m1.sendNote(Object.assign({ resend: true }, note));
  await drain(people);
  await third;
  await again;
  assert.strictEqual(writes, 1);
});

test('a chair whose handover is never taken up gets the chair and the votes back', async () => {
  const { people } = await room(3, { handoffWaitMs: 600 });
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  await m2.vote('Reject'); await drain(people);
  // The new chair's panel closes after accepting: the handoff reaches no one.
  const receive = m1._onHandoff;
  m1._onHandoff = async () => {};
  await chair.handOver({ email: 't1@example.invalid', name: 'Test Member 1' }); await drain(people);
  assert.strictEqual(chair.view().isChair, false);
  await new Promise(r => setTimeout(r, 700));
  await drain(people);
  m1._onHandoff = receive;
  assert.strictEqual(chair.view().isChair, true);
  assert.strictEqual(m2.view().chair.email, 't0@example.invalid');
  assert.match(chair.view().offerError, /did not take the chair/);
  await chair.reveal(); await drain(people);
  assert.deepStrictEqual(m2.view().revealed, [{ name: 'Test Member 2', choice: 'Reject' }]);
});

test('a handover that is taken up is never taken back', async () => {
  const { people } = await room(2, { handoffWaitMs: 600 });
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await chair.handOver({ email: 't1@example.invalid', name: 'Test Member 1' }); await drain(people);
  await new Promise(r => setTimeout(r, 700));
  await drain(people);
  assert.strictEqual(chair.view().isChair, false);
  assert.strictEqual(m1.view().isChair, true);
});

test('after a reconnect the chair sends where the call is', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  const send = chair.transport.send;
  chair.transport.send = () => {};
  await chair.goTo({ tab: APP.tab, sheetRow: 9, id: '2026-TEST-0009', n: 9, total: 12 }); await drain(people);
  chair.transport.send = send;
  assert.strictEqual(m1.view().n, 4);
  await chair.resync(); await drain(people);
  assert.strictEqual(m1.view().n, 9);
});

test('a chair who was offline after handing over does not take the call back', async () => {
  const { people } = await room(3, { handoffWaitMs: 300 });
  const [old, chair, m2] = people;
  await old.start(APP); await chair.join(); await m2.join(); await drain(people);
  const { send } = old.transport;
  const receive = old._receive;
  await old.handOver({ email: 't1@example.invalid', name: 'Test Member 1' });
  // The old chair's connection drops as soon as the handover is sent.
  old.transport.send = text => { send(text); if (old.handing) { old.transport.send = () => {}; old._receive = async () => {}; } };
  await drain(people);
  await chair.goTo({ tab: APP.tab, sheetRow: 9, id: '2026-TEST-0009', n: 9, total: 12 });
  await new Promise(r => setTimeout(r, 400));
  await drain(people);
  assert.strictEqual(chair.view().isChair, true);
  assert.strictEqual(old.view().isChair, true, 'offline, it believes no one took the chair');
  old.transport.send = send; old._receive = receive;
  await old.resync(); await drain(people);
  assert.deepStrictEqual(people.map(p => p.view().isChair), [false, true, false]);
  assert.deepStrictEqual(people.map(p => p.view().id), Array(3).fill('2026-TEST-0009'));
});

test('a changed vote that was lost is not shown as in, and is sent again', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await m1.vote('Admit'); await drain(people);
  assert.strictEqual(m1.view().myVoteIn, true);
  const { send } = m1.transport;
  m1.transport.send = () => {};
  await m1.vote('Reject'); await drain(people);
  assert.strictEqual(m1.view().myVoteIn, false);
  m1.transport.send = send;
  await m1.heartbeat(); await drain(people);
  assert.strictEqual(m1.view().myVoteIn, true);
  await chair.reveal(); await drain(people);
  assert.deepStrictEqual(m1.view().revealed, [{ name: 'Test Member 1', choice: 'Reject' }]);
});

test('a vote the old chair never got is counted when its sender becomes the chair', async () => {
  const { people } = await room(2);
  const [old, m1] = people;
  await old.start(APP); await m1.join(); await drain(people);
  const { send } = m1.transport;
  m1.transport.send = () => {};
  await m1.vote('Admit');
  m1.transport.send = send;
  await old.handOver({ email: 't1@example.invalid', name: 'Test Member 1' }); await drain(people);
  assert.strictEqual(m1.view().myVoteIn, true);
  await m1.reveal(); await drain(people);
  assert.deepStrictEqual(old.view().revealed, [{ name: 'Test Member 1', choice: 'Admit', chair: true }]);
});

test('a note pressed twice while it is being sent is answered both times', async () => {
  const { people } = await room(2, { noteWaitMs: 2000 });
  const [chair, m1] = people;
  let writes = 0;
  chair.onNote = async () => { writes++; };
  await chair.start(APP); await m1.join(); await drain(people);
  const note = { tab: APP.tab, applicant: APP.id, text: 'x', noteId: 'n1' };
  const both = Promise.all([m1.sendNote(note), m1.sendNote(Object.assign({ resend: true }, note))]);
  await drain(people);
  await both;
  assert.strictEqual(writes, 1);
});

test('heartbeats waiting for a connection expire; what the chair does and joining do not', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  const ttls = [];
  for (const p of people) { const { send } = p.transport; p.transport.send = (text, ttl) => { ttls.push(ttl); send(text); }; }
  await m1.join(); await chair.start(APP); await drain(people);
  assert.ok(ttls.length && ttls.every(t => t === undefined), 'join and state are kept');
  ttls.length = 0;
  await m1.heartbeat(); await chair.heartbeat(); await drain(people);
  assert.strictEqual(ttls.filter(t => t > 0).length, 2);
});

test('a record that lands after the chair or the applicant changed marks nobody', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  const round = chair.view().round;
  // The sheet write was still under way when the chair moved on.
  await chair.goTo({ ...APP, sheetRow: APP.sheetRow + 1, n: APP.n + 1 }); await drain(people);
  await chair.recorded('Admit', round); await drain(people);
  assert.strictEqual(m1.view().recorded, null);
  // Or when the chair was handed over.
  const next = chair.view().round;
  await chair.handOver({ email: m1.me.email, name: m1.me.name }); await drain(people);
  assert.strictEqual(chair.view().isChair, false);
  await chair.recorded('Admit', next); await drain(people);
  assert.strictEqual(m1.view().recorded, null);
});

test('the reveal names who did not vote, the chair among them, and not a later joiner', async () => {
  const { people } = await room(3);
  const [chair, m1] = people;
  await chair.start({ tab: 'Early Action', sheetRow: 2, id: '2026-TEST-0001', n: 1, total: 3 }); await drain(people);
  await m1.join(); await people[2].join(); await drain(people);
  await m1.vote('Admit'); await drain(people);
  await chair.reveal(); await drain(people);
  const expected = [{ name: 'Test Chair', chair: true }, { name: 'Test Member 2' }];
  assert.deepStrictEqual(m1.view().missing, expected);
  chair._seen({ name: 'Late Member', email: 'late@example.invalid' });
  await chair._broadcast(); await drain(people);
  assert.deepStrictEqual(m1.view().missing, expected);
});

test('every round is kept in the record, on every panel, through a change of chair', async () => {
  const { people } = await room(3);
  const [chair, m1, m2] = people;
  await chair.start(APP); await m1.join(); await m2.join(); await drain(people);
  await chair.vote('Admit'); await m1.vote('Reject'); await drain(people);
  await chair.reveal(); await drain(people);
  await chair.voteAgain(); await drain(people);
  assert.strictEqual(m2.view().again, true);
  await chair.vote('Admit'); await m1.vote('Admit'); await m2.vote('Admit'); await drain(people);
  await chair.reveal(); await drain(people);
  await chair.recorded('Admit'); await drain(people);
  await chair.handOver({ email: m2.me.email, name: m2.me.name }); await drain(people);
  await m2.goTo({ ...APP, id: '2026-TEST-0005', n: 5 }); await drain(people);
  assert.strictEqual(m2.view().again, false);
  const log = m2.record();
  assert.strictEqual(log.length, 2);
  assert.deepStrictEqual(log.map(e => [e.id, e.votes.length, e.decision, e.chair]), [
    [APP.id, 2, null, 'Test Chair'], [APP.id, 3, 'Admit', 'Test Chair']]);
  assert.deepStrictEqual(log[0].missing, [{ name: 'Test Member 2' }]);
});

test('the chair marks a split vote as discussed and every panel hears it', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await chair.vote('Admit'); await m1.vote('Reject'); await drain(people);
  await chair.reveal(); await drain(people);
  assert.strictEqual(m1.view().discussed, false);
  await chair.discussed(); await drain(people);
  assert.strictEqual(m1.view().discussed, true);
  assert.strictEqual(m1.record()[0].discussed, true);
  await chair.voteAgain(); await drain(people);
  assert.strictEqual(m1.view().discussed, false);
});

test('after a split, voting again and deciding with no vote still needs discussion', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await chair.vote('Admit'); await m1.vote('Reject'); await drain(people);
  await chair.reveal(); await drain(people);
  await chair.voteAgain(); await drain(people);
  await chair.reveal(); await drain(people);
  assert.strictEqual(m1.view().split, true);
});

test('the new chair gets the old chair\'s rounds over its own stale ones, and the noted applicants', async () => {
  const { people } = await room(2);
  const [chair, m1] = people;
  await chair.start(APP); await m1.join(); await drain(people);
  await chair.vote('Admit'); await drain(people);
  await chair.reveal(); await drain(people);
  await chair.recorded('Admit'); await drain(people);
  const round = chair.view().round;
  m1.log.set(round, { ...m1.log.get(round), decision: null, recordedBy: null });
  await chair.goTo({ ...APP, id: '2026-TEST-0005', n: 5 }); await drain(people);
  chair.notedKeys.add('Early Action|2026-TEST-0009');
  await chair.handOver({ email: m1.me.email, name: m1.me.name }); await drain(people);
  assert.deepStrictEqual(m1.record().map(e => [e.decision, e.recordedBy, e.chair]), [['Admit', 'Test Chair', 'Test Chair']]);
  assert.ok(m1.notedKeys.has('Early Action|2026-TEST-0009'));
});
