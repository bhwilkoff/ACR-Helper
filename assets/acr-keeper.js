// The chair's copy of the meeting record: saved to the chair's own Drive after
// every reveal, decision, and note, so a closed or reloaded panel loses
// nothing (Ben, 2026-12-25). Two files per meeting: the data, to carry on
// from, and the report, a Google Doc. Nobody else can open either unless the
// chair shares it.
(function (root) {
  const ACR = typeof module !== 'undefined' && module.exports ? require('./acr-lib.js') : root.ACR;
  const Report = typeof module !== 'undefined' && module.exports ? require('./acr-report.js') : root.ACRReport;

  const DOC = 'application/vnd.google-apps.document';

  class Keeper {
    // api: findFiles, readFile, saveFile, getValues. key: names this meeting.
    constructor({ api, sid, key, log, merge, noted, now }) {
      this.api = api;
      this.sid = sid;
      this.key = key;
      this.log = log;       // () => the session's record
      this.merge = merge;   // entries saved earlier, back into the session
      this.now = now || (() => Date.now());
      this.noted = noted || new Set();
      this.notes = 0;
      this.files = null;
      this.saved = '';
      this.link = null;
      this.chain = Promise.resolve();
    }

    // Each note counts as a change, a second one on the same applicant too.
    note(tab, id) { this.noted.add(tab + '|' + id); this.notes++; }

    // Picks up what an earlier panel saved for this meeting.
    async _open() {
      if (this.files) return;
      const found = await this.api.findFiles('acrMeeting', this.key);
      const data = found.find(f => f.appProperties.acrKind === 'data');
      const doc = found.find(f => f.appProperties.acrKind === 'report');
      if (data) {
        const was = await this.api.readFile(data.id);
        this.merge(was.log || []);
        for (const k of was.noted || []) this.noted.add(k);
      }
      this.files = { data: data ? data.id : null, doc: doc ? doc.id : null };
      if (doc) this.link = doc.webViewLink || null;
    }

    async _details(keys) {
      const out = new Map();
      const tabs = [...new Set(keys.map(k => k.split('|')[0]))];
      for (const tab of tabs) {
        let parsed = null;
        // A tab renamed or removed since must not stop the rest of the report.
        try { parsed = ACR.parseTab(await this.api.getValues(this.sid, ACR.quoteTab(tab))); } catch (e) { if (e.status !== 400) throw e; }
        if (!parsed) continue;
        for (const row of parsed.rows) {
          const key = tab + '|' + row.id;
          if (!keys.includes(key) || out.has(key)) continue;
          const a = ACR.buildApplicant(parsed.headers, row.r);
          const group = title => (a.groups.find(g => g.title === title) || { fields: [] }).fields;
          const country = group('Profile').find(f => ACR.headerKey(f.label) === ACR.headerKey(ACR.COUNTRY_COLUMN));
          out.set(key, { name: a.name, country: country && country.value, decisionCell: a.decisionCell, notes: group('Notes') });
        }
      }
      return out;
    }

    // Saves when something changed; `force` rebuilds the report with the
    // sheet's notes as they are now. Resolves to the report's link.
    save(force) {
      const run = this.chain.then(async () => {
        await this._open();
        const log = this.log();
        const noted = [...this.noted].sort();
        if (!log.length && !noted.length) return this.link;
        const data = JSON.stringify({ log, noted });
        const state = this.notes + '|' + data;
        if (!force && state === this.saved) return this.link;
        const props = kind => ({ acrMeeting: this.key, acrKind: kind });
        const day = new Date(log.length ? log[0].at : this.now());
        const date = `${ACR.MONTHS[day.getMonth()]} ${day.getDate()}, ${day.getFullYear()}`;
        // The data first: it is what nothing else can rebuild.
        const d = await this.api.saveFile({ id: this.files.data, name: `ACR record data, ${date}.json`, contentType: 'application/json', body: data, props: props('data') });
        this.files.data = d.id;
        const keys = [...new Set(log.map(e => e.tab + '|' + e.id).concat(noted))];
        const html = Report.build({ log, noted, details: await this._details(keys), made: this.now() });
        const doc = await this.api.saveFile({ id: this.files.doc, name: `ACR meeting record, ${date}`, mimeType: DOC, contentType: 'text/html', body: html, props: props('report') });
        this.files.doc = doc.id;
        this.link = doc.webViewLink || this.link;
        this.saved = state;
        return this.link;
      });
      this.chain = run.catch(() => {});
      return run;
    }
  }

  // Names one meeting of one sheet on one day, without saying which.
  async function meetingKey(sheetId, meetingCode, date) {
    const d = date || new Date();
    const text = `${sheetId}|${meetingCode}|${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const hash = await (root.crypto || globalThis.crypto).subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
  }

  const lib = { Keeper, meetingKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRKeeper = lib;
})(typeof window !== 'undefined' ? window : globalThis);
