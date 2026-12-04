// آزمون رلهٔ پایدار: node --test 'edge/relay/test/*.test.mjs'  (دادهٔ ساختگی، بی شبکه)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, drain, forward, backoff, describeTelegram, tgChat, DAY_MS, BACKOFF_CAP_MS } from '../src/core.js';
import worker from '../src/index.js';
import { memSql, makeEnv, fakeBot, upd, tgReq, SECRET, BOT } from './helpers.mjs';

const T0 = 1_800_000_000_000;
const clock = (t = T0) => { const c = () => c.t; c.t = t; return c; };
const add = (s, u, now) => s.add(describeTelegram(JSON.stringify(u), u), now);
/* تحویل‌دهندهٔ ساختگی برای هسته: نتیجه از تابع، ثبت ترتیب */
const fwdWith = (fn) => { const seen = []; const f = async (h) => { const r = fn(h, seen.length); seen.push(JSON.parse(h.body).update_id); return r; }; f.seen = seen; return f; };
const OK = { ok: true, code: 200 };
const E500 = { ok: false, code: 500, err: 'http 500', unc: false };

test('فاصلهٔ تلاش دوباره نمایی است و سقف دارد', () => {
  assert.equal(backoff(1), 2000); assert.equal(backoff(2), 4000); assert.equal(backoff(5), 32000);
  assert.equal(backoff(30), BACKOFF_CAP_MS);
});

test('چت هر نوع آپدیت', () => {
  assert.equal(tgChat(upd(1, 501)), '501');
  assert.equal(tgChat({ update_id: 2, callback_query: { id: 'q', from: { id: 7 }, message: { chat: { id: 502 } } } }), '502');
  assert.equal(tgChat({ update_id: 3, channel_post: { chat: { id: -100 } } }), '-100');
  assert.equal(tgChat({ update_id: 4, inline_query: { from: { id: 9 } } }), 'u9');
});

test('اپس‌اسکریپت ۵xx: آپدیت می‌ماند، بعد از برگشت تحویل و «برگشته» شمرده می‌شود', async () => {
  const s = new Store(memSql()), c = clock();
  add(s, upd(10, 1), c.t);
  let down = true;
  const f = fwdWith(() => (down ? E500 : OK));
  let r = await drain(s, f, c);
  assert.equal(r.failed, 1); assert.equal(s.health(c.t).pending, 1);
  const h = s.head('tg:1'); assert.equal(h.tries, 1); assert.equal(h.next_at, c.t + backoff(1));
  assert.equal(s.breaker().fails, 1);
  c.t += 1000; r = await drain(s, f, c); assert.equal(r.failed + r.sent, 0, 'پیش از موعد تلاش نمی‌کند');
  down = false; c.t += 5000; r = await drain(s, f, c);
  assert.equal(r.sent, 1);
  const hl = s.health(c.t);
  assert.deepEqual([hl.pending, hl.recovered_24h, hl.failed_24h], [0, 1, 0]);
  assert.equal(s.breaker().fails, 0);
  assert.equal(s.nextWake(c.t), null);
});

test('مهلت تحویل: تلاش مجدد پارامتر ردشده گوگل را نمی‌فرستد و بدنه ثابت می‌ماند', async () => {
  const b = fakeBot(['hang', 200]);
  const item = { body: '{"update_id":5}', tries: 0, unc: 0 };
  const t1 = Date.now();
  const r = await forward(BOT, SECRET, item, b.f, 50);
  assert.equal(r.ok, false); assert.equal(r.err, 'timeout'); assert.equal(r.unc, true);
  assert.ok(Date.now() - t1 < 2000);
  const r2 = await forward(BOT, SECRET, { ...item, tries: 1, unc: 1 }, b.f, 50);
  assert.equal(r2.ok, true);
  assert.equal(b.calls[1].url.searchParams.get('t'), SECRET);
  assert.equal(b.calls[1].url.searchParams.get('tj_retry'), '1');
  assert.equal(b.calls[1].url.searchParams.get('tj_uncertain'), '1');
  assert.equal(b.calls[1].url.searchParams.get('rt'), null);
  assert.equal(b.calls[1].url.searchParams.get('unc'), null);
  assert.equal(b.calls[0].url.searchParams.get('rt'), null);
  assert.equal(b.calls[1].body, item.body, 'بدنه همان است که تلگرام فرستاد');
});

test('health reports ambiguous pending attempts without message bodies or chat IDs', async () => {
  const s = new Store(memSql()), c = clock();
  add(s, upd(20, 7), c.t);
  await drain(s, async () => ({ ok: false, code: 0, err: 'timeout', unc: true }), c);
  const h = s.health(c.t);
  assert.equal(h.uncertain_pending, 1);
  assert.equal(h.last_error, 'timeout');
  assert.equal('body' in h, false); assert.equal('chat' in h, false);
  c.t += 5000;
  await drain(s, async () => OK, c);
  assert.equal(s.health(c.t).uncertain_pending, 0);
});

test('فقط ریدایرکت خروجی اپس‌اسکریپت پذیرفته می‌شود و مقصد دوم دنبال نمی‌شود', async () => {
  for (const [st, ok] of [[200, true], [302, false], [404, false], [503, false], ['net', false]]) {
    const r = await forward(BOT, SECRET, { body: '{}', tries: 0 }, fakeBot([st]).f, 100);
    assert.equal(r.ok, ok, String(st));
  }
  for (const [location, ok] of [
    ['https://script.googleusercontent.com/macros/echo?receipt=test', true],
    ['https://accounts.google.com/signin', false],
    ['https://script.googleusercontent.com.example.test/macros/echo', false],
    ['https://operator@script.googleusercontent.com/macros/echo', false], // pii:ok URL userinfo, not an email address
    ['http://script.googleusercontent.com/macros/echo', false],
    ['/macros/echo', false],
  ]) {
    let attempts = 0;
    const result = await forward(BOT, SECRET, { body: '{}', tries: 0 }, async (url, init) => {
      attempts++;
      assert.equal(init.redirect, 'manual');
      return new Response(null, { status: 302, headers: { location } });
    });
    assert.equal(result.ok, ok, location);
    assert.equal(result.unc, !ok);
    assert.equal(attempts, 1);
  }
  assert.equal((await forward('', SECRET, { body: '{}' }, fakeBot([200]).f)).ok, false, 'بی نشانی بات، نگه داشته می‌شود');
});

test('رسید آپدیت از خروجی گوگل بدون ارسال راز یا بدنه به نشانی دوم گرفته می‌شود', async () => {
  const item = { k: 'tg:901', body: JSON.stringify(upd(901, 7)) };
  const content = 'https://script.googleusercontent.com/macros/echo?receipt=synthetic';
  let nonce;
  const methods = [];
  const result = await forward(BOT, SECRET, item, async (url, init) => {
    methods.push(init.method);
    if (init.method === 'POST') {
      const request = new URL(url);
      assert.equal(request.searchParams.get('t'), SECRET);
      assert.equal(init.body, item.body);
      nonce = request.searchParams.get('relay_receipt');
      return new Response(null, { status: 302, headers: { location: content } });
    }
    assert.equal(url, content);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers, undefined);
    assert.equal(init.body, undefined);
    return Response.json({ receipt: 'telegram-v1', updateId: 901, nonce });
  }, 25000, true);
  assert.equal(result.ok, true);
  assert.deepEqual(methods, ['POST', 'GET']);
});

test('پاسخ قدیمی، رسید آپدیت دیگر و رسید تلاش قبلی صف را تأیید نمی‌کنند', async () => {
  const item = { k: 'tg:901', body: JSON.stringify(upd(901, 7)) };
  for (const change of [{ receipt: undefined }, { updateId: 902 }, { nonce: 'prior-attempt' }]) {
    const result = await forward(BOT, SECRET, item, async (url) => Response.json({
      receipt: 'telegram-v1', updateId: 901, nonce: new URL(url).searchParams.get('relay_receipt'), ...change,
    }), 25000, true);
    assert.equal(result.ok, false);
    assert.equal(result.unc, true);
  }
  const large = await forward(BOT, SECRET, item, async () => Response.json({ data: 'x'.repeat(2048) }), 25000, true);
  assert.equal(large.ok, false);
  const whatsapp = await forward(BOT, SECRET, { k: 'wa:synthetic', body: '{}' }, async url => {
    assert.equal(new URL(url).searchParams.get('relay_receipt'), null);
    return Response.json({ status: 'ok' });
  }, 25000, true);
  assert.equal(whatsapp.ok, true);
});

test('update_id تکراری یک بار ذخیره و یک بار تحویل می‌شود، حتی بعد از تحویل', async () => {
  const s = new Store(memSql()), c = clock();
  assert.equal(add(s, upd(20, 1), c.t), true);
  assert.equal(add(s, upd(20, 1), c.t), false);
  const f = fwdWith(() => OK);
  await drain(s, f, c);
  assert.equal(add(s, upd(20, 1), c.t + 3600e3), false, 'تکرار بعد از تحویل هم کنار گذاشته می‌شود');
  await drain(s, f, c);
  assert.deepEqual(f.seen, [20]);
});

test('ترتیب در هر چت: پیام دوم پیش از اول نمی‌رود؛ چت دیگر معطل نمی‌ماند', async () => {
  const s = new Store(memSql()), c = clock();
  add(s, upd(32, 1), c.t); add(s, upd(30, 1), c.t); add(s, upd(31, 1), c.t); add(s, upd(40, 2), c.t);
  let fail30 = true;
  const f = fwdWith((h) => (JSON.parse(h.body).update_id === 30 && fail30 ? E500 : OK));
  await drain(s, f, c, 1);
  assert.ok(!f.seen.includes(31) && !f.seen.includes(32), 'پشت ۳۰ می‌مانند');
  c.t += backoff(1) + 1;
  await drain(s, f, c, 1);   // تلاش دوم ۳۰ هم شکست؛ ۳۱ و ۳۲ هنوز پشت آن
  assert.ok(!f.seen.includes(31) && !f.seen.includes(32));
  fail30 = false; c.t += BACKOFF_CAP_MS; await drain(s, f, c, 1);
  const chat1 = f.seen.filter((x) => x >= 30 && x < 40);
  const firstOk30 = chat1.lastIndexOf(30);
  assert.deepEqual(chat1.slice(firstOk30), [30, 31, 32]);
  assert.ok(f.seen.includes(40));
  assert.equal(s.health(c.t).pending, 0);
});

test('بیش از ۲۴ ساعت: «ناموفق» شمرده می‌شود، صف را نمی‌بندد و پیام بعدی همان چت می‌رود', async () => {
  const s = new Store(memSql()), c = clock();
  add(s, upd(50, 1), c.t);
  c.t += DAY_MS - 60e3; add(s, upd(51, 1), c.t);
  const f = fwdWith(() => E500);
  await drain(s, f, c);
  assert.equal(s.health(c.t).pending, 2);
  assert.ok(s.nextWake(c.t) <= T0 + DAY_MS + 1, 'آلارم برای انقضا هم بیدار می‌شود');
  c.t = T0 + DAY_MS + 1;
  const ok = fwdWith(() => OK);
  const r = await drain(s, ok, c);
  assert.equal(r.expired, 1);
  assert.deepEqual(ok.seen, [51]);
  const h = s.health(c.t);
  assert.deepEqual([h.pending, h.failed_24h, h.recovered_24h], [0, 1, 1]);
  assert.equal(s.health(c.t + DAY_MS + 1).failed_24h, 0, 'شمار ۲۴ ساعته کهنه می‌شود');
});

test('قطع‌کن مقصد: هنگام بازگشت، یک تلاش سلامت مسیر را تأیید می‌کند', async () => {
  const s = new Store(memSql()), c = clock();
  for (let i = 0; i < 5; i++) add(s, upd(60 + i, 100 + i), c.t);
  let down = true;
  const f = fwdWith(() => (down ? E500 : OK));
  await drain(s, f, c, 1);
  assert.equal(f.seen.length, 1);
  c.t += 1000; await drain(s, f, c, 1); assert.equal(f.seen.length, 1, 'قطع‌کن هنوز باز است');
  down = false; c.t += BACKOFF_CAP_MS; await drain(s, f, c, 1);
  assert.equal(s.health(c.t).pending, 0);
});

test('قطعی هر مقصد کار مقصد سالم را در چت دیگر متوقف نمی‌کند و ترتیب همان چت حفظ می‌شود', async () => {
  for (const unavailable of ['bot', 'bridge']) {
    const sql = memSql(), s = new Store(sql), c = clock();
    const available = unavailable === 'bot' ? 'bridge' : 'bot';
    const put = (id, chat, target) => s.add({ ...describeTelegram(JSON.stringify(upd(id, chat)), upd(id, chat)), target }, c.t);
    put(71, 1, unavailable);
    put(72, 1, available);
    put(73, 2, available);
    const downstream = fwdWith(item => item.target === unavailable ? { ...E500, code: 429, retryAfterMs: 120_000 } : OK);
    await drain(s, downstream, c, 1);
    assert.deepEqual([...downstream.seen].sort(), [71, 73]);
    assert.equal(s.nextWake(c.t), c.t + 120_000);
    assert.equal(new Store(sql).breaker(unavailable).until, c.t + 120_000);

    put(74, 3, available);
    c.t += 60_000;
    await drain(s, downstream, c);
    assert.deepEqual([...downstream.seen].sort(), [71, 73, 74]);
    assert.equal(s.breaker(available).fails, 0);

    c.t += 60_000;
    const recovered = fwdWith(() => OK);
    await drain(new Store(sql), recovered, c);
    assert.deepEqual(recovered.seen, [71, 72]);
    assert.equal(s.health(c.t).pending, 0);
  }
});

test('اشغال ظرفیت مقصد کند، ارسال به مقصد سالم را در همان دور معطل نمی‌کند', async () => {
  const s = new Store(memSql()), c = clock();
  for (let i = 1; i <= 4; i++) add(s, upd(90 + i, i), c.t);
  const bridge = upd(95, 10, '/start ' + 'a'.repeat(43));
  s.add(describeTelegram(JSON.stringify(bridge), bridge, true), c.t);
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  const bridgeCalls = [];
  const run = drain(s, async item => {
    if (item.target === 'bot') return slow;
    bridgeCalls.push(item.k);
    return OK;
  }, c);
  assert.deepEqual(bridgeCalls, ['tg:95']);
  release(E500);
  assert.deepEqual(await run, { sent: 1, failed: 4, expired: 0 });
});

test('پس از پایان مکث مقصد فقط یک تلاش هم‌زمان برای سنجش بازگشت شروع می‌شود', async () => {
  const s = new Store(memSql()), c = clock();
  for (let i = 1; i <= 4; i++) add(s, upd(80 + i, i), c.t);
  s.setBreaker(1, c.t);
  const entered = [];
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const run = drain(s, async item => {
    entered.push(item.k);
    if (entered.length === 1) return held;
    return OK;
  }, c);
  assert.deepEqual(entered, ['tg:81']);
  release(OK);
  await run;
  await drain(s, fwdWith(() => OK), c);
  assert.equal(s.health(c.t).pending, 0);
});

test('رد یک آپدیت در مقصد، آپدیت چت دیگر را به مکث سراسری نمی‌فرستد', async () => {
  const s = new Store(memSql()), c = clock();
  add(s, upd(85, 1), c.t);
  add(s, upd(86, 2), c.t);
  const downstream = fwdWith(item => item.k === 'tg:85' ? { ...E500, code: 422 } : OK);
  await drain(s, downstream, c, 1);
  assert.deepEqual(downstream.seen, [85, 86]);
  assert.equal(s.breaker().fails, 0);
  assert.equal(s.health(c.t).pending, 1);
});

test('توقف موقت: ذخیره ادامه دارد، تحویل نه', async () => {
  const s = new Store(memSql()), c = clock();
  s.setPaused(true); add(s, upd(70, 1), c.t);
  const f = fwdWith(() => OK);
  await drain(s, f, c); assert.equal(f.seen.length, 0);
  assert.equal(s.health(c.t).paused, true);
  s.setPaused(false); await drain(s, f, c); assert.deepEqual(f.seen, [70]);
});

/* ---------- ورکر کامل با دیوریبل آبجکت درون‌حافظه ---------- */
async function withBot(plan, fn) {
  const real = globalThis.fetch, b = fakeBot(plan);
  globalThis.fetch = b.f;
  try { await fn(b); } finally { globalThis.fetch = real; }
}

test('رمز غلط یا بی رمز: ۴۰۳ و هیچ چیز ذخیره نمی‌شود', async () => {
  const E = makeEnv();
  await withBot([200], async (b) => {
    assert.equal((await worker.fetch(tgReq(upd(1, 1), { secret: 'wrong' }), E.env, E.ctx)).status, 403);
    assert.equal((await worker.fetch(tgReq(upd(2, 1), { secret: '' }), E.env, E.ctx)).status, 403);
    assert.equal((await worker.fetch(tgReq(upd(3, 1), { secret: '', query: '?t=wrong' }), E.env, E.ctx)).status, 403);
    await E.settle();
    assert.equal(E.obj.store.health(Date.now()).pending, 0); assert.equal(b.calls.length, 0);
    const h = await worker.fetch(new Request('https://relay.example.com/health', { headers: { 'x-telegram-bot-api-secret-token': 'wrong' } }), E.env, E.ctx);
    assert.equal(h.status, 403);
    const hq = await worker.fetch(new Request('https://relay.example.com/health?t=' + SECRET), E.env, E.ctx);
    assert.equal(hq.status, 403, 'سلامت فقط با سرآیند');
  });
  const N = makeEnv({ RELAY_TG_SECRET: '' });
  assert.equal((await worker.fetch(tgReq(upd(1, 1), { secret: '' }), N.env, N.ctx)).status, 503, 'بی رمز ورکر: ۵۰۳ تا تلگرام دوباره بفرستد');
});

test('مسیر کامل: ذخیره، ok فوری، تحویل با ?t=؛ رمز در ?t= (tgUseWebhook) و رمز قبلی در روز تعویض هم پذیرفته می‌شود', async () => {
  const E = makeEnv({ RELAY_TG_SECRET_PREV: 'old-secret-1111111111111' });
  await withBot([200], async (b) => {
    const r = await worker.fetch(tgReq(upd(100, 9)), E.env, E.ctx);
    assert.equal(r.status, 200);
    assert.equal(await (await worker.fetch(tgReq(upd(101, 9), { secret: '', query: '?t=' + SECRET }), E.env, E.ctx)).status, 200);
    assert.equal((await worker.fetch(tgReq(upd(102, 9), { secret: 'old-secret-1111111111111' }), E.env, E.ctx)).status, 200);
    await E.settle();
    assert.deepEqual(b.calls.map((c) => JSON.parse(c.body).update_id), [100, 101, 102]);
    assert.ok(b.calls.every((c) => c.url.origin + c.url.pathname === BOT && c.url.searchParams.get('t') === SECRET));
  });
});

test('ورکر: بات پایین، آپدیت‌ها می‌مانند و /health شمارها را درست می‌دهد', async () => {
  const E = makeEnv();
  let down = true;
  await withBot(() => (down ? 503 : 200), async (b) => {
    for (const id of [200, 201, 202]) assert.equal((await worker.fetch(tgReq(upd(id, 5)), E.env, E.ctx)).status, 200);
    assert.equal((await worker.fetch(tgReq(upd(201, 5)), E.env, E.ctx)).status, 200, 'تکراری هم ۲۰۰ می‌گیرد');
    await E.settle();
    const hdr = { 'x-telegram-bot-api-secret-token': SECRET };
    let h = await (await worker.fetch(new Request('https://relay.example.com/health', { headers: hdr }), E.env, E.ctx)).json();
    assert.equal(h.pending, 3); assert.equal(h.recovered_24h, 0); assert.equal(h.failed_24h, 0);
    assert.ok(h.oldest_age_s >= 0);
    assert.ok(E.ctxDo.storage.alarm > Date.now(), 'آلارم برای تلاش بعدی ست شده');
    assert.deepEqual(Object.keys(h).sort(),
      ['destination_mismatch_24h', 'failed_24h', 'gas_receipt_missing_24h', 'gas_receipt_required', 'inbound_latency_24h', 'last_error', 'oldest_age_s', 'paused', 'pending', 'recovered_24h', 'uncertain_pending']);
    assert.equal(h.gas_receipt_required, false);
    down = false;
    E.obj.store.setBreaker(0, 0);
    E.obj.store.run('UPDATE q SET next_at = ? WHERE done = 0', Date.now());
    await E.obj.alarm();
    h = await (await worker.fetch(new Request('https://relay.example.com/health', { headers: hdr }), E.env, E.ctx)).json();
    assert.equal(h.pending, 0); assert.equal(h.recovered_24h, 3);
    const okIds = b.calls.filter((_, i) => i >= b.calls.length - 3).map((c) => JSON.parse(c.body).update_id);
    assert.deepEqual(okIds, [200, 201, 202]);
    assert.equal(E.ctxDo.storage.alarm, null, 'صف خالی، آلارم پاک');
  });
});

test('پینگ سلامت بات (tj_ping) ذخیره نمی‌شود و مستقیم با ?t= به بات می‌رود؛ { ping: 1 } فقط ۲۰۰', async () => {
  const E = makeEnv();
  await withBot([200], async (b) => {
    const r = await worker.fetch(tgReq({ update_id: -1, tj_ping: 123 }), E.env, E.ctx);
    assert.equal(r.status, 200);
    await E.settle();
    assert.equal(b.calls.length, 1); assert.equal(JSON.parse(b.calls[0].body).tj_ping, 123);
    assert.equal(b.calls[0].url.searchParams.get('t'), SECRET);
    assert.equal(E.obj.store.health(Date.now()).pending, 0);
    const p = await worker.fetch(tgReq({ ping: 1 }, { secret: '', query: '?t=' + SECRET }), E.env, E.ctx);
    assert.equal(p.status, 200);
    assert.equal((await worker.fetch(tgReq('not json'), E.env, E.ctx)).status, 400);
  });
});

test('توقف و ادامه از راه /pause و /resume', async () => {
  const E = makeEnv();
  const hdr = { 'x-telegram-bot-api-secret-token': SECRET };
  await withBot([200], async (b) => {
    assert.equal((await worker.fetch(new Request('https://relay.example.com/pause', { method: 'POST', headers: hdr }), E.env, E.ctx)).status, 200);
    await worker.fetch(tgReq(upd(300, 3)), E.env, E.ctx);
    await worker.fetch(tgReq({ update_id: -1, tj_ping: 1 }), E.env, E.ctx);
    await E.settle();
    assert.equal(b.calls.length, 0, 'در توقف نه آپدیت می‌رود نه پینگ');
    await worker.fetch(new Request('https://relay.example.com/resume', { method: 'POST', headers: hdr }), E.env, E.ctx);
    await E.settle();
    assert.deepEqual(b.calls.map((c) => JSON.parse(c.body).update_id), [300]);
  });
});

test('واتس‌اپ: تأیید متا با توکن از تنظیمات، رویداد ذخیره و با ?t= تحویل؛ رویداد تکراری یک بار', async () => {
  const E = makeEnv();
  const ok = await worker.fetch(new Request('https://relay.example.com/wa-test?hub.mode=subscribe&hub.verify_token=verify-test&hub.challenge=abc'), E.env, E.ctx);
  assert.equal(ok.status, 200); assert.equal(await ok.text(), 'abc');
  const bad = await worker.fetch(new Request('https://relay.example.com/wa-test?hub.mode=subscribe&hub.verify_token=x&hub.challenge=abc'), E.env, E.ctx);
  assert.equal(bad.status, 403);
  const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: { messages: [{ from: '10000000001', text: { body: 'ساختگی' } }] } }] }] });
  await withBot([200], async (b) => {
    const post = () => worker.fetch(new Request('https://relay.example.com/wa-test', { method: 'POST', body: ev }), E.env, E.ctx);
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 200);
    await E.settle();
    assert.equal(b.calls.length, 1); assert.equal(b.calls[0].body, ev);
    assert.equal(b.calls[0].url.searchParams.get('t'), SECRET);
  });
  const off = makeEnv({ RELAY_WA_PATH: '' });
  const r = await worker.fetch(new Request('https://relay.example.com/wa-test?hub.mode=subscribe&hub.verify_token=verify-test&hub.challenge=abc'), off.env, off.ctx);
  assert.equal(r.status, 405, 'بی RELAY_WA_PATH مسیر واتس‌اپ نیست');
});

test('واتس‌اپ با رمز اپ: امضای غلط رد می‌شود', async () => {
  const E = makeEnv({ RELAY_WA_APP_SECRET: 'app-secret-test' });
  const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const r = await worker.fetch(new Request('https://relay.example.com/wa-test', { method: 'POST', headers: { 'x-hub-signature-256': 'sha256=00' }, body: ev }), E.env, E.ctx);
  assert.equal(r.status, 403);
  const { hmacHex } = await import('../src/core.js');
  await withBot([200], async () => {
    const good = await worker.fetch(new Request('https://relay.example.com/wa-test', { method: 'POST', headers: { 'x-hub-signature-256': 'sha256=' + await hmacHex('app-secret-test', ev) }, body: ev }), E.env, E.ctx);
    assert.equal(good.status, 200);
    await E.settle();
  });
});

test('فرمان خصوصی اتصال پس از تحویل مجدد و تغییر تنظیم، همان گیرنده را دارد', async () => {
  const endpoint = 'https://bridge.example.invalid/api/v2/communication/webhooks/telegram-webhook';
  const E = makeEnv({ BRIDGE_LINK_ENABLED: '1', BRIDGE_LINK_ENDPOINT: endpoint, BRIDGE_LINK_SECRET: 'receiver-fixture' });
  const command = upd(405, 8, '/start ' + 'a'.repeat(43));
  E.obj.store.setPaused(true);
  const submit = async u => {
    assert.equal((await worker.fetch(tgReq(u), E.env, E.ctx)).status, 200);
    await E.settle();
  };
  await submit(command);
  const sameStore = new Store(E.ctxDo.storage.sql);
  assert.equal(sameStore.head('tg:8').target, 'bridge');
  E.env.BRIDGE_LINK_ENABLED = '0';
  await submit(command);
  E.obj.store.setPaused(false);
  const deliveries = [];
  await withBot((i, url, init) => {
    deliveries.push({url, headers: new Headers(init.headers), redirect: init.redirect, body: init.body});
    return i === 0 ? 302 : 200;
  }, async () => {
    await E.obj.drain();
    assert.equal(sameStore.health(Date.now()).pending, 1);
    sameStore.setBreaker(0, 0, 'bridge');
    sameStore.run('UPDATE q SET next_at = ? WHERE done = 0', Date.now());
    await E.obj.drain();
    await submit(command);
  });
  assert.equal(sameStore.health(Date.now()).pending, 0);
  assert.equal(deliveries.length, 2);
  for (const delivery of deliveries) {
    assert.equal(delivery.url, endpoint);
    assert.equal(delivery.headers.get('X-Telegram-Bot-Api-Secret-Token'), 'receiver-fixture');
    assert.equal(delivery.redirect, 'manual');
    assert.deepEqual(JSON.parse(delivery.body), command);
  }
});

for (const target of ['bridge', 'bot']) {
  test(`مقصد ذخیره‌شدهٔ ${target} پس از تغییر نشانی و بازپخش ثابت می‌ماند`, async () => {
    const configKey = target === 'bridge' ? 'BRIDGE_LINK_ENDPOINT' : 'BOT_EXEC_URL';
    const original = 'https://original.example.invalid/receive';
    const replacement = 'https://replacement.example.invalid/receive';
    const E = makeEnv({ BRIDGE_LINK_ENABLED: '1', BRIDGE_LINK_SECRET: 'receiver-fixture', [configKey]: original });
    const command = target === 'bridge' ? '/start ' + 'a'.repeat(43) : 'hello';
    const submit = async (id, chat) => {
      assert.equal((await worker.fetch(tgReq(upd(id, chat, command)), E.env, E.ctx)).status, 200);
      await E.settle();
    };
    await withBot([200], async ({ calls }) => {
      E.obj.store.setPaused(true);
      await submit(601, 8);
      const store = new Store(E.ctxDo.storage.sql);
      const hash = store.head('tg:8').destination_hash;
      assert.match(hash, /^[a-f0-9]{64}$/);

      E.env[configKey] = replacement;
      await submit(601, 8);
      await submit(602, 8);
      await submit(603, 9);
      assert.equal(store.head('tg:8').destination_hash, hash);
      store.setPaused(false);
      await E.obj.drain();
      assert.deepEqual(calls.map(c => [JSON.parse(c.body).update_id, c.url.origin + c.url.pathname]),
        [[603, replacement]]);
      assert.equal(store.health(Date.now()).pending, 2);
      assert.equal(store.health(Date.now()).destination_mismatch_24h, 1);
      assert.equal(store.breaker(target).fails, 0);

      E.env[configKey] = original;
      store.run('UPDATE q SET next_at = ? WHERE done = 0', Date.now());
      await E.obj.drain();
      assert.deepEqual(calls.map(c => [JSON.parse(c.body).update_id, c.url.origin + c.url.pathname]),
        [[603, replacement], [601, original]]);
      assert.equal(store.health(Date.now()).pending, 1);

      E.env[configKey] = replacement;
      store.run('UPDATE q SET next_at = ? WHERE done = 0', Date.now());
      await E.obj.drain();
      assert.deepEqual(calls.map(c => [JSON.parse(c.body).update_id, c.url.origin + c.url.pathname]),
        [[603, replacement], [601, original], [602, replacement]]);
      assert.equal(store.health(Date.now()).pending, 0);
    });
  });
}

test('فرمان‌های عادی و پیام‌های خارج از چت خصوصی مسیر پیشین را دارند', () => {
  const link = '/start ' + 'a'.repeat(43);
  const group = upd(1, 2, link);
  group.message.chat.type = 'group';
  const other = upd(2, 2, link);
  other.message.from.id = 3;
  for (const u of [group, other, upd(3, 2, '/start ther'), upd(4, 2, 'hello')]) {
    assert.equal(describeTelegram(JSON.stringify(u), u, true).target, 'bot');
  }
  const off = upd(5, 2, link);
  assert.equal(describeTelegram(JSON.stringify(off), off).target, 'bot');
});

test('معارفه فقط از چت خصوصی فرستنده و با کلید مستقل به بریج می‌رود', () => {
  const id = 'a'.repeat(32);
  const choice = upd(1, 2, '/start i_n_' + id + '_1');
  const times = upd(2, 2, '/intro_continue i_c_' + id + '_1 ۲-۱۶:۳۰');
  const group = upd(3, 2, choice.message.text);
  group.message.chat.type = 'group';
  const other = upd(4, 2, choice.message.text);
  other.message.from.id = 3;
  const bad = upd(5, 2, '/start i_n_' + id + '_100');
  const action = (u, on) => describeTelegram(JSON.stringify(u), u, false, on).target;
  assert.equal(action(choice, true), 'bridge');
  assert.equal(action(times, true), 'bridge');
  for (const u of [group, other, bad, upd(6, 2, '/start ther')]) assert.equal(action(u, true), 'bot');
  assert.equal(action(choice, false), 'bot');
});

test('تأیید مشاهده فقط برای نسخهٔ مشخص از چت خصوصی به بریج می‌رود', () => {
  const update = upd(1, 2, '/start is_' + 'c'.repeat(32) + '_2');
  const route = (enabled) => describeTelegram(JSON.stringify(update), update, false, enabled).target;
  assert.equal(route(true), 'bridge');
  assert.equal(route(false), 'bot');
  update.message.chat.type = 'group';
  assert.equal(route(true), 'bot');
  update.message.chat.type = 'private';
  update.message.text += ' extra';
  assert.equal(route(true), 'bot');
});

test('تیکت و پاسخ فقط از گفت‌وگوی خصوصی با مسیر فعال به بریج می‌روند', () => {
  const token = 'k_' + 'a'.repeat(32);
  const open = upd(1, 2, '/start ' + token);
  const reply = upd(2, 2, '/ticket_reply ' + token + ' پاسخ آزمایشی');
  const group = upd(3, 2, reply.message.text);
  group.message.chat.type = 'group';
  assert.equal(describeTelegram(JSON.stringify(open), open, false, true).target, 'bridge');
  assert.equal(describeTelegram(JSON.stringify(reply), reply, false, true).target, 'bridge');
  assert.equal(describeTelegram(JSON.stringify(group), group, false, true).target, 'bot');
  assert.equal(describeTelegram(JSON.stringify(reply), reply, true).target, 'bot');
});

test('رلهٔ تیکت پاسخ مستقیم به کارت را با متن اصلی به بریج می‌رساند', () => {
  const u = upd(1, 2, 'پاسخ آزمایشی');
  u.message.reply_to_message = {
    chat: { id: 2, type: 'private' },
    from: { is_bot: true, username: 'sample_bot' },
    text: 'Ticket messages\n/ticket_reply k_' + 'a'.repeat(32),
  };
  const raw = JSON.stringify(u);
  assert.equal(describeTelegram(raw, u, false, true).target, 'bridge');
  assert.equal(describeTelegram(raw, u, false, true).body, raw);
  assert.equal(describeTelegram(raw, u, false, false).target, 'bot');
  u.message.reply_to_message.chat.id = 3;
  assert.equal(describeTelegram(JSON.stringify(u), u, false, true).target, 'bot');
  u.message.reply_to_message.chat.id = 2;
  u.message.reply_to_message.from.is_bot = false;
  assert.equal(describeTelegram(JSON.stringify(u), u, false, true).target, 'bot');
});

test('تیکت مالی به نقش و گفت‌وگوی خصوصی اصلی مقید است', () => {
  const row = 'b'.repeat(32);
  for (const audience of ['t', 'c']) {
    const token = 'h_' + audience + '_' + row;
    const opened = upd(1, 2, '/start ' + token);
    assert.equal(describeTelegram(JSON.stringify(opened), opened, false, true).target, 'bridge');
    const reply = upd(2, 2, 'پیام آزمایشی');
    reply.message.reply_to_message = {
      chat: { id: 2, type: 'private' },
      from: { is_bot: true, username: 'sample_bot' },
      text: 'Ticket messages\n/ticket_reply ' + token,
    };
    const raw = JSON.stringify(reply);
    assert.equal(describeTelegram(raw, reply, false, true).target, 'bridge');
    assert.equal(describeTelegram(raw, reply, false, true).body, raw);
    assert.equal(describeTelegram(raw, reply, false, false).target, 'bot');
    reply.message.reply_to_message.chat.id = 3;
    assert.equal(describeTelegram(JSON.stringify(reply), reply, false, true).target, 'bot');
  }
  const unknownAudience = upd(3, 2, '/start h_x_' + row);
  assert.equal(describeTelegram(JSON.stringify(unknownAudience), unknownAudience, false, true).target, 'bot');
});

test('رله نشان نسخه‌دار تیکت و شکل قدیمی آن را بدون تغییر به بریج می‌رساند', () => {
  for (const prefix of ['k_', 'h_c_', 'h_t_']) {
    const ticket = prefix + 'a'.repeat(32);
    const quote = upd(1, 2, 'پاسخ آزمایشی');
    quote.message.reply_to_message = {
      chat: { id: 2, type: 'private' },
      from: { is_bot: true, username: 'sample_bot' },
      text: '',
    };
    for (const suffix of ['', '~Signed_Review-0', '~' + 'a'.repeat(512)]) {
      const marker = ticket + suffix;
      quote.message.reply_to_message.text = 'Ticket messages\n/ticket_reply ' + marker;
      const raw = JSON.stringify(quote);
      const routed = describeTelegram(raw, quote, false, true);
      assert.equal(routed.target, 'bridge');
      assert.equal(routed.body, raw);
      const manual = upd(2, 2, '/ticket_reply ' + marker + ' synthetic reply');
      assert.equal(describeTelegram(JSON.stringify(manual), manual, false, true).target, 'bridge');
      if (suffix) {
        const open = upd(3, 2, '/start ' + marker);
        assert.equal(describeTelegram(JSON.stringify(open), open, false, true).target, 'bot');
      }
    }
    for (const suffix of ['~', '~a/b', '~' + 'a'.repeat(513)]) {
      quote.message.reply_to_message.text = 'Ticket messages\n/ticket_reply ' + ticket + suffix;
      assert.equal(describeTelegram(JSON.stringify(quote), quote, false, true).target, 'bot');
    }
    quote.message.reply_to_message.text = 'Ticket messages\n/ticket_reply ' + ticket + '~Signed_Review-0';
    quote.message.reply_to_message.chat.id = 3;
    assert.equal(describeTelegram(JSON.stringify(quote), quote, false, true).target, 'bot');
  }
});

test('رسید همان سفارش تتر فقط از چت خصوصی به بریج می‌رود', () => {
  const update = upd(1, 2, '/start tu_' + 'b'.repeat(32));
  const route = (enabled) => describeTelegram(JSON.stringify(update), update, false, enabled).target;
  assert.equal(route(true), 'bridge');
  assert.equal(route(false), 'bot');
  update.message.chat.type = 'group';
  assert.equal(route(true), 'bot');
  update.message.chat.type = 'private';
  update.message.from.id = 3;
  assert.equal(route(true), 'bot');
  update.message.from.id = 2;
  update.message.text += ' extra';
  assert.equal(route(true), 'bot');
});

test('فرمان خواندن پروفایل فقط از چت خصوصی خود کاربر و با کلید مستقل به بریج می‌رود', () => {
  const update = upd(1, 2, '/bridge_profile@sample_bot');
  const route = (u, enabled) => describeTelegram(JSON.stringify(u), u, false, false, enabled).target;
  assert.equal(route(update, true), 'bridge');
  assert.equal(route(update, false), 'bot');
  update.message.text += ' 9371';
  assert.equal(route(update, true), 'bot');
  update.message.text = '/bridge_profile';
  update.message.from.id = 3;
  assert.equal(route(update, true), 'bot');
  update.message.from.id = 2;
  update.message.chat.type = 'group';
  assert.equal(route(update, true), 'bot');
});

test('ورکر فرمان پروفایل را پس از ثبت صف با بدنهٔ اصلی به وبهوک بریج تحویل می‌دهد', async () => {
  const endpoint = 'https://bridge.example.invalid/api/v2/communication/webhooks/telegram-webhook';
  const E = makeEnv({ BRIDGE_PROFILE_READ_ENABLED: '1', BRIDGE_LINK_ENDPOINT: endpoint, BRIDGE_LINK_SECRET: 'receiver-fixture' });
  const update = upd(487, 8, '/bridge_profile');
  await withBot([200], async (app) => {
    assert.equal((await worker.fetch(tgReq(update), E.env, E.ctx)).status, 200);
    await E.settle();
    assert.equal(app.calls.length, 1);
    assert.equal(app.calls[0].url.href, endpoint);
    assert.deepEqual(JSON.parse(app.calls[0].body), update);
  });
});

test('inbound latency separates successful HTTP time from time waiting in queue', async () => {
  const store = new Store(memSql());
  const now = clock();
  add(store, upd(1, 3), now.t);
  now.t += 2000;
  await drain(store, async () => { now.t += 125; return OK; }, now);
  assert.deepEqual(store.health(now.t).inbound_latency_24h, [{
    target: 'bot', samples: 1, enqueue_to_ack_p95_ms: 2125, accepted_attempt_p95_ms: 125, before_accepted_attempt_p95_ms: 2000,
  }]);
});

test('before-attempt latency ranks each paired sample rather than subtracting percentiles', async () => {
  const store = new Store(memSql());
  const now = clock();
  add(store, upd(1, 3), now.t);
  await drain(store, async () => { now.t += 2000; return OK; }, now);

  add(store, upd(2, 4), now.t);
  now.t += 1000;
  await drain(store, async () => { now.t += 100; return OK; }, now);

  assert.deepEqual(store.health(now.t).inbound_latency_24h, [{
    target: 'bot', samples: 2, enqueue_to_ack_p95_ms: 2000, accepted_attempt_p95_ms: 2000,
    before_accepted_attempt_p95_ms: 1000,
  }]);
});

test('pruning preserves late acknowledgements for the full completion-based latency window', async () => {
  const hour = 3600_000;
  const store = new Store(memSql());
  const now = clock();
  const enqueued = now.t;
  add(store, upd(1, 3), enqueued);
  now.t += 6 * hour;
  await drain(store, async () => { now.t += 125; return OK; }, now);
  const completed = now.t;

  now.t = enqueued + 27 * hour;
  store.prune(now.t);
  assert.deepEqual(store.health(now.t).inbound_latency_24h, [{
    target: 'bot', samples: 1, enqueue_to_ack_p95_ms: 6 * hour + 125, accepted_attempt_p95_ms: 125, before_accepted_attempt_p95_ms: 6 * hour,
  }]);

  now.t = completed + 24 * hour;
  store.prune(now.t);
  assert.deepEqual(store.health(now.t).inbound_latency_24h, []);
  assert.equal(store.rows('SELECT COUNT(*) AS n FROM q')[0].n, 0);
});
