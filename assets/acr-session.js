// One review session shared by every panel in the call (REQUIREMENTS 4.3, 4.4).
// The chair's panel owns the state and rebroadcasts it; members follow.
// Votes are sealed to the chair's one-time key and opened only on Reveal.
// Anyone may add a note: a member's note travels to the chair's panel, which
// writes it to the sheet with the member's name (decision 017). The chair may
// hand the chair to anyone present; sealed votes are re-sealed to the new
// chair's key, so no vote is lost and no one else can open them.
// Nothing here is ever written to storage (R20).
(function (root) {
  const C = typeof module !== 'undefined' && module.exports ? require('./acr-crypto.js') : root.ACRCrypto;
  const ACR = typeof module !== 'undefined' && module.exports ? require('./acr-lib.js') : root.ACR;
  const PRESENT_MS = 45000;
  const CHOICES = ['Admit', 'Waitlist', 'Reject', 'Discuss'];
  const NOTE_WAIT_MS = 20000;
  const NOTE_MAX = 2000;
  // The chair sends its state on every 15 s heartbeat. Longer than one minute,
  // because Chrome can slow a hidden tab's timers to once a minute.
  const CHAIR_GONE_MS = 75000;
  const HANDOFF_WAIT_MS = 10000;
  // A heartbeat still waiting for a connection when the next is due is dropped,
  // so a long outage does not end in a burst of old ones.
  const BEAT_TTL_MS = 15000;

  // Within one review, each handover starts a new term and `rev` counts within
  // it, so a chair who was offline can never outrank the one who took over.
  const later = (a, b) => (a.term || 0) !== (b.term || 0) ? (a.term || 0) > (b.term || 0) : a.rev > b.rev;

  class Session {
    // transport: { send(text, ttlMs), subscribe(cb(text)) }; me: { name, email }
    // onNote(note) (chair's panel): writes a member's note; throws to refuse.
    // onOffer() (a member's panel): null to take the chair, or why it cannot.
    constructor({ me, groupKey, channel, transport, onChange, now, onNote, onOffer, noteWaitMs, handoffWaitMs }) {
      this.me = me;
      this.groupKey = groupKey;
      this.channel = channel;
      this.transport = transport;
      this.onChange = onChange || (() => {});
      this.now = now || (() => Date.now());
      this.onNote = onNote || (async () => { throw new Error('Notes cannot be written here'); });
      this.onOffer = onOffer || (async () => null);
      this.offer = null;
      this.offerError = null;
      this.pendingKeys = null;
      this.noteWaits = new Map();
      this.noteWaitMs = noteWaitMs || NOTE_WAIT_MS;
      this.handoffWaitMs = handoffWaitMs || HANDOFF_WAIT_MS;
      this.noteIds = new Map();
      this.noteQueue = Promise.resolve();
      this.handing = null;
      this.termsUsed = 0;
      this.chairHeardAt = 0;
      this.shown = null;
      this.st = null;
      this.isChair = false;
      this._clearVote();
      this.chairKeys = null;
      this.sealed = new Map();
      this.present = new Map();
      this.queue = Promise.resolve();
      this.lastError = null;
      // The meeting record: one entry per round of votes that was revealed.
      // Every panel keeps it from what the chair broadcasts, so it survives a
      // change of chair (Ben, 2026-12-25: record votes for audit).
      this.log = new Map();
      // "tab|id" of applicants who got a note, so the record includes them.
      this.notedKeys = new Set();
      transport.subscribe(text => { this.queue = this.queue.then(() => this._receive(text)).catch(e => { this.lastError = e.message; }); });
    }

    async _send(msg, ttlMs) {
      this.transport.send(await C.seal(this.groupKey, msg, this.channel), ttlMs);
    }

    _note() {
      const st = this.st;
      if (!st || !st.revealed) return;
      this.log.set(st.round, {
        round: st.round, at: st.revealedAt, tab: st.tab, id: st.id || null, chair: st.revealedBy,
        votes: st.revealed, missing: st.missing || [], split: !!st.split, discussed: !!st.discussed,
        decision: st.recorded || null, recordedBy: st.recorded ? st.recordedBy : null,
      });
    }

    // replace: these are newer than what is held (the last chair's own).
    merge(entries, replace) {
      for (const e of entries || []) if (e && e.round && (replace || !this.log.has(e.round))) this.log.set(e.round, e);
    }

    // Oldest first.
    record() { return Array.from(this.log.values()).sort((a, b) => a.at - b.at); }

    // Tells the panel only when something it draws has changed.
    _emit() {
      this._note();
      const v = this.view();
      const text = JSON.stringify(v);
      if (text === this.shown) return;
      this.shown = text;
      this.onChange(v);
    }

    chairGone() {
      return !this.isChair && !!this.st && this.now() - this.chairHeardAt > CHAIR_GONE_MS;
    }

    async _receive(text) {
      let m;
      try { m = await C.open(this.groupKey, text, this.channel); } catch (_) { return; }
      if (!m || typeof m.t !== 'string') return;
      if (m.t === 'state') return this._onState(m.st);
      if (m.t === 'noteDone') return this._onNoteDone(m);
      if (m.t === 'offer') return this._onOffer(m);
      if (m.t === 'handoff') return this._onHandoff(m);
      if (!this.isChair) return;
      if (m.t === 'hello' || m.t === 'here') {
        this._seen(m.from);
        if (m.t === 'hello') await this._broadcast();
        else await this._maybeBroadcastPresence();
      }
      if (m.t === 'vote') await this._onVote(m);
      if (m.t === 'note') await this._onNote(m);
      if (m.t === 'accept') await this._onAccept(m);
      if (m.t === 'decline') this._onDecline(m);
    }

    _seen(from) {
      if (!from || !from.email) return;
      this.present.set(from.email, { name: String(from.name || from.email), at: this.now() });
    }

    _presentCount() {
      const t = this.now();
      let n = 0;
      for (const p of this.present.values()) if (t - p.at < PRESENT_MS) n++;
      return n;
    }

    async _maybeBroadcastPresence() {
      const n = this._presentCount();
      if (this.st && n !== this.st.present) await this._broadcast();
    }

    _onState(st) {
      if (!st || !st.sid) return;
      const cur = this.st;
      if (cur && st.sid === cur.sid && (st.term || 0) === (cur.term || 0) && st.rev === cur.rev && !this.isChair) {
        this.chairHeardAt = this.now();
        return this._emit();
      }
      // A different session wins if it is later, or if this chair has gone
      // quiet: two computers' clocks need not agree.
      const newer = !cur || this.chairGone() || (st.sid === cur.sid ? later(st, cur) : st.startedAt > cur.startedAt);
      if (!newer) {
        // An earlier chair is back from an outage and does not know it was replaced.
        if (this.isChair && st.sid === cur.sid && (st.term || 0) < (cur.term || 0)) return this._send({ t: 'state', st: cur });
        return;
      }
      if (this.isChair && cur && (st.sid !== cur.sid || (st.chair && st.chair.email !== this.me.email))) {
        this.isChair = false;
        this.chairKeys = null;
        this.sealed.clear();
        this.offer = null;
      }
      this._endHandOver();
      if (!cur || cur.round !== st.round || cur.sid !== st.sid) this._clearVote();
      const newSession = !cur || cur.sid !== st.sid;
      this.st = st;
      this.chairHeardAt = this.now();
      this._emit();
      if (newSession && !this.isChair) this._send({ t: 'here', from: this.me }).catch(() => {});
    }

    async _onVote(m) {
      const st = this.st;
      if (!st || m.sid !== st.sid || m.round !== st.round || st.revealed) return;
      if (!m.from || !m.from.email || !m.sealed) return;
      // Sealed to an earlier chair, so it would not open; its sender sends it again.
      if (m.pub && m.pub !== st.chairPub.x) return;
      this._seen(m.from);
      if (m.retract) this.sealed.delete(m.from.email);
      else this.sealed.set(m.from.email, { name: String(m.from.name || m.from.email), sealed: m.sealed, id: m.id || null });
      await this._broadcast();
    }

    async _broadcast() {
      const st = this.st;
      st.rev++;
      st.voters = Array.from(this.sealed.values(), v => v.name).sort();
      st.votedBy = Array.from(this.sealed.keys());
      st.votedIds = Array.from(this.sealed.values(), v => v.id);
      st.present = Math.max(this._presentCount(), st.voters.length);
      const t = this.now();
      st.people = Array.from(this.present.entries())
        .filter(([, p]) => t - p.at < PRESENT_MS)
        .map(([email, p]) => ({ email, name: p.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      this._emit();
      await this._send({ t: 'state', st });
    }

    // ---- everyone ----
    async join() {
      this._seenSelf();
      await this._send({ t: 'hello', from: this.me });
    }

    _seenSelf() { this._seen(this.me); }

    // After a reconnect: the chair says where the call is; others ask.
    async resync() {
      if (this.isChair && this.st) await this._broadcast();
      else await this.join();
    }

    async heartbeat() {
      if (this.isChair && this.st) {
        this._seenSelf();
        const rev = this.st.rev;
        await this._maybeBroadcastPresence();
        if (this.st.rev === rev) await this._send({ t: 'state', st: this.st }, BEAT_TTL_MS);
        return;
      }
      await this._send({ t: 'here', from: this.me }, BEAT_TTL_MS);
      if (!this.st) return;
      await this._resendVote();
      this._emit();
    }

    async vote(choice) {
      if (!CHOICES.includes(choice)) throw new Error('Not a vote: ' + choice);
      const st = this.st;
      if (!st || st.revealed || st.recorded) return;
      this.myVote = choice;
      this.myVoteId = C.randomId();
      await this._sendVote();
    }

    _clearVote() { this.myVote = null; this.myVoteId = null; }

    // Whether the chair holds this vote, not an earlier one by the same person.
    _voteIn() { return !!this.myVote && (this.st.votedIds || []).includes(this.myVoteId); }

    // A vote the chair never got is sent again, sealed to the chair it has now.
    async _resendVote() {
      if (this.myVote && !this.st.revealed && !this.st.recorded && !this._voteIn()) await this._sendVote();
    }

    async _sendVote() {
      const st = this.st;
      const id = this.myVoteId;
      const sealed = await C.sealVote(st.chairPub, { choice: this.myVote, round: st.round }, st.sid + '|' + st.round);
      if (id !== this.myVoteId) return; // changed, or the call moved on, meanwhile
      const m = { t: 'vote', sid: st.sid, round: st.round, id, pub: st.chairPub.x, from: this.me, sealed };
      if (this.isChair) await this._onVote(m);
      else { this._emit(); await this._send(m); }
    }

    // ---- chair ----
    async start(applicant) {
      const after = this.st ? this.st.startedAt + 1 : 0;
      this._endHandOver();
      this.isChair = true;
      this.offer = null; this.offerError = null; this.pendingKeys = null;
      this.chairKeys = await C.newChairKeys();
      this.sealed.clear();
      this._seenSelf();
      this.st = {
        sid: C.randomId(), startedAt: Math.max(this.now(), after), term: 0, rev: 0, round: C.randomId(),
        chair: this.me, chairPub: this.chairKeys.publicJwk,
        tab: applicant.tab, sheetRow: applicant.sheetRow, id: applicant.id || null, n: applicant.n, total: applicant.total,
        voters: [], votedBy: [], present: 1, revealed: null, recorded: null,
        revealedAt: 0, revealedBy: null, recordedBy: null, missing: [], split: false, carrySplit: false, discussed: false, again: false,
        rowRev: 0, people: [],
      };
      this._clearVote();
      this.termsUsed = 0;
      await this._broadcast();
    }

    async goTo(applicant) {
      this._chairOnly();
      Object.assign(this.st, { tab: applicant.tab, sheetRow: applicant.sheetRow, id: applicant.id || null, n: applicant.n, total: applicant.total });
      this.st.again = false;
      this.st.carrySplit = false;
      await this._newRound();
    }

    async voteAgain() {
      this._chairOnly();
      this.st.again = true;
      // A split is not got past by voting again and then deciding with no vote.
      this.st.carrySplit = !!this.st.split;
      await this._newRound();
    }

    // The committee talked through a split vote and will decide without another.
    async discussed() {
      this._chairOnly();
      if (!this.st.revealed) return;
      this.st.discussed = true;
      await this._broadcast();
    }

    async _newRound() {
      this.sealed.clear();
      this._clearVote();
      Object.assign(this.st, { round: C.randomId(), revealed: null, recorded: null, revealedAt: 0, revealedBy: null, recordedBy: null, missing: [], split: false, discussed: false });
      await this._broadcast();
    }

    async reveal() {
      this._chairOnly();
      const st = this.st;
      const out = [];
      const opened_ = new Set();
      for (const [email, v] of this.sealed) {
        try {
          const opened = await C.openVote(this.chairKeys.privateKey, v.sealed, st.sid + '|' + st.round);
          if (opened.round === st.round && CHOICES.includes(opened.choice)) {
            const vote = { name: v.name, choice: opened.choice };
            if (email === st.chair.email) vote.chair = true;
            out.push(vote);
            opened_.add(email);
          }
        } catch (_) { /* a vote that does not open is left out */ }
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      // Named now, so someone who joins later is not listed as missing.
      const t = this.now();
      const missing = [];
      const add = (email, name) => {
        if (opened_.has(email) || missing.some(m => m.email === email)) return;
        missing.push(email === st.chair.email ? { name, email, chair: true } : { name, email });
      };
      for (const [email, v] of this.sealed) add(email, v.name);
      for (const [email, p] of this.present) if (t - p.at < PRESENT_MS) add(email, p.name);
      missing.sort((a, b) => a.name.localeCompare(b.name));
      st.revealed = out;
      st.missing = missing.map(m => (m.chair ? { name: m.name, chair: true } : { name: m.name }));
      st.revealedAt = t;
      st.revealedBy = st.chair.name;
      st.split = ACR.isSplit(out) || (!out.length && !!st.carrySplit);
      await this._broadcast();
    }

    // round: the one the write was made in. A write that ends after the chair
    // or the applicant changed says nothing about what is on screen now.
    async recorded(decision, round) {
      if (round && (!this.isChair || !this.st || this.st.round !== round)) return;
      this._chairOnly();
      this.st.recorded = decision;
      this.st.recordedBy = this.me.name;
      await this._broadcast();
    }

    // ---- notes (anyone) ----
    // The chair writes its own notes, then calls noted() so every panel re-reads the row.
    async noted() {
      this._chairOnly();
      this.st.rowRev = (this.st.rowRev || 0) + 1;
      await this._broadcast();
    }

    // A member's note: the chair's panel writes it. Resolves once written.
    // Sending the same noteId again never writes it twice.
    sendNote({ tab, applicant, text, noteId, resend }) {
      const st = this.st;
      const body = String(text || '').trim().slice(0, NOTE_MAX);
      if (!st || !body) return Promise.reject(new Error('Nothing to add'));
      if (this.isChair) return Promise.reject(new Error('The chair writes notes directly'));
      const id = noteId || C.randomId();
      const waiting = this.noteWaits.get(id);
      if (waiting) return waiting.promise;
      const promise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.noteWaits.delete(id);
          reject(new Error((st.chair ? st.chair.name : 'The chair') + "'s side panel has not confirmed the note. Adding it again will not write it twice."));
        }, this.noteWaitMs);
        this.noteWaits.set(id, { resolve, reject, timer });
        this._send({ t: 'note', sid: st.sid, id, from: this.me, tab, applicant, text: body, resend: !!resend }, this.noteWaitMs)
          .catch(e => { clearTimeout(timer); this.noteWaits.delete(id); reject(e); });
      });
      this.noteWaits.get(id).promise = promise;
      return promise;
    }

    // Written off the message queue, so a slow write never delays a vote or
    // the answer to someone joining.
    async _onNote(m) {
      const st = this.st;
      if (!st || m.sid !== st.sid || !m.from || !m.from.email || !m.id) return;
      const text = String(m.text || '').trim().slice(0, NOTE_MAX);
      if (!text) return;
      this._seen(m.from);
      const done = { t: 'noteDone', sid: st.sid, id: m.id, to: m.from.email, error: null };
      const known = this.noteIds.get(m.id);
      if (known === 'writing') return;
      if (known === 'written') return this._send(done);
      this.noteIds.set(m.id, 'writing');
      this.noteQueue = this.noteQueue.then(async () => {
        try {
          await this.onNote({ tab: m.tab, applicant: m.applicant, text, resend: !!m.resend, from: { email: m.from.email, name: String(m.from.name || m.from.email) } });
          this.noteIds.set(m.id, 'written');
        } catch (e) {
          done.error = (e && e.message) || String(e);
          this.noteIds.delete(m.id);
        }
        await this._send(done);
        if (!done.error && this.isChair) { this.st.rowRev = (this.st.rowRev || 0) + 1; await this._broadcast(); }
      }).catch(e => { this.lastError = e.message; });
    }

    _onNoteDone(m) {
      if (m.to !== this.me.email) return;
      const w = this.noteWaits.get(m.id);
      if (!w) return;
      this.noteWaits.delete(m.id);
      clearTimeout(w.timer);
      if (m.error) w.reject(new Error(String(m.error)));
      else w.resolve();
    }

    // ---- handing over the chair ----
    async handOver(person) {
      this._chairOnly();
      if (!person || !person.email || person.email === this.me.email) return;
      this.offer = { email: person.email, name: String(person.name || person.email) };
      this.offerError = null;
      this._emit();
      await this._send({ t: 'offer', sid: this.st.sid, to: this.offer, from: this.me });
    }

    cancelHandOver() {
      this.offer = null;
      this.offerError = null;
      if (this.st) this._emit();
    }

    async _onOffer(m) {
      const st = this.st;
      if (this.isChair || !st || m.sid !== st.sid || !m.to || m.to.email !== this.me.email) return;
      if (!m.from || !st.chair || m.from.email !== st.chair.email) return;
      let reason = null;
      try { reason = await this.onOffer(); } catch (e) { reason = (e && e.message) || String(e); }
      if (reason) { await this._send({ t: 'decline', sid: st.sid, from: this.me, reason: String(reason) }); return; }
      this.pendingKeys = await C.newChairKeys();
      await this._send({ t: 'accept', sid: st.sid, from: this.me, pub: this.pendingKeys.publicJwk });
    }

    _onDecline(m) {
      if (!this.offer || !this.st || m.sid !== this.st.sid || !m.from || m.from.email !== this.offer.email) return;
      this.offerError = this.offer.name + " can't take the chair: " + String(m.reason || 'no reason given');
      this.offer = null;
      this._emit();
    }

    async _onAccept(m) {
      const st = this.st;
      if (!this.offer || !st || m.sid !== st.sid || !m.from || m.from.email !== this.offer.email || !m.pub) return;
      const aad = st.sid + '|' + st.round;
      const votes = [];
      if (!st.revealed) {
        for (const [email, v] of this.sealed) {
          try {
            const opened = await C.openVote(this.chairKeys.privateKey, v.sealed, aad);
            votes.push({ email, name: v.name, id: v.id, sealed: await C.sealVote(m.pub, opened, aad) });
          } catch (_) { /* a vote that does not open is left out, as on Reveal */ }
        }
      }
      const next = JSON.parse(JSON.stringify(st));
      next.rev++;
      this.termsUsed = next.term = Math.max(st.term || 0, this.termsUsed) + 1;
      next.chair = { email: this.offer.email, name: this.offer.name };
      next.chairPub = m.pub;
      // Kept until the new chair is heard from; otherwise the chair comes back.
      this._endHandOver();
      this.handing = { st: JSON.parse(JSON.stringify(st)), keys: this.chairKeys, sealed: new Map(this.sealed), name: next.chair.name };
      this.handing.timer = setTimeout(() => {
        this.queue = this.queue.then(() => this._takeBack()).catch(e => { this.lastError = e.message; });
      }, this.handoffWaitMs);
      this.isChair = false;
      this.chairKeys = null;
      this.sealed.clear();
      this.offer = null;
      this.offerError = null;
      this.st = next;
      this.chairHeardAt = this.now();
      this._emit();
      await this._send({ t: 'handoff', sid: next.sid, to: next.chair.email, st: next, votes, log: this.record(), noted: Array.from(this.notedKeys) }, this.handoffWaitMs);
    }

    _endHandOver() {
      if (this.handing) clearTimeout(this.handing.timer);
      this.handing = null;
    }

    async _takeBack() {
      const h = this.handing;
      if (!h) return;
      this.handing = null;
      this.isChair = true;
      this.chairKeys = h.keys;
      this.sealed = h.sealed;
      // Still the earlier term: if the new chair did take over, theirs wins.
      this.st = h.st;
      this.offerError = h.name + ' did not take the chair, so it is still yours.';
      this._seenSelf();
      await this._broadcast();
      await this._resendVote();
    }

    async _onHandoff(m) {
      if (m.to !== this.me.email || !this.pendingKeys || !m.st || !this.st || m.st.sid !== this.st.sid) return;
      this.isChair = true;
      this.chairKeys = this.pendingKeys;
      this.pendingKeys = null;
      this.sealed.clear();
      for (const v of m.votes || []) if (v && v.email && v.sealed) this.sealed.set(v.email, { name: String(v.name || v.email), sealed: v.sealed, id: v.id || null });
      const t = this.now();
      this.present.clear();
      for (const p of m.st.people || []) if (p && p.email) this.present.set(p.email, { name: String(p.name || p.email), at: t });
      this._seenSelf();
      this.st = m.st;
      this.merge(m.log, true);
      for (const k of m.noted || []) this.notedKeys.add(k);
      await this._broadcast();
      await this._resendVote();
    }

    _chairOnly() {
      if (!this.isChair || !this.st) throw new Error('Only the chair can do that');
    }

    view() {
      const st = this.st;
      if (!st) return null;
      return {
        sid: st.sid, isChair: this.isChair, chair: st.chair, tab: st.tab, sheetRow: st.sheetRow, id: st.id || null, n: st.n, total: st.total,
        chairGone: this.chairGone(), myVoteIn: this._voteIn(),
        round: st.round, voters: st.voters.slice(), present: st.present,
        revealed: st.revealed ? st.revealed.slice() : null, recorded: st.recorded, myVote: this.myVote,
        missing: st.revealed ? (st.missing || []).slice() : [],
        split: !!st.split, discussed: !!st.discussed, again: !!st.again,
        rowRev: st.rowRev || 0, people: (st.people || []).slice(),
        offer: this.offer, offerError: this.offerError,
      };
    }

    async settle() { await this.queue; await this.noteQueue; }
  }

  const lib = { Session, CHOICES, PRESENT_MS, CHAIR_GONE_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRSession = lib;
})(typeof window !== 'undefined' ? window : globalThis);
