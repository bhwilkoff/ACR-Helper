// Supabase Realtime broadcast over its websocket protocol, with no third-party
// script. Carries only ciphertext from acr-crypto.js. A refused join, a channel
// error, or an unanswered heartbeat all drop the socket and join again, and the
// session is told to resync.
(function () {
  const BEAT_MS = 25000;
  const JOIN_MS = 10000;

  function connect(topicName) {
    const url = ACR_CONFIG.supabaseUrl.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' +
      encodeURIComponent(ACR_CONFIG.supabaseKey) + '&vsn=1.0.0';
    const topic = 'realtime:' + topicName;
    let ws = null, ref = 0, cb = null, onReconnect = null, onState = null, beat = null, waiting = null,
      joinRef = null, beatRef = null, backoff = 1000, closed = false;
    const queue = [];
    const t = { kind: 'supabase', state: 'connecting', lastError: null, everJoined: false };

    function setState(state) {
      if (t.state === state) return;
      t.state = state;
      if (onState) onState(state);
    }

    function stop() {
      clearInterval(beat);
      clearTimeout(waiting);
      if (!ws) return;
      const old = ws;
      ws = null;
      // A half-open socket can take minutes to report its close, so stop listening now.
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(); } catch (_) {}
    }

    function drop(why) {
      if (why) t.lastError = why;
      stop();
      if (closed) return;
      setState('reconnecting');
      waiting = setTimeout(open, backoff);
      backoff = Math.min(backoff * 2, 15000);
    }

    function open() {
      ws = new WebSocket(url);
      beatRef = null;
      clearTimeout(waiting);
      waiting = setTimeout(() => drop('join timed out'), JOIN_MS);
      ws.onopen = () => {
        joinRef = String(++ref);
        ws.send(JSON.stringify({ topic, event: 'phx_join', ref: joinRef,
          payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } } }));
        beat = setInterval(() => {
          if (beatRef) return drop('heartbeat not answered');
          if (ws.readyState !== 1) return;
          beatRef = String(++ref);
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: beatRef }));
        }, BEAT_MS);
      };
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.topic === 'phoenix') { if (m.ref === beatRef) beatRef = null; return; }
        if (m.topic !== topic) return;
        if (m.event === 'phx_reply' && m.ref === joinRef) {
          if (!m.payload || m.payload.status !== 'ok') return drop('join refused');
          clearTimeout(waiting);
          backoff = 1000;
          const wasRejoin = t.everJoined;
          t.everJoined = true;
          while (queue.length) {
            const q = queue.shift();
            if (!q.until || Date.now() < q.until) ws.send(q.s);
          }
          setState('joined');
          if (wasRejoin && onReconnect) onReconnect();
        } else if (m.event === 'phx_error' || m.event === 'phx_close') {
          drop('channel ' + m.event);
        } else if (m.event === 'broadcast' && m.payload && m.payload.payload && typeof m.payload.payload.d === 'string') {
          if (cb) cb(m.payload.payload.d);
        }
      };
      ws.onclose = () => drop();
      ws.onerror = () => { t.lastError = 'websocket error'; };
    }

    // ttlMs: a message still waiting for a connection after this long is dropped.
    t.send = (text, ttlMs) => {
      const s = JSON.stringify({ topic, event: 'broadcast', ref: String(++ref), payload: { type: 'broadcast', event: 'm', payload: { d: text } } });
      if (ws && ws.readyState === 1 && t.state === 'joined') ws.send(s);
      else queue.push({ s, until: ttlMs ? Date.now() + ttlMs : 0 });
    };
    t.subscribe = f => { cb = f; };
    t.onReconnect = f => { onReconnect = f; };
    t.onState = f => { onState = f; };
    t.close = () => { closed = true; stop(); };
    open();
    return t;
  }
  window.ACRRealtime = { connect };
})();
