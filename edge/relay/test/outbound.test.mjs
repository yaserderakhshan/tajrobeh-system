import test from 'node:test';
import assert from 'node:assert/strict';
import { outboundTelegram } from '../src/outbound.js';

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
