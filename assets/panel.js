// The side panel: one per person. Reads the sheet with this person's own token,
// joins the call's encrypted review session, and tells this person's own stage
// what to draw.
(function () {
  const params = new URLSearchParams(location.search);
  const MOCK = params.get('mock') === '1';
  const HARNESS = params.get('harness') === '1';
  const DIAG = params.get('diag') === '1';
  const $main = document.getElementById('main');
  const $foot = document.getElementById('foot');
  const $sub = document.getElementById('sub');
  const $diag = document.getElementById('diag');
  let SID = ACR_CONFIG.spreadsheetId;
  const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';

  const S = {
    client: null, activity: false, me: null, meetingCode: null,
    sheet: null, tab: null, sheetTabId: null, headers: [], rows: [],
    session: null, sv: null, pick: null, confirm: null, busy: false, lastError: null, picked: false,
    lastStage: null, waited: false, waitTimer: null, reloadedFor: null, recordError: null, lobbyError: null,
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ---------- small DOM helpers ----------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  const icon = ACR_ICON;
  function button(text, cls, onClick, iconName) {
    const b = el('button', 'btn' + (cls ? ' ' + cls : ''), text);
    if (iconName) b.prepend(icon(iconName));
    b.type = 'button';
    b.disabled = S.busy;
    b.addEventListener('click', onClick);
    return b;
  }
  function linkRow(a) {
    const links = el('div', 'links');
    for (const l of ACR.buildLinks(a.id, a.pk)) {
      if (!l.url) { links.append(el('span', 'link-btn bad', l.label)); continue; }
      const link = el('a', 'link-btn', l.label);
      link.href = l.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer';
      links.append(link);
    }
    return links;
  }
  function show(nodes, footNodes) {
    if (S.expiring) {
      const warn = el('p', 'error', 'Your Google sign-in ends in a few minutes. ');
      const b = el('button', 'btn small', 'Stay signed in');
      b.type = 'button';
      b.addEventListener('click', () => signIn(true));
      warn.append(b);
      nodes = [warn].concat(nodes);
    }
    // Once connected, say when the connection is down: what is on screen may be old.
    if (S.transport && S.transport.everJoined && !connected()) {
      nodes = [el('p', 'error', 'Reconnecting to the call\u2026')].concat(nodes);
    }
    const notesBox = document.getElementById('notes');
    if (notesBox) notesBox.hidden = true;
    $main.replaceChildren(...nodes);
    $foot.replaceChildren(...(footNodes || []));
    $foot.hidden = !(footNodes && footNodes.length);
    diag();
  }

  // ---------- stage ----------
  function sendStage(view) {
    S.lastStage = view;
    const text = JSON.stringify(view);
    if (HARNESS) { window.parent.postMessage({ to: 'stage', data: text }, location.origin); return; }
    // Meet's answer about a running activity is not trusted; a panel opened by
    // an activity has a stage, and notifying one that has none does no harm.
    if (S.client) {
      try { Promise.resolve(S.client.notifyMainStage(text)).catch(e => { S.lastError = 'stage: ' + (e.message || e); }); }
      catch (e) { S.lastError = 'stage: ' + e.message; }
    }
  }

  // ---------- plain views ----------
  // Try again returns to the running review; only an expired token signs in
  // again, and only a panel with no session starts over.
  function viewError(message, e) {
    S.lastError = message;
    const expired = e && e.status === 401;
    const retry = expired ? () => signIn(true) : S.session ? () => render() : boot;
    show([el('p', 'error', 'Something went wrong: ' + message)], [button(expired ? 'Sign in again' : 'Try again', '', retry)]);
    sendStage({ type: 'error', message });
  }
  // drive.file (Google's verification review, 2026-11-23): the token opens only
  // files this person has chosen for ACR Helper, so until then the sheet reads
  // as 404 exactly like an unshared one. Google's picker, pre-pointed at the
  // sheet, is the one-time choice; it lists the sheet only if it is shared with
  // them, so the sheet's sharing still decides. Measured 2026-11-23: 404 before
  // the pick, 200 after, no API key needed.
  function viewPick(cancelled) {
    if (!cancelled) {
      show([el('p', null, 'Signed in as ' + S.me.email + '.'), el('p', 'muted', 'Choose the review spreadsheet. Google asks once.')], [otherAccount()]);
      sendStage({ type: 'pick' });
      openPicker();
      return;
    }
    show([el('p', null, 'Choose the review spreadsheet to let ACR Helper open it.'),
      el('p', 'muted', 'If Google shows no spreadsheet, it isn\u2019t shared with ' + S.me.email + ' yet.')],
    [button('Choose the spreadsheet', 'filled', openPicker), button('Ask the chair for access', '', askAccess), otherAccount()]);
    sendStage({ type: 'pick' });
  }
  async function openPicker() {
    try {
      if (!window.gapi) await loadScript('https://apis.google.com/js/api.js');
      if (!(window.google && google.picker)) await new Promise((res, rej) => gapi.load('picker', { callback: res, onerror: () => rej(new Error('Could not load Google\u2019s file picker')) }));
    } catch (e) { return viewError(e.message); }
    const g = google.picker;
    const view = new g.DocsView(g.ViewId.SPREADSHEETS).setFileIds(SID).setMode(g.DocsViewMode.LIST);
    new g.PickerBuilder()
      .setAppId(ACR_CONFIG.cloudProjectNumber)
      .setOAuthToken(API.getToken())
      .setOrigin(topOrigin())
      .setTitle(S.me && S.me.email ? 'Signed in as ' + S.me.email : '')
      .addView(view)
      .enableFeature(g.Feature.SUPPORT_DRIVES)
      .enableFeature(g.Feature.NAV_HIDDEN)
      .setSize(Math.max(280, window.innerWidth - 8), Math.max(300, window.innerHeight - 8))
      .setCallback(d => {
        if (d.action === g.Action.PICKED) { S.picked = true; S.asking = false; afterSignIn(); }
        else if (d.action === g.Action.CANCEL) viewPick(true);
      })
      .build().setVisible(true);
  }
  function topOrigin() {
    const a = location.ancestorOrigins;
    return (a && a.length) ? a[a.length - 1] : location.origin;
  }
  function begin() { signIn(false); }
  function viewNoAccess() {
    show([el('p', null, "This review's spreadsheet isn't shared with " + S.me.email + '.')]
      .concat(S.picked && S.sheetRefusal ? [el('p', 'muted', 'Google said: ' + S.sheetRefusal)] : []),
      [button('Ask the chair for access', 'filled', askAccess), otherAccount()]);
    sendStage({ type: 'noaccess' });
  }
  // Someone signed in to Chrome with several Google accounts may land on the
  // wrong one (measured in Meet, 2026-11-26); Google's chooser fixes it.
  function otherAccount() {
    return button('Use another account', 'small', () => {
      try { sessionStorage.removeItem('acr-hint'); } catch (_) {}
      S.picked = false; S.asking = false;
      signIn(false, false, true);
    });
  }

  // ---------- access during the review (the door, acr-door.js) ----------
  // Marketplace review, 2026-11-26: a participant must be able to get
  // permission while the activity runs. The sheet's own sharing stays the
  // access list: the person asks here, and someone who can open the sheet
  // shares it with them, read only, from their panel.
  async function ensureDoor() {
    if (S.door) return S.door;
    if (!S.doorOpening) {
      S.doorOpening = ensureMeeting().then(() => ACRDoor.openDoor({
        sheetId: SID, meetingCode: S.meetingCode,
        transportFor: ch => ACRTransport.make(ch, { local: HARNESS || MOCK }),
        onChange: onDoor,
      })).then(d => { S.door = d; return d; }, e => { S.doorOpening = null; throw e; });
    }
    return S.doorOpening;
  }
  async function askAccess() {
    try { await ensureDoor(); } catch (e) { return viewError(e.message); }
    S.asking = true;
    S.door.ask(S.me);
    viewAsked();
  }
  function onDoor() {
    const d = S.door;
    if (!d) return;
    if (S.asking && d.asking) {
      if (d.granted) return accessGranted();
      return viewAsked();
    }
    if (S.session && !S.busy) render();
  }
  function viewAsked() {
    const d = S.door;
    const a = d.asking;
    if (a.answer === 'declined') {
      show([el('p', null, 'The spreadsheet was not shared with you.')],
        [button('Ask again', 'filled', askAccess)]);
      sendStage({ type: 'noaccess' });
      return;
    }
    const who = d.chair && d.chair.name ? d.chair.name : 'the chair';
    const link = el('a', null, 'Or ask in Google Sheets');
    link.href = 'https://docs.google.com/spreadsheets/d/' + SID + '/edit';
    link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer';
    const linkP = el('p');
    linkP.append(link);
    show([el('p', null, 'Asked ' + who + ' to share the review spreadsheet with ' + a.email + '.'),
      el('p', 'muted', 'This opens by itself once it is shared.'), linkP]);
    sendStage({ type: 'asked', chair: d.chair ? d.chair.name : null });
  }
  function accessGranted() {
    const by = S.door.asking.by;
    S.asking = false;
    S.door.asking = null;
    show([el('p', null, (by || 'The chair') + ' shared the spreadsheet with you.')]);
    if (MOCK) { API.mockUnlock(); S.picked = true; afterSignIn(); return; }
    viewPick(false);
  }
  function accessRequests() {
    const d = S.door;
    if (!d || (S.sv && !S.sv.isChair)) return [];
    const out = [];
    for (const a of d.pending()) {
      const box = el('div', 'ask');
      if (a.state === 'shared') {
        box.append(el('p', null, 'Shared with ' + a.email + ' (view only).'));
      } else {
        // The address is what gets access; the name is whatever the sender typed.
        box.append(el('p', null, a.email + ' asks to see the review.'), el('p', 'muted', 'Name given, not checked: ' + a.name));
        const allowed = mayShare(a.email);
        if (!allowed) box.append(el('p', 'error', 'Not a Minerva address, so it cannot be added to this sheet from here.'));
        if (a.error) box.append(el('p', 'error', a.error));
        const row = el('div', 'small-row');
        if (allowed) row.append(button('Share', 'small', () => shareWithAsker(a)));
        row.append(button('Not now', 'small', () => { d.answer(a.email, false, S.me.name).catch(() => {}); }));
        box.append(row);
      }
      out.push(box);
    }
    return out;
  }
  const mayShare = email => MOCK || ACR.mayShare(email, SID, ACR_CONFIG);
  async function shareWithAsker(a) {
    if (!mayShare(a.email)) return;
    a.error = null;
    try {
      await API.shareWith(SID, a.email);
      await S.door.answer(a.email, true, S.me.name);
      setTimeout(() => S.door.clearShared(a.email), 8000);
    } catch (e) {
      a.error = (e.status === 403 ? 'Google did not let you share it: ' : 'Something went wrong: ') + e.message;
      render();
    }
  }
  function viewSignIn() {
    // Ben, 2026-11-23: one button, nothing else that signs in. A new person
    // gets one Google window (account + permission), then the chooser opens by
    // itself in this sidebar; a returning person's press finishes with no
    // visible window. One Tap is off: for a new person it added Google's own
    // confirm window, and for a returning person it saved nothing (measured).
    show([el('p', 'muted', 'Sign in with the Google account the review spreadsheet is shared with.')],
      [button('Sign in with Google', 'filled', begin)]);
    sendStage({ type: 'signin' });
  }

  function viewLobby() {
    const sel = el('select');
    for (const t of S.sheet.tabs) {
      if (t.title === '_acr') continue;
      const o = el('option', null, t.title); o.value = t.title; sel.append(o);
    }
    const field = el('label', 'field');
    field.append(el('span', null, 'Tab to review'), sel);
    if (S.lobbyTab) sel.value = S.lobbyTab;
    sel.addEventListener('change', () => { S.lobbyTab = sel.value; });
    show(accessRequests().concat([el('p', 'muted', 'No review is running in this call yet.'), field,
      el('p', 'muted', 'Starting makes you chair: everyone who joins sees the applicant you choose.')],
    S.lobbyError ? [el('p', 'error', S.lobbyError)] : []),
      [button('Start review', 'filled', () => startReview(sel.value), 'start')]);
    sendStage({ type: 'waiting' });
  }

  // ---------- review ----------
  function rowIndexOf(id) { return S.rows.findIndex(x => x.id === id); }
  function sheetIdOf(title) { return (S.sheet.tabs.find(t => t.title === title) || {}).sheetId; }
  function connected() { return !S.transport || !S.transport.state || S.transport.state === 'joined'; }
  // Once connected, give a running chair time to answer before offering to start.
  function waitForReview() {
    S.waited = false;
    clearTimeout(S.waitTimer);
    S.waitTimer = setTimeout(() => { S.waited = true; if (!S.sv) render(); }, 2500);
  }
  function viewNoReview() {
    if (connected() && S.waited) return viewLobby();
    show(accessRequests().concat([el('p', 'muted', connected() ? 'Looking for a review in this call\u2026' : 'Connecting to the call\u2026')]));
    sendStage({ type: 'waiting' });
  }
  function chairGoneNotice(sv) {
    if (!sv.chairGone || !connected()) return [];
    const box = el('div', 'ask');
    const row = el('div', 'small-row');
    row.append(button('Start a new review', 'small', () => startReview(sv.tab)));
    box.append(el('p', 'error', sv.chair.name + ' has not been heard from for over a minute.'), row);
    return [box];
  }

  function stageView(sv, a) {
    return {
      type: 'applicant', applicant: a, tab: sv.tab, position: { n: sv.n, total: sv.total },
      votes: { total: sv.present, voters: sv.voters, revealed: sv.revealed },
      recorded: sv.recorded,
    };
  }

  async function render() {
    // Before the sheet is open there is nothing to draw here; the sign-in,
    // picker, and no-access views stand.
    if (!S.sheet || !S.session) return;
    const sv = S.sv;
    if (!sv) return viewNoReview();
    if (S.tab !== sv.tab) {
      show([el('p', 'muted', 'Loading ' + sv.tab + '…')]);
      try { await loadTab(sv.tab); } catch (e) { return viewError(e.message, e); }
      if (S.sv !== sv) return;
    }
    if (sv.sheetRow < 0) {
      sendStage({ type: 'done' });
      show(chairGoneNotice(sv).concat([el('p', null, 'Every applicant on this tab has a decision.')], chairLine(sv)), sv.isChair ? [button('Back to the first applicant', '', () => goTo(0))] : []);
      return updateNotes(sv, -1);
    }
    // The applicant is found by Unique ID. A row that has moved means the sheet
    // changed, so read the tab again.
    let i = rowIndexOf(sv.id);
    const at = sv.tab + '|' + sv.id + '|' + sv.sheetRow;
    if ((i < 0 || S.rows[i].sheetRow !== sv.sheetRow) && S.reloadedFor !== at) {
      try { await loadTab(sv.tab); } catch (e) { return viewError(e.message, e); }
      S.reloadedFor = at;
      if (S.sv !== sv) return;
      i = rowIndexOf(sv.id);
    }
    if (i < 0) {
      sendStage({ type: 'waiting' });
      show(chairGoneNotice(sv).concat([el('p', 'error', (sv.id || 'This applicant') + ' is no longer on this tab.')], chairLine(sv)), sv.isChair ? [button('Back to the first applicant', '', () => goTo(0))] : []);
      return updateNotes(sv, -1);
    }
    if (sv.recorded) {
      const col = ACR.columnIndex(S.headers).get(ACR.headerKey(ACR.DECISION_COLUMN));
      if (col !== undefined) setCell(i, col, ACR.decisionToCell(sv.recorded));
    }
    const a = ACR.buildApplicant(S.headers, S.rows[i].r);
    sendStage(stageView(sv, a));
    if (S.confirm) return renderConfirm(a);

    const head = el('div', 'compact');
    head.append(el('h2', 'app-name', a.name || a.id), el('div', 'muted', a.id + ' · ' + sv.tab + (sv.isChair ? '' : ' · ' + sv.n + ' of ' + sv.total)));
    // The links live on the main stage; they come here only if it would not open.
    const nodes = chairGoneNotice(sv).concat(accessRequests(), [head], chairLine(sv), S.stageError ? [linkRow(a)] : []);

    if (sv.recorded) {
      nodes.push(el('p', 'recorded c-' + sv.recorded, 'Recorded: ' + sv.recorded));
    } else if (!sv.revealed) {
      const grid = el('div', 'vote-grid');
      for (const c of ACRSession.CHOICES) {
        const b = el('button', 'vote-btn v-' + c, c);
        b.prepend(icon(c));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(sv.myVote === c));
        b.addEventListener('click', () => act(() => S.session.vote(c)));
        grid.append(b);
      }
      nodes.push(grid);
      nodes.push(el('p', 'muted', sv.voters.length + ' of ' + sv.present + ' have voted' +
        (!sv.myVote ? '' : sv.myVoteIn ? ' · you can change your vote until Reveal' : ' · sending your vote…')));
    } else {
      const t = ACR.tally(sv.revealed);
      const counts = el('div', 'counts');
      for (const c of ACRSession.CHOICES) counts.append(el('span', 'c-' + c, c + ' ' + t[c]));
      nodes.push(counts);
      const row = el('div', 'voters');
      for (const r of sv.revealed) { const chip = el('span', 'chip', r.name + ' '); chip.append(el('b', 'c-' + r.choice, r.choice)); row.append(chip); }
      nodes.push(row);
      if (!sv.isChair) nodes.push(el('p', 'muted', sv.chair.name + ' records the committee\'s decision.'));
    }
    if (a.decisionCell && !sv.recorded) nodes.push(el('p', 'muted', 'In the sheet: ' + a.decisionCell + (a.decision ? ' (' + a.decision + ')' : '')));
    if (S.recordError && sv.isChair) nodes.push(el('p', 'error', S.recordError));
    const refocus = document.activeElement && document.activeElement.id === 'go-to';
    show(nodes, sv.isChair ? chairControls(sv, a, i) : []);
    if (refocus) { const n = document.getElementById('go-to'); if (n) n.focus(); }
    updateNotes(sv, i);
  }

  function decisionPicker() {
    S.pick = ACR.DECISIONS.includes(S.pick) ? S.pick : null;
    const grid = el('div', 'decide');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Committee decision');
    for (const d of ACR.DECISIONS) {
      const b = el('button', 'vote-btn v-' + d, d);
      b.prepend(icon(d));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(S.pick === d));
      b.addEventListener('click', () => { S.pick = d; render(); });
      grid.append(b);
    }
    return grid;
  }

  // Every panel names the chair, at the top where it needs no scrolling. The
  // chair can make anyone present the chair, with every control (Ben, 2026-12-09).
  function chairLine(sv) {
    const card = el('section', 'chair' + (sv.isChair ? ' mine' : ''));
    const badge = el('span', 'chair-badge');
    badge.append(icon('chair'));
    const who = el('div', 'chair-who');
    who.append(el('span', 'chair-label', 'Chair'), el('strong', null, sv.isChair ? 'You' : sv.chair.name));
    card.append(badge, who);
    if (!sv.isChair) return [card];
    if (sv.offer) {
      card.append(button('Cancel', 'small', () => S.session.cancelHandOver()),
        el('p', 'chair-more muted', 'Handing the chair to ' + sv.offer.name + '\u2026'));
      return [card];
    }
    const others = sv.people.filter(p => p.email !== S.me.email);
    if (!others.length) {
      card.append(el('p', 'chair-alone muted', 'No one else has ACR Helper open'));
    } else {
      const change = button(S.chairOpen ? 'Close' : 'Change', 'small', () => { S.chairOpen = !S.chairOpen; S.nextChair = ''; render(); });
      change.setAttribute('aria-expanded', String(!!S.chairOpen));
      change.setAttribute('aria-label', S.chairOpen ? 'Close' : 'Change the chair');
      card.append(change);
    }
    if (sv.offerError) card.append(el('p', 'chair-more error', sv.offerError));
    if (!others.length || !S.chairOpen) return [card];
    const sel = el('select');
    sel.setAttribute('aria-label', 'New chair');
    const none = el('option', null, 'Choose someone'); none.value = ''; sel.append(none);
    for (const p of others) { const o = el('option', null, p.name); o.value = p.email; sel.append(o); }
    if (others.some(p => p.email === S.nextChair)) sel.value = S.nextChair;
    const go = button('Make chair', 'small', () => {
      const p = others.find(x => x.email === sel.value);
      S.nextChair = ''; S.chairOpen = false;
      if (p) act(() => S.session.handOver(p));
    });
    go.disabled = !sel.value || S.busy;
    sel.addEventListener('change', () => { S.nextChair = sel.value; go.disabled = !sel.value || S.busy; });
    const row = el('div', 'chair-more chair-pick');
    row.append(sel, go);
    card.append(row);
    return [card];
  }

  // The chair writes every note, its own and the ones members send it, one at a
  // time, so two notes never overwrite each other (decision 017).
  let noteChain = Promise.resolve();
  function writeNote(tab, id, text, name, resend) {
    const run = noteChain.then(async () => {
      if (tab === '_acr' || !S.sheet.tabs.some(t => t.title === tab)) throw new Error('That tab is not on this spreadsheet; the note was not added.');
      try {
        const res = await ACRRecord.addNote({ api: API, sid: SID, tab, sheetId: sheetIdOf(tab), id, text, name, resend });
        if (tab === S.tab) useTab(tab, res.found);
      } catch (e) {
        if (e.status === 403) throw new Error("The chair's account can only view this spreadsheet, so it cannot add notes.");
        throw e;
      }
    });
    noteChain = run.catch(() => {});
    return run;
  }

  // The notes box sits outside the redrawn area so typing survives redraws.
  const $notes = document.getElementById('notes');
  const $noteText = document.getElementById('note-text');
  const $noteAdd = document.getElementById('note-add');
  const $noteStatus = document.getElementById('note-status');
  const $noteForm = document.getElementById('note-form');
  const $noteOpen = document.getElementById('note-open');
  const $noteClose = document.getElementById('note-close');
  const $noteDone = document.getElementById('note-done');
  document.getElementById('note-badge').append(icon('note'));
  $noteClose.append(icon('Reject'));
  $noteDone.prepend(icon('Admit'));
  function noteForm(open) {
    $noteForm.hidden = !open;
    $noteOpen.hidden = open;
    $noteAdd.disabled = !$noteText.value.trim();
    if (open) { $noteDone.hidden = true; $noteStatus.hidden = true; document.getElementById('note-by').textContent = 'Signed ' + S.me.name; }
  }
  $noteOpen.addEventListener('click', () => { noteForm(true); $noteText.focus(); });
  $noteClose.addEventListener('click', () => { noteForm(false); $noteOpen.focus(); });
  let noteBusy = false;
  $noteText.addEventListener('input', () => { $noteAdd.disabled = noteBusy || !$noteText.value.trim(); });
  // A draft stays with its applicant, so the chair moving on never erases it.
  const $noteKept = document.getElementById('note-kept');
  const drafts = new Map();
  const sent = new Map(); // applicant key -> the note last sent and its id
  let notesFor = null;
  let noteAt = null;
  function updateNotes(sv, i) {
    const on = !!(sv && !S.confirm && i >= 0);
    const at = on ? { key: sv.tab + '|' + sv.id, tab: sv.tab, id: sv.id, name: ACR.buildApplicant(S.headers, S.rows[i].r).name || sv.id } : null;
    const key = at ? at.key : sv ? sv.tab + '|' + sv.id : null;
    if (key !== notesFor) {
      const text = $noteText.value.trim();
      if (noteAt && text) drafts.set(noteAt.key, Object.assign({ text }, noteAt));
      notesFor = key; noteAt = at;
      const draft = drafts.get(key);
      drafts.delete(key);
      $noteText.value = draft ? draft.text : '';
      $noteStatus.hidden = true; $noteDone.hidden = true;
      noteForm(!!draft);
    } else if (at) noteAt = at;
    showDrafts(sv);
    $notes.classList.toggle('kept-only', !on);
    $notes.hidden = !on && $noteKept.hidden;
  }
  function showDrafts(sv) {
    $noteKept.replaceChildren(...Array.from(drafts.values(), d => {
      const box = el('div', 'ask');
      const row = el('div', 'small-row');
      row.append(button('Add to ' + d.name, 'small', () => sendDraft(d)),
        button('Discard', 'small', () => { drafts.delete(d.key); updateDraftsNow(); }));
      box.append(el('p', null, 'Unsent note for ' + d.name + ': ' + d.text));
      if (d.error) box.append(el('p', 'error', d.error));
      box.append(row);
      return box;
    }));
    $noteKept.hidden = !sv || !drafts.size;
  }
  function updateDraftsNow() {
    showDrafts(S.sv);
    if ($noteKept.hidden && $notes.classList.contains('kept-only')) $notes.hidden = true;
  }
  // The same words for the same applicant keep their id, so a second press
  // after no answer never writes the note twice.
  async function deliver(target, text) {
    const before = sent.get(target.key);
    const resend = !!before && before.text === text;
    const noteId = resend ? before.noteId : ACRCrypto.randomId();
    sent.set(target.key, { text, noteId });
    if (S.sv.isChair) {
      await writeNote(target.tab, target.id, text, S.me.name, resend);
      await S.session.noted();
    } else {
      await S.session.sendNote({ tab: target.tab, applicant: target.id, text, noteId, resend });
    }
    sent.delete(target.key);
  }
  async function sendDraft(d) {
    if (d.sending || !S.sv) return;
    d.sending = true; d.error = null;
    try { await deliver(d, d.text); drafts.delete(d.key); }
    catch (e) { d.error = 'Not added: ' + e.message; }
    d.sending = false;
    updateDraftsNow();
  }
  $noteAdd.addEventListener('click', async () => {
    const text = $noteText.value.trim();
    const target = noteAt;
    if (!text || !S.sv || !target) return;
    noteBusy = true;
    $noteAdd.disabled = true;
    $noteAdd.textContent = 'Adding\u2026';
    $noteStatus.hidden = true;
    let error = null;
    try { await deliver(target, text); } catch (e) { error = e; }
    noteBusy = false;
    $noteAdd.textContent = 'Add note';
    $noteAdd.disabled = !$noteText.value.trim();
    const moved = target.key !== notesFor;
    if (error && moved) {
      // Never put back in the box: there it could go to the wrong applicant.
      drafts.set(target.key, Object.assign({ text, error: 'Not added: ' + error.message }, target));
      updateDraftsNow();
      $notes.hidden = false;
    } else if (error) {
      noteForm(true);
      $noteStatus.textContent = 'Not added: ' + error.message;
      $noteStatus.hidden = false;
    } else if (moved) {
      const d = drafts.get(target.key);
      if (d && d.text === text) { drafts.delete(target.key); updateDraftsNow(); }
    } else {
      if ($noteText.value.trim() === text) { $noteText.value = ''; noteForm(false); }
      $noteDone.hidden = false;
    }
  });

  // Previous, the applicant's number (type another and press Go), and Skip.
  // A half-typed number survives redraws, and only Go or Enter moves the call.
  function pager(sv, i) {
    const row = el('form', 'pager');
    const prev = button('', 'round', () => goTo(i - 1), 'prev');
    prev.setAttribute('aria-label', 'Previous'); prev.title = 'Previous';
    prev.disabled = i <= 0 || S.busy;
    const next = button('', 'round', () => goTo(i + 1), 'next');
    next.setAttribute('aria-label', 'Skip'); next.title = 'Skip';
    next.disabled = i >= S.rows.length - 1 || S.busy;
    const key = sv.tab + '|' + sv.id;
    if (S.goFor !== key) { S.goFor = key; S.goDraft = null; }
    const input = el('input');
    input.id = 'go-to'; input.inputMode = 'numeric'; input.autocomplete = 'off';
    input.value = S.goDraft === null ? String(sv.n) : S.goDraft;
    input.setAttribute('aria-label', 'Go to applicant');
    const wanted = () => {
      const n = Number(input.value);
      return Number.isInteger(n) && n >= 1 && n <= S.rows.length && n !== sv.n ? n : 0;
    };
    const go = button('Go', 'small', () => {});
    go.type = 'submit';
    go.hidden = !wanted();
    input.addEventListener('focus', () => { if (S.goDraft === null) input.select(); });
    input.addEventListener('input', () => { S.goDraft = input.value; go.hidden = !wanted(); });
    row.addEventListener('submit', e => { e.preventDefault(); const n = wanted(); if (n && !S.busy) goTo(n - 1); });
    const mid = el('div', 'pager-mid');
    mid.append(input, el('span', 'muted', 'of ' + sv.total), go);
    row.append(prev, mid, next);
    return row;
  }

  function chairControls(sv, a, i) {
    let main;
    if (S.client && !S.activity) {
      const row = el('div', 'small-row');
      row.append(button('Open the main stage', 'small', async () => { await openStage(); render(); }, 'stage'));
      const out = [];
      if (S.stageError) out.push(el('p', 'error', 'The main stage did not open: ' + S.stageError));
      out.push(row);
      return out.concat(chairControlsInner(sv, a, i));
    }
    return chairControlsInner(sv, a, i);
  }

  function chairControlsInner(sv, a, i) {
    if (sv.recorded) return [button('Next applicant', 'filled', () => goNextUndecided(i), 'next'), pager(sv, i)];
    if (!sv.revealed) return [button('Reveal votes', 'filled', () => act(() => S.session.reveal()), 'reveal'), pager(sv, i)];
    const pick = decisionPicker();
    const main = button(S.pick ? 'Record ' + S.pick : 'Pick the decision', 'filled', () => record(a, a.decisionCell));
    main.disabled = !S.pick || S.busy;
    const row = el('div', 'main-row');
    row.append(main, button('Vote again', '', () => act(() => S.session.voteAgain()), 'again'));
    return [pick, row, pager(sv, i)];
  }

  function renderConfirm(a) {
    const c = S.confirm;
    show([el('p', null, 'The sheet changed since this applicant opened.'),
      el('p', null, 'It now says: ' + (c.current || '(empty)')),
      el('p', null, 'Replace it with ' + ACR.decisionToCell(c.decision) + ' (' + c.decision + ')?')],
    [button('Replace', 'filled', () => { const d = S.confirm; S.confirm = null; S.pick = d.decision; record(d.a, d.current); }),
      button('Cancel', '', () => { S.confirm = null; render(); })]);
  }

  // expected: what the chair saw in the decision cell. Anything else in the
  // sheet now is shown and confirmed first (R22).
  async function record(a, expected) {
    const decision = S.pick;
    const sv = S.sv;
    if (!decision || !sv || S.busy) return;
    S.busy = true; S.recordError = null; render();
    try {
      const res = await ACRRecord.recordDecision({ api: API, sid: SID, tab: sv.tab, sheetId: sheetIdOf(sv.tab), id: a.id, expected, decision, chairName: S.me.name });
      useTab(sv.tab, res.found);
      S.busy = false;
      if (res.changed) { S.confirm = { a, decision, current: res.current }; return render(); }
      S.pick = null;
      await S.session.recorded(decision);
    } catch (e) {
      S.busy = false;
      if (e.status === 403) S.recordError = 'Your account can only view this spreadsheet, so it cannot record. Hand the chair to someone who can edit it.';
      else if (e.refused) S.recordError = e.message;
      else return viewError(e.message, e);
      render();
    }
  }

  function setCell(i, col, value) {
    const r = S.rows[i].r;
    while (r.length <= col) r.push('');
    r[col] = value;
  }

  async function act(fn) {
    try { await fn(); } catch (e) { viewError(e.message, e); }
  }

  function applicantRef(i) {
    return { tab: S.tab, sheetRow: S.rows[i].sheetRow, id: S.rows[i].id, n: i + 1, total: S.rows.length };
  }

  function goTo(i) {
    if (i < 0 || i >= S.rows.length) return;
    S.pick = null; S.confirm = null; S.recordError = null;
    act(() => S.session.goTo(applicantRef(i)));
  }

  function goNextUndecided(i) {
    const n = ACR.nextUndecidedWrapping(S.rows.map(x => x.r), S.headers, i + 1);
    if (n < 0) { S.pick = null; act(() => S.session.goTo({ tab: S.tab, sheetRow: -1, n: S.rows.length, total: S.rows.length })); return; }
    goTo(n);
  }

  // ---------- data ----------
  async function loadTab(title) {
    const values = await API.getValues(SID, ACR.quoteTab(title));
    const parsed = ACR.parseTab(values);
    if (!parsed) throw new Error('No "Unique ID" column on ' + title);
    useTab(title, parsed);
  }

  function useTab(title, parsed) {
    S.tab = title;
    S.headers = parsed.headers;
    S.sheetTabId = sheetIdOf(title);
    S.rows = parsed.rows;
  }

  // Opens the main stage for everyone (startActivity). Measured 2026-11-19:
  // trusting getActivityStartingState skipped this and no stage opened.
  async function openStage() {
    if (!S.client) return;
    try {
      await S.client.startActivity({
        mainStageUrl: new URL('stage/', location.href).href,
        sidePanelUrl: location.href.split('?')[0],
      });
      S.activity = true; S.stageError = null;
    } catch (e) {
      const m = String((e && e.message) || e);
      if (/ongoing/i.test(m)) { S.activity = true; S.stageError = null; return; }
      S.activity = false;
      S.stageError = /Policy/i.test(m) ? "The call's host settings don't allow add-on activities." : m;
    }
  }

  async function startReview(title) {
    S.lobbyError = null;
    show([el('p', 'muted', 'Loading ' + title + '…')]);
    try {
      if (!(await API.canEdit(SID))) {
        S.lobbyError = 'A chair needs edit access to this spreadsheet. Ask someone who can edit it to start the review.';
        if (S.sv) viewError(S.lobbyError); else render();
        return;
      }
      // Ask once more first: a review whose chair answers is never replaced.
      await S.session.join();
      await sleep(1500);
      await S.session.settle();
      if (S.sv && !S.sv.chairGone) return render();
      await loadTab(title);
      await openStage();
      const first = ACR.nextUndecided(S.rows.map(x => x.r), S.headers, 0);
      const ref = first < 0 ? { tab: title, sheetRow: -1, n: S.rows.length, total: S.rows.length } : applicantRef(first);
      await S.session.start(ref);
    } catch (e) {
      viewError(e.message, e);
    }
  }

  async function checkAccess() {
    try {
      const waits = S.picked && !MOCK ? [1000, 2000, 3000, 4000, 5000] : [];
      if (waits.length) show([el('p', 'muted', 'Opening the spreadsheet\u2026')]);
      S.sheet = await ACR.retrying(() => API.getSpreadsheet(SID), {
        waits, sleep,
        retryIf: e => ACR.refusalKind(e.status, e.reason, e.message) === 'noaccess',
      });
    } catch (e) {
      const kind = ACR.refusalKind(e.status, e.reason, e.message);
      S.sheetRefusal = e.status + (e.reason ? ' ' + e.reason : '') + ' ' + e.message;
      S.lastError = 'sheet: ' + S.sheetRefusal;
      if (kind === 'noaccess') { if (S.picked || MOCK) viewNoAccess(); else viewPick(); return false; }
      if (kind === 'scope') {
        show([el('p', null, 'ACR Helper needs permission to open the review spreadsheet.'),
          el('p', 'muted', 'Sign in again and allow access on Google\u2019s screen.')],
        [button('Sign in again', 'filled', () => signIn(false, true))]);
        return false;
      }
      throw e;
    }
    $sub.textContent = S.sheet.title;
    ensureDoor().catch(e => { S.lastError = 'door: ' + e.message; });
    return true;
  }

  async function openSession() {
    await ensureMeeting();
    let keyB64 = await API.getAcrKey(SID);
    if (!keyB64) {
      keyB64 = ACRCrypto.newGroupKey();
      try { await API.createAcrKey(SID, keyB64); } catch (e) {
        if (e.status === 403) throw new Error('A chair with edit access must open ACR Helper first, to set up the review');
        throw e;
      }
    }
    const groupKey = await ACRCrypto.importGroupKey(keyB64);
    const channel = await ACRCrypto.channelName(keyB64, S.meetingCode);
    const transport = ACRTransport.make(channel, { local: HARNESS || MOCK });
    S.transport = transport;
    S.session = new ACRSession.Session({
      me: S.me, groupKey, channel, transport,
      onNote: n => writeNote(n.tab, n.applicant, n.text, n.from.name, n.resend),
      onOffer: async () => {
        try {
          if (await API.canEdit(SID)) return null;
          return 'their account can only view or comment on the spreadsheet, and the chair records decisions in it';
        } catch (e) { return 'Google said: ' + e.message; }
      },
      onChange: v => {
        if (S.sv && v && v.round !== S.sv.round) { S.pick = null; S.confirm = null; S.recordError = null; }
        const reread = S.sv && v && v.rowRev !== S.sv.rowRev && S.tab === v.tab;
        S.sv = v;
        if (S.door) S.door.setRunning(v && v.isChair ? S.me : null);
        if (reread) loadTab(v.tab).then(render, e => { S.lastError = e.message; render(); });
        else render();
      },
    });
    if (transport.onReconnect) transport.onReconnect(() => S.session.resync().catch(() => {}));
    if (transport.onState) transport.onState(state => { if (state === 'joined') waitForReview(); if (!S.busy) render(); });
    if (connected()) waitForReview();
    await S.session.join();
    setInterval(() => S.session.heartbeat().catch(() => {}), 15000);
  }

  // Sign-in (REQUIREMENTS R1-R3; Ben, 2026-11-19: everything from the sidebar).
  // Google's token client opens Google's own window straight from this press,
  // and closes it itself; after the first Allow it finishes without asking.
  // Google's sign-in page cannot be framed, so one Google window is the floor.
  // If that window is refused, fall back to the sign-in tab on our origin.
  let tokenClient = null;
  let pendingAgain = false;
  function initTokenClient() {
    if (tokenClient || !window.google || !google.accounts || !google.accounts.oauth2 || !ACR_CONFIG.oauthClientId) return tokenClient;
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: ACR_CONFIG.oauthClientId,
      scope: ACR_CONFIG.scopes,
      include_granted_scopes: false,
      prompt: '',
      callback: r => {
        if (r.error) return viewError('Sign-in did not finish: ' + r.error);
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_FILE)) {
          show([el('p', null, 'ACR Helper needs permission to open the review spreadsheet.'),
            el('p', 'muted', 'Sign in again and allow access on Google\u2019s screen.')],
          [button('Sign in again', 'filled', () => signIn(false, true))]);
          return;
        }
        gotToken(r.access_token, Number(r.expires_in) || 3600, pendingAgain);
      },
      error_callback: e => {
        if (e && e.type === 'popup_failed_to_open') return signInTab(pendingAgain);
        if (e && e.type === 'popup_closed') return pendingAgain && S.session ? render() : viewSignIn();
        viewError('Sign-in did not finish: ' + ((e && (e.type || e.message)) || 'unknown'));
      },
    });
    return tokenClient;
  }

  function signIn(again, consent, choose) {
    if (!ACR_CONFIG.oauthClientId) return viewError('Google sign-in is not set up yet (needs the OAuth client ID).');
    pendingAgain = !!again;
    const c = initTokenClient();
    if (!c) return signInTab(again);
    // The last account used in THIS tab, so Google can skip its chooser. Per tab,
    // never localStorage: every Meet tab in a Chrome profile shares that, so a
    // second account's panel silently got the first account's token (Marketplace
    // rejection, 2026-11-27: gsmtestuser's picker said "No spreadsheets").
    let hint = '';
    try { hint = sessionStorage.getItem('acr-hint') || ''; } catch (_) {}
    const opts = consent ? { prompt: 'consent' } : {};
    if (choose) opts.prompt = 'select_account';
    else if (hint) opts.hint = hint;
    c.requestAccessToken(opts);
  }

  function gotToken(token, expiresIn, again) {
    API.setToken(token);
    S.tokenExpiresAt = Date.now() + expiresIn * 1000;
    S.expiring = false;
    if (again && S.session) return render();
    afterSignIn();
  }

  function signInTab(again) {
    const popup = window.open('signin/?v=' + ACR_CONFIG.version, 'acr-signin');
    if (!popup) return viewError('The sign-in window was blocked. Allow pop-ups for Meet and try again.');
    const onMsg = e => {
      if (e.origin !== location.origin || e.source !== popup || !e.data || !e.data.acrToken) return;
      window.removeEventListener('message', onMsg);
      gotToken(e.data.acrToken, e.data.expiresIn, again);
    };
    window.addEventListener('message', onMsg);
  }

  async function afterSignIn() {
    try {
      S.me = await API.getUserInfo();
      const sid = MOCK ? SID : ACR.sheetFor(S.me && S.me.email, ACR_CONFIG);
      if (sid !== SID) {
        if (S.door) { try { S.door.close(); } catch (_) {} }
        S.door = null; S.doorOpening = null; SID = sid;
      }
      try { if (S.me && S.me.email) sessionStorage.setItem('acr-hint', S.me.email); } catch (_) {}
      if (!(await checkAccess())) return;
      if (!S.session) await openSession();
      render();
    } catch (e) {
      if (e.status === 401) return viewSignIn();
      viewError(e.message || String(e), e);
    }
  }

  setInterval(() => {
    if (!S.tokenExpiresAt || S.expiring) return;
    if (S.tokenExpiresAt - Date.now() < 5 * 60000) { S.expiring = true; render(); }
  }, 30000);

  function diag() {
    if (!DIAG) return;
    $diag.hidden = false;
    const sv = S.sv;
    $diag.textContent = 'v' + ACR_CONFIG.version + (MOCK ? ' MOCK' : '') + ' me=' + (S.me ? S.me.name : '-') +
      ' chair=' + (sv ? sv.isChair : '-') + ' activity=' + S.activity + ' tab=' + (S.tab || '-') +
      ' row=' + (sv ? sv.sheetRow : '-') + ' present=' + (sv ? sv.present : '-') +
      ' door=' + (S.door ? (S.door.asking ? 'asking' : S.door.pending().length + ' asks') : '-') +
      ' channel=' + (S.transport ? S.transport.kind + (S.transport.state ? ':' + S.transport.state : '') : '-') +
      (S.tokenExpiresAt ? ' token=' + Math.round((S.tokenExpiresAt - Date.now()) / 60000) + 'm' : '') +
      (S.session && S.session.lastError ? '\nsession: ' + S.session.lastError : '') +
      (S.lastError ? '\nlast error: ' + S.lastError : '');
  }

  // ---------- boot ----------
  async function boot() {
    try {
      if (MOCK) {
        await loadScript('../assets/mock.js?v=' + ACR_CONFIG.version);
        const who = params.get('as') || 'Test Chair';
        API.useMock(window.ACR_MOCK, { name: who, email: who.toLowerCase().replace(/\W+/g, '.') + '@example.invalid' }, params.get('noaccess') === '1', params.get('viewonly') === '1');
      }
      if (!HARNESS) await connectMeet();
      if (!MOCK) { viewSignIn(); return; }
      await afterSignIn();
    } catch (e) {
      viewError(e.message || String(e), e);
    }
  }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.append(s);
    });
  }

  async function connectMeet() {
    try {
      if (!S.client) {
        if (!window.meet) await loadScript('https://www.gstatic.com/meetjs/addons/1.2.0/meet.addons.js');
        const session = await meet.addon.createAddonSession({ cloudProjectNumber: ACR_CONFIG.cloudProjectNumber });
        S.client = await session.createSidePanelClient();
        S.client.on('frameToFrameMessage', m => {
          try {
            // A stage that starts listening late gets the last view again.
            if (JSON.parse(m.payload).type !== 'stage-ready') return;
            if (S.lastStage) sendStage(S.lastStage); else render();
          } catch (_) {}
        });
      }
      for (let i = 0; i < 3 && !S.meetingCode; i++) {
        if (i) await sleep(1000);
        try { S.meetingCode = (await S.client.getMeetingInfo()).meetingCode || null; } catch (e) { S.lastError = 'Meet: ' + (e.message || e); }
      }
    } catch (e) {
      S.lastError = 'Meet: ' + (e.message || e);
    }
  }

  // Every panel in one call must use the same meeting code, so a panel without
  // it joins nothing rather than a channel shared with other calls.
  async function ensureMeeting() {
    if (!S.meetingCode && !HARNESS && !MOCK) await connectMeet();
    if (!S.meetingCode && (HARNESS || MOCK)) S.meetingCode = 'local-test';
    if (!S.meetingCode) throw new Error('Meet did not say which call this is. Try again, or close ACR Helper and open it again.');
  }

  window.ACR_PANEL = { S, openPicker };
  boot();
})();
