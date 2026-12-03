import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadBot } from './gas-local.mjs';

const origin = 'https://bridge.example.test';
const path = '/api/v2/reception/bot/intro-follow-up';
const meetingId = '00000000-0000-7000-8000-000000000001';
const actionId = '00000000-0000-7000-8000-000000000002';
const receipt = {
  meetingId, revision: 3, actionId, side: 'Client', choice: 'Continue', recordedAtUtc: '2026-12-03T11:00:00Z',
};
const review = { state: { meetingId, revision: 3, canRespond: true }, reviewToken: 'fixture' };

function fixture(serve) {
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = { 'pnlp:TG_BRIDGE_HANDOFF_SECRET': 'fixture' };
  ctx.TG_CFG_ = { BRIDGE_PILOT_ORIGIN: origin };
  const calls = [];
  ctx.UrlFetchApp.fetch = (url, opts) => {
    calls.push({ url, opts });
    const data = serve(opts.method, calls.length);
    return { getResponseCode: () => data.status ?? 200, getContentText: () => JSON.stringify(data.body) };
  };
  return { ctx, calls };
}

test('GET raw order and POST body are signed; an unconfirmed POST is recovered by exact action GET', () => {
  const { ctx, calls } = fixture((method, n) => {
    if (method === 'post') throw Error('synthetic response loss');
    return { body: n === 1 ? review : { ...review, state: { ...review.state, myResponse: receipt } } };
  });
  const first = ctx.brIntroFollowUpRead_('901', meetingId, 3);
  assert.equal(first.reviewToken, review.reviewToken);
  assert.equal(first.state.myResponse, null);
  assert.equal(ctx.brIntroFollowUpSubmit_('901', first, actionId, 'Continue').state, 'unconfirmed');
  assert.equal(ctx.brIntroFollowUpRead_('901', meetingId, 3, actionId, 'Continue').actionId, actionId);
  assert.deepEqual(calls.map(call => call.opts.method), ['get', 'post', 'get']);
  const requestIds = new Set();
  for (const { url, opts } of calls) {
    const target = new URL(url);
    assert.equal(target.origin, origin);
    assert.equal(target.pathname, path);
    assert.equal(opts.followRedirects, false);
    const raw = opts.method === 'get' ? target.search.slice(1) : opts.payload;
    const purpose = 'reception-bot-intro-follow-up.' + (opts.method === 'get' ? 'read' : 'write') + '.v1:';
    const signed = createHmac('sha256', 'fixture')
      .update(purpose + opts.headers['Tajrobeh-Timestamp'] + ':' + raw).digest('hex');
    assert.equal(opts.headers['Tajrobeh-Signature'], 'v1=' + signed);
    if (opts.method === 'get') {
      assert.deepEqual([...target.searchParams.keys()],
        ['meetingId', 'revision', 'chatId', 'requestId', ...(calls[2].url === url ? ['actionId'] : [])]);
      requestIds.add(target.searchParams.get('requestId'));
    } else {
      const body = JSON.parse(raw);
      assert.equal(body.expectedRevision, 3);
      assert.equal(body.reviewToken, review.reviewToken);
      assert.equal(body.actionId, actionId);
      assert.equal(body.choice, 'Continue');
      assert.equal(body.chatId, '901');
      requestIds.add(body.requestId);
    }
  }
  assert.equal(requestIds.size, 3);
});

test('wrong actor, origin, revision, receipt or cancelled review cannot confirm a choice', () => {
  const { ctx, calls } = fixture(method => ({ body: method === 'get' ? review : { ...receipt, revision: 4 } }));
  assert.equal(ctx.brIntroFollowUpRead_('901', meetingId, 2), null);
  const own = ctx.brIntroFollowUpRead_('901', meetingId, 3);
  assert.equal(ctx.brIntroFollowUpSubmit_('902', own, actionId, 'Continue').state, 'unavailable');
  assert.equal(ctx.brIntroFollowUpSubmit_('901', { ...own, state: { ...own.state, canRespond: false } },
    actionId, 'Continue').state, 'unavailable');
  assert.equal(ctx.brIntroFollowUpSubmit_('901', own, actionId, 'Continue').state, 'unconfirmed');
  ctx.TG_CFG_.BRIDGE_PILOT_ORIGIN = 'https://other.example.test';
  assert.equal(ctx.brIntroFollowUpSubmit_('901', own, actionId, 'Continue').state, 'unavailable');
  ctx.TG_CFG_.BRIDGE_PILOT_ORIGIN = 'https://bridge.tajrobeh.life';
  assert.equal(ctx.brIntroFollowUpRead_('901', meetingId, 3), null);
  assert.equal(calls.filter(call => call.opts.method === 'post').length, 1);
});

test('a different or explicitly rejected receipt does not prompt a second POST', () => {
  const { ctx, calls } = fixture((_method, n) =>
    n === 1 ? { status: 404 } : { body: { ...review, state: { ...review.state, myResponse: receipt } } });
  assert.equal(ctx.brIntroFollowUpRead_('901', meetingId, 3, actionId, 'Continue'), null);
  assert.equal(ctx.brIntroFollowUpRead_('901', meetingId, 3, actionId, 'Alternative'), null);
  assert.deepEqual(calls.map(call => call.opts.method), ['get', 'get']);
});

test('private QA chat binds the shown card and recovers a lost reply using GET, even without the preview cache', () => {
  let saved;
  const { ctx, calls } = fixture((method, n) => {
    if (method === 'post') {
      const body = JSON.parse(calls[n - 1].opts.payload);
      saved = { ...receipt, actionId: body.actionId, choice: body.choice };
      throw Error('synthetic response lost');
    }
    return { body: saved ? { ...review, state: { ...review.state, myResponse: saved } } : review };
  });
  const actor = { id: 901, first_name: 'Synthetic account' };
  const msg = { date: 1, message_id: 1, chat: { id: 901, type: 'private' }, from: actor, text: '/introqa' };
  ctx.TG_OUTBOX = [];
  ctx.tgHandle({ update_id: 1, message: msg });
  assert.equal(calls.length, 0);
  ctx.TG_CFG_.BRIDGE_INTRO_FOLLOW_UP_QA_TARGET = { meetingId, revision: 3 };
  ctx.TG_CFG_.BRIDGE_INTRO_FOLLOW_UP_QA_CHATS = ['901'];
  ctx.tgHandle({ update_id: 2, message: msg });
  assert.deepEqual(calls.map(call => call.opts.method), ['get']);
  const keyboard = ctx.TG_OUTBOX.find(row => row.markup?.inline_keyboard)?.markup.inline_keyboard;
  assert.ok(keyboard);
  const data = keyboard[0][0].callback_data;
  assert.ok(Buffer.byteLength(data) <= 64);
  const callback = { id: 'qa-choice', message: { ...msg }, from: actor, data };
  ctx.tgHandle({ update_id: 3, callback_query: { ...callback, from: { id: 902 } } });
  ctx.tgHandle({ update_id: 4, callback_query: { ...callback, message: { ...msg, date: 0 } } });
  ctx.TG_CFG_.BRIDGE_INTRO_FOLLOW_UP_QA_TARGET = { meetingId, revision: 4 };
  ctx.tgHandle({ update_id: 5, callback_query: { ...callback } });
  assert.deepEqual(calls.map(call => call.opts.method), ['get']);
  ctx.TG_CFG_.BRIDGE_INTRO_FOLLOW_UP_QA_TARGET = { meetingId, revision: 3 };
  const cached = JSON.parse(ctx.tgGetVal_('iq:', '901'));
  ctx.tgSetVal_('iq:', '901', JSON.stringify({ ...cached, review: { ...cached.review, reviewedAt: 0 } }));
  ctx.tgHandle({ update_id: 8, callback_query: { ...callback } });
  assert.deepEqual(calls.map(call => call.opts.method), ['get']);
  ctx.tgSetVal_('iq:', '901', JSON.stringify(cached));
  ctx.tgHandle({ update_id: 6, callback_query: { ...callback } });
  assert.deepEqual(calls.map(call => call.opts.method), ['get', 'post']);
  assert.ok(ctx.TG_OUTBOX.some(row => /هنوز تأیید نشده/.test(row.text)));
  ctx.tgDel_('iq:', '901');
  ctx.tgHandle({ update_id: 7, callback_query: { ...callback, data: keyboard[1][0].callback_data } });
  assert.deepEqual(calls.map(call => call.opts.method), ['get', 'post', 'get']);
  assert.equal(new URL(calls[2].url).searchParams.get('actionId'), saved.actionId);
  assert.ok(ctx.TG_OUTBOX.some(row => /ثبت شد.*مایلم ادامه بدهم/.test(row.text)));
});


test('a notice deep link only opens the reviewed occurrence and never submits a decision', () => {
  const { ctx, calls } = fixture(() => ({ body: review }));
  ctx.TG_OUTBOX = [];
  ctx.TG_CFG_.BRIDGE_INTRO_FOLLOW_UP_QA_TARGET = { meetingId, revision: 3 };
  ctx.TG_CFG_.BRIDGE_INTRO_FOLLOW_UP_QA_CHATS = ['901'];
  const msg = { date: 1, message_id: 1, chat: { id: 901, type: 'private' },
    from: { id: 901, first_name: 'Synthetic account' } };
  const id = meetingId.replaceAll('-', '');
  ctx.tgHandle({ update_id: 1, message: { ...msg, text: '/start if_' + id + '_2' } });
  ctx.tgHandle({ update_id: 2, message: { ...msg, text: '/start if_' + actionId.replaceAll('-', '') + '_3' } });
  assert.equal(calls.length, 0);
  ctx.tgHandle({ update_id: 3, message: { ...msg, text: '/start if_' + id + '_3' } });
  assert.deepEqual(calls.map(call => call.opts.method), ['get']);
  assert.ok(ctx.TG_OUTBOX.some(row => row.markup?.inline_keyboard?.[0]?.[0]?.callback_data.startsWith('iq:')));
});
