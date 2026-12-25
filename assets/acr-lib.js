(function (root) {
  const STAGE_GROUPS = [
    { title: 'Profile', columns: ['First Name', 'Last Name', 'Has a Minerva Family Member', 'Citizenship Country', 'Intended Concentration'] },
    { title: 'Scores', columns: [
      'Math Score', 'Understanding Score', 'Reasoning Score', 'Creativity Score',
      'Average on first 4 challenges', 'Original Transcript Score', 'Four Point Transcript Score',
      'Written Score', 'Expression Score', 'Accomplishment 1', 'Accomplishment 2', 'Accomplishment 3',
      'Average Accomplishment score', 'Overall Score'] },
    { title: 'Financial aid', columns: [
      'FA App Status', 'Estimated FA Tier', 'FA Status', 'EFC', 'FA Tier',
      'Scholarship/Grant', 'Loan', 'WS'] },
    { title: 'Notes', columns: ['Notes from Admissions', 'Notes from Enrollment team', 'Notes from Financial Aid'] },
  ];

  const ID_COLUMN = 'Unique ID';
  const PK_COLUMN = 'User ID';
  const DECISION_COLUMN = 'App Review Committee recommends admit?';
  const NOTES_COLUMN = 'Notes from Admissions';
  const COUNTRY_COLUMN = 'Citizenship Country';

  const DECISIONS = ['Admit', 'Waitlist', 'Reject'];
  const VOTES = ['Admit', 'Waitlist', 'Reject', 'Discuss'];
  const DECISION_TO_CELL = { Admit: 'Yes', Waitlist: 'Maybe', Reject: 'No' };
  const CELL_TO_DECISION = { yes: 'Admit', maybe: 'Waitlist', no: 'Reject' };

  const ID_SHAPE = /^\d{4}-[A-Z]{4}-\d{4}$/;
  const PK_SHAPE = /^\d+$/;

  function isEmpty(v) {
    if (v === null || v === undefined) return true;
    const s = String(v).trim();
    return s === '' || s.toUpperCase() === 'NULL';
  }

  function headerKey(h) {
    return String(h || '').split('\n')[0].replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function headerLabel(h) {
    return String(h || '').split('\n')[0].replace(/\s+/g, ' ').trim();
  }

  function findHeaderRow(rows) {
    for (let i = 0; i < Math.min(rows.length, 5); i++) {
      if ((rows[i] || []).some(c => headerKey(c) === headerKey(ID_COLUMN))) return i;
    }
    return -1;
  }

  function columnIndex(headers) {
    const map = new Map();
    headers.forEach((h, i) => {
      const k = headerKey(h);
      if (k && !map.has(k)) map.set(k, i);
    });
    return map;
  }

  function cell(row, idx) {
    return idx === undefined ? '' : (row[idx] === undefined ? '' : String(row[idx]));
  }

  function buildApplicant(headers, row, groups) {
    groups = groups || STAGE_GROUPS;
    const idx = columnIndex(headers);
    const missing = [];
    const out = [];
    for (const g of groups) {
      const fields = [];
      for (const c of g.columns) {
        const i = idx.get(headerKey(c));
        if (i === undefined) { missing.push(c); continue; }
        const v = cell(row, i);
        if (isEmpty(v)) continue;
        const value = headerKey(c) === headerKey(COUNTRY_COLUMN) ? countryLabel(v) : v.trim();
        fields.push({ label: headerLabel(headers[i]), value });
      }
      if (fields.length) out.push({ title: g.title, fields });
    }
    const id = cell(row, idx.get(headerKey(ID_COLUMN))).trim();
    const pk = cell(row, idx.get(headerKey(PK_COLUMN))).trim();
    const first = cell(row, idx.get(headerKey('First Name'))).trim();
    const last = cell(row, idx.get(headerKey('Last Name'))).trim();
    const name = [first, last].filter(s => !isEmpty(s)).join(' ');
    const decisionCell = cell(row, idx.get(headerKey(DECISION_COLUMN))).trim();
    return { id, pk, name, groups: out, decisionCell, decision: cellToDecision(decisionCell), missing };
  }

  function buildLinks(id, pk) {
    const links = [];
    const idOk = ID_SHAPE.test(id || '');
    const pkOk = PK_SHAPE.test(pk || '');
    const e = encodeURIComponent;
    links.push(idOk
      ? { key: 'overview', label: 'Applicant overview', url: `https://www.minerva.edu/admin/application/applicantoverview/?q=${e(id)}&evaluation_ready_on=All&matriculation_date=All` }
      : { key: 'overview', label: 'Applicant overview', error: "Column A doesn't look like a Minerva ID" });
    links.push(pkOk
      ? { key: 'fast', label: 'Fast review', url: `https://www.minerva.edu/admin/applicants/${e(pk)}?pks=${e(pk)}` }
      : { key: 'fast', label: 'Fast review', error: "Column B doesn't look like an applicant number" });
    links.push(idOk
      ? { key: 'integrity', label: 'Integrity check', url: `https://www.minerva.edu/admin/integrity_check/?unique_id=${e(id)}` }
      : { key: 'integrity', label: 'Integrity check', error: "Column A doesn't look like a Minerva ID" });
    return links;
  }

  function decisionToCell(d) {
    if (!DECISION_TO_CELL[d]) throw new Error('Not a decision: ' + d);
    return DECISION_TO_CELL[d];
  }

  function cellToDecision(v) {
    return CELL_TO_DECISION[String(v || '').trim().toLowerCase()] || null;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function decisionNote(chairName, date) {
    const d = date || new Date();
    return `Recorded by ${chairName}, ${MONTHS[d.getMonth()]} ${d.getDate()} ${d.getFullYear()} in ACR Helper`;
  }

  // A two-letter ISO 3166 code becomes its flag and English name ("BR" ->
  // "🇧🇷 Brazil"), from the browser's own region names. Anything else is
  // shown as the sheet has it.
  function countryLabel(v) {
    const s = String(v || '').trim();
    if (!/^[A-Za-z]{2}$/.test(s)) return s;
    const code = s.toUpperCase();
    let name = code;
    try { name = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code) || code; } catch (_) {}
    if (name === code || /unknown/i.test(name)) return code;
    const flag = String.fromCodePoint(...[...code].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65));
    return flag + ' ' + name;
  }

  // Notes from the sidebar go on a new line with the date and the writer's name.
  // One note is one line: a line break typed into a note, or carried in a name,
  // would start a line that parseNotes reads as a separate note, and could be
  // written to read as someone else's.
  function oneLine(s) {
    return String(s === undefined || s === null ? '' : s).replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ').trim();
  }
  function noteLine(text, name, date) {
    const d = date || new Date();
    return `${MONTHS[d.getMonth()]} ${d.getDate()} ${d.getFullYear()}, ${oneLine(name)} (ACR): ${oneLine(text)}`;
  }
  function appendNote(existing, text, name, date) {
    const line = noteLine(text, name, date);
    const before = String(existing || '');
    return isEmpty(before) ? line : before.replace(/\s+$/, '') + '\n' + line;
  }

  // Whether the cell already holds exactly this note, not one that starts with
  // the same words.
  function hasNote(existing, text, name, date) {
    const lines = s => '\n' + String(s || '').replace(/\r\n?/g, '\n') + '\n';
    return lines(existing).includes(lines(noteLine(text, name, date)));
  }

  // A notes cell, line by line, in the sheet's order. Only a line that carries
  // the name and date noteLine writes gets an author: the lines after it may be
  // someone else's, typed straight into the sheet, so they get none.
  function parseNotes(value) {
    const out = [];
    for (const line of String(value || '').split(/\r?\n/)) {
      const m = /^([A-Z][a-z]{2} \d{1,2} \d{4}), (.+?) \(ACR\): (.*)$/.exec(line);
      const last = out[out.length - 1];
      if (m) out.push({ date: m[1], by: m[2], text: m[3] });
      else if (last && !last.by) last.text += '\n' + line;
      else if (line.trim()) out.push({ text: line });
    }
    return out.map(n => Object.assign(n, { text: n.text.trim() }));
  }

  // rows: data rows only (header removed); returns index or -1
  function nextUndecided(rows, headers, from) {
    const di = columnIndex(headers).get(headerKey(DECISION_COLUMN));
    const ii = columnIndex(headers).get(headerKey(ID_COLUMN));
    for (let i = Math.max(0, from); i < rows.length; i++) {
      if (isEmpty(cell(rows[i], ii))) continue;
      if (di === undefined || isEmpty(cell(rows[i], di))) return i;
    }
    return -1;
  }

  // The row shown for an applicant. Two rows can carry the same Unique ID, so
  // the one the chair chose is preferred.
  function rowIndexOf(rows, id, sheetRow) {
    const exact = rows.findIndex(x => x.id === id && x.sheetRow === sheetRow);
    return exact >= 0 ? exact : rows.findIndex(x => x.id === id);
  }

  function applicantRows(rows, headers) {
    const ii = columnIndex(headers).get(headerKey(ID_COLUMN));
    return rows.map((r, i) => ({ r, i })).filter(x => !isEmpty(cell(x.r, ii)));
  }

  // A tab's header row and its applicants, each with its place in the sheet
  // and its Unique ID. null when the tab has no "Unique ID" column.
  function parseTab(values) {
    const h = findHeaderRow(values);
    if (h < 0) return null;
    const headers = values[h];
    const ii = columnIndex(headers).get(headerKey(ID_COLUMN));
    return { headers, rows: applicantRows(values.slice(h + 1), headers).map(x => ({ r: x.r, sheetRow: h + 1 + x.i, id: cell(x.r, ii).trim() })) };
  }

  // The next undecided row from `from`, then from the top, so a skipped
  // applicant is never reported as decided.
  function nextUndecidedWrapping(rows, headers, from) {
    const n = nextUndecided(rows, headers, from);
    return n >= 0 ? n : nextUndecided(rows, headers, 0);
  }

  // The real sheet is only for realSheetDomains (decision 016), so it is never
  // shared from the panel with any other address.
  function mayShare(email, sheetId, cfg) {
    const domains = (cfg.realSheetDomains || []).map(d => String(d).toLowerCase());
    if (sheetId !== cfg.spreadsheetId || !domains.length) return true;
    const parts = String(email || '').toLowerCase().split('@');
    return parts.length === 2 && !!parts[0] && domains.includes(parts[1]);
  }

  // The tabs a review can run on: a "Unique ID" header in the first rows.
  // heads: each tab's first rows, in the order of titles.
  function reviewableTabs(titles, heads) {
    return titles.filter((t, i) => t !== '_acr' && findHeaderRow(heads[i] || []) >= 0);
  }

  // What the sheet already holds for this applicant, in the committee's words.
  function sheetStatus(a) {
    return a.decision ? 'Decided: ' + a.decision : 'In the sheet: ' + a.decisionCell;
  }

  function tally(votes) {
    const t = { Admit: 0, Waitlist: 0, Reject: 0, Discuss: 0 };
    for (const v of votes) if (t[v.choice] !== undefined) t[v.choice]++;
    return t;
  }

  // Split (Ben, 2026-12-25): no choice has more than half of the votes cast.
  // "Discuss" counts as a choice of its own.
  function isSplit(votes) {
    if (!votes || !votes.length) return false;
    return Math.max(...Object.values(tally(votes))) * 2 <= votes.length;
  }

  function columnLetter(i) {
    let s = '';
    i += 1;
    while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  function quoteTab(t) {
    return "'" + String(t).replace(/'/g, "''") + "'";
  }

  // Why Google refused a request: only a plain permission refusal means the
  // sheet is not shared with this person.
  // Marketplace Meet review, 2026-12-02: Google's reviewers need a working
  // review without ever seeing the real sheet. Accounts in realSheetDomains
  // get the real sheet; every other account gets the TEST copy, so a
  // reviewer's chair and guest share one sheet and one access channel.
  function sheetFor(email, cfg) {
    const domains = (cfg.realSheetDomains || []).map(d => String(d).toLowerCase());
    if (!cfg.testSpreadsheetId || !domains.length) return cfg.spreadsheetId;
    const domain = String(email || '').toLowerCase().split('@')[1] || '';
    return domains.includes(domain) ? cfg.spreadsheetId : cfg.testSpreadsheetId;
  }

  // Measured 2026-12-02 (reviewerarc@gmail.com, call xht-jpnd-swz): right
  // after a pick, Sheets still answered 404 for the picked file; the same
  // check a minute later read it. Retry with waits before calling it a refusal.
  async function retrying(fn, { waits, retryIf, sleep }) {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        if (i >= waits.length || !retryIf(e)) throw e;
        await sleep(waits[i]);
      }
    }
  }

  function refusalKind(status, reason, message) {
    const r = String(reason || '') + ' ' + String(message || '');
    if (/SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(r)) return 'scope';
    if (/SERVICE_DISABLED|has not been used|is disabled/i.test(r)) return 'api';
    if (status === 404 || status === 403) return 'noaccess';
    return 'other';
  }

  const lib = {
    refusalKind, sheetFor, retrying, parseTab, nextUndecidedWrapping, mayShare, noteLine, hasNote, rowIndexOf,
    STAGE_GROUPS, ID_COLUMN, PK_COLUMN, DECISION_COLUMN, NOTES_COLUMN, COUNTRY_COLUMN, DECISIONS, VOTES, countryLabel, appendNote, parseNotes,
    isEmpty, headerKey, headerLabel, findHeaderRow, columnIndex, buildApplicant, buildLinks,
    decisionToCell, cellToDecision, decisionNote, nextUndecided, applicantRows, tally,
    columnLetter, quoteTab, reviewableTabs, sheetStatus, isSplit, MONTHS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACR = lib;
})(typeof window !== 'undefined' ? window : globalThis);
