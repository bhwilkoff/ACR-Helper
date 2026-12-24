// Asking for access during a review (Marketplace review, 2026-11-26: a
// participant must be able to get permission while the activity runs).
// Someone who cannot open the sheet asks here; a person who can open it
// shares the sheet with them from the panel. Everything is encrypted
// (acr-crypto.js doorChannel) and nothing is stored.
(function (root) {
  const C = typeof module !== 'undefined' && module.exports ? require('./acr-crypto.js') : root.ACRCrypto;
  const ASK_EVERY_MS = 10000;
  // What arrives at the door is held to a few short, plain requests, so it can
  // never crowd the review out of the panel.
  const MAX_ASKS = 6;
  const KEPT_MAX = 40;
  const NAME_MAX = 80;
  const EMAIL = /^[^\s@<>()"',;:\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,180}[A-Za-z0-9])?$/;
  const plain = (v, max) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);
  const address = v => (typeof v === 'string' && v.length <= 254 && EMAIL.test(v) ? v : null);

  class Door {
    constructor({ key, channel, transport, onChange, now }) {
      this.key = key;
      this.channel = channel;
      this.transport = transport;
      this.onChange = onChange || (() => {});
      this.now = now || (() => Date.now());
      this.asks = new Map();
      this.me = null;
      this.asking = null;
      this.granted = false;
      this.chair = null;
      this.queue = Promise.resolve();
      transport.subscribe(text => { this.queue = this.queue.then(() => this._receive(text)).catch(() => {}); });
    }

    async _send(m) { this.transport.send(await C.seal(this.key, m, this.channel)); }

    async _receive(text) {
      let m;
      try { m = await C.open(this.key, text, this.channel); } catch (_) { return; }
      if (!m || typeof m.t !== 'string') return;
      if (m.t === 'withdraw' && m.from && !this.asking) {
        const a = this.asks.get(m.from.email);
        if (a && a.nonce === m.nonce && a.state !== 'shared') { a.state = 'dismissed'; this.onChange(); }
      } else if (m.t === 'ask' && m.from && !this.asking) {
        const email = address(m.from.email);
        const nonce = plain(m.nonce, 32);
        if (!email || !nonce) return;
        const known = this.asks.get(email);
        if (known && known.nonce === nonce) { if (known.state === 'asked' && this.chair) await this._send({ t: 'running', chair: this.chair }); return; }
        // A dismissed request that asks again takes a place like a new one.
        if ((!known || known.state === 'dismissed') && !this._room()) return;
        this.asks.set(email, { name: plain(m.from.name, NAME_MAX) || email, email, nonce, state: 'asked' });
        this.onChange();
        if (this.chair) await this._send({ t: 'running', chair: this.chair });
      } else if (this.asking && m.to === this.asking.email && (m.t === 'granted' || m.t === 'declined')) {
        this.granted = m.t === 'granted';
        this.asking.answer = m.t;
        this.asking.by = plain(m.by, NAME_MAX) || null;
        this._stopAsking();
        this.onChange();
      } else if (!this.asking && (m.t === 'granted' || m.t === 'declined') && this.asks.has(m.to)) {
        const a = this.asks.get(m.to);
        if (a.state === 'asked') { a.state = 'dismissed'; this.onChange(); }
      } else if (m.t === 'running' && m.chair && this.asking) {
        this.chair = { name: plain(m.chair.name, NAME_MAX) };
        this.onChange();
      }
    }

    // Room for one more request: a few open at once, and the answered ones
    // kept (so a repeat is not shown again) only up to a limit, oldest out first.
    _room() {
      let open = 0;
      for (const a of this.asks.values()) if (a.state !== 'dismissed') open++;
      if (open >= MAX_ASKS) return false;
      for (const [email, a] of this.asks) {
        if (this.asks.size < KEPT_MAX) break;
        if (a.state === 'dismissed') this.asks.delete(email);
      }
      return true;
    }

    // Someone without access.
    ask(me) {
      this.asking = { email: me.email, name: me.name, answer: null };
      this.granted = false;
      this._stopAsking();
      const nonce = this._nonce = C.randomId();
      const send = () => this._send({ t: 'ask', nonce, from: { name: me.name, email: me.email } }).catch(() => {});
      send();
      this._timer = setInterval(send, ASK_EVERY_MS);
      this.onChange();
    }
    // The asker changes their mind: stop asking and take the request back.
    async withdraw() {
      const a = this.asking;
      if (!a) return;
      this._stopAsking();
      this.asking = null;
      await this._send({ t: 'withdraw', nonce: this._nonce, from: { email: a.email } });
    }

    _stopAsking() { clearInterval(this._timer); this._timer = null; }

    // Someone with access. chair: { name } while a review is running, else null.
    setRunning(chair) { this.chair = chair ? { name: plain(chair.name, NAME_MAX) } : null; }
    pending() { return Array.from(this.asks.values()).filter(a => a.state !== 'dismissed'); }
    async answer(email, granted, byName) {
      const a = this.asks.get(email);
      if (!a) return;
      a.state = granted ? 'shared' : 'dismissed';
      this.onChange();
      await this._send({ t: granted ? 'granted' : 'declined', to: email, by: byName || null });
    }
    clearShared(email) { const a = this.asks.get(email); if (a && a.state === 'shared') { a.state = 'dismissed'; this.onChange(); } }

    close() { this._stopAsking(); if (this.transport.close) this.transport.close(); }
    settle() { return this.queue; }
  }

  async function openDoor({ sheetId, meetingCode, transportFor, onChange, now }) {
    // Never a shared stand-in: without the code, every call would share one
    // door that anyone could read.
    if (!meetingCode) throw new Error('Meet did not say which call this is');
    const { key, channel } = await C.doorChannel(sheetId, meetingCode);
    return new Door({ key, channel, transport: transportFor(channel), onChange, now });
  }

  const lib = { Door, openDoor, ASK_EVERY_MS, MAX_ASKS };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ACRDoor = lib;
})(typeof window !== 'undefined' ? window : globalThis);
