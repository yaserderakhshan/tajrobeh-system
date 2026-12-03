import { safeEq, sha256Hex } from './core.js';

const SEND = 'sendMessage';
const PROBE = 'getMe';
const MAX_BODY_BYTES = 64 * 1024;
const CREDENTIAL = /^[A-Za-z0-9_-]{32,128}$/;
const MESSAGE_ID = /^[a-f0-9]{32}$/;
const DAY_MS = 86400 * 1000;
const RETENTION_MS = 31 * DAY_MS;
const STALE_ATTEMPT_MS = 60 * 1000;
const BOT_TOKEN = /^\d+:[A-Za-z0-9_-]+$/;
const reply = (data, status) => Response.json(data, {
  status,
  headers: {
    'cache-control': 'no-store',
    ...(status === 429 && data.parameters?.retry_after
      ? { 'retry-after': String(data.parameters.retry_after) } : {}),
  },
});

export async function outboundHealth(request, env) {
  const credential = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/i)?.[1];
  if (!credential || !CREDENTIAL.test(env.RELAY_OUTBOUND_KEY || '') || !await safeEq(credential, env.RELAY_OUTBOUND_KEY)) {
    return reply({ ok: false }, 404);
  }
  if (request.method !== 'GET') return reply({ ok: false }, 405);
  if (!env.RELAY) return reply({ ok: false }, 503);
  const ledger = env.RELAY.get(env.RELAY.idFromName('outbound'));
  return ledger.fetch('https://relay.internal/outbound-health');
}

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
    const preferredId = request.headers.get('tajrobeh-message-id');
    const legacyId = request.headers.get('x-tajrobeh-message-id');
    if (preferredId !== null && legacyId !== null && preferredId !== legacyId) {
      return reply({ ok: false, error_code: 400 }, 400);
    }
    const id = preferredId ?? legacyId;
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
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel();
      return unknown();
    }
    if (upstream.status === 429) {
      const rateLimit = await upstream.json().catch(() => null);
      const retryAfter = Number(rateLimit?.parameters?.retry_after ?? upstream.headers.get('retry-after'));
      const body = { ok: false, error_code: 429 };
      if (Number.isSafeInteger(retryAfter) && retryAfter > 0) body.parameters = { retry_after: retryAfter };
      return reply(body, 429);
    }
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
    const columns = sql.exec('PRAGMA table_info(outbound_receipts)').toArray();
    if (!columns.some(column => column.name === 'accepted_attempt_ms')) {
      sql.exec('ALTER TABLE outbound_receipts ADD COLUMN accepted_attempt_ms INTEGER');
    }
    sql.exec('CREATE INDEX IF NOT EXISTS outbound_receipts_created ON outbound_receipts (created)');
    sql.exec(`CREATE TABLE IF NOT EXISTS outbound_receipt_events (
      created INTEGER NOT NULL, kind TEXT NOT NULL
    )`);
    sql.exec('CREATE INDEX IF NOT EXISTS outbound_receipt_events_created ON outbound_receipt_events (created)');
  }

  health(now = Date.now()) {
    const sql = this.storage.sql;
    const windowStart = now - DAY_MS;
    const [receipts] = sql.exec(`SELECT
      COUNT(*) FILTER (WHERE json_extract(receipt, '$.ok') = 1) AS accepted_24h,
      COUNT(*) FILTER (WHERE status <> 429 AND json_extract(receipt, '$.ok') = 0) AS rejected_24h,
      COUNT(*) FILTER (WHERE receipt = '{}') AS unknown_24h,
      COUNT(*) FILTER (WHERE receipt IS NULL AND created >= ?) AS in_progress_24h,
      COUNT(*) FILTER (WHERE receipt IS NULL AND created < ?) AS stale_started_24h,
      MIN(created) FILTER (WHERE receipt IS NULL) AS oldest_started
      FROM outbound_receipts WHERE created >= ?`, now - STALE_ATTEMPT_MS, now - STALE_ATTEMPT_MS, windowStart).toArray();
    const [events] = sql.exec(`SELECT
      COUNT(*) FILTER (WHERE kind = 'replayed') AS replayed_24h,
      COUNT(*) FILTER (WHERE kind = 'suppressed') AS suppressed_24h,
      COUNT(*) FILTER (WHERE kind = 'rate_limited') AS rate_limited_24h
      FROM outbound_receipt_events WHERE created >= ?`, windowStart).toArray();
    const [latency] = sql.exec(`WITH ranked AS (
      SELECT accepted_attempt_ms, COUNT(*) OVER () AS samples,
        ROW_NUMBER() OVER (ORDER BY accepted_attempt_ms) AS rank
      FROM outbound_receipts WHERE created >= ? AND accepted_attempt_ms IS NOT NULL
    )
    SELECT COUNT(*) AS accepted_attempt_samples_24h,
      MAX(CASE WHEN rank = (95 * samples + 99) / 100 THEN accepted_attempt_ms END)
        AS accepted_attempt_p95_ms_24h
    FROM ranked`, windowStart).toArray();
    const { oldest_started: oldest, ...counts } = receipts;
    return {
      ...counts, ...events, ...latency,
      oldest_started_age_s: oldest === null ? null : Math.floor((now - oldest) / 1000),
    };
  }

  async send(id, body, env, fetchTelegram = fetch, now = Date.now()) {
    if (!MESSAGE_ID.test(id) || typeof body !== 'string') return reply({ ok: false, error_code: 400 }, 400);

    const digest = await sha256Hex(body);
    const sql = this.storage.sql;
    sql.exec('DELETE FROM outbound_receipts WHERE created < ?', now - RETENTION_MS);
    sql.exec('DELETE FROM outbound_receipt_events WHERE created < ?', now - DAY_MS);
    const [existing] = sql.exec('SELECT digest, status, receipt, created FROM outbound_receipts WHERE id = ?', id).toArray();
    const retry = existing?.digest === digest && existing.status === 429;
    if (retry) {
      const previous = JSON.parse(existing.receipt);
      const seconds = previous.parameters?.retry_after;
      if (Number.isSafeInteger(seconds) && seconds > 0) {
        const remaining = seconds - Math.floor(Math.max(0, now - existing.created) / 1000);
        if (remaining > 0) return reply({ ...previous, parameters: { retry_after: remaining } }, 429);
      }
    }
    if (existing && !retry) {
      const replay = existing.digest === digest && existing.receipt !== null;
      sql.exec('INSERT INTO outbound_receipt_events (created, kind) VALUES (?, ?)', now, replay ? 'replayed' : 'suppressed');
      return replay ? reply(JSON.parse(existing.receipt), existing.status)
        : reply({}, 200);
    }

    // نشانه باید پیش از درخواست شبکه روی دیسک ثبت شود.
    if (retry) {
      sql.exec('UPDATE outbound_receipts SET created = ?, status = NULL, receipt = NULL WHERE id = ?', now, id);
    } else {
      sql.exec('INSERT INTO outbound_receipts (id, digest, created) VALUES (?, ?, ?)', id, digest, now);
    }
    await this.storage.sync();
    const started = Date.now();
    const response = await forwardTelegram(SEND, body, env, fetchTelegram);
    const attemptMs = Math.max(0, Date.now() - started);
    const receipt = await response.json();
    const status = receipt?.error_code === 429 ? 429 : response.status;
    sql.exec('UPDATE outbound_receipts SET status = ?, receipt = ?, accepted_attempt_ms = ?, created = ? WHERE id = ?',
      status, JSON.stringify(receipt), receipt.ok === true ? attemptMs : null,
      status === 429 ? now + attemptMs : now, id);
    if (status === 429) {
      sql.exec('INSERT INTO outbound_receipt_events (created, kind) VALUES (?, ?)', now, 'rate_limited');
    }
    await this.storage.sync();
    return reply(receipt, status);
  }
}
