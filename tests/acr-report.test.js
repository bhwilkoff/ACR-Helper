const test = require('node:test');
const assert = require('node:assert');
const R = require('../assets/acr-report.js');

const at = Date.parse('2027-01-05T17:00:00Z');
const log = [
  { round: 'a', at, tab: 'Regular Decision', id: '2026-TEST-0001', chair: 'Test Chair', discussed: false, decision: null, recordedBy: null,
    votes: [{ name: 'Test Chair', choice: 'Admit', chair: true }, { name: 'Test Member', choice: 'Reject' }], missing: [{ name: 'Quiet <Member>' }] },
  { round: 'b', at: at + 60000, tab: 'Regular Decision', id: '2026-TEST-0001', chair: 'Test Chair', discussed: false, decision: 'Waitlist', recordedBy: 'Test Chair',
    votes: [{ name: 'Test Member', choice: 'Waitlist' }], missing: [{ name: 'Test Chair', chair: true }] },
];
const details = new Map([['Regular Decision|2026-TEST-0001', { name: 'Test-Ada Applicant', country: 'Brazil', decisionCell: 'Maybe', notes: [{ label: 'Notes from Admissions', value: 'Jan 5 2027, Test Member (ACR): <b>TEST</b> note' }] }]]);

test('the record holds every round, the chair vote, non-voters, the decision, and the notes', () => {
  const html = R.build({ log, details, made: at + 120000 });
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const want of ['Jan 5, 2027', 'Chair: Test Chair', '1 applicant voted on. Admit 0, Waitlist 1, Reject 0, not recorded 0. Split decisions: 1.',
    'Test Chair (chair) Admit', 'Test Member Reject', 'Did not vote', 'Vote 2, 10:01 AM MT', 'Test Chair (chair) Did not vote',
    'Committee decision: Waitlist , recorded by Test Chair', 'Split decision.', 'Test Member, Jan 5 2027:']) {
    assert.ok(text.includes(want), 'missing: ' + want);
  }
});

test('words from the sheet and from members cannot become markup', () => {
  const html = R.build({ log, details });
  assert.ok(html.includes('Quiet &lt;Member&gt;'));
  assert.ok(html.includes('&lt;b&gt;TEST&lt;/b&gt; note'));
});

test('an applicant who only got a note is in the record', () => {
  const html = R.build({ log: [], details, noted: ['Regular Decision|2026-TEST-0001'] });
  assert.ok(html.includes('Test-Ada Applicant'));
  assert.ok(html.includes('0 applicants voted on'));
});

test('a later look with nothing recorded keeps the decision', () => {
  const again = { ...log[0], round: 'c', at: at + 180000, decision: null };
  const text = R.build({ log: log.concat(again), details }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(text.includes('Waitlist 1, Reject 0, not recorded 0'));
});
