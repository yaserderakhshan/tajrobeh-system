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
const review = { state: { meetingId, revision: 3, canRespond: true }, reviewToken: 'fixture-review' };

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
