const test = require('node:test');
const assert = require('node:assert');

global.window = {};
global.ACR_CONFIG = { supabaseUrl: 'https://relay.invalid', supabaseKey: 'k' };
const sockets = [];
global.WebSocket = class {
  constructor() { this.readyState = 0; this.sent = []; sockets.push(this); }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen(); }
  reply(m) { this.onmessage({ data: JSON.stringify(m) }); }
  join(status = 'ok') {
    const j = this.sent.find(m => m.event === 'phx_join');
    this.reply({ topic: j.topic, event: 'phx_reply', ref: j.ref, payload: { status } });
  }
  texts() { return this.sent.filter(m => m.event === 'broadcast').map(m => m.payload.payload.d); }
};
require('../assets/realtime.js');

function start(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  sockets.length = 0;
  const transport = global.window.ACRRealtime.connect('acr-x');
  const seen = { states: [], rejoins: 0 };
  transport.onState(s => seen.states.push(s));
  transport.onReconnect(() => seen.rejoins++);
  return { transport, seen };
}

test('a refused join is tried again, and queued messages go out once joined', t => {
  const { transport } = start(t);
  transport.send('hello');
  sockets[0].open(); sockets[0].join('error');
  assert.strictEqual(transport.state, 'reconnecting');
  t.mock.timers.tick(1000);
  sockets[1].open(); sockets[1].join();
  assert.strictEqual(transport.state, 'joined');
  assert.deepStrictEqual(sockets[1].texts(), ['hello']);
  transport.close();
});

test('an unanswered heartbeat drops the socket and rejoins; an answered one does not', t => {
  const { transport, seen } = start(t);
  sockets[0].open(); sockets[0].join();
  t.mock.timers.tick(25000);
  const beat = sockets[0].sent.find(m => m.topic === 'phoenix');
  sockets[0].reply({ topic: 'phoenix', event: 'phx_reply', ref: beat.ref, payload: { status: 'ok' } });
  t.mock.timers.tick(25000);
  assert.strictEqual(transport.state, 'joined');
  t.mock.timers.tick(25000);
  assert.strictEqual(transport.state, 'reconnecting');
  t.mock.timers.tick(1000);
  sockets[1].open(); sockets[1].join();
  assert.strictEqual(seen.rejoins, 1);
  assert.deepStrictEqual(seen.states, ['joined', 'reconnecting', 'joined']);
  transport.close();
});

test('a channel error rejoins, and a message that expired while waiting is not sent', t => {
  const { transport } = start(t);
  sockets[0].open(); sockets[0].join();
  sockets[0].reply({ topic: 'realtime:acr-x', event: 'phx_error', payload: {} });
  assert.strictEqual(transport.state, 'reconnecting');
  transport.send('old note', 500);
  transport.send('state');
  t.mock.timers.tick(1000);
  sockets[1].open(); sockets[1].join();
  assert.deepStrictEqual(sockets[1].texts(), ['state']);
  transport.close();
});
