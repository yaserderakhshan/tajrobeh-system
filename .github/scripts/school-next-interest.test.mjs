import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadBot } from './gas-local.mjs';

const origin = 'https://bridge.example.test';
const secret = 'synthetic-only-school-interest';
const availabilityPath = '/api/v2/public/school/course-funnels/lacan-qa/availability';
const interestPath = '/api/v2/school/bot/course-funnel-next-interest';
const state = {
  slug: 'lacan-qa', campaignId: '00000000-0000-7000-8000-000000000001',
  canRegister: false, nextInterestId: '00000000-0000-7000-8000-000000000002',
};
const action = '00000000-0000-7000-8000-000000000003';
const receipt = {
  interestId: '00000000-0000-7000-8000-000000000004',
  nextInterestId: state.nextInterestId, closedCampaignId: state.campaignId,
  actionId: action, channel: 'Telegram', capturedAtUtc: '2026-12-03T10:00:00Z',
};

function setup() {
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)));
  assert.deepEqual(loadErrors, []);
  ctx.TG_DRY = true;
  ctx.TG_MEM = { 'pnlp:TG_BRIDGE_HANDOFF_SECRET': secret };
  ctx.TG_CFG_ = { BRIDGE_PILOT_ORIGIN: origin };
  const writes = [];
  let available = state;
  let result = receipt;
  ctx.UrlFetchApp.fetch = (url, opts) => {
    assert.equal(opts.followRedirects, false);
    if (url === origin + availabilityPath) {
      assert.equal(opts.method, 'get');
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(available) };
    }
    assert.equal(url, origin + interestPath);
    assert.equal(opts.method, 'post');
    const ts = opts.headers['Tajrobeh-Timestamp'];
    assert.equal(opts.headers['Tajrobeh-Signature'], 'v1=' + createHmac('sha256', secret)
      .update('school-bot-course-funnel-next-interest.v1:' + ts + ':' + opts.payload).digest('hex'));
    writes.push(JSON.parse(opts.payload));
    if (result === null) throw new Error('injected timeout');
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(result) };
  };
  return { ctx, writes, setAvailability: value => { available = value; }, setReceipt: value => { result = value; } };
}

test('an uncertain action can be retried explicitly with stable intent and a new signed request ID', () => {
  const { ctx, writes, setReceipt } = setup();
  const expected = ctx.brSchoolInterestAvailability_('lacan-qa');
  setReceipt(null);
  assert.equal(ctx.brSchoolInterestRecord_(901, expected, action).state, 'unconfirmed');
  assert.equal(writes.length, 1);
  setReceipt(receipt);
  assert.equal(ctx.brSchoolInterestRecord_(901, expected, action).receipt.interestId, receipt.interestId);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].actionId, writes[1].actionId);
  assert.notEqual(writes[0].requestId, writes[1].requestId);
  assert.equal(writes[1].chatId, '901');
  assert.equal(writes[1].nextInterestId, state.nextInterestId);
  assert.deepEqual(Object.keys(writes[1]).sort(), ['actionId','chatId','nextInterestId','requestId','slug']);
});

test('open or remapped campaigns and production settings cannot submit', () => {
  const { ctx, writes, setAvailability } = setup();
  const expected = ctx.brSchoolInterestAvailability_('lacan-qa');
  for (const updated of [
    { ...state, canRegister: true },
    { ...state, nextInterestId: null },
    { ...state, campaignId: receipt.interestId },
    { ...state, nextInterestId: receipt.interestId },
  ]) {
    setAvailability(updated);
    assert.equal(ctx.brSchoolInterestRecord_(901, expected, action).state, 'unavailable');
  }
  ctx.TG_CFG_.BRIDGE_PILOT_ORIGIN = 'https://bridge.tajrobeh.life';
  assert.equal(ctx.brSchoolInterestAvailability_('lacan-qa'), null);
  assert.equal(ctx.brSchoolInterestRecord_(901, expected, action).state, 'unavailable');
  assert.equal(writes.length, 0);
});

test('an HTTP success with a receipt for another action, campaign or channel stays unconfirmed', () => {
  const { ctx, setReceipt } = setup();
  const expected = ctx.brSchoolInterestAvailability_('lacan-qa');
  for (const changed of [
    { actionId: receipt.interestId }, { closedCampaignId: receipt.interestId },
    { nextInterestId: receipt.interestId }, { channel: 'Website' }, { capturedAtUtc: 'invalid' },
  ]) {
    setReceipt({ ...receipt, ...changed });
    assert.equal(ctx.brSchoolInterestRecord_(901, expected, action).state, 'unconfirmed');
  }
});
