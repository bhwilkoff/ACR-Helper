const test = require('node:test');
const assert = require('node:assert');
const ACR = require('../assets/acr-lib.js');

const H = ['Unique ID', 'User ID', 'First Name', 'Last Name', 'Has a Minerva Family Member',
  'Citizenship Country', 'Math Score', 'Overall Score\n(7 and > is above)', 'EFC',
  'App Review Committee recommends admit?', 'Notes from Admissions'];

test('empty, whitespace and NULL cells are left out, label and all', () => {
  const row = ['2026-TEST-0001', '900001', 'Test-Ada', 'Applicant', 'NULL', '  ', '7.5', '8.3', '', '', 'null'];
  const a = ACR.buildApplicant(H, row);
  const labels = a.groups.flatMap(g => g.fields.map(f => f.label));
  assert.deepStrictEqual(labels, ['First Name', 'Last Name', 'Math Score', 'Overall Score']);
  assert.ok(!a.groups.some(g => g.title === 'Notes'));
  assert.ok(!a.groups.some(g => g.title === 'Financial aid'));
});

test('family member shows only when present', () => {
  const row = ['2026-TEST-0001', '900001', 'A', 'B', 'Yes (TEST sibling)'];
  const a = ACR.buildApplicant(H, row);
  assert.strictEqual(a.groups[0].fields[2].value, 'Yes (TEST sibling)');
});

test('columns found by header name, not letter', () => {
  const H2 = ['User ID', 'Math Score', 'Unique ID', 'First Name'];
  const a = ACR.buildApplicant(H2, ['900009', '6.1', '2026-TEST-0009', 'Test-Ivo']);
  assert.strictEqual(a.id, '2026-TEST-0009');
  assert.strictEqual(a.pk, '900009');
  assert.strictEqual(a.groups[0].fields[0].value, 'Test-Ivo');
  assert.ok(a.missing.includes('EFC'));
});

test('links are built from A and B', () => {
  const [o, f, i] = ACR.buildLinks('2026-KDOX-4805', '508301');
  assert.strictEqual(o.url, 'https://www.minerva.edu/admin/application/applicantoverview/?q=2026-KDOX-4805&evaluation_ready_on=All&matriculation_date=All');
  assert.strictEqual(f.url, 'https://www.minerva.edu/admin/applicants/508301?pks=508301');
  assert.strictEqual(i.url, 'https://www.minerva.edu/admin/integrity_check/?unique_id=2026-JXPN-7884'.replace('2026-JXPN-7884', '2026-KDOX-4805'));
});

test('a malformed ID or number gives an error, never a URL', () => {
  const links = ACR.buildLinks('2026-kdox-4805"><x', '50&8');
  assert.ok(links.every(l => !l.url && l.error));
});

test('decisions map to the sheet words Yes / Maybe / No and back', () => {
  assert.strictEqual(ACR.decisionToCell('Admit'), 'Yes');
  assert.strictEqual(ACR.decisionToCell('Waitlist'), 'Maybe');
  assert.strictEqual(ACR.decisionToCell('Reject'), 'No');
  assert.throws(() => ACR.decisionToCell('Discuss'));
  assert.strictEqual(ACR.cellToDecision(' maybe '), 'Waitlist');
  assert.strictEqual(ACR.cellToDecision('Strong yes'), null);
});

test('decision note names the chair and date, nothing about votes', () => {
  const n = ACR.decisionNote('Test Chair', new Date(2026, 10, 20));
  assert.strictEqual(n, 'Recorded by Test Chair, Nov 20 2026 in ACR Helper');
});

test('next undecided skips decided and blank rows', () => {
  const rows = [
    ['2026-TEST-0001', '1', '', '', '', '', '', '', '', 'Yes'],
    ['', '', '', '', '', '', '', '', '', ''],
    ['2026-TEST-0003', '3', '', '', '', '', '', '', '', 'NULL'],
  ];
  assert.strictEqual(ACR.nextUndecided(rows, H, 0), 2);
  assert.strictEqual(ACR.nextUndecided(rows, H, 3), -1);
});

test('header row is found below a title row', () => {
  assert.strictEqual(ACR.findHeaderRow([['Fall 2027'], H]), 1);
  assert.strictEqual(ACR.findHeaderRow([['x']]), -1);
});

test('column letters', () => {
  assert.strictEqual(ACR.columnLetter(0), 'A');
  assert.strictEqual(ACR.columnLetter(27), 'AB');
  assert.strictEqual(ACR.quoteTab("Rob's tab"), "'Rob''s tab'");
});

test('only a plain permission refusal means not shared', () => {
  assert.strictEqual(ACR.refusalKind(403, 'PERMISSION_DENIED', 'The caller does not have permission'), 'noaccess');
  assert.strictEqual(ACR.refusalKind(404, '', 'Requested entity was not found.'), 'noaccess');
  assert.strictEqual(ACR.refusalKind(403, 'ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'Request had insufficient authentication scopes.'), 'scope');
  assert.strictEqual(ACR.refusalKind(403, 'SERVICE_DISABLED', 'Google Sheets API has not been used in project 1 before or it is disabled.'), 'api');
  assert.strictEqual(ACR.refusalKind(500, '', 'boom'), 'other');
});

test('a two-letter citizenship code becomes flag and country name', () => {
  assert.strictEqual(ACR.countryLabel('BR'), '\u{1F1E7}\u{1F1F7} Brazil');
  assert.strictEqual(ACR.countryLabel(' us '), '\u{1F1FA}\u{1F1F8} United States');
  assert.strictEqual(ACR.countryLabel('TEST-Genovia'), 'TEST-Genovia');
  assert.strictEqual(ACR.countryLabel('ZZ'), 'ZZ');
  const H2 = ['Unique ID', 'User ID', 'Citizenship Country', 'Intended Concentration'];
  const a = ACR.buildApplicant(H2, ['2026-TEST-0001', '1', 'IN', 'TEST Natural Sciences']);
  assert.deepStrictEqual(a.groups[0].fields.map(f => f.value), ['\u{1F1EE}\u{1F1F3} India', 'TEST Natural Sciences']);
});

test('notes append on a new line with date and name', () => {
  const d = new Date(2026, 10, 20);
  assert.strictEqual(ACR.appendNote('', 'Strong essay', 'Samantha Maskey', d), 'Nov 20 2026, Samantha Maskey (ACR): Strong essay');
  assert.strictEqual(ACR.appendNote('NULL', 'x', 'A', d), 'Nov 20 2026, A (ACR): x');
  assert.strictEqual(ACR.appendNote('Earlier note.\n', ' Waitlist, revisit ', 'A', d), 'Earlier note.\nNov 20 2026, A (ACR): Waitlist, revisit');
});

test('sheetFor: Minerva accounts get the real sheet, everyone else the TEST copy', () => {
  const cfg = { spreadsheetId: 'REAL', testSpreadsheetId: 'TEST', realSheetDomains: ['minerva.edu', 'minerva.kgi.edu'] };
  assert.strictEqual(ACR.sheetFor('samantha@minerva.edu', cfg), 'REAL');
  assert.strictEqual(ACR.sheetFor('Ben.Wilkoff@Minerva.KGI.edu', cfg), 'REAL');
  assert.strictEqual(ACR.sheetFor('gsmtestuser@marketplacetest.net', cfg), 'TEST');
  assert.strictEqual(ACR.sheetFor('benwilkoff@gmail.com', cfg), 'TEST');
  assert.strictEqual(ACR.sheetFor('someone@notminerva.edu', cfg), 'TEST');
  assert.strictEqual(ACR.sheetFor('', cfg), 'TEST');
  assert.strictEqual(ACR.sheetFor('x@minerva.edu', { spreadsheetId: 'REAL' }), 'REAL');
});

test('retrying: a pick that Google has not finished granting reads after a retry', async () => {
  const slept = [];
  const sleep = ms => { slept.push(ms); return Promise.resolve(); };
  let calls = 0;
  const fn = async () => { calls++; if (calls < 3) { const e = new Error('nf'); e.status = 404; throw e; } return 'sheet'; };
  const retryIf = e => e.status === 404;
  assert.strictEqual(await ACR.retrying(fn, { waits: [1000, 2000, 3000], retryIf, sleep }), 'sheet');
  assert.deepStrictEqual(slept, [1000, 2000]);

  calls = -10; slept.length = 0;
  await assert.rejects(ACR.retrying(fn, { waits: [5, 5], retryIf, sleep }), e => e.status === 404);
  assert.deepStrictEqual(slept, [5, 5]);

  slept.length = 0;
  const other = async () => { const e = new Error('x'); e.status = 500; throw e; };
  await assert.rejects(ACR.retrying(other, { waits: [5, 5], retryIf, sleep }), e => e.status === 500);
  assert.deepStrictEqual(slept, []);
});

test('notes: an ACR line names its writer; hand-typed lines never borrow one', () => {
  const cell = 'TEST typed by hand\n\nsecond paragraph\n' + ACR.appendNote('', 'TEST hello: again', 'Test Member', new Date(2026, 11, 9)) + '\nTEST typed later';
  assert.deepStrictEqual(ACR.parseNotes(cell), [
    { text: 'TEST typed by hand\n\nsecond paragraph' },
    { date: 'Dec 9 2026', by: 'Test Member', text: 'TEST hello: again' },
    { text: 'TEST typed later' },
  ]);
  assert.deepStrictEqual(ACR.parseNotes(''), []);
});

test('only tabs with a Unique ID header can be reviewed', () => {
  const heads = [[['Unique ID', 'Name']], [['User ID', 'Math Score']], [['Title'], ['Unique ID']], []];
  assert.deepStrictEqual(ACR.reviewableTabs(['Early Action', 'Scores', 'Regular Decision', 'Metabase Data'], heads), ['Early Action', 'Regular Decision']);
});

test('the decision in the sheet is said in the committee\u2019s words', () => {
  assert.strictEqual(ACR.sheetStatus({ decisionCell: 'No', decision: 'Reject' }), 'Decided: Reject');
  assert.strictEqual(ACR.sheetStatus({ decisionCell: 'Hold', decision: null }), 'In the sheet: Hold');
});

test('split means no choice has more than half of the votes cast', () => {
  const v = (...c) => c.map(choice => ({ choice }));
  assert.strictEqual(ACR.isSplit(v('Admit', 'Reject')), true);
  assert.strictEqual(ACR.isSplit(v('Admit', 'Admit', 'Reject', 'Waitlist')), true);
  assert.strictEqual(ACR.isSplit(v('Discuss', 'Admit', 'Waitlist')), true);
  assert.strictEqual(ACR.isSplit(v('Admit', 'Admit', 'Reject')), false);
  assert.strictEqual(ACR.isSplit(v('Admit')), false);
  assert.strictEqual(ACR.isSplit([]), false);
});
