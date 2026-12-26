// The main stage draws only what this person's own panel sends it.
(function () {
  const params = new URLSearchParams(location.search);
  const HARNESS = params.get('harness') === '1';
  const DIAG = params.get('diag') === '1';
  const root = document.getElementById('root');
  const diagEl = document.getElementById('diag');
  let lastView = null;
  let lastMsgAt = null;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  // Vote progress, the reveal, and the record are said once, to a region that
  // is never redrawn.
  const announceEl = document.getElementById('announce');
  let announced = '';
  function announce(text) {
    if (!text || text === announced) return;
    announced = text;
    announceEl.textContent = text;
  }

  function said(v) {
    if (v.recorded) return 'Recorded: ' + v.recorded;
    const vs = v.votes;
    if (!vs) return '';
    if (!vs.revealed) return vs.voters.length + ' of ' + vs.total + ' have voted';
    const t = ACR.tally(vs.revealed);
    const counts = ACR.VOTES.filter(c => t[c]).map(c => c + ' ' + t[c]).join(', ');
    const missing = (vs.missing || []).map(named).join(', ');
    return 'Votes revealed: ' + (counts || 'no votes') + (missing ? '. Did not vote: ' + missing : '') + (vs.split ? '. Split decision.' : '');
  }

  const named = r => r.name + (r.chair ? ' (chair)' : '');

  function msg(text) {
    root.replaceChildren(el('div', 'stage-msg', text));
  }

  // Three fixed regions: who, what the sheet says, and the votes. Only the
  // region that changed is redrawn, so a vote never moves what someone is reading.
  let drawn = null;
  let wide = false;
  // Each person's own choice, on their own stage.
  let showingContext = false;

  function renderApplicant(v) {
    const a = v.applicant;
    const key = JSON.stringify([a, v.tab, v.position]);
    if (!drawn || drawn.key !== key || !drawn.view.isConnected) {
      const same = drawn && drawn.id === a.id && drawn.view.isConnected;
      // A new applicant opens on their own record.
      if (!same) { wide = false; showingContext = false; }
      const scrolled = same ? Array.from(drawn.view.querySelectorAll('.pane'), p => [p.dataset.pane, p.scrollTop]) : [];
      const bodyTop = same ? drawn.view.querySelector('.s-body').scrollTop : 0;
      const view = el('div', 'stage-view');
      const foot = el('div', 's-foot');
      view.append(stageHead(v), stageBody(a), foot);
      root.replaceChildren(view);
      drawn = { key, id: a.id, view, foot };
      setWide(wide);
      view.querySelector('.s-body').scrollTop = bodyTop;
      for (const [name, top] of scrolled) {
        const p = view.querySelector('.pane[data-pane="' + name + '"]');
        if (p) p.scrollTop = top;
      }
    }
    drawContext(v);
    drawn.foot.replaceChildren(...stageFoot(v));
    drawn.foot.hidden = !drawn.foot.childElementCount;
    markMore();
  }

  function stageHead(v) {
    const a = v.applicant;
    const head = el('header', 's-head');
    const who = el('div', 's-who');
    who.append(el('h1', null, a.name || a.id));
    who.append(el('p', 'muted', [a.id, v.tab, v.position && v.position.n + ' of ' + v.position.total].filter(Boolean).join(' · ')));
    const links = el('nav', 's-links');
    for (const l of ACR.buildLinks(a.id, a.pk)) {
      if (!l.url) { links.append(el('span', 's-link bad', l.label + ': ' + l.error)); continue; }
      const link = el('a', 's-link', l.label);
      link.append(ACR_ICON('open'));
      link.href = l.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.referrerPolicy = 'no-referrer';
      links.append(link);
    }
    const toggle = el('button', 's-link s-context-btn');
    toggle.type = 'button';
    toggle.addEventListener('click', () => { showingContext = !showingContext; drawContext(lastView); markMore(); });
    links.prepend(toggle);
    head.append(who, links);
    return head;
  }

  // The name is the headline, so it is not repeated in Profile.
  const IN_HEAD = ['first name', 'last name'];
  // A rule after each family of scores, and weight on the sheet's own averages.
  const ENDS_FAMILY = ['average on first 4 challenges', 'expression score', 'average accomplishment score'];
  const SUMMARY = ['average on first 4 challenges', 'average accomplishment score', 'overall score'];

  // Context takes the applicant's place until pressed again.
  function drawContext(v) {
    const view = drawn && drawn.view;
    if (!view) return;
    const toggle = view.querySelector('.s-context-btn');
    toggle.replaceChildren(ACR_ICON(showingContext ? 'Profile' : 'Scores'), el('span', null, showingContext ? 'Applicant' : 'Context'));
    toggle.setAttribute('aria-pressed', String(showingContext));
    view.querySelector('.s-body').hidden = showingContext;
    let box = view.querySelector('.s-context');
    if (!showingContext) { if (box) box.remove(); return; }
    const text = JSON.stringify(v.context || null);
    if (box && box.dataset.text === text) return;
    const top = box ? box.scrollTop : 0;
    const next = contextView(v);
    next.dataset.text = text;
    if (box) box.replaceWith(next); else view.querySelector('.s-body').before(next);
    next.scrollTop = top;
  }

  function contextView(v) {
    const box = pane(el('div', 's-context'), 'Context');
    const c = v.context;
    if (!c || c.none) { box.append(el('p', 'muted', c ? c.none : '')); return box; }
    const table = (cls, head) => {
      const t = el('table', cls);
      const tr = el('tr');
      head.forEach(h => { const th = el('th', null, h); th.scope = 'col'; tr.append(th); });
      t.append(tr);
      return t;
    };
    const row = (t, label, cells) => {
      const tr = el('tr');
      const th = el('th', null, label); th.scope = 'row';
      tr.append(th, ...cells.map(x => el('td', null, x)));
      t.append(tr);
    };

    const counts = card('Applications', 's-counts', 'Profile');
    const t = table('s-table', [''].concat(c.groups.map(g => g.name)));
    if (!c.noPool) row(t, c.cycle ? 'Applications, ' + c.cycle : 'Applications', c.groups.map(g => String(g.applications)));
    if (!c.noPool && !c.cycle) t.querySelector('tr:last-child th').textContent = 'Applications, all cycles';
    row(t, 'On the committee\u2019s tabs', c.groups.map(g => String(g.reviewed)));
    for (const d of ['Admit', 'Waitlist', 'Reject']) row(t, { Admit: 'Recorded Yes', Waitlist: 'Recorded Maybe', Reject: 'Recorded No' }[d], c.groups.map(g => String(g[d])));
    row(t, 'No decision yet', c.groups.map(g => String(g.undecided)));
    counts.append(t);
    if (c.unread) counts.append(el('p', 'muted', c.unread + ' applications have no citizenship ACR Helper can read, so are not counted.'));
    box.append(counts);

    const stand = card('Where this applicant differs', 's-stand', 'Scores');
    if (c.standouts.length) {
      const ul = el('ul');
      for (const s of c.standouts) {
        const li = el('li');
        li.append(el('strong', null, s.label + ' ' + s.value),
          el('span', null, s.way + ' than ' + s.count + ' of ' + s.of + ' others from ' + s.place + ' (median ' + s.median + ')'));
        ul.append(li);
      }
      stand.append(ul);
    } else {
      stand.append(el('p', 'muted', c.few ? 'Too few others from this country or region for context.' : 'No score or EFC is above or below nine in ten of the others.'));
    }
    box.append(stand);

    if (c.aid.length) {
      const aid = card('Financial aid averages', 's-money', 'Financial aid');
      const m = table('s-table', ['', 'This applicant'].concat(c.groups.map(g => 'Others, ' + g.name)));
      for (const a of c.aid) row(m, a.label, [a.self || '\u2014'].concat(a.averages.map(x => x ? x.average + ' (of ' + x.n + ')' : '\u2014')));
      aid.append(m);
      box.append(aid);
    }
    return box;
  }

  // A region that scrolls on its own, by wheel or keyboard.
  function pane(box, name) {
    box.classList.add('pane');
    box.dataset.pane = name;
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', name);
    return box;
  }

  function card(title, cls, iconName) {
    const box = el('section', 's-card ' + (cls || ''));
    const h = el('h2');
    h.append(ACR_ICON(iconName || title), el('span', null, title));
    box.append(h);
    return box;
  }

  function stageBody(a) {
    const body = el('div', 's-body');
    const groups = new Map(a.groups.map(g => [g.title, g.fields]));
    const data = pane(el('div', 's-data'), 'Applicant data');
    for (const title of ['Scores', 'Profile', 'Financial aid']) {
      const fields = (groups.get(title) || []).filter(f => !IN_HEAD.includes(ACR.headerKey(f.label)));
      if (!fields.length) continue;
      const box = card(title, title === 'Scores' ? 'scores' : title === 'Financial aid' ? 'aid' : 'profile');
      const dl = el('dl');
      for (const f of fields) {
        const k = ACR.headerKey(f.label);
        const row = el('div', (SUMMARY.includes(k) ? 'sum ' : '') + (title === 'Scores' && ENDS_FAMILY.includes(k) ? 'ends' : ''));
        row.append(el('dt', null, f.label), el('dd', null, f.value));
        dl.append(row);
      }
      box.append(dl);
      data.append(box);
    }
    body.append(data);
    const notes = groups.get('Notes');
    if (notes) { body.append(notesCard(notes)); body.classList.add('has-notes'); }
    return body;
  }

  function notesCard(fields) {
    const box = pane(card('Notes', 's-notes'), 'Notes');
    const b = el('button', 's-wide');
    b.type = 'button';
    b.addEventListener('click', () => { setWide(!wide); markMore(); });
    box.querySelector('h2').append(b);
    for (const f of fields) {
      const part = el('div', 's-source');
      part.append(el('h3', null, f.label));
      for (const n of ACR.parseNotes(f.value)) {
        const note = el('article', n.by ? 'signed' : '');
        if (n.by) {
          const meta = el('p', 's-by');
          meta.append(el('strong', null, n.by), el('span', 'muted', n.date));
          note.append(meta);
        }
        note.append(el('p', 's-text', n.text));
        part.append(note);
      }
      box.append(part);
    }
    return box;
  }

  function setWide(on) {
    wide = on;
    const body = root.querySelector('.s-body');
    const b = root.querySelector('.s-wide');
    if (!body || !b) return;
    body.classList.toggle('wide', on);
    b.replaceChildren(ACR_ICON(on ? 'shrink' : 'expand'));
    b.title = on ? 'Show everything' : 'Show only notes';
    b.setAttribute('aria-label', b.title);
  }

  // Fades the bottom edge of anything with more to scroll to.
  function markMore() {
    for (const p of root.querySelectorAll('.pane, .s-body')) {
      p.classList.toggle('more', p.scrollHeight - p.clientHeight - p.scrollTop > 4);
    }
  }
  root.addEventListener('scroll', markMore, true);

  function stageFoot(v) {
    const out = [];
    const vs = v.votes;
    if (vs && !vs.revealed) {
      const row = el('div', 's-voting');
      row.append(el('strong', null, (vs.again ? 'Voting again: ' : '') + vs.voters.length + ' of ' + vs.total + ' have voted'));
      for (const n of vs.voters) row.append(el('span', 's-chip', n));
      out.push(row);
    }
    if (vs && vs.revealed) {
      const t = ACR.tally(vs.revealed);
      const row = el('div', 's-tally');
      for (const c of ACR.VOTES) {
        const box = el('div', 's-count v-' + c + (t[c] ? '' : ' none'));
        const top = el('p', 's-count-top');
        top.append(ACR_ICON(c), el('span', null, c), el('strong', null, String(t[c])));
        box.append(top);
        const names = vs.revealed.filter(r => r.choice === c).map(named);
        if (names.length) box.append(el('p', 's-names', names.join(', ')));
        row.append(box);
      }
      out.push(row);
      const side = el('div', 's-side');
      if (vs.split && !v.recorded) side.append(el('p', 's-split', vs.discussed ? 'Split decision, discussed' : 'Split decision: discuss'));
      const chair = vs.revealed.find(r => r.chair);
      const who = el('p', 's-chair');
      who.append(ACR_ICON('chair'), el('span', null, 'Chair: ' + (chair ? chair.choice : 'did not vote')));
      side.append(who);
      const missing = (vs.missing || []).map(named);
      if (missing.length) side.append(el('p', 's-missing', 'Did not vote: ' + missing.join(', ')));
      out.push(side);
    }
    if (v.recorded) {
      const done = el('div', 's-recorded v-' + v.recorded);
      done.append(ACR_ICON(v.recorded), el('span', null, 'Recorded: ' + v.recorded));
      out.push(done);
    } else if (v.applicant.decisionCell) {
      out.push(el('div', 's-decided', ACR.sheetStatus(v.applicant)));
    }
    return out;
  }

  function render(v) {
    lastView = v;
    switch (v && v.type) {
      case 'applicant': renderApplicant(v); announce(said(v)); break;
      case 'noaccess': msg("This review's spreadsheet isn't shared with you. Ask for access in the side panel."); break;
      case 'pick': msg('Choose the review spreadsheet in the side panel.'); break;
      case 'asked': msg((v.chair ? v.chair + ' is running a review. ' : '') + 'Waiting for access to the spreadsheet.'); break;
      case 'signin': msg('Sign in from the side panel to see the review.'); break;
      case 'waiting': msg('Waiting for the chair to start the review.'); break;
      case 'done': msg('Every applicant on this tab has a decision.'); break;
      case 'error': msg('Something went wrong: ' + v.message); announce('Something went wrong: ' + v.message); break;
      default: msg('Joining the review…');
    }
    updateDiag();
  }

  function updateDiag() {
    if (!DIAG) return;
    diagEl.hidden = false;
    diagEl.textContent = 'v' + ACR_CONFIG.version + ' view=' + (lastView ? lastView.type : 'none') +
      ' lastMsg=' + (lastMsgAt ? Math.round((Date.now() - lastMsgAt) / 1000) + 's ago' : 'never') +
      ' size=' + window.innerWidth + 'x' + window.innerHeight;
  }

  function onMessage(text) {
    lastMsgAt = Date.now();
    try { render(JSON.parse(text)); } catch (e) { render({ type: 'error', message: 'Bad message from panel' }); }
  }

  window.addEventListener('resize', () => { markMore(); updateDiag(); });
  window.ACR_STAGE = { render, onMessage };

  if (ACR_OUTSIDE(HARNESS, '../../support/', root)) return;

  if (HARNESS) {
    window.addEventListener('message', e => { if (e.source === window.parent) onMessage(e.data); });
    if (params.get('mock') === '1') harnessMock();
    return;
  }

  const s = document.createElement('script');
  s.src = 'https://www.gstatic.com/meetjs/addons/1.2.0/meet.addons.js';
  s.onload = async () => {
    try {
      const session = await meet.addon.createAddonSession({ cloudProjectNumber: ACR_CONFIG.cloudProjectNumber });
      const client = await session.createMainStageClient();
      client.on('frameToFrameMessage', m => onMessage(m.payload));
      client.notifySidePanel(JSON.stringify({ type: 'stage-ready' }));
    } catch (e) {
      render({ type: 'error', message: e.message || String(e) });
    }
  };
  s.onerror = () => render({ type: 'error', message: "Meet's add-on script did not load" });
  document.head.append(s);

  function harnessMock() {
    // ?context=1 opens the context; only the harness works them out here.
    if (params.get('context') === '1') {
      const cs = document.createElement('script');
      cs.src = '../../assets/acr-context.js?v=' + ACR_CONFIG.version;
      cs.onload = () => { params.set('context', 'ready'); harnessMock(); };
      document.head.append(cs);
      return;
    }
    const sc = document.createElement('script');
    sc.src = '../../assets/mock.js?v=' + ACR_CONFIG.version;
    sc.onload = () => {
      const rows = ACR_MOCK.tabs['Early Action'];
      const headers = rows[0];
      const i = Number(params.get('row') || 1);
      const a = ACR.buildApplicant(headers, rows[i]);
      const state = params.get('votes');
      const v = { type: 'applicant', applicant: a, tab: 'Early Action', position: { n: i, total: rows.length - 1 } };
      const names = ['Test Chair', 'Test Member A', 'Test Member B', 'Test Member C', 'Test Member D'];
      const choices = ['Admit', 'Waitlist', 'Admit', 'Discuss', 'Reject'];
      if (state === 'hidden') v.votes = { total: 5, voters: names.slice(0, 3) };
      if (state === 'revealed' || state === 'recorded') v.votes = { total: 5, voters: names, revealed: names.map((n, k) => ({ name: n, choice: choices[k] })) };
      if (state === 'recorded') v.recorded = 'Admit';
      const open = params.get('context') === 'ready';
      if (open) {
        const tabs = ['Early Action', 'Waitlist'].map(t => ACR.parseTab(ACR_MOCK.tabs[t]));
        v.context = ACRContext.contextFor(a.id, ACRContext.parsePool(ACR_MOCK.tabs['Metabase Data']), ACRContext.parseReviewed(tabs));
      }
      render(v);
      if (open) root.querySelector('.s-context-btn').click();
    };
    document.head.append(sc);
  }
})();
