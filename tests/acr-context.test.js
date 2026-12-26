const test = require('node:test');
const assert = require('node:assert');
const C = require('../assets/acr-context.js');

const H = ['Unique ID', 'Citizenship Country', 'Math Score', 'EFC', 'App Review Committee recommends admit?'];
const tab = rows => ({ headers: H, rows: rows.map(r => ({ r, id: r[0] })) });
const brazil = (n, math, efc, decision) => ['2026-TEST-000' + n, 'BR', String(math), efc, decision || ''];
const POOL_HEAD = ['First Name', 'Application Identification - Identification → Unique ID', 'Primary Citizenship', 'Application Cycle'];

test('a country is read from its code or its English name', () => {
  assert.strictEqual(C.countryCode('br'), 'BR');
  assert.strictEqual(C.countryCode('Brazil'), 'BR');
  assert.strictEqual(C.countryCode("Côte d’Ivoire"), 'CI');
  assert.strictEqual(C.countryCode('Viet Nam'), 'VN');
  assert.strictEqual(C.countryCode('NULL'), null);
  assert.strictEqual(C.REGION_OF.BR, 'Latin America and the Caribbean');
});

test('counts applications in the same cycle, and each committee applicant once', () => {
  const pool = C.parsePool([POOL_HEAD,
    ['a', '2026-TEST-0001', 'Brazil', 'Fall 2027'], ['b', '2026-TEST-0002', 'BR', 'Fall 2027'],
    ['c', '2026-TEST-0003', 'BR', 'Fall 2027'], ['d', '2026-TEST-0009', 'BR', 'Fall 2026'],
    ['e', '2026-TEST-0010', 'Peru', 'Fall 2027'], ['f', '2026-TEST-0001', 'Brazil', 'Fall 2027']]);
  const people = C.parseReviewed([
    tab([brazil(1, 50, '$1,000'), brazil(2, 60, '$3,000', 'Maybe'), brazil(3, 70, '', 'No')]),
    tab([brazil(2, 60, '$3,000', 'Yes')]),
  ]);
  const c = C.contextFor('2026-TEST-0001', pool, people);
  const [country, region] = c.groups;
  assert.deepStrictEqual(country, { name: 'Brazil', applications: 3, reviewed: 3, Admit: 1, Waitlist: 0, Reject: 1, undecided: 1 });
  assert.strictEqual(region.applications, 4);
  // Averages are of the others, never this applicant.
  assert.deepStrictEqual(c.aid[0], { label: 'EFC', self: '$1,000', averages: [{ average: '$3,000', n: 1 }, { average: '$3,000', n: 1 }] });
  assert.strictEqual(c.few, true);
  assert.deepStrictEqual(c.standouts, []);
});

test('stands out only above or below nine in ten of at least five others', () => {
  const rows = [brazil(1, 99, '$500')].concat([2, 3, 4, 5, 6].map(n => brazil(n, 50 + n, '$' + n + '000')));
  const c = C.contextFor('2026-TEST-0001', null, C.parseReviewed([tab(rows)]));
  assert.strictEqual(c.noPool, true);
  assert.strictEqual(c.groups[0].applications, null);
  assert.deepStrictEqual(c.standouts.map(s => [s.label, s.way, s.count, s.of, s.median]), [['Math Score', 'higher', 5, 5, '54'], ['EFC', 'lower', 5, 5, '$4,000']]);
  const four = C.contextFor('2026-TEST-0001', null, C.parseReviewed([tab(rows.slice(0, 5))]));
  assert.deepStrictEqual(four.standouts, []);
});

test('no country, no context', () => {
  const c = C.contextFor('2026-TEST-0001', null, C.parseReviewed([tab([['2026-TEST-0001', '', '1', '', '']])]));
  assert.match(c.none, /no citizenship country/);
});

test('an applicant missing from Metabase is still counted within one cycle', () => {
  const pool = C.parsePool([POOL_HEAD, ['b', '2026-TEST-0002', 'BR', 'Fall 2027'], ['c', '2026-TEST-0008', 'BR', 'Fall 2026'], ['d', '2026-TEST-0009', '', 'Fall 2027']]);
  const c = C.contextFor('2026-TEST-0001', pool, C.parseReviewed([tab([brazil(1, 50, ''), brazil(2, 60, '')])]));
  assert.strictEqual(c.cycle, 'Fall 2027');
  assert.strictEqual(c.groups[0].applications, 1);
  assert.strictEqual(c.unread, 1);
});
