import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { deflateSync } from 'node:zlib';
import { loadBot } from './gas-local.mjs';

const message = {
  message_id: 1,
  chat: { id: 901, type: 'private' },
  from: { id: 901, first_name: 'Synthetic account' },
  text: '/widgetqa',
};

function fixture() {
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = {};
  ctx.TG_OUTBOX = [];
  ctx.TG_CFG_ = { TG_FEAT_CARD: '1', TG_CARD_QA_CHATS: '["901"]' };
  return ctx;
}

test('the real private Telegram entry is disabled by default and requires the same allowlisted sender', () => {
  const ctx = fixture();
  for (const foreign of [
    { ...message, from: { id: 902 } },
    { ...message, from: { id: 901, is_bot: true } },
    { ...message, chat: { id: 901, type: 'group' } },
  ]) assert.equal(ctx.cardPilotEntry_(901, foreign, '/widgetqa'), false);
  ctx.TG_CFG_.TG_FEAT_CARD = '0';
  assert.equal(ctx.cardPilotEntry_(901, message, '/widgetqa'), false);
  ctx.TG_CFG_.TG_FEAT_CARD = '1';
  ctx.TG_CFG_.TG_CARD_QA_CHATS = 'not-json';
  assert.equal(ctx.cardPilotEntry_(901, message, '/widgetqa'), false);
  assert.equal(ctx.TG_OUTBOX.length, 0);
  ctx.TG_CFG_.TG_CARD_QA_CHATS = '["901"]';
  ctx.tgHandle({ update_id: 1, message });
  assert.equal(ctx.TG_OUTBOX.filter(row => row.method === 'sendWidget').length, 1);
});

test('wire limits, synthetic caption and fallback on a definitive rejection', () => {
  const ctx = fixture();
  ctx.TG_DRY = false;
  const sent = [];
  const fallback = [];
  let status = 200;
  ctx.tgApi_ = (method, body, singleAttempt) => {
    sent.push({ method, body, singleAttempt });
    return { getResponseCode: () => status };
  };
  ctx.tgSend_ = (...args) => fallback.push(args);
  assert.equal(ctx.cardPilotEntry_(901, message, '/widgetqa'), true);
  const [{ method, body, singleAttempt }] = sent;
  assert.equal(method, 'sendWidget');
  assert.equal(singleAttempt, true);
  assert.ok(Buffer.byteLength(body.html) <= 32768);
  assert.ok(deflateSync(body.html, { level: 9 }).length <= 4096);
  assert.ok(Buffer.byteLength(body.chat_data) <= 1024);
  assert.equal(body.allow_queries, false);
  assert.equal(body.is_shared, false);
  assert.equal(body.public_data, undefined);
  assert.equal(JSON.parse(body.chat_data).n, '');
  assert.match(body.caption, /کارت آزمایشی/);
  assert.doesNotMatch(body.caption, /Synthetic account/);
  assert.equal(fallback.length, 0);
  status = 400;
  ctx.cardPilotEntry_(901, message, '/widgetqa');
  assert.deepEqual(fallback[0], [901, body.caption, null, null, true]);
  status = 500;
  ctx.cardPilotEntry_(901, message, '/widgetqa');
  assert.equal(fallback.length, 1);
});

test('offline widget draws state, updates on cancellation and treats state as text', () => {
  const ctx = fixture();
  const nodes = Object.fromEntries(['k', 'n', 'w', 'x'].map(id => [id, { textContent: '' }]));
  let draw, ready = false;
  const widget = {
    chatData: JSON.stringify({ k: 'کارت آزمایشی', n: '<b>متن</b>', d: 'نمونه' }),
    onEvent(event, callback) { assert.equal(event, 'chatDataChanged'); draw = callback; },
    ready() { ready = true; },
  };
  runInNewContext(ctx.CARD_HTML.match(/<script>(.*)<\/script>/s)[1], {
    window: { TelegramWidget: widget },
    document: { getElementById: id => nodes[id] },
  });
  assert.equal(ready, true);
  assert.equal(nodes.n.textContent, '<b>متن</b>');
  assert.equal(nodes.w.textContent, 'نمونه');
  widget.chatData = '{"s":"x"}';
  draw();
  assert.equal(nodes.w.textContent, 'لغو شد');
  assert.equal(nodes.x.textContent, '');
});
