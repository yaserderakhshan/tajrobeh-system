import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OutboundReceipts, outboundTelegram } from '../src/outbound.js';

const key = 'synthetic-bridge-relay-key-0123456789';
const env = { RELAY_OUTBOUND_KEY: key, RELAY_OUTBOUND_BOT_TOKEN: '123:synthetic' };
const path = `/outbound/bot${key}/sendMessage`;
const payload = { chat_id: '123', text: 'synthetic notice' };
const request = (data = payload) => new Request('https://relay.example' + path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
});

test('only returns a receipt when Telegram returns a message identifier', async () => {
  const response = await outboundTelegram(request(), env, path, async (url, options) => {
    assert.equal(url, 'https://api.telegram.org/bot123:synthetic/sendMessage');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), payload);
    return Response.json({ ok: true, result: { message_id: 18, text: payload.text, chat: { id: 123 } } });
  });
  assert.deepEqual(await response.json(), { ok: true, result: { message_id: 18 } });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('ambiguous upstream failures carry no receipt and are not resent by the relay', async () => {
  let calls = 0;
  for (const upstream of [
    () => { throw new Error('timeout'); },
    () => new Response('unavailable', { status: 502 }),
    () => Response.json({ ok: true, result: {} }),
  ]) {
    const response = await outboundTelegram(request(), env, path, async () => {
      calls++;
      return upstream();
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {});
  }
  assert.equal(calls, 3);
});

test('authentication, method allowlist and byte limit prevent upstream calls', async () => {
  const denyFetch = () => assert.fail('forwarded a rejected request');
  assert.equal((await outboundTelegram(request(), {}, path, denyFetch)).status, 503);
  assert.equal((await outboundTelegram(request(), env, path.replace(key, 'wrong'), denyFetch)).status, 404);
  assert.equal((await outboundTelegram(request(), env, path.replace('sendMessage', 'setWebhook'), denyFetch)).status, 404);
  assert.equal((await outboundTelegram(new Request('https://relay.example'), env, path, denyFetch)).status, 405);
  assert.equal((await outboundTelegram(request({ ...payload, text: 'آ'.repeat(34_000) }), env, path, denyFetch)).status, 413);
});

test('a provider rejection keeps the rejection code and omits upstream text', async () => {
  const response = await outboundTelegram(request(), env, path, async () =>
    Response.json({ ok: false, error_code: 403, description: 'private upstream text' }, { status: 403 }));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { ok: false, error_code: 403 });
});

test('durable route refuses missing identifiers when required, validates the header and uses the outbound object', async () => {
  const calls = [];
  const bound = {
    ...env, RELAY_OUTBOUND_REQUIRE_MESSAGE_ID: '1',
    RELAY: { idFromName: name => name, get: name => ({ fetch: (url, opts) => {
      calls.push({ name, url, data: JSON.parse(opts.body) });
      return Response.json({});
    } }) },
  };
  const id = 'a'.repeat(32);
  const keyed = (key) => {
    const req = request();
    req.headers.set('x-tajrobeh-message-id', key);
    return req;
  };
  const noDirect = () => assert.fail('forwarded without the ledger');
  assert.equal((await outboundTelegram(request(), bound, path, noDirect)).status, 400);
  assert.equal((await outboundTelegram(keyed('bad'), bound, path, noDirect)).status, 400);
  assert.deepEqual(await (await outboundTelegram(keyed(id), bound, path, noDirect)).json(), {});
  assert.deepEqual(calls, [{ name: 'outbound', url: 'https://relay.internal/outbound-send', data: { id, body: JSON.stringify(payload) } }]);
});

function sqliteStorage() {
  const db = new DatabaseSync(':memory:');
  return {
    sql: { exec(query, ...args) {
      const statement = db.prepare(query);
      if (query.startsWith('SELECT')) return { toArray: () => statement.all(...args) };
      statement.run(...args);
      return { toArray: () => [] };
    } },
    sync: async () => {},
  };
}
const unknownBody = {};
const upstreamReceipt = { ok: true, result: { message_id: 18 } };

test('a started send survives a new instance and its eventual receipt is replayed without a second send', async () => {
  const id = 'b'.repeat(32), body = JSON.stringify(payload), storage = sqliteStorage();
  let started;
  const sending = new Promise(resolve => { started = resolve; });
  let finish;
  const first = new OutboundReceipts(storage).send(id, body, env, () => {
    started();
    return new Promise(resolve => { finish = resolve; });
  });
  await sending;
  const restarted = new OutboundReceipts(storage);
  const noSend = () => assert.fail('duplicate was sent');
  assert.deepEqual(await (await restarted.send(id, body, env, noSend)).json(), unknownBody);
  finish(Response.json(upstreamReceipt));
  assert.deepEqual(await (await first).json(), upstreamReceipt);
  assert.deepEqual(await (await restarted.send(id, body, env, noSend)).json(), upstreamReceipt);
  assert.deepEqual(await (await restarted.send(id, JSON.stringify({ ...payload, chat_id: '456' }), env, noSend)).json(), unknownBody);
});

test('the ledger permits retry after explicit rate limiting and retains an ambiguous result', async () => {
  const ledger = new OutboundReceipts(sqliteStorage());
  const id = 'c'.repeat(32), body = JSON.stringify(payload);
  const first = await ledger.send(id, body, env, () => new Response(null, { status: 429 }));
  assert.equal(first.status, 429);
  const second = await ledger.send(id, body, env, () => { throw new Error('connection reset'); });
  assert.deepEqual(await second.json(), unknownBody);
  const replay = await ledger.send(id, body, env, () => assert.fail('ambiguous send was repeated'));
  assert.deepEqual(await replay.json(), unknownBody);
});
