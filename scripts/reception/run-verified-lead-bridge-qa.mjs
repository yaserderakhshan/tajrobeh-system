// Real GAS and an in-memory Sheet. Only this process's child can reach the loopback Bridge fixture.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { seedFixtures } from '../../.github/scripts/bot-fixtures.mjs';
import { loadBot } from '../../.github/scripts/gas-local.mjs';

const origin = 'https://bridge.example.test';
const path = '/api/v2/reception/bot/verified-telegram-leads';

async function loopback() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { baseUrl, url, method, headers, payload } = JSON.parse(input);
  const target = new URL(baseUrl);
  assert.equal(target.protocol, 'http:');
  assert.equal(target.hostname, '127.0.0.1');
  assert.ok(target.port && target.href === target.origin + '/');
  assert.equal(url, origin + path);
  assert.equal(method, 'post');
  const response = await fetch(target.origin + path.slice(4), {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: payload, redirect: 'error', signal: AbortSignal.timeout(10_000),
  });
  const body = await response.text();
  assert.ok(body.length <= 16_384);
  console.log(JSON.stringify({ status: response.status, body }));
}

function run() {
  const { BRIDGE_QA_URL: baseUrl, BRIDGE_QA_BOT_KEY: key, BRIDGE_QA_CHAT: chatId } = process.env;
  assert.ok(baseUrl && key);
  assert.match(chatId, /^[1-9][0-9]{0,15}$/);
  const bot = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(bot.loadErrors, []);
  seedFixtures(bot);
  const { ctx } = bot;
  ctx.TG_CFG_ = {
    BRIDGE_LEAD_RECEIPTS: 'بله', BRIDGE_VERIFIED_TELEGRAM_INTAKE: 'بله', BRIDGE_CONTINUE: 'بله',
    BRIDGE_PILOT_ORIGIN: origin,
  };
  ctx.brHandoffSecret_ = () => key;
  let clock = Date.now();
  ctx.lgNow_ = () => clock;
  ctx.tgSend_ = () => {};
  const requests = [];
  ctx.UrlFetchApp.fetch = (url, opts) => {
    assert.equal(url, origin + path);
    assert.equal(opts.followRedirects, false);
    const raw = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--loopback-http'], {
      input: JSON.stringify({ baseUrl, url, method: opts.method, headers: opts.headers, payload: opts.payload }),
      encoding: 'utf8', timeout: 12_000, maxBuffer: 32_768,
    });
    const result = JSON.parse(raw);
    requests.push({ ...result, payload: opts.payload });
    if (requests.length === 1) throw Error('synthetic_loss_of_receipt_after_bridge_commit');
    return { getResponseCode: () => result.status, getContentText: () => result.body };
  };

  const chat = Number(chatId);
  const sh = bot.book(bot.run('TG_SHEET_ID')).getSheetByName(bot.run('TG_LEADS'));
  const count = sh.getLastRow();
  const msg = { date: 1, chat: { id: chat, type: 'private' }, from: { id: chat, first_name: 'Synthetic account' },
    text: bot.run('TG_INTAKE_NO_PHONE') };
  ctx.tgPrivate_(msg);
  assert.equal(sh.getLastRow(), count);
  ctx.tgSetVal_('tz', chat, bot.run('TG_ZONES[0].key'));
  ctx.tgAskPhone_(chat);
  ctx.tgPrivate_(msg);
  ctx.tgPrivate_(msg);
  assert.equal(sh.getLastRow(), count + 1);
  const row = ctx.tgFindLead_(chat);
  assert.ok(row >= 2);
  assert.equal(sh.getRange(row, 6).getValue(), '');
  assert.equal(sh.getRange(row, 7).getValue(), 'خارج از ایران');

  assert.equal(ctx.brLeadSheetTick_(), 0);
  assert.equal(requests[0].status, 200);
  assert.equal(ctx.brLeadHandoffReady_(chat), false);
  assert.equal(ctx.brLeadSheetTick_(), 0);
  assert.equal(requests.length, 1);
  clock += 5 * 60_000;
  assert.equal(ctx.brLeadSheetTick_(), 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].status, 200);
  assert.equal(requests[0].payload, requests[1].payload);
  assert.deepEqual(JSON.parse(requests[0].body), JSON.parse(requests[1].body));
  assert.equal(ctx.brLeadHandoffReady_(chat), true);
  assert.equal(ctx.brLeadSheetTick_(), 0);
  assert.equal(requests.length, 2);
  console.log(JSON.stringify({ receipt: JSON.parse(requests[1].body), posts: 2, hubRows: 1, realTelegramCalls: 0 }));
}

if (process.argv[2] === '--loopback-http') await loopback();
else run();
