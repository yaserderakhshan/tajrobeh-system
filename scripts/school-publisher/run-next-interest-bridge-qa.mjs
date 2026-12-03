// Runs the GAS handler against a Kestrel loopback fixture. The child isolates synchronous GAS HTTP.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadBot } from '../../.github/scripts/gas-local.mjs';

const pilot = 'https://bridge.example.test';
const writePath = '/api/v2/school/bot/course-funnel-next-interest';

async function loopbackRequest() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { baseUrl, url, method, headers, payload } = JSON.parse(input);
  const target = new URL(baseUrl);
  const source = new URL(url);
  const availability = /^\/api\/v2\/public\/school\/course-funnels\/[a-z0-9][a-z0-9-]{0,31}\/availability$/;
  assert.equal(target.protocol, 'http:');
  assert.equal(target.hostname, '127.0.0.1');
  assert.ok(target.port && target.href === target.origin + '/');
  assert.equal(source.origin, pilot);
  assert.ok(!source.search && !source.hash);
  assert.ok((method === 'get' && availability.test(source.pathname)) ||
    (method === 'post' && source.pathname === writePath));
  const result = await fetch(target.origin + source.pathname.slice(4), {
    method: method.toUpperCase(),
    headers: method === 'post' ? { ...headers, 'content-type': 'application/json' } : {},
    body: payload,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  const body = await result.text();
  assert.ok(body.length <= 16_384);
  console.log(JSON.stringify({ status: result.status, body }));
}

function run() {
  const {
    BRIDGE_QA_URL: baseUrl, BRIDGE_QA_BOT_KEY: key, BRIDGE_QA_CHAT: chatId, BRIDGE_QA_COURSE_SLUG: slug,
  } = process.env;
  assert.ok(baseUrl && key);
  assert.match(chatId, /^[1-9][0-9]{0,15}$/);
  assert.match(slug, /^[a-z0-9][a-z0-9-]{0,31}$/);
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = { 'pnlp:TG_BRIDGE_HANDOFF_SECRET': key };
  ctx.TG_CFG_ = {
    BRIDGE_PILOT_ORIGIN: pilot,
    BRIDGE_SCHOOL_INTEREST_QA_CHATS: [chatId],
    BRIDGE_SCHOOL_INTEREST_QA_SLUG: slug,
  };
  ctx.TG_OUTBOX = [];
  const posts = [];
  const trace = [];
  ctx.UrlFetchApp.fetch = (url, opts) => {
    assert.equal(opts.followRedirects, false);
    const raw = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--loopback-http'], {
      input: JSON.stringify({ baseUrl, url, method: opts.method, headers: opts.headers, payload: opts.payload }),
      encoding: 'utf8', timeout: 12_000, maxBuffer: 32_768,
    });
    const result = JSON.parse(raw);
    trace.push({ method: opts.method, status: result.status });
    if (opts.method === 'post') {
      posts.push({ ...result, intent: JSON.parse(opts.payload) });
      if (posts.length === 1) throw Error('synthetic_lost_response_after_bridge_commit');
    }
    return { getResponseCode: () => result.status, getContentText: () => result.body };
  };

  const actor = { id: Number(chatId), first_name: 'Synthetic account' };
  const message = { message_id: 1, chat: { id: actor.id, type: 'private' }, from: actor, text: '/start schnext-' + slug };
  assert.equal(String(actor.id), chatId);
  ctx.tgHandle({ update_id: 1, message });
  assert.equal(posts.length, 0);
  const data = ctx.TG_OUTBOX.find(row => row.markup?.inline_keyboard)?.markup.inline_keyboard[0][0].callback_data;
  assert.match(data, /^nxi:[a-f0-9-]{36}$/);
  const callback = { id: 'synthetic-intent', data, from: actor, message: { ...message, date: 1 } };
  ctx.tgHandle({ update_id: 2, callback_query: { ...callback } });
  assert.equal(posts[0]?.status, 200);
  assert.ok(ctx.TG_OUTBOX.some(row => /هنوز تأیید نشده/.test(row.text)));
  ctx.tgHandle({ update_id: 3, callback_query: { ...callback } });
  assert.equal(posts.length, 2);
  assert.equal(posts[1].status, 200);
  assert.equal(posts[0].intent.actionId, posts[1].intent.actionId);
  assert.notEqual(posts[0].intent.requestId, posts[1].intent.requestId);
  const receipt = JSON.parse(posts[1].body);
  assert.deepEqual(receipt, JSON.parse(posts[0].body));
  assert.ok(ctx.TG_OUTBOX.some(row => String(row.text).includes(receipt.interestId)));
  console.log(JSON.stringify({ receipt, trace, realTelegramCalls: 0 }));
}

if (process.argv[2] === '--loopback-http') await loopbackRequest();
else run();
