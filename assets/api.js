// The one network client (AGENTS.md, Hard rules). Views never call fetch.
(function () {
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/';
  let token = null;
  let mock = null;
  let mockUser = null;

  let mockLocked = false;
  let mockViewOnly = false;
  function useMock(data, user, locked, viewOnly) { mock = JSON.parse(JSON.stringify(data)); mockUser = user; mockLocked = !!locked; mockViewOnly = !!viewOnly; }
  function mockUnlock() { mockLocked = false; }
  function setToken(t) { token = t; }
  function getToken() { return token; }
  function clear() { token = null; }

  class ApiError extends Error {
    constructor(status, message, reason) { super(message); this.status = status; this.reason = reason || ''; }
  }

  // Renews an expired sign-in once, then tries the request again.
  let renew = null;
  function setRenew(fn) { renew = fn; }

  async function call(url, opts, again) {
    if (!token) throw new ApiError(401, 'Not signed in');
    let res;
    try {
      res = await fetch(url, Object.assign({
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(15000),
      }, opts || {}, {
        headers: Object.assign({ 'Content-Type': 'application/json' }, opts && opts.headers, { Authorization: 'Bearer ' + token }),
      }));
    } catch (e) {
      throw new ApiError(0, navigator.onLine === false ? 'You are offline' : 'Could not reach Google');
    }
    if (res.status === 401 && renew && !again && await renew()) return call(url, opts, true);
    if (!res.ok) {
      let msg = 'Google said ' + res.status;
      let reason = '';
      try {
        const j = await res.json();
        if (j.error && j.error.message) msg = j.error.message;
        const d = (j.error && j.error.details) || [];
        reason = (d.find(x => x && x.reason) || {}).reason || (j.error && j.error.status) || '';
      } catch (_) {}
      throw new ApiError(res.status, msg, reason);
    }
    return res.json();
  }

  // 200 = can open; 403/404 = cannot (thrown with that status).
  async function getSpreadsheet(id) {
    if (mock) {
      if (mockLocked) throw new ApiError(404, 'Requested entity was not found.');
      return { title: mock.title, tabs: Object.keys(mock.tabs).map((t, i) => ({ title: t, sheetId: i })) };
    }
    const j = await call(SHEETS + encodeURIComponent(id) + '?fields=properties.title,sheets.properties(sheetId,title,sheetType)');
    return { title: j.properties.title, tabs: j.sheets.map(s => ({ title: s.properties.title, sheetId: s.properties.sheetId, type: s.properties.sheetType })) };
  }

  async function getValues(id, range) {
    if (mock) {
      const tab = range.replace(/^'(.*)'.*$/, '$1').replace(/''/g, "'");
      return (mock.tabs[tab] || []).map(r => r.slice());
    }
    const j = await call(SHEETS + encodeURIComponent(id) + '/values/' + encodeURIComponent(range) + '?valueRenderOption=FORMATTED_VALUE');
    return j.values || [];
  }

  // The first five rows of each tab, in one request.
  async function getHeads(id, titles) {
    if (mock) return titles.map(t => (mock.tabs[t] || []).slice(0, 5).map(r => r.slice()));
    const q = titles.map(t => 'ranges=' + encodeURIComponent(ACR.quoteTab(t) + '!1:5')).join('&');
    const j = await call(SHEETS + encodeURIComponent(id) + '/values:batchGet?' + q + '&valueRenderOption=FORMATTED_VALUE');
    return (j.valueRanges || []).map(r => r.values || []);
  }

  // Writes one cell's value and note together.
  async function writeCell(id, tab, sheetId, rowIndex, colIndex, value, note) {
    if (mock) {
      const rows = mock.tabs[tab];
      while (rows[rowIndex].length <= colIndex) rows[rowIndex].push('');
      rows[rowIndex][colIndex] = value;
      if (note !== undefined) (mock.notes = mock.notes || {})[tab + '|' + rowIndex + '|' + colIndex] = note;
      return { mock: true, note };
    }
    return call(SHEETS + encodeURIComponent(id) + ':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ requests: [{ updateCells: {
        start: { sheetId, rowIndex, columnIndex: colIndex },
        rows: [{ values: [note === undefined ? { userEnteredValue: { stringValue: value } } : { userEnteredValue: { stringValue: value }, note }] }],
        fields: note === undefined ? 'userEnteredValue' : 'userEnteredValue,note',
      } }] }),
    });
  }

  // The cell's note, so writing a new one can keep what is already there.
  async function getNote(id, tab, rowIndex, colIndex) {
    if (mock) return (mock.notes || {})[tab + '|' + rowIndex + '|' + colIndex] || '';
    const a1 = ACR.quoteTab(tab) + '!' + ACR.columnLetter(colIndex) + (rowIndex + 1);
    const j = await call(SHEETS + encodeURIComponent(id) + '?ranges=' + encodeURIComponent(a1) + '&fields=sheets.data.rowData.values.note');
    const d = j.sheets && j.sheets[0] && j.sheets[0].data && j.sheets[0].data[0];
    const c = d && d.rowData && d.rowData[0] && d.rowData[0].values && d.rowData[0].values[0];
    return (c && c.note) || '';
  }

  async function getUserInfo() {
    if (mock) return mockUser;
    return call('https://www.googleapis.com/oauth2/v3/userinfo');
  }

  // The group key for the encrypted channel lives in the hidden _acr tab (REQUIREMENTS P5).
  async function getAcrKey(id) {
    if (mock) return mock.acrKey || null;
    try {
      const v = await getValues(id, "'_acr'!A1");
      return (v[0] && v[0][0]) || null;
    } catch (e) {
      if (e.status === 400) return null;
      throw e;
    }
  }

  // Chair only (needs edit access). Creates the hidden tab if it is missing.
  async function createAcrKey(id, keyB64) {
    if (mock) { mock.acrKey = keyB64; return; }
    const meta = await getSpreadsheet(id);
    if (!meta.tabs.some(t => t.title === '_acr')) {
      await call(SHEETS + encodeURIComponent(id) + ':batchUpdate', {
        method: 'POST',
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: '_acr', hidden: true } } }] }),
      });
    }
    await call(SHEETS + encodeURIComponent(id) + '/values/' + encodeURIComponent("'_acr'!A1:B1") + '?valueInputOption=RAW', {
      method: 'PUT',
      body: JSON.stringify({ values: [[keyB64, 'ACR Helper channel key. Do not edit; replacing it locks out everyone in a review.']] }),
    });
  }

  // Shares the sheet with one person, read only, at the press of a person who
  // can share it. drive.file allows this on a file this person chose for ACR Helper.
  // Someone already on the sheet (who skipped Google's chooser) is left as is,
  // so an editor is never turned into a viewer.
  async function shareWith(id, email) {
    if (mock) { (mock.sharedWith = mock.sharedWith || []).push(email); return { mock: true }; }
    const base = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '/permissions?supportsAllDrives=true';
    const list = await call(base + '&fields=permissions(emailAddress,role)');
    const want = String(email).toLowerCase();
    if ((list.permissions || []).some(p => String(p.emailAddress || '').toLowerCase() === want)) return { already: true };
    return call(base + '&sendNotificationEmail=false', {
      method: 'POST',
      body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: email }),
    });
  }

  // Whether this person may edit the sheet (a chair must, to record decisions).
  async function canEdit(id) {
    if (mock) return !mockViewOnly;
    const f = await call('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?supportsAllDrives=true&fields=capabilities(canEdit)');
    return !!(f.capabilities && f.capabilities.canEdit);
  }

  // Files ACR Helper makes in this person's own Drive (the meeting record).
  // drive.file shows an app only its own files and the ones picked for it.
  const DRIVE = 'https://www.googleapis.com/drive/v3/files';
  async function findFiles(key, value) {
    if (mock) return (mock.files || []).filter(f => f.props[key] === value).map(f => ({ id: f.id, name: f.name, mimeType: f.mimeType, appProperties: f.props }));
    const q = `appProperties has { key='${key}' and value='${value}' } and trashed=false`;
    const j = await call(DRIVE + '?q=' + encodeURIComponent(q) + '&fields=files(id,name,mimeType,appProperties,webViewLink)&orderBy=createdTime');
    return j.files || [];
  }
  async function readFile(id) {
    if (mock) return JSON.parse((mock.files || []).find(f => f.id === id).body);
    return call(DRIVE + '/' + encodeURIComponent(id) + '?alt=media');
  }
  // Creates the file, or replaces its content when `id` is given. An HTML body
  // with a Google Doc mimeType is turned into a Doc by Drive.
  async function saveFile({ id, name, mimeType, contentType, body, props }) {
    if (mock) {
      const files = mock.files = mock.files || [];
      let f = files.find(x => x.id === id);
      if (!f) files.push(f = { id: 'mock-file-' + (files.length + 1), props });
      Object.assign(f, { name, mimeType: mimeType || contentType, body });
      return { id: f.id, webViewLink: 'https://docs.google.com/document/d/' + f.id };
    }
    const meta = id ? { name } : { name, appProperties: props, mimeType };
    const edge = 'acr' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const part = (type, text) => `--${edge}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${text}\r\n`;
    return call('https://www.googleapis.com/upload/drive/v3/files' + (id ? '/' + encodeURIComponent(id) : '') + '?uploadType=multipart&fields=id,webViewLink', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + edge },
      body: part('application/json', JSON.stringify(meta)) + part(contentType, body) + `--${edge}--`,
    });
  }

  // The sign-in helper (worker/): a code for a token, and a renewal.
  async function auth(path, body) {
    let res;
    try {
      res = await fetch(ACR_CONFIG.authUrl + path, { method: 'POST', body: JSON.stringify(body), cache: 'no-store', referrerPolicy: 'strict-origin', signal: AbortSignal.timeout(15000) });
    } catch (e) { throw new ApiError(0, 'Could not reach the sign-in helper'); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, 'Sign-in was refused (' + (j.error || res.status) + ')', j.error);
    return j;
  }

  async function getCell(id, tab, rowIndex, colIndex) {
    const a1 = ACR.quoteTab(tab) + '!' + ACR.columnLetter(colIndex) + (rowIndex + 1);
    const v = await getValues(id, a1);
    if (mock) { const r = v[rowIndex] || []; return r[colIndex] === undefined ? '' : String(r[colIndex]); }
    return (v[0] && v[0][0] !== undefined) ? String(v[0][0]) : '';
  }

  function mockSet(tab, rowIndex, colIndex, value) {
    if (!mock) throw new Error('mock only');
    mock.tabs[tab][rowIndex][colIndex] = value;
  }

  window.API = { setRenew, auth, findFiles, readFile, saveFile, mockSet, useMock, mockUnlock, shareWith, setToken, getToken, clear, getSpreadsheet, getValues, getHeads, getCell, canEdit, writeCell, getNote, getUserInfo, getAcrKey, createAcrKey, ApiError };
})();
