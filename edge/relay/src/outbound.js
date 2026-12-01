import { safeEq, sha256Hex } from './core.js';

const SEND = 'sendMessage';
const PROBE = 'getMe';
const MAX_BODY_BYTES = 64 * 1024;
const CREDENTIAL = /^[A-Za-z0-9_-]{32,128}$/;
const MESSAGE_ID = /^[a-f0-9]{32}$/;
const RETENTION_MS = 31 * 86400 * 1000;
const BOT_TOKEN = /^\d+:[A-Za-z0-9_-]+$/;
const reply = (data, status) => Response.json(data, {
  status,
  headers: { 'cache-control': 'no-store' },
});

export async function outboundTelegram(request, env, pathname, fetchTelegram = fetch) {
  if (!CREDENTIAL.test(env.RELAY_OUTBOUND_KEY || '') || !BOT_TOKEN.test(env.RELAY_OUTBOUND_BOT_TOKEN || '')) {
    return reply({ ok: false }, 503);
  }
  const route = /^\/outbound\/bot([A-Za-z0-9_-]{32,128})\/(getMe|sendMessage)$/.exec(pathname);
  if (!route || !await safeEq(route[1], env.RELAY_OUTBOUND_KEY)) return reply({ ok: false }, 404);
  const method = route[2];
  if (request.method !== (method === SEND ? 'POST' : 'GET')) return reply({ ok: false }, 405);

  let body;
  if (method === SEND) {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return reply({ ok: false }, 415);
    }
    const reader = request.body?.getReader();
    if (!reader) return reply({ ok: false }, 400);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    body = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY_BYTES) {
          await reader.cancel();
          return reply({ ok: false }, 413);
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
      const payload = JSON.parse(body);
      if (!payload || !['string', 'number'].includes(typeof payload.chat_id) || typeof payload.text !== 'string') {
        return reply({ ok: false }, 400);
      }
    } catch {
      await reader.cancel().catch(() => {});
      return reply({ ok: false }, 400);
    }
  }

  if (method === SEND) {
    const id = request.headers.get('x-tajrobeh-message-id');
    if (id !== null) {
      if (!MESSAGE_ID.test(id)) return reply({ ok: false, error_code: 400 }, 400);
      if (!env.RELAY) return reply({}, 200);
      const ledger = env.RELAY.get(env.RELAY.idFromName('outbound'));
      return ledger.fetch('https://relay.internal/outbound-send', {
        method: 'POST', body: JSON.stringify({ id, body }),
      });
    }
    if (env.RELAY_OUTBOUND_REQUIRE_MESSAGE_ID === '1') {
      return reply({ ok: false, error_code: 400 }, 400);
    }
  }

  return forwardTelegram(method, body, env, fetchTelegram);
}

async function forwardTelegram(method, body, env, fetchTelegram) {
  // Communication interprets a 2xx without an explicit decision as unknown and does not retry it.
  const unknown = () => method === SEND ? reply({}, 200) : reply({ ok: false }, 502);
  try {
    const upstream = await fetchTelegram(`https://api.telegram.org/bot${env.RELAY_OUTBOUND_BOT_TOKEN}/${method}`, {
      method: method === SEND ? 'POST' : 'GET',
      body,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (upstream.status === 429) return reply({ ok: false, error_code: 429 }, 429);
    const result = await upstream.json();
    if (result?.ok === false && Number.isInteger(result.error_code)) {
      if (result.error_code < 400 || result.error_code >= 500 || result.error_code === 408
          || (!upstream.ok && upstream.status !== result.error_code)) return unknown();
      return reply({ ok: false, error_code: result.error_code }, upstream.status);
    }
    if (!upstream.ok || result?.ok !== true) return unknown();
    if (method === PROBE && Number.isSafeInteger(result.result?.id) && result.result?.is_bot === true) {
      return reply({ ok: true, result: { id: result.result.id, is_bot: true } }, 200);
    }
    const messageId = result.result?.message_id;
    return method === SEND && Number.isSafeInteger(messageId) && messageId > 0
      ? reply({ ok: true, result: { message_id: messageId } }, 200)
      : unknown();
  } catch {
    return unknown();
  }
}

export class OutboundReceipts {
  constructor(storage) {
    this.storage = storage;
    const sql = storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS outbound_receipts (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL, created INTEGER NOT NULL,
      status INTEGER, receipt TEXT
    )`);
    sql.exec('CREATE INDEX IF NOT EXISTS outbound_receipts_created ON outbound_receipts (created)');
  }

  async send(id, body, env, fetchTelegram = fetch, now = Date.now()) {
    if (!MESSAGE_ID.test(id) || typeof body !== 'string') return reply({ ok: false, error_code: 400 }, 400);

    const digest = await sha256Hex(body);
    const sql = this.storage.sql;
    sql.exec('DELETE FROM outbound_receipts WHERE created < ?', now - RETENTION_MS);
    const [existing] = sql.exec('SELECT digest, status, receipt FROM outbound_receipts WHERE id = ?', id).toArray();
    if (existing) {
      return existing.digest === digest && existing.receipt !== null
        ? reply(JSON.parse(existing.receipt), existing.status)
        : reply({}, 200);
    }

    // نشانه باید پیش از درخواست شبکه روی دیسک ثبت شود.
    sql.exec('INSERT INTO outbound_receipts (id, digest, created) VALUES (?, ?, ?)', id, digest, now);
    await this.storage.sync();
    const response = await forwardTelegram(SEND, body, env, fetchTelegram);
    const receipt = await response.json();
    if (response.status === 429 || receipt?.error_code === 429) {
      sql.exec('DELETE FROM outbound_receipts WHERE id = ?', id);
    } else {
      sql.exec('UPDATE outbound_receipts SET status = ?, receipt = ? WHERE id = ?',
        response.status, JSON.stringify(receipt), id);
    }
    await this.storage.sync();
    return reply(receipt, response.status);
  }
}
