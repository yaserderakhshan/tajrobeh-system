import { safeEq } from './core.js';

const SEND = 'sendMessage';
const PROBE = 'getMe';
const MAX_BODY_BYTES = 64 * 1024;
const CREDENTIAL = /^[A-Za-z0-9_-]{32,128}$/;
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

  // Communication interprets a 2xx without an explicit decision as unknown and does not retry it.
  const unknown = () => method === SEND ? reply({}, 200) : reply({ ok: false }, 502);
  try {
    const upstream = await fetchTelegram(`https://api.telegram.org/bot${env.RELAY_OUTBOUND_BOT_TOKEN}/${method}`, {
      method: request.method,
      body,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (upstream.status === 429) return reply({ ok: false, error_code: 429 }, 429);
    const result = await upstream.json();
    if (result?.ok === false && Number.isInteger(result.error_code)) {
      if (result.error_code >= 500) return unknown();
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
