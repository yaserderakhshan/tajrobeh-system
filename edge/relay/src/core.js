// هستهٔ صف پایدار رله: بی وابستگی به کلادفلر تا با node --test آزموده شود.
// ذخیره روی SQLite دیوریبل آبجکت (ctx.storage.sql)؛ در آزمون همان رابط روی node:sqlite.
// قاعده‌ها: اول ذخیره، بعد تحویل؛ ترتیب در هر چت با update_id؛ هر آپدیت یک بار (کلید یکتا)؛ تلاش تا ۲۴ ساعت.

export const DAY_MS = 24 * 3600 * 1000;
export const MAX_AGE_MS = DAY_MS;                 // بیشتر از این صبر نمی‌کنیم؛ «ناموفق» شمرده می‌شود
export const KEEP_MS = DAY_MS + 2 * 3600 * 1000;  // ردیف تحویل‌شده این‌قدر می‌ماند تا آپدیت تکراری دوباره نرود
export const BACKOFF_BASE_MS = 2000;
export const BACKOFF_CAP_MS = 10 * 60 * 1000;
export const PAUSED_WAKE_MS = 10 * 60 * 1000;
export const PAYPAL_CONTACT_TTL_MS = 10 * 60 * 1000;
const MISSING_GAS_RECEIPT = 'missing GAS receipt';
export const DESTINATION_MISMATCH = 'queued destination changed';

/* فاصلهٔ تلاش بعدی بعد از n شکست پشت سر هم: ۲، ۴، ۸ ثانیه ... تا سقف ۱۰ دقیقه */
export function backoff(n) {
  return Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, n - 1));
}

/* چت هر آپدیت تلگرام؛ ترتیب فقط درون همین کلید نگه داشته می‌شود */
export function tgChat(u) {
  const m = u.message || u.edited_message || u.channel_post || u.edited_channel_post ||
    u.business_message || u.edited_business_message;
  if (m && m.chat && m.chat.id != null) return String(m.chat.id);
  const cq = u.callback_query;
  if (cq) {
    if (cq.message && cq.message.chat && cq.message.chat.id != null) return String(cq.message.chat.id);
    if (cq.from && cq.from.id != null) return 'u' + cq.from.id;
  }
  const cm = u.my_chat_member || u.chat_member || u.chat_join_request;
  if (cm && cm.chat && cm.chat.id != null) return String(cm.chat.id);
  for (const k of Object.keys(u)) {
    const v = u[k];
    if (v && typeof v === 'object' && v.from && v.from.id != null) return 'u' + v.from.id;
  }
  return '_';
}

const TICKET_TOKEN = /(?:k_|h_[tc]_)[a-f0-9]{32}/.source;
const TICKET_REPLY_TOKEN = `${TICKET_TOKEN}(?:~[A-Za-z0-9_-]{1,512})?`;
const TICKET_COMMAND = new RegExp(`^/(?:start ${TICKET_TOKEN}|ticket_reply ${TICKET_REPLY_TOKEN}(?:\\s[^]*)?)$`);
const TICKET_CARD_MARKER = new RegExp(`^/ticket_reply ${TICKET_REPLY_TOKEN}$`);

export function describeTelegram(raw, u, routePrivateLinks = false, routeChatActions = false, routeProfileRead = false, routePayPal = false) {
  const m = u.message;
  const privateActor = m?.chat?.type === 'private' && Number.isSafeInteger(m.from?.id) && m.from.id > 0 && m.chat.id === m.from.id && !m.from.is_bot;
  const privateText = privateActor && typeof m.text === 'string';
  const paypalLink = routePayPal && privateText && /^\/start pa_[A-Za-z0-9]{1,48}$/.test(m.text);
  const paypalDecision = routePayPal && privateText && /^\/(?:ok|no)_[A-Za-z0-9]{1,16}(?:@[A-Za-z0-9_]{5,32})?$/.test(m.text);
  const paypalContact = routePayPal && privateActor && m.contact?.user_id === m.from.id && typeof m.contact.phone_number === 'string' && m.contact.phone_number.length > 0;
  const actions = /^\/(?:start (?:i_[cton]_|is_)[a-f0-9]{32}_\d{1,2}|intro_continue i_c_[a-f0-9]{32}_\d{1,2}(?:\s[^]*)?)$/;
  const quoted = m?.reply_to_message;
  const ticketResponse = privateText && m.text.trim() && !m.text.trimStart().startsWith('/') &&
    quoted?.from?.is_bot === true && quoted.chat?.type === 'private' && quoted.chat.id === m.chat.id &&
    typeof quoted.text === 'string' && TICKET_CARD_MARKER.test(quoted.text.slice(quoted.text.lastIndexOf('\n') + 1));
  const tetherReceipt = /^\/start tu_[a-f0-9]{32}$/;
  const profile = /^\/bridge_profile(?:@[A-Za-z0-9_]{5,32})?$/i;
  const bridge = privateText && ((paypalLink || paypalDecision) || (routeProfileRead && profile.test(m.text.trim())) || (routePrivateLinks && !m.text.startsWith('/start pa_') && /^\/start [A-Za-z0-9_-]{43}$/.test(m.text)) ||
    (routeChatActions && (actions.test(m.text) || TICKET_COMMAND.test(m.text) || ticketResponse || tetherReceipt.test(m.text))));
  const item = { target: bridge ? 'bridge' : 'bot', k: 'tg:' + u.update_id, chat: 'tg:' + tgChat(u), ord: Number(u.update_id), body: raw };
  if (paypalLink) item.paypalLink = true;
  if (paypalContact) item.paypalContact = true;
  if (routePayPal && privateText && !paypalLink && /^\/(?:start(?:\s|$)|cancel$)/.test(m.text)) item.paypalReset = true;
  return item;
}

/* واتس‌اپ: کلید از هش بدنه (متا همان رویداد را دوباره می‌فرستد)، ترتیب با زمان رسیدن، چت با شمارهٔ فرستنده */
export function describeWhatsApp(raw, u, now, hash) {
  let from = '';
  try {
    const v = u.entry[0].changes[0].value;
    from = String((v.messages && v.messages[0] && v.messages[0].from) || (v.statuses && v.statuses[0] && v.statuses[0].recipient_id) || '');
  } catch (e) { from = ''; }
  return { k: 'wa:' + hash, chat: 'wa:' + (from || '_'), ord: now, body: raw };
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS q (
     k TEXT PRIMARY KEY, chat TEXT NOT NULL, ord INTEGER NOT NULL, body TEXT NOT NULL,
     recv INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL,
     unc INTEGER NOT NULL DEFAULT 0, held INTEGER NOT NULL DEFAULT 0, last_err TEXT, done INTEGER NOT NULL DEFAULT 0, fin INTEGER)`,
  'CREATE INDEX IF NOT EXISTS q_chat ON q (done, chat, ord)',
  'CREATE INDEX IF NOT EXISTS q_recv ON q (done, recv)',
  'CREATE TABLE IF NOT EXISTS ev (ts INTEGER NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)',
];

/* done: ۰ در انتظار · ۱ تحویل شد · ۲ بعد از ۲۴ ساعت ناموفق
   held: این آپدیت به خاطر شکست تحویل (خودش یا جلوتری‌ها) معطل ماند؛ تحویلش «برگشته» (recovered) شمرده می‌شود */
export class Store {
  constructor(sql) {
    this.sql = sql;
    for (const s of SCHEMA) sql.exec(s).toArray();
    const columns = this.rows('PRAGMA table_info(q)');
    if (!columns.some(c => c.name === 'target')) {
      this.run("ALTER TABLE q ADD COLUMN target TEXT NOT NULL DEFAULT 'bot'");
    }
    if (!columns.some(c => c.name === 'paypal_until')) this.run('ALTER TABLE q ADD COLUMN paypal_until INTEGER');
    if (!columns.some(c => c.name === 'accepted_attempt_ms')) this.run('ALTER TABLE q ADD COLUMN accepted_attempt_ms INTEGER');
    if (!columns.some(c => c.name === 'destination_hash')) {
      this.run('ALTER TABLE q ADD COLUMN destination_hash TEXT');
    }
  }
  rows(q, ...b) { return this.sql.exec(q, ...b).toArray(); }
  run(q, ...b) { const c = this.sql.exec(q, ...b); c.toArray(); return c.rowsWritten || 0; }

  meta(k, d = '') { const r = this.rows('SELECT v FROM meta WHERE k = ?', k); return r.length ? r[0].v : d; }
  setMeta(k, v) { this.run('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', k, String(v)); }
  paused() { return this.meta('paused') === '1'; }
  setPaused(on) { this.setMeta('paused', on ? '1' : '0'); }
  breaker(target = 'bot') {
    const prefix = target === 'bridge' ? 'bridge:' : '';
    return { fails: Number(this.meta(prefix + 'fails', '0')), until: Number(this.meta(prefix + 'until', '0')) };
  }
  setBreaker(fails, until, target = 'bot') {
    const prefix = target === 'bridge' ? 'bridge:' : '';
    this.setMeta(prefix + 'fails', fails);
    this.setMeta(prefix + 'until', until);
  }

  paypalContactActive(chat, ord, now) {
    const latest = this.rows('SELECT target, paypal_until FROM q WHERE chat = ? AND ord < ? AND paypal_until >= 0 ORDER BY ord DESC, recv DESC, k DESC LIMIT 1', chat, ord)[0];
    return !!latest && latest.target === 'bridge' && latest.paypal_until > now;
  }

  /* true یعنی تازه ذخیره شد؛ false یعنی همین کلید قبلاً بوده (تکراری) */
  add(item, now, destinationHash = null) {
    const target = item.target || 'bot';
    return this.run('INSERT OR IGNORE INTO q (k, chat, ord, body, recv, next_at, held, target, destination_hash, paypal_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      item.k, item.chat, item.ord, item.body, now, now, this.breaker(target).fails > 0 ? 1 : 0, target, destinationHash, item.paypalLink === true && target === 'bridge' ? now + PAYPAL_CONTACT_TTL_MS : item.paypalContact === true && target === 'bridge' ? -1 : item.paypalReset === true ? 0 : null) > 0;
  }
  pinDestination(k, hash) {
    this.run('UPDATE q SET destination_hash = ? WHERE k = ? AND destination_hash IS NULL', hash, k);
  }
  chats() { return this.rows('SELECT DISTINCT chat FROM q WHERE done = 0 ORDER BY chat').map((r) => r.chat); }
  head(chat) {
    const r = this.rows('SELECT k, chat, ord, body, recv, tries, next_at, unc, held, target, destination_hash FROM q WHERE done = 0 AND chat = ? ORDER BY ord, recv, k LIMIT 1', chat);
    return r.length ? r[0] : null;
  }
  ev(kind, n, now) { if (n > 0) this.run('INSERT INTO ev (ts, kind, n) VALUES (?, ?, ?)', now, kind, n); }
  delivered(h, now, attemptMs = null) {
    this.run('UPDATE q SET done = 1, fin = ?, body = \'\', accepted_attempt_ms = ?, paypal_until = CASE WHEN paypal_until = -1 THEN 0 ELSE paypal_until END WHERE k = ?', now, attemptMs, h.k);
    if (h.tries > 0 || h.held) this.ev('rec', 1, now);
  }
  failed(h, now, r, destinationBackoff) {
    const tries = h.tries + 1;
    this.run('UPDATE q SET tries = ?, next_at = ?, last_err = ?, unc = MAX(unc, ?) WHERE k = ?',
      tries, now + Math.max(backoff(tries), r.retryAfterMs || 0), String(r.err || '').slice(0, 80), r.unc ? 1 : 0, h.k);
    this.run('UPDATE q SET held = 1 WHERE done = 0 AND held = 0 AND (chat = ? OR target = ?)',
      h.chat, destinationBackoff ? h.target : '');
    this.setMeta('last_err', String(r.err || ''));
    if (r.err === MISSING_GAS_RECEIPT) this.ev('gas-receipt-missing', 1, now);
    if (r.err === DESTINATION_MISMATCH) this.ev('destination-mismatch', 1, now);
  }
  expire(now) {
    const lim = now - MAX_AGE_MS;
    const n = this.rows('SELECT COUNT(*) AS n FROM q WHERE done = 0 AND recv <= ?', lim)[0].n;
    if (n > 0) {
      this.run('UPDATE q SET done = 2, fin = ?, body = \'\' WHERE done = 0 AND recv <= ?', now, lim);
      this.ev('fail', n, now);
    }
    return n;
  }
  prune(now) {
    // Queue latency is windowed by completion, so retain late successes for the full metrics window.
    this.run(`DELETE FROM q WHERE done > 0 AND recv < ?
      AND (done != 1 OR accepted_attempt_ms IS NULL OR fin <= ?)`, now - KEEP_MS, now - DAY_MS);
    this.run('DELETE FROM ev WHERE ts < ?', now - DAY_MS - 3600 * 1000);
  }
  /* زمان بیدار شدن بعدی؛ null یعنی کاری نمانده */
  nextWake(now) {
    const pending = this.rows('SELECT COUNT(*) AS n FROM q WHERE done = 0')[0].n;
    if (!pending) return null;
    if (this.paused()) return now + PAUSED_WAKE_MS;
    const until = { bot: this.breaker().until, bridge: this.breaker('bridge').until };
    let w = Infinity;
    for (const c of this.chats()) {
      const h = this.head(c);
      if (h) w = Math.min(w, Math.max(h.next_at, until[h.target]));
    }
    const oldest = this.rows('SELECT MIN(recv) AS r FROM q WHERE done = 0')[0].r;
    return Math.min(w, oldest + MAX_AGE_MS);
  }
  health(now) {
    const p = this.rows('SELECT COUNT(*) AS n, MIN(recv) AS r FROM q WHERE done = 0')[0];
    const since = now - DAY_MS;
    const latency = this.rows(`
      WITH samples AS (
        SELECT target, fin - recv AS elapsed_ms, accepted_attempt_ms AS attempt_ms,
          MAX(0, fin - recv - accepted_attempt_ms) AS before_attempt_ms
        FROM q WHERE done = 1 AND fin > ? AND accepted_attempt_ms IS NOT NULL
      ), ranked AS (
        SELECT target, elapsed_ms, attempt_ms, before_attempt_ms,
          COUNT(*) OVER (PARTITION BY target) AS samples,
          ROW_NUMBER() OVER (PARTITION BY target ORDER BY elapsed_ms) AS elapsed_rank,
          ROW_NUMBER() OVER (PARTITION BY target ORDER BY attempt_ms) AS attempt_rank,
          ROW_NUMBER() OVER (PARTITION BY target ORDER BY before_attempt_ms) AS before_attempt_rank
        FROM samples
      )
      SELECT target, MAX(samples) AS samples,
        MAX(CASE WHEN elapsed_rank = (95 * samples + 99) / 100 THEN elapsed_ms END) AS enqueue_to_ack_p95_ms,
        MAX(CASE WHEN attempt_rank = (95 * samples + 99) / 100 THEN attempt_ms END) AS accepted_attempt_p95_ms,
        MAX(CASE WHEN before_attempt_rank = (95 * samples + 99) / 100 THEN before_attempt_ms END)
          AS before_accepted_attempt_p95_ms
      FROM ranked GROUP BY target ORDER BY target`, since);
    const sum = (kind) => Number(this.rows('SELECT COALESCE(SUM(n), 0) AS s FROM ev WHERE kind = ? AND ts > ?', kind, since)[0].s);
    return {
      pending: Number(p.n),
      inbound_latency_24h: latency,
      oldest_age_s: p.n ? Math.max(0, Math.floor((now - p.r) / 1000)) : 0,
      recovered_24h: sum('rec'),
      failed_24h: sum('fail'),
      gas_receipt_missing_24h: sum('gas-receipt-missing'),
      destination_mismatch_24h: sum('destination-mismatch'),
      uncertain_pending: Number(this.rows('SELECT COUNT(*) AS n FROM q WHERE done = 0 AND unc = 1')[0].n),
      last_error: this.meta('last_err') || null,
      paused: this.paused(),
    };
  }
}

/* ترتیب هر چت مستقل از مقصد حفظ می‌شود. در زمان بازگشت هر مقصد، فقط یک درخواست آمادگی آن را می‌سنجد. */
export async function drain(store, forward, now = Date.now, conc = 4) {
  const res = { sent: 0, failed: 0, expired: store.expire(now()) };
  if (store.paused()) return res;
  const states = {
    bot: { ...store.breaker(), active: 0, failed: false, ready: [], next: 0 },
    bridge: { ...store.breaker('bridge'), active: 0, failed: false, ready: [], next: 0 },
  };
  const queueHead = (chat) => {
    const head = store.head(chat);
    if (head && head.next_at <= now()) states[head.target].ready.push(head);
  };
  for (const chat of store.chats()) queueHead(chat);

  const send = async (head, state, probe) => {
    const started = now();
    let result;
    try { result = await forward(head); }
    catch { result = { ok: false, code: 0, err: 'destination unavailable', unc: true }; }
    const time = now();
    if (result.ok) {
      store.delivered(head, time, Math.max(0, time - started)); res.sent++;
      if (probe) {
        state.fails = 0;
        state.until = 0;
        store.setBreaker(0, 0, head.target);
      }
      queueHead(head.chat);
      return;
    }
    const destinationBackoff = ![400, 409, 422].includes(result.code);
    store.failed(head, time, result, destinationBackoff); res.failed++;
    if (!destinationBackoff) return;
    state.failed = true;
    state.fails++;
    state.until = Math.max(state.until, time + Math.max(backoff(state.fails), result.retryAfterMs || 0));
    store.setBreaker(state.fails, state.until, head.target);
  };

  const inFlight = new Set();
  try {
    for (;;) {
      for (const state of Object.values(states)) {
        const probe = state.fails > 0;
        const limit = probe ? 1 : Math.max(1, conc);
        while (!state.failed && state.until <= now() && state.active < limit && state.next < state.ready.length) {
          const head = state.ready[state.next++];
          state.active++;
          const job = send(head, state, probe).finally(() => { state.active--; inFlight.delete(job); });
          inFlight.add(job);
        }
      }
      if (!inFlight.size) break;
      await Promise.race(inFlight);
    }
  } finally { await Promise.allSettled(inFlight); }
  return res;
}

/* فرستادن یک آپدیت به اپس‌اسکریپت با رمز ?t= (همان TG_HOOK_SECRET بات). پاسخ موفق یا نشانی خروجی Content Service نشانهٔ رسیدن درخواست است.
   tj_retry: شمار تلاش‌های قبلی · tj_uncertain=1: تلاش قبلی نتیجهٔ نامعلوم دارد.
   Google rejects the query parameter rt with HTTP 400 before Apps Script runs. */
export async function forward(url, secret, item, fetchFn = fetch, timeoutMs = 25000, requireReceipt = false) {
  if (!url || !secret) return { ok: false, code: 0, err: 'no-config', unc: false };
  const u = new URL(url);
  u.searchParams.set('t', secret);
  if (Number.isSafeInteger(item.recv) && item.recv > 0) u.searchParams.set('tj_received_at', String(item.recv));
  if (item.tries) u.searchParams.set('tj_retry', String(item.tries));
  if (item.unc) u.searchParams.set('tj_uncertain', '1');
  const telegramId = requireReceipt && /^tg:\d+$/.test(item.k || '') ? Number(item.k.slice(3)) : null;
  const receipt = telegramId === null ? null : { updateId: telegramId, nonce: crypto.randomUUID() };
  if (receipt) u.searchParams.set('relay_receipt', receipt.nonce);
  return postInbound(u.toString(), { 'content-type': 'application/json' }, item.body, timeoutMs, fetchFn, true, receipt);
}

export async function forwardBridge(endpoint, secret, item, fetchFn = fetch, timeoutMs = 25000) {
  if (!URL.canParse(endpoint) || !secret) return { ok: false, err: 'no-bridge-config' };
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    return { ok: false, err: 'bad-bridge-url' };
  }
  return postInbound(url.href, { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
    item.body, timeoutMs, fetchFn, false);
}

async function postInbound(url, headers, body, timeoutMs, fetchFn, acceptAppsScriptRedirect, receipt = null) {
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, {
      method: 'POST', headers, body, redirect: 'manual', signal: ac.signal,
    });
    const redirect = r.status >= 300 && r.status < 400;
    const contentLocation = acceptAppsScriptRedirect && (r.status === 302 || r.status === 303)
      ? r.headers.get('location') : null;
    const contentUrl = contentLocation && URL.canParse(contentLocation) ? new URL(contentLocation) : null;
    const googleContent = contentUrl?.origin === 'https://script.googleusercontent.com'
      && !contentUrl.username && !contentUrl.password;
    const ok = r.ok || googleContent;
    if (ok && receipt) {
      if (googleContent) await r.body?.cancel();
      const response = googleContent ? await fetchFn(contentUrl.href, {
        method: 'GET', redirect: 'manual', signal: ac.signal,
      }) : r;
      const confirmed = await matchesAppsScriptReceipt(response, receipt);
      return { ok: confirmed, code: response.status, err: confirmed ? '' : MISSING_GAS_RECEIPT,
        unc: !confirmed, retryAfterMs: 0 };
    }
    try { await r.body?.cancel(); } catch (e) { /* بدنه لازم نیست */ }
    const after = Number(r.headers.get('retry-after'));
    const retryAfterMs = r.status === 429 && Number.isFinite(after) && after > 0 ? Math.min(DAY_MS, after * 1000) : 0;
    return { ok, code: r.status, err: ok ? '' : redirect ? 'unexpected redirect' : 'http ' + r.status,
      unc: acceptAppsScriptRedirect && redirect && !ok, retryAfterMs };
  } catch (e) {
    return { ok: false, code: 0, err: ac.signal.aborted ? 'timeout' : 'net', unc: true };
  } finally { clearTimeout(tm); }
}

async function matchesAppsScriptReceipt(response, expected) {
  const reader = response.body?.getReader();
  if (!reader) return false;
  try {
    if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) return false;
    const decoder = new TextDecoder();
    let text = '', size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) return false;
      text += decoder.decode(value, { stream: true });
    }
    const data = JSON.parse(text + decoder.decode());
    return data?.receipt === 'telegram-v1' && data.updateId === expected.updateId && data.nonce === expected.nonce;
  } catch {
    return false;
  } finally { await reader.cancel().catch(() => {}); }
}

/* مقایسهٔ زمان‌ثابت روی هش SHA-256 هر دو (مثل tgSafeEq_ بات) */
export async function safeEq(a, b) {
  a = String(a == null ? '' : a); b = String(b == null ? '' : b);
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const X = new Uint8Array(x), Y = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < X.length; i++) d |= X[i] ^ Y[i];
  return d === 0;
}

export async function sha256Hex(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacHex(key, s) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(s));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
