import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadBot } from './gas-local.mjs';

test('private ticket command uses only the configured pilot with the authenticated tickets destination', () => {
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = {};
  ctx.TG_OUTBOX = [];
  const settings = {
    BRIDGE_TICKETS_MINI_APP_QA: '1',
    BRIDGE_TICKETS_MINI_APP_QA_CHATS: ['901'],
    BRIDGE_PILOT_ORIGIN: 'https://bridge.example.test',
  };
  const original = ctx.cfg_;
  ctx.cfg_ = (key, fallback) => settings[key] ?? original(key, fallback);
  const message = {
    message_id: 1,
    chat: { id: 901, type: 'private' },
    from: { id: 901, first_name: 'QA' },
    text: '/tickets',
  };
  ctx.tgHandle({ update_id: 1, message });
  const button = ctx.TG_OUTBOX.find(row =>
    row.markup?.inline_keyboard?.[0]?.[0]?.web_app)?.markup.inline_keyboard[0][0];
  assert.ok(button);
  assert.equal(button.web_app.url,
    'https://bridge.example.test/auth/telegram/mini-app?returnTo=%2Ftickets');
  assert.equal(ctx.tgTicketWebAppEntry_(901, { ...message, from: { id: 902 } }, '/tickets'), false);
  assert.equal(ctx.tgTicketWebAppEntry_(901, { ...message, chat: { id: 901, type: 'group' } }, '/tickets'), false);
  for (const origin of ['', 'https://bridge.tajrobeh.life', 'https://bridge.example.test/path']) {
    settings.BRIDGE_PILOT_ORIGIN = origin;
    assert.equal(ctx.tgTicketWebAppEntry_(901, message, '/tickets'), false);
  }
  settings.BRIDGE_PILOT_ORIGIN = 'https://bridge.example.test';
  settings.BRIDGE_TICKETS_MINI_APP_QA = '0';
  assert.equal(ctx.tgTicketWebAppEntry_(901, message, '/tickets'), false);
  assert.equal(ctx.TG_OUTBOX.filter(row =>
    row.markup?.inline_keyboard?.[0]?.[0]?.web_app).length, 1);
});
