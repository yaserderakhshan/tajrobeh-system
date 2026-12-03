import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker, { RelayQueue } from '../src/index.js';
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
    assert.equal(options.redirect, 'manual');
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
    () => new Response(null, { status: 302, headers: { location: 'https://other.example.test/' } }),
  ]) {
    const response = await outboundTelegram(request(), env, path, async () => {
      calls++;
      return upstream();
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {});
  }
  assert.equal(calls, 4);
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
    req.headers.set('tajrobeh-message-id', key);
    return req;
  };
  const noDirect = () => assert.fail('forwarded without the ledger');
  assert.equal((await outboundTelegram(request(), bound, path, noDirect)).status, 400);
  assert.equal((await outboundTelegram(keyed('bad'), bound, path, noDirect)).status, 400);
  assert.deepEqual(await (await outboundTelegram(keyed(id), bound, path, noDirect)).json(), {});
  const legacy = request();
  legacy.headers.set('x-tajrobeh-message-id', id);
  assert.deepEqual(await (await outboundTelegram(legacy, bound, path, noDirect)).json(), {});
  const conflicting = keyed(id);
  conflicting.headers.set('x-tajrobeh-message-id', 'b'.repeat(32));
  assert.equal((await outboundTelegram(conflicting, bound, path, noDirect)).status, 400);
  const expected = { name: 'outbound', url: 'https://relay.internal/outbound-send', data: { id, body: JSON.stringify(payload) } };
  assert.deepEqual(calls, [expected, expected]);
});

function sqliteStorage() {
  const db = new DatabaseSync(':memory:');
  return {
    sql: { exec(query, ...args) {
      const statement = db.prepare(query);
      if (/^(SELECT|PRAGMA|WITH)\b/.test(query)) return { toArray: () => statement.all(...args) };
      statement.run(...args);
      return { toArray: () => [] };
    } },
    sync: async () => {},
  };
}
const unknownBody = {};
const upstreamReceipt = { ok: true, result: { message_id: 18 } };

test('outbound health is private, uncached and served by the outbound ledger', async () => {
  const bound = {
    ...env, RELAY_OUTBOUND_REQUIRE_MESSAGE_ID: '1',
    RELAY: { idFromName: name => name, get: name => {
      assert.equal(name, 'outbound');
      const ledger = new RelayQueue({ storage: sqliteStorage() }, bound);
      return { fetch: url => ledger.fetch(new Request(url)) };
    } },
  };
  const healthRequest = (credential, method = 'GET') => new Request('https://relay.example/outbound/health', {
    method, headers: credential ? { authorization: `Bearer ${credential}` } : {},
  });
  assert.equal((await worker.fetch(healthRequest(), bound)).status, 404);
  assert.equal((await worker.fetch(healthRequest('z'.repeat(32)), bound)).status, 404);
  assert.equal((await worker.fetch(healthRequest(key, 'POST'), bound)).status, 405);
  assert.equal((await worker.fetch(healthRequest(key), env)).status, 503);
  const response = await worker.fetch(healthRequest(key), bound);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    receipt_required: true,
    accepted_24h: 0, rejected_24h: 0, unknown_24h: 0, in_progress_24h: 0, stale_started_24h: 0,
    replayed_24h: 0, suppressed_24h: 0, rate_limited_24h: 0, accepted_attempt_samples_24h: 0, accepted_attempt_p95_ms_24h: null, oldest_started_age_s: null,
  });
});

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

test('a rate-limited message can retry only its original payload after restart', async () => {
  const storage = sqliteStorage();
  const id = 'c'.repeat(32), body = JSON.stringify(payload);
  const first = await new OutboundReceipts(storage).send(id, body, env, () => new Response(null, { status: 429 }));
  assert.equal(first.status, 429);
  const ledger = new OutboundReceipts(storage);
  const changed = await ledger.send(id, JSON.stringify({ ...payload, chat_id: '456' }), env,
    () => assert.fail('rate-limited identifier was rebound to another chat'));
  assert.deepEqual(await changed.json(), unknownBody);
  const second = await ledger.send(id, body, env, () => { throw new Error('connection reset'); });
  assert.deepEqual(await second.json(), unknownBody);
  const replay = await ledger.send(id, body, env, () => assert.fail('ambiguous send was repeated'));
  assert.deepEqual(await replay.json(), unknownBody);
});

test('a worker that cannot store a receipt does not send the same message after restart', async () => {
  const storage = sqliteStorage();
  const ledger = new OutboundReceipts(storage);
  const id = 'd'.repeat(32), body = JSON.stringify(payload);
  storage.sql.exec(`CREATE TRIGGER lost_receipt BEFORE UPDATE OF receipt ON outbound_receipts
    BEGIN SELECT RAISE(FAIL, 'lost receipt'); END`);
  let telegramCalls = 0;
  await assert.rejects(ledger.send(id, body, env, () => {
    telegramCalls++;
    return Response.json(upstreamReceipt);
  }), /lost receipt/);
  storage.sql.exec('DROP TRIGGER lost_receipt');

  const restarted = new OutboundReceipts(storage);
  const replay = await restarted.send(id, body, env, () => assert.fail('lost receipt caused a second send'));
  assert.deepEqual(await replay.json(), unknownBody);
  assert.equal(telegramCalls, 1);
});

test('concurrent retries after rate limiting start a single upstream attempt', async () => {
  const storage = sqliteStorage();
  const id = 'a'.repeat(32), body = JSON.stringify(payload);
  const ledger = new OutboundReceipts(storage);
  await ledger.send(id, body, env, () => new Response(null, { status: 429 }));
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  let finish;
  const retry = ledger.send(id, body, env, () => {
    markStarted();
    return new Promise(resolve => { finish = resolve; });
  });
  await started;
  const other = new OutboundReceipts(storage);
  const replay = await other.send(id, body, env, () => assert.fail('forwarded a concurrent retry'));
  assert.deepEqual(await replay.json(), unknownBody);
  finish(Response.json(upstreamReceipt));
  assert.deepEqual(await (await retry).json(), upstreamReceipt);
});

test('outbound health separates outcomes, replay events and unfinished attempts in its time window', async () => {
  const ledger = new OutboundReceipts(sqliteStorage());
  const body = JSON.stringify(payload);
  const now = 2 * 86_400_000;
  const acceptedId = 'a'.repeat(32);
  const unexpectedSend = () => assert.fail('forwarded a replay');
  await ledger.send('e'.repeat(32), body, env, () => Response.json(upstreamReceipt), now - 86_400_001);
  await ledger.send(acceptedId, body, env, () => Response.json(upstreamReceipt), now);
  await ledger.send(acceptedId, body, env, unexpectedSend, now);
  await ledger.send(acceptedId, '{}', env, unexpectedSend, now);
  await ledger.send('b'.repeat(32), body, env, () => Response.json({ ok: false, error_code: 403 }, { status: 403 }), now);
  await ledger.send('c'.repeat(32), body, env, () => new Response(null, { status: 429 }), now);
  await ledger.send('d'.repeat(32), body, env, () => new Response(null, { status: 502 }), now);
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  let finish;
  const pending = ledger.send('f'.repeat(32), body, env, () => {
    markStarted();
    return new Promise(resolve => { finish = resolve; });
  }, now);
  await started;
  assert.equal(ledger.health(now).in_progress_24h, 1);
  const { accepted_attempt_p95_ms_24h: latency, ...health } = ledger.health(now + 61_000);
  assert.ok(Number.isInteger(latency) && latency >= 0);
  assert.deepEqual(health, {
    accepted_attempt_samples_24h: 1,
    accepted_24h: 1, rejected_24h: 1, unknown_24h: 1, in_progress_24h: 0, stale_started_24h: 1,
    replayed_24h: 1, suppressed_24h: 1, rate_limited_24h: 1, oldest_started_age_s: 61,
  });
  finish(Response.json(upstreamReceipt));
  await pending;
  assert.equal(ledger.health(now + 61_000).accepted_24h, 2);
  assert.equal(ledger.health(now + 61_000).accepted_attempt_samples_24h, 2);
});

test('Telegram retry_after survives ledger restart and prevents an early network retry', async () => {
  const storage = sqliteStorage();
  const id = 'e'.repeat(32);
  const body = JSON.stringify(payload);
  const started = Date.now();
  const rateLimited = await new OutboundReceipts(storage).send(id, body, env,
    () => Response.json({ ok: false, error_code: 429, parameters: { retry_after: 12 } }, { status: 429 }),
    started);
  assert.equal(rateLimited.status, 429);
  assert.equal(rateLimited.headers.get('retry-after'), '12');
  assert.equal((await rateLimited.json()).parameters.retry_after, 12);
  const restarted = new OutboundReceipts(storage);
  const early = await restarted.send(id, body, env, () => assert.fail('early network retry'), started + 3000);
  assert.equal(early.status, 429);
  const remaining = (await early.json()).parameters.retry_after;
  assert.ok(remaining >= 9 && remaining <= 12);
  assert.equal(early.headers.get('retry-after'), String(remaining));
  const due = await restarted.send(id, body, env, () => Response.json(upstreamReceipt), started + 20_000);
  assert.equal((await due.json()).ok, true);
});

test('upgrading a legacy receipt ledger preserves accepted receipts without inventing latency samples', async () => {
  const storage = sqliteStorage();
  storage.sql.exec(`CREATE TABLE outbound_receipts (
    id TEXT PRIMARY KEY, digest TEXT NOT NULL, created INTEGER NOT NULL,
    status INTEGER, receipt TEXT
  )`);
  const body = JSON.stringify(payload);
  const { sha256Hex } = await import('../src/core.js');
  const id = 'f'.repeat(32);
  const now = Date.now();
  storage.sql.exec('INSERT INTO outbound_receipts VALUES (?, ?, ?, ?, ?)',
    id, await sha256Hex(body), now, 200, JSON.stringify(upstreamReceipt));
  const upgraded = new OutboundReceipts(storage);
  let emitted = 0;
  const result = await upgraded.send(id, body, env, () => {
    emitted++;
    return Response.json(upstreamReceipt);
  }, now);
  assert.deepEqual(await result.json(), upstreamReceipt);
  assert.equal(emitted, 0);
  assert.equal(upgraded.health(now).accepted_24h, 1);
  assert.equal(upgraded.health(now).accepted_attempt_samples_24h, 0);
  assert.equal(upgraded.health(now).accepted_attempt_p95_ms_24h, null);
  const restarted = new OutboundReceipts(storage);
  assert.equal(restarted.health(now).replayed_24h, 1);
});
