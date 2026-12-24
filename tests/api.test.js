const test = require('node:test');
const assert = require('node:assert');

global.window = {};
global.ACR = require('../assets/acr-lib.js');
require('../assets/api.js');
const API = global.window.API;

// Answers each request from `replies`, in order, and keeps what was asked.
function stub(...replies) {
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null });
    const r = replies.shift();
    if (!r) throw new Error('unexpected request: ' + url);
    return { ok: !r.status, status: r.status || 200, json: async () => r.body || {} };
  };
  API.setToken('test-token');
  return calls;
}

test('writing a decision changes the value and note only; a note to the sheet changes the value only', async () => {
  const calls = stub({ body: {} }, { body: {} });
  await API.writeCell('s', 'Early Action', 7, 3, 2, 'Yes', 'Recorded by T');
  await API.writeCell('s', 'Early Action', 7, 3, 4, 'text');
  const [a, b] = calls.map(c => c.body.requests[0].updateCells);
  assert.deepStrictEqual(a.start, { sheetId: 7, rowIndex: 3, columnIndex: 2 });
  assert.strictEqual(a.fields, 'userEnteredValue,note');
  assert.strictEqual(b.fields, 'userEnteredValue');
  assert.ok(!('note' in b.rows[0].values[0]));
});

test('sharing never touches someone already on the sheet', async () => {
  const calls = stub({ body: { permissions: [{ emailAddress: 'Ed@example.invalid', role: 'writer' }] } });
  assert.deepStrictEqual(await API.shareWith('s', 'ed@example.invalid'), { already: true });
  assert.strictEqual(calls.length, 1);
});

test('sharing with someone new adds them as a viewer only', async () => {
  const calls = stub({ body: { permissions: [] } }, { body: {} });
  await API.shareWith('s', 'new@example.invalid');
  assert.strictEqual(calls[1].method, 'POST');
  assert.deepStrictEqual(calls[1].body, { type: 'user', role: 'reader', emailAddress: 'new@example.invalid' });
});

test('the cell note is read from the cell asked for', async () => {
  const calls = stub({ body: { sheets: [{ data: [{ rowData: [{ values: [{ note: 'Kept' }] }] }] }] } }, { body: { sheets: [{ data: [{}] }] } });
  assert.strictEqual(await API.getNote('s', 'Early Action', 3, 2), 'Kept');
  assert.ok(calls[0].url.includes(encodeURIComponent("'Early Action'!C4")));
  assert.strictEqual(await API.getNote('s', 'Early Action', 3, 2), '');
});

test('a refusal keeps its status', async () => {
  stub({ status: 403, body: { error: { message: 'No', status: 'PERMISSION_DENIED' } } });
  await assert.rejects(API.writeCell('s', 't', 0, 1, 1, 'x'), e => e.status === 403 && e.reason === 'PERMISSION_DENIED');
});
