const test = require('node:test');
const assert = require('node:assert');
const ACR = require('../assets/acr-lib.js');
const R = require('../assets/acr-record.js');

const HEAD = ['Unique ID', 'First Name', 'App Review Committee recommends admit?', 'Notes from Admissions'];
const ADA = '2026-TEST-0001';
const BO = '2026-TEST-0002';

// A sheet held as rows, with the API the record functions use.
function sheet(rows, notes = {}) {
  const writes = [];
  return {
    rows, writes, notes,
    async getValues() { return rows.map(r => r.slice()); },
    async getNote(sid, tab, row, col) { return notes[row + '|' + col] || ''; },
    async writeCell(sid, tab, sheetId, row, col, value, note) { writes.push({ row, col, value, note }); rows[row][col] = value; },
  };
}
const start = () => sheet([HEAD, [ADA, 'Ada', '', ''], [BO, 'Bo', '', '']]);
const args = (api, more) => Object.assign({ api, sid: 's', tab: 'Early Action', sheetId: 0, id: ADA, expected: '', decision: 'Admit', chairName: 'Test Chair', text: 'Strong', name: 'Test Chair' }, more);

test('a decision follows the applicant when the rows are reordered', async () => {
  const api = start();
  api.rows.splice(1, 2, api.rows[2], api.rows[1]);
  const res = await R.recordDecision(args(api));
  assert.strictEqual(res.changed, false);
  assert.deepStrictEqual(api.rows.slice(1).map(r => [r[0], r[2]]), [[BO, ''], [ADA, 'Yes']]);
});

test('a note follows the applicant when a row is inserted above', async () => {
  const api = start();
  api.rows.splice(1, 0, ['2026-TEST-0000', 'New', '', '']);
  await R.addNote(args(api));
  assert.deepStrictEqual(api.writes.map(w => w.row), [2]);
  assert.match(api.rows[2][3], /Test Chair \(ACR\): Strong$/);
});

test('nothing is written when the applicant is gone or listed twice', async () => {
  const gone = start();
  gone.rows.splice(1, 1);
  await assert.rejects(R.recordDecision(args(gone)), e => e.refused && /no longer/.test(e.message));
  await assert.rejects(R.addNote(args(gone)), /no longer/);
  const twice = start();
  twice.rows.push([ADA, 'Ada again', '', '']);
  await assert.rejects(R.recordDecision(args(twice)), /more than once/);
  assert.strictEqual(gone.writes.length + twice.writes.length, 0);
});

test('a decision cell that changed is reported, not replaced', async () => {
  const api = start();
  api.rows[1][2] = 'No';
  const res = await R.recordDecision(args(api));
  assert.deepStrictEqual([res.changed, res.current], [true, 'No']);
  assert.strictEqual(api.writes.length, 0);
});

test('the note already on the decision cell is kept', async () => {
  const api = start();
  api.notes['1|2'] = 'Ask about the transcript';
  await R.recordDecision(args(api));
  assert.match(api.writes[0].note, /^Ask about the transcript\nRecorded by Test Chair, /);
});

test('a resent note that is already in the cell is not written again', async () => {
  const api = start();
  await R.addNote(args(api));
  assert.strictEqual((await R.addNote(args(api, { resend: true }))).already, true);
  assert.strictEqual(api.writes.length, 1);
  await R.addNote(args(api));
  assert.strictEqual(ACR.parseNotes(api.rows[1][3]).length, 2);
});

test('next undecided wraps to a skipped applicant', () => {
  const rows = [[ADA, 'Ada', '', ''], [BO, 'Bo', 'Yes', ''], ['2026-TEST-0003', 'Cy', 'Yes', '']];
  assert.strictEqual(ACR.nextUndecidedWrapping(rows, HEAD, 3), 0);
  rows[0][2] = 'No';
  assert.strictEqual(ACR.nextUndecidedWrapping(rows, HEAD, 3), -1);
});

test('the real sheet is shared only with its own domains', () => {
  const cfg = { spreadsheetId: 'real', testSpreadsheetId: 'test', realSheetDomains: ['minerva.edu'] };
  assert.strictEqual(ACR.mayShare('a@minerva.edu', 'real', cfg), true);
  for (const bad of ['a@gmail.com', 'a@minerva.edu.evil.com', 'minerva.edu', 'a@b@minerva.edu']) assert.strictEqual(ACR.mayShare(bad, 'real', cfg), false, bad);
  assert.strictEqual(ACR.mayShare('a@gmail.com', 'test', cfg), true);
});

test('a resent note is written when the cell only holds a longer note that starts the same', async () => {
  const api = start();
  await R.addNote(args(api, { text: 'Strong essays' }));
  assert.strictEqual((await R.addNote(args(api, { resend: true }))).already, false);
  assert.deepStrictEqual(ACR.parseNotes(api.rows[1][3]).map(n => n.text), ['Strong essays', 'Strong']);
});

test('of two rows with one Unique ID, the row the chair chose is shown', () => {
  const rows = [{ id: ADA, sheetRow: 1 }, { id: BO, sheetRow: 2 }, { id: ADA, sheetRow: 3 }];
  assert.strictEqual(ACR.rowIndexOf(rows, ADA, 3), 2);
  assert.strictEqual(ACR.rowIndexOf(rows, BO, 3), 1, 'a moved row is still found by its ID');
  assert.strictEqual(ACR.rowIndexOf(rows, '2026-TEST-0009', 2), -1);
});
