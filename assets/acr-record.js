// Every write to the sheet. Rows move when anyone sorts, inserts, or deletes,
// so a write re-reads the tab and finds the applicant by Unique ID; a row
// number is never trusted (decision 018).
(function (root) {
  const ACR = typeof module !== 'undefined' && module.exports ? require('./acr-lib.js') : root.ACR;

  // An answer the chair can act on, with the review left open.
  function refuse(message) {
    const e = new Error(message);
    e.refused = true;
    return e;
  }

  async function findApplicant(api, sid, tab, id) {
    const parsed = ACR.parseTab(await api.getValues(sid, ACR.quoteTab(tab)));
    if (!parsed) throw refuse('No "Unique ID" column on ' + tab + '; nothing was written.');
    const found = id ? parsed.rows.filter(x => x.id === id) : [];
    if (!found.length) throw refuse((id || 'The applicant') + ' is no longer on ' + tab + '; nothing was written.');
    if (found.length > 1) throw refuse(id + ' is on ' + tab + ' more than once; nothing was written.');
    return { headers: parsed.headers, rows: parsed.rows, row: found[0] };
  }

  function column(found, name, tab) {
    const col = ACR.columnIndex(found.headers).get(ACR.headerKey(name));
    if (col === undefined) throw refuse(tab + ' has no "' + name + '" column.');
    return col;
  }

  function setValue(row, col, value) {
    while (row.r.length <= col) row.r.push('');
    row.r[col] = value;
  }

  // expected: what the chair last saw in the decision cell. When the sheet says
  // something else, nothing is written and `changed` comes back true.
  async function recordDecision({ api, sid, tab, sheetId, id, expected, decision, chairName }) {
    const found = await findApplicant(api, sid, tab, id);
    const col = column(found, ACR.DECISION_COLUMN, tab);
    const current = String(found.row.r[col] === undefined ? '' : found.row.r[col]).trim();
    if (current !== String(expected || '').trim()) return { changed: true, current, found };
    const value = ACR.decisionToCell(decision);
    const before = String(await api.getNote(sid, tab, found.row.sheetRow, col) || '').replace(/\s+$/, '');
    const line = ACR.decisionNote(chairName);
    await api.writeCell(sid, tab, sheetId, found.row.sheetRow, col, value, before ? before + '\n' + line : line);
    setValue(found.row, col, value);
    return { changed: false, current, found };
  }

  // resend: this note may already have been written (no answer came back).
  async function addNote({ api, sid, tab, sheetId, id, text, name, resend }) {
    const found = await findApplicant(api, sid, tab, id);
    const col = column(found, ACR.NOTES_COLUMN, tab);
    const current = String(found.row.r[col] === undefined ? '' : found.row.r[col]);
    if (resend && current.includes(ACR.noteLine(text, name))) return { found, already: true };
    const value = ACR.appendNote(current, text, name);
    await api.writeCell(sid, tab, sheetId, found.row.sheetRow, col, value);
    setValue(found.row, col, value);
    return { found, already: false };
  }

  const lib = { findApplicant, recordDecision, addNote };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRRecord = lib;
})(typeof window !== 'undefined' ? window : globalThis);
