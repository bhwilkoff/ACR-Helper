// The meeting record as a document (Ben, 2026-12-25): every round of votes,
// who did not vote, how the chair voted, the decision recorded, and the notes.
// Built as HTML that Google Drive turns into a Doc in the chair's own Drive.
(function (root) {
  const ACR = typeof module !== 'undefined' && module.exports ? require('./acr-lib.js') : root.ACR;

  const esc = s => String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const day = t => { const d = new Date(t); return `${ACR.MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
  const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Denver' }) + ' MT';

  // Obsidian, gold, and warm gray, as the add-on wears them (decision 012 keeps
  // Minerva's name and logo off the product, so the record is ACR's).
  const FONT = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;";
  const GOLD = '#f0b91e', GRAY = '#f2f2f2', TEXT2 = '#5a5550', LINE = '#d2cdc8';
  const COLORS = { Admit: '#146c2e', Waitlist: '#8a5a00', Reject: '#b3261e', Discuss: '#5a5550' };

  const p = (text, style) => `<p style="${FONT}margin:0 0 4pt;${style || ''}">${text}</p>`;
  const h = (n, text, style) => `<h${n} style="${FONT}color:#000000;${style || ''}">${text}</h${n}>`;
  const cell = (text, style) => `<td style="border:1px solid ${LINE};padding:4pt 6pt;vertical-align:top;${style || ''}">${p(text, 'margin:0;font-size:10pt;')}</td>`;
  const table = (head, rows) => `<table style="border-collapse:collapse;width:100%;margin:4pt 0 10pt;">` +
    `<tr>${head.map(t => cell(`<b>${esc(t)}</b>`, `background-color:${GRAY};`)).join('')}</tr>` +
    rows.map(r => `<tr>${r.map(c => cell(c)).join('')}</tr>`).join('') + '</table>';
  const choice = c => `<span style="color:${COLORS[c]};"><b>${c}</b></span>`;
  const counts = votes => { const t = ACR.tally(votes); return ACR.VOTES.filter(c => t[c]).map(c => `${c} ${t[c]}`).join(', ') || 'No votes'; };

  // log: the session's record. Grouped by applicant, in the order first voted on.
  function byApplicant(log) {
    const map = new Map();
    for (const e of log.slice().sort((a, b) => a.at - b.at)) {
      const key = e.tab + '|' + e.id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    }
    return map;
  }

  // details: Map of "tab|id" -> { name, country, decisionCell, notes: [{ label, value }] }
  // noted: keys of applicants who got a note but no vote.
  function build({ log, details, noted, title, made }) {
    const groups = byApplicant(log);
    for (const key of noted || []) if (!groups.has(key)) groups.set(key, []);
    const chairs = [...new Set(log.map(e => e.chair))];
    const members = [...new Set(log.flatMap(e => e.votes.concat(e.missing).map(v => v.name)))].sort();
    const made_ = made || Date.now();
    const start = log.length ? Math.min(...log.map(e => e.at)) : made_;

    const outcome = { Admit: 0, Waitlist: 0, Reject: 0, 'Not recorded': 0 };
    let split = 0;
    const summary = [];
    const sections = [];
    for (const [key, rounds] of groups) {
      const [tab, id] = key.split('|');
      const d = details.get(key) || { name: '', notes: [] };
      const last = rounds[rounds.length - 1];
      // A second look with nothing recorded leaves the earlier decision standing.
      const recorded = rounds.filter(r => r.decision).pop();
      const decision = recorded && recorded.decision;
      const wasSplit = rounds.some(r => r.split || ACR.isSplit(r.votes));
      if (rounds.length) {
        outcome[decision || 'Not recorded']++;
        if (wasSplit) split++;
        summary.push([esc(d.name || id), esc(id), decision ? choice(decision) : 'Not recorded', esc(counts(last.votes)), wasSplit ? 'Yes' : '']);
      }
      let s = h(2, esc(d.name || id), `border-bottom:2px solid ${GOLD};padding-bottom:2pt;`);
      s += p(esc([id, tab, d.country].filter(Boolean).join('  |  ')), `color:${TEXT2};font-size:10pt;`);
      s += p(decision ? `Committee decision: ${choice(decision)}, recorded by ${esc(recorded.recordedBy)}` : 'No decision recorded in this meeting.');
      if (d.decisionCell) s += p(`The sheet says: ${esc(d.decisionCell)}`, `color:${TEXT2};font-size:10pt;`);
      rounds.forEach((r, i) => {
        s += h(3, `${rounds.length > 1 ? 'Vote ' + (i + 1) : 'Votes'}, ${clock(r.at)}`);
        const rows = r.votes.map(v => [esc(v.name) + (v.chair ? ' (chair)' : ''), choice(v.choice)])
          .concat(r.missing.map(v => [esc(v.name) + (v.chair ? ' (chair)' : ''), `<span style="color:${TEXT2};">Did not vote</span>`]));
        if (rows.length) s += table(['Member', 'Vote'], rows);
        else s += p('No one voted.');
        if (r.split || ACR.isSplit(r.votes)) s += p(`<b>Split decision.</b>${r.discussed ? ' The chair recorded that the committee discussed it.' : ''}`);
      });
      const notes = (d.notes || []).filter(n => !ACR.isEmpty(n.value));
      if (notes.length) {
        s += h(3, 'Notes');
        for (const n of notes) {
          s += p(`<b>${esc(n.label)}</b>`, 'font-size:10pt;');
          for (const line of ACR.parseNotes(n.value)) s += p((line.by ? `<span style="color:${TEXT2};">${esc(line.by)}, ${esc(line.date)}:</span> ` : '') + esc(line.text).replace(/\n/g, '<br>'), 'font-size:10pt;');
        }
      }
      sections.push(s);
    }

    let html = '<!doctype html><html><head><meta charset="utf-8"></head><body style="' + FONT + '">';
    html += p('<b>Confidential</b>: Admissions Review Committee', `color:${TEXT2};font-size:9pt;`);
    html += h(1, esc(title || 'Meeting record'), `border-bottom:4px solid ${GOLD};padding-bottom:4pt;`);
    html += p(day(start));
    html += p(`Chair: ${esc(chairs.join(', ') || 'none')}`);
    html += p(`Members: ${esc(members.join(', ') || 'none')}`);
    const n = summary.length;
    html += h(2, 'Summary');
    html += p(`${n} applicant${n === 1 ? '' : 's'} voted on. Admit ${outcome.Admit}, Waitlist ${outcome.Waitlist}, Reject ${outcome.Reject}, not recorded ${outcome['Not recorded']}. Split decisions: ${split}.`);
    if (n) html += table(['Applicant', 'Unique ID', 'Decision', 'Last vote', 'Split'], summary);
    html += sections.join('');
    html += p(`Made by ACR Helper, ${day(made_)}, ${clock(made_)}.`, `color:${TEXT2};font-size:9pt;margin-top:12pt;`);
    return html + '</body></html>';
  }

  const lib = { build, byApplicant };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRReport = lib;
})(typeof window !== 'undefined' ? window : globalThis);
