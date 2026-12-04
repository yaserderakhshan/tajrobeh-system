import assert from 'node:assert/strict';
import { describeTelegram } from '../src/core.js';

assert.equal(process.env.BRIDGE_QA_ENVIRONMENT, 'synthetic');
const destination = new URL(process.env.BRIDGE_QA_WEBHOOK);
assert.equal(destination.protocol, 'http:');
assert.equal(destination.hostname, '127.0.0.1');
assert.ok(destination.port && !destination.username && !destination.password);
assert.match(destination.pathname, /^\/v2\/communication\/webhooks\/[A-Za-z0-9_-]+$/);
const secret = process.env.BRIDGE_QA_RELAY_SECRET;
assert.match(secret, /^[A-Za-z0-9_-]{32}$/);

const raw = await Array.fromAsync(process.stdin.setEncoding('utf8')).then(chunks => chunks.join(''));
const routed = describeTelegram(raw, JSON.parse(raw), false, true);
if (routed.target === 'bridge') {
  const response = await fetch(destination, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: routed.body,
    redirect: 'error',
    signal: AbortSignal.timeout(65000)
  });
  assert.equal(response.status, 204);
}
process.stdout.write(routed.target);
