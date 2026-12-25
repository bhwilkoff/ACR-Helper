const test = require('node:test');
const assert = require('node:assert');
const { Keeper } = require('../assets/acr-keeper.js');

const VALUES = [['Unique ID', 'First Name', 'Last Name', 'Notes from Admissions'], ['2026-TEST-0001', 'Test-Ada', 'Applicant', 'TEST note']];
function drive() {
  const files = [];
  return {
    files,
    async findFiles(k, v) { return files.filter(f => f.props[k] === v).map(f => ({ id: f.id, appProperties: f.props })); },
    async readFile(id) { return JSON.parse(files.find(f => f.id === id).body); },
    async saveFile(f) {
      let had = files.find(x => x.id === f.id);
      if (!had) files.push(had = { id: 'f' + files.length, props: f.props });
      had.body = f.body; had.name = f.name;
      return { id: had.id, webViewLink: 'https://docs.google.com/document/d/' + had.id };
    },
    async getValues() { return VALUES; },
  };
}
const entry = (round, at) => ({ round, at, tab: 'Early Action', id: '2026-TEST-0001', chair: 'Test Chair', votes: [{ name: 'Test Chair', choice: 'Admit', chair: true }], missing: [], decision: null });
const keeper = (api, log) => new Keeper({ api, sid: 's', key: 'k', log: () => log, merge: es => { for (const e of es) if (!log.some(x => x.round === e.round)) log.push(e); }, now: () => 5 });

test('saves one data file and one report, and only when something changed', async () => {
  const api = drive();
  const log = [];
  const k = keeper(api, log);
  assert.strictEqual(await k.save(), null);
  assert.strictEqual(api.files.length, 0);
  log.push(entry('a', 1));
  const link = await k.save();
  assert.strictEqual(api.files.length, 2);
  assert.match(link, /docs\.google\.com/);
  api.files[1].body = 'untouched';
  await k.save();
  assert.strictEqual(api.files[1].body, 'untouched');
  log.push(entry('b', 2));
  await k.save();
  assert.strictEqual(api.files.length, 2);
  assert.ok(api.files[1].body.includes('Vote 2') && api.files[1].body.includes('TEST note'));
});

test('a reloaded panel carries on from the saved record instead of replacing it', async () => {
  const api = drive();
  const first = keeper(api, [entry('a', 1)]);
  first.note('Early Action', '2026-TEST-0001');
  await first.save();
  const log = [entry('b', 2)];
  const again = keeper(api, log);
  await again.save();
  assert.deepStrictEqual(log.map(e => e.round).sort(), ['a', 'b']);
  assert.strictEqual(api.files.length, 2);
  assert.strictEqual(JSON.parse(api.files[0].body).log.length, 2);
});

test('a second note on the same applicant reaches the report', async () => {
  const api = drive();
  const k = keeper(api, [entry('a', 1)]);
  k.note('Early Action', '2026-TEST-0001');
  await k.save();
  api.files[1].body = 'stale';
  k.note('Early Action', '2026-TEST-0001');
  await k.save();
  assert.ok(api.files[1].body.includes('TEST note'));
});
