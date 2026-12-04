// The parent runs the GAS handler. Only this process's loopback child can do HTTP.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadBot } from '../../.github/scripts/gas-local.mjs';

const origin = 'https://bridge.example.test';
const path = '/api/v2/reception/bot/intro-follow-up';
const choices = ['Continue', 'Alternative'];

async function loopback() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { baseUrl, url, method, headers, payload } = JSON.parse(input);
  const target = new URL(baseUrl);
  const source = new URL(url);
  assert.equal(target.protocol, 'http:');
  assert.equal(target.hostname, '127.0.0.1');
  assert.ok(target.port && target.href === target.origin + '/');
  assert.equal(source.origin, origin);
  assert.equal(source.pathname, path);
  assert.ok(!source.hash && !source.username && !source.password);
  assert.ok((method === 'get' && source.search) || (method === 'post' && !source.search));
  const result = await fetch(target.origin + source.pathname.slice(4) + source.search, {
    method: method.toUpperCase(),
    headers: method === 'post' ? { ...headers, 'content-type': 'application/json' } : headers,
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
    BRIDGE_QA_URL: baseUrl, BRIDGE_QA_BOT_KEY: key, BRIDGE_QA_CHAT: chatId, BRIDGE_QA_INTRO_ID: meetingId,
    BRIDGE_QA_INTRO_REVISION: revision, BRIDGE_QA_INTRO_CHOICE: choice = 'Continue',
  } = process.env;
  assert.ok(baseUrl && key);
  assert.match(chatId, /^[1-9][0-9]{0,15}$/);
  assert.match(meetingId, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert.match(revision, /^(0|[1-9][0-9]*)$/);
  assert.ok(choices.includes(choice));

  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = { 'pnlp:TG_BRIDGE_HANDOFF_SECRET': key };
  ctx.TG_CFG_ = {
    BRIDGE_PILOT_ORIGIN: origin,
    BRIDGE_INTRO_FOLLOW_UP_QA_TARGET: { meetingId, revision: Number(revision) },
    BRIDGE_INTRO_FOLLOW_UP_QA_CHATS: [chatId],
  };
  ctx.TG_OUTBOX = [];
  const trace = [];
  const posts = [];
  let recovery;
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
      throw Error('synthetic_loss_of_reply_after_bridge_write');
    }
    if (new URL(url).searchParams.has('actionId')) {
      recovery = { ...result, actionId: new URL(url).searchParams.get('actionId') };
    }
    return { getResponseCode: () => result.status, getContentText: () => result.body };
  };

  const actor = { id: Number(chatId), first_name: 'Synthetic account' };
  const msg = { date: 1, message_id: 1, chat: { id: actor.id, type: 'private' }, from: actor, text: '/introqa' };
  ctx.tgHandle({ update_id: 1, message: msg });
  assert.equal(posts.length, 0);
  const keyboard = ctx.TG_OUTBOX.find(row => row.markup?.inline_keyboard)?.markup.inline_keyboard;
  assert.ok(keyboard);
  const data = keyboard[choices.indexOf(choice)][0].callback_data;
  assert.match(data, /^iq:[a-f0-9-]{36}:[ca]$/);
  const callback = { id: 'synthetic-intro', data, from: actor, message: msg };
  ctx.tgHandle({ update_id: 2, callback_query: { ...callback } });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].status, 200);
  assert.ok(ctx.TG_OUTBOX.some(row => /هنوز تأیید نشده/.test(row.text)));
  ctx.tgDel_('iq:', chatId);
  ctx.tgHandle({ update_id: 3, callback_query: { ...callback } });
  assert.equal(posts.length, 1);
  assert.equal(recovery.status, 200);
  assert.equal(recovery.actionId, posts[0].intent.actionId);
  const receipt = JSON.parse(recovery.body).state.myResponse;
  assert.deepEqual(receipt, JSON.parse(posts[0].body));
  assert.equal(receipt.choice, choice);
  assert.ok(ctx.TG_OUTBOX.some(row => /پاسخ معارفه ثبت شد/.test(row.text)));
  console.log(JSON.stringify({ receipt, trace, realTelegramCalls: 0 }));
}

if (process.argv[2] === '--loopback-http') await loopback();
else run();
