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
  const PRESENT_MS = 45000;
  const CHOICES = ['Admit', 'Waitlist', 'Reject', 'Discuss'];
  const NOTE_WAIT_MS = 20000;
  const NOTE_MAX = 2000;

  class Session {
    // transport: { send(text), subscribe(cb(text)) }; me: { name, email }
    // onNote(note) (chair's panel): writes a member's note; throws to refuse.
    // onOffer() (a member's panel): null to take the chair, or why it cannot.
    constructor({ me, groupKey, channel, transport, onChange, now, onNote, onOffer }) {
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
      this.st = null;
      this.isChair = false;
      this.myVote = null;
      this.chairKeys = null;
      this.sealed = new Map();
      this.present = new Map();
      this.queue = Promise.resolve();
      this.lastError = null;
      transport.subscribe(text => { this.queue = this.queue.then(() => this._receive(text)).catch(e => { this.lastError = e.message; }); });
    }

    async _send(msg) {
      this.transport.send(await C.seal(this.groupKey, msg, this.channel));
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
      const newer = !cur || (st.sid === cur.sid ? st.rev > cur.rev : st.startedAt > cur.startedAt);
      if (!newer) return;
      if (this.isChair && cur && st.sid !== cur.sid) this.isChair = false;
      if (!cur || cur.round !== st.round || cur.sid !== st.sid) this.myVote = null;
      const newSession = !cur || cur.sid !== st.sid;
      this.st = st;
      this.onChange(this.view());
      if (newSession && !this.isChair) this._send({ t: 'here', from: this.me }).catch(() => {});
    }

    async _onVote(m) {
      const st = this.st;
      if (!st || m.sid !== st.sid || m.round !== st.round || st.revealed) return;
      if (!m.from || !m.from.email || !m.sealed) return;
      this._seen(m.from);
      if (m.retract) this.sealed.delete(m.from.email);
      else this.sealed.set(m.from.email, { name: String(m.from.name || m.from.email), sealed: m.sealed });
      await this._broadcast();
    }

    async _broadcast() {
      const st = this.st;
      st.rev++;
      st.voters = Array.from(this.sealed.values(), v => v.name).sort();
      st.present = Math.max(this._presentCount(), st.voters.length);
      const t = this.now();
      st.people = Array.from(this.present.entries())
        .filter(([, p]) => t - p.at < PRESENT_MS)
        .map(([email, p]) => ({ email, name: p.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      this.onChange(this.view());
      await this._send({ t: 'state', st });
    }

    // ---- everyone ----
    async join() {
      this._seenSelf();
      await this._send({ t: 'hello', from: this.me });
    }

    _seenSelf() { this._seen(this.me); }

    async heartbeat() {
      if (this.isChair) { this._seenSelf(); await this._maybeBroadcastPresence(); }
      else await this._send({ t: 'here', from: this.me });
    }

    async vote(choice) {
      if (!CHOICES.includes(choice)) throw new Error('Not a vote: ' + choice);
      const st = this.st;
      if (!st || st.revealed || st.recorded) return;
      const sealed = await C.sealVote(st.chairPub, { choice, round: st.round }, st.sid + '|' + st.round);
      this.myVote = choice;
      const m = { t: 'vote', sid: st.sid, round: st.round, from: this.me, sealed };
      if (this.isChair) await this._onVote(m);
      else { this.onChange(this.view()); await this._send(m); }
    }

    // ---- chair ----
    async start(applicant) {
      this.isChair = true;
      this.offer = null; this.offerError = null; this.pendingKeys = null;
      this.chairKeys = await C.newChairKeys();
      this.sealed.clear();
      this._seenSelf();
      this.st = {
        sid: C.randomId(), startedAt: this.now(), rev: 0, round: C.randomId(),
        chair: this.me, chairPub: this.chairKeys.publicJwk,
        tab: applicant.tab, sheetRow: applicant.sheetRow, n: applicant.n, total: applicant.total,
        voters: [], present: 1, revealed: null, recorded: null,
        rowRev: 0, people: [],
      };
      this.myVote = null;
      await this._broadcast();
    }

    async goTo(applicant) {
      this._chairOnly();
      Object.assign(this.st, { tab: applicant.tab, sheetRow: applicant.sheetRow, n: applicant.n, total: applicant.total });
      await this._newRound();
    }

    async voteAgain() {
      this._chairOnly();
      await this._newRound();
    }

    async _newRound() {
      this.sealed.clear();
      this.myVote = null;
      Object.assign(this.st, { round: C.randomId(), revealed: null, recorded: null });
      await this._broadcast();
    }

    async reveal() {
      this._chairOnly();
      const st = this.st;
      const out = [];
      for (const v of this.sealed.values()) {
        try {
          const opened = await C.openVote(this.chairKeys.privateKey, v.sealed, st.sid + '|' + st.round);
          if (opened.round === st.round && CHOICES.includes(opened.choice)) out.push({ name: v.name, choice: opened.choice });
        } catch (_) { /* a vote that does not open is left out */ }
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      st.revealed = out;
      await this._broadcast();
    }

    async recorded(decision) {
      this._chairOnly();
      this.st.recorded = decision;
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
    sendNote({ tab, sheetRow, text }) {
      const st = this.st;
      const body = String(text || '').trim().slice(0, NOTE_MAX);
      if (!st || !body) return Promise.reject(new Error('Nothing to add'));
      if (this.isChair) return Promise.reject(new Error('The chair writes notes directly'));
      const id = C.randomId();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.noteWaits.delete(id);
          reject(new Error((st.chair ? st.chair.name : 'The chair') + "'s side panel did not answer; the note was not added"));
        }, NOTE_WAIT_MS);
        this.noteWaits.set(id, { resolve, reject, timer });
        this._send({ t: 'note', sid: st.sid, id, from: this.me, tab, sheetRow, text: body })
          .catch(e => { clearTimeout(timer); this.noteWaits.delete(id); reject(e); });
      });
    }

    async _onNote(m) {
      const st = this.st;
      if (!st || m.sid !== st.sid || !m.from || !m.from.email || !m.id) return;
      const text = String(m.text || '').trim().slice(0, NOTE_MAX);
      if (!text) return;
      this._seen(m.from);
      let error = null;
      try {
        await this.onNote({ tab: m.tab, sheetRow: m.sheetRow, text, from: { email: m.from.email, name: String(m.from.name || m.from.email) } });
      } catch (e) { error = (e && e.message) || String(e); }
      await this._send({ t: 'noteDone', sid: st.sid, id: m.id, to: m.from.email, error });
      if (!error && this.isChair) { st.rowRev = (st.rowRev || 0) + 1; await this._broadcast(); }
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
      this.onChange(this.view());
      await this._send({ t: 'offer', sid: this.st.sid, to: this.offer, from: this.me });
    }

    cancelHandOver() {
      this.offer = null;
      this.offerError = null;
      if (this.st) this.onChange(this.view());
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
      this.onChange(this.view());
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
            votes.push({ email, name: v.name, sealed: await C.sealVote(m.pub, opened, aad) });
          } catch (_) { /* a vote that does not open is left out, as on Reveal */ }
        }
      }
      const next = JSON.parse(JSON.stringify(st));
      next.rev++;
      next.chair = { email: this.offer.email, name: this.offer.name };
      next.chairPub = m.pub;
      this.isChair = false;
      this.chairKeys = null;
      this.sealed.clear();
      this.offer = null;
      this.offerError = null;
      this.st = next;
      this.onChange(this.view());
      await this._send({ t: 'handoff', sid: next.sid, to: next.chair.email, st: next, votes });
    }

    async _onHandoff(m) {
      if (m.to !== this.me.email || !this.pendingKeys || !m.st || !this.st || m.st.sid !== this.st.sid) return;
      this.isChair = true;
      this.chairKeys = this.pendingKeys;
      this.pendingKeys = null;
      this.sealed.clear();
      for (const v of m.votes || []) if (v && v.email && v.sealed) this.sealed.set(v.email, { name: String(v.name || v.email), sealed: v.sealed });
      const t = this.now();
      this.present.clear();
      for (const p of m.st.people || []) if (p && p.email) this.present.set(p.email, { name: String(p.name || p.email), at: t });
      this._seenSelf();
      this.st = m.st;
      await this._broadcast();
    }

    _chairOnly() {
      if (!this.isChair || !this.st) throw new Error('Only the chair can do that');
    }

    view() {
      const st = this.st;
      if (!st) return null;
      return {
        isChair: this.isChair, chair: st.chair, tab: st.tab, sheetRow: st.sheetRow, n: st.n, total: st.total,
        round: st.round, voters: st.voters.slice(), present: st.present,
        revealed: st.revealed ? st.revealed.slice() : null, recorded: st.recorded, myVote: this.myVote,
        rowRev: st.rowRev || 0, people: (st.people || []).slice(),
        offer: this.offer, offerError: this.offerError,
      };
    }

    settle() { return this.queue; }
  }

  const lib = { Session, CHOICES, PRESENT_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRSession = lib;
})(typeof window !== 'undefined' ? window : globalThis);
