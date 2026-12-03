import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadBot } from './gas-local.mjs';

test('Telegram acknowledges callbacks without usable chat context before reading chat state', () => {
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = {};
  ctx.TG_OUTBOX = [];
  let reads = 0;
  let dispatches = 0;
  ctx.tgSeen_ = () => { reads++; };
  ctx.tgCachePrime_ = () => {};
  ctx.tgUserTouch_ = () => {};
  ctx.tgOnCallback_ = () => { dispatches++; };
  const chat = { id: 901, type: 'private' };
  const from = { id: 901 };
  const messages = [undefined, { date: 0, chat }, { date: 1 }];
  for (const [index, message] of messages.entries()) {
    ctx.tgHandle({
      update_id: index + 1,
      callback_query: { id: 'fixture-' + index, inline_message_id: 'fixture', from, message },
    });
  }
  assert.equal(reads, 0);
  assert.equal(dispatches, 0);
  assert.equal(ctx.TG_OUTBOX.filter(row => row.method === 'answerCallbackQuery').length, 3);

  ctx.tgHandle({
    update_id: 4,
    callback_query: { id: 'ordinary', from, message: { date: 1, chat } },
  });
  assert.equal(reads, 1);
  assert.equal(dispatches, 1);
});
