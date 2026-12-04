import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadBot } from '../../.github/scripts/gas-local.mjs';

const botDir = fileURLToPath(new URL('../../bot/', import.meta.url));

function fixture() {
  const { ctx, run, loadErrors } = loadBot(botDir);
  assert.deepEqual(loadErrors, []);
  ctx.brHandoffSecret_ = () => 'synthetic-only';
  ctx.tgPrOk_ = () => true;
  run(`
    TG_DRY = true;
    TG_OUTBOX = [];
    TG_CFG_ = { BRIDGE_PUBLIC_PROFILE_PREVIEW: '1' };
    TG_MEM = {
      pqrows: {
        sample: { id: 'sample', roles: 'T', chat: '818', page: 'https://tajrobeh.life/team/sample/',
          city: 'Draft City', degree: 'Degree', license: 'private sample', pub_snap: '{"raw":{"city":"Not actual site"}}' }
      }
    };
  `);
  const providerUserId = 'c0d0e0f0-0111-4222-8333-044455556666';
  ctx.bridgePreview = { providerUserId, pageId: 42, regionCode: 'IR', revision: 'a'.repeat(64),
    fields: { userId: providerUserId, city: 'Confirmed City', education: 'Degree', country: 'IR', bio: 'Staff reference' } };
  ctx.sitePreview = { providerUserId, pageId: 42, path: '/team/sample/', revision: 'b'.repeat(64),
    values: { city: 'Published City', degree: 'Degree', method: 'Local method description' },
    cardPages: [{ pageId: 51, state: 'matched', revision: 'c'.repeat(64),
      cards: [{ kind: 'thc', values: { city: 'Earlier city' } }] }] };
  run(`TG_MEM['prq:getresp'] = { code: 200, text: JSON.stringify(bridgePreview) };
       TG_MEM.dirres = { confirmed_profile_preview: sitePreview };`);
  return { ctx, run, read: () => run("prqPublicProfilePreview_(tgPrAll_()[0])") };
}

test('preview reads actual hub rows and exact site mapping with a private-free publication proposal', () => {
  const { run, read } = fixture();
  const report = read();
  assert.equal(report.state, 'preview');
  assert.equal(report.pageId, 42);
  assert.equal(report.region, 'IR');
  assert.equal(report.cardCoverage, 'linked_only');
  assert.equal(report.fields.length, 9);
  const city = report.fields.find((field) => field.key === 'city');
  assert.deepEqual([city.candidate, city.approved, city.page, city.state],
    ['Draft City', 'Confirmed City', 'Published City', 'source_conflict']);
  assert.equal(city.cards[0].state, 'different');
  assert.equal(report.fields.find((field) => field.key === 'bio').state, 'different');
  const wire = JSON.parse(run(`JSON.stringify(TG_OUTBOX)`));
  assert.deepEqual(wire.map(({ op }) => op), ['confirmed_profile_preview']);
  assert.deepEqual(Object.keys(wire[0].data).sort(), ['nonce', 'op', 'pageId', 'providerUserId']);
  assert.doesNotMatch(JSON.stringify(report), /private sample|Not actual site|Local method description/);
  const request = JSON.parse(run(`JSON.stringify(TG_MEM['prq:reqs'][0])`));
  assert.equal(request.m, 'get');
  assert.equal(request.h['Tajrobeh-Chat-Id'], '818');
  assert.ok(!request.url.includes('818'));
});

test('wrong site, ambiguous hub identity and opt-out block the preview', () => {
  const { run, read } = fixture();
  run("sitePreview.path = '/team/other/'");
  assert.equal(read().state, 'page_conflict');
  run("TG_MEM.pqrows.duplicate = {id:'duplicate', roles:'T',chat:'818, 819'}");
  assert.equal(read().state, 'identity_conflict');
  run("delete TG_MEM.pqrows.duplicate; TG_MEM.pqrows.sample.consent = 'فقط برای تیم'; TG_OUTBOX = []");
  assert.equal(read().state, 'not_public');
  assert.equal(run('TG_OUTBOX.length'), 0);
});

test('the existing staff card action only previews, and a card remap changes the baseline', () => {
  const { run, read } = fixture();
  const first = read();
  run("sitePreview.cardPages[0].revision = 'd'.repeat(64)");
  assert.notEqual(first.baseline.cards[0][1], read().baseline.cards[0][1]);
  run(`TG_OUTBOX = []; tgPrCb_({message:{chat:{id:889},message_id:4}}, 'ppv:3:' + tgPrH_('sample'));`);
  const operations = JSON.parse(run('JSON.stringify(TG_OUTBOX)'));
  assert.ok(operations.some((item) => item.op === 'confirmed_profile_preview'));
  assert.ok(operations.every((item) => item.op !== 'publish' && item.op !== 'person'));
  assert.equal(run("TG_MEM.pqrows.sample.city"), 'Draft City');
});

test('staff confirmation carries only seven Bridge-approved fields; lost success recovers by receipt without sending twice', () => {
  const { ctx, run } = fixture();
  const verified = { displayName: 'Published Name', approach: 'CBT', topics: 'Stress', languages: 'fa', country: 'IR',
    sessionModes: 'online', bio: 'Public introduction' };
  const expected = { displayName: 'display', approach: 'sp', topics: 'focus', languages: 'langs', country: 'country',
    sessionModes: 'mode', bio: 'bio' };
  Object.assign(ctx.bridgePreview.fields, verified, { education: 'Provider degree', city: 'Provider city' });
  run(`TG_CFG_.BRIDGE_PUBLIC_PROFILE_PUBLISH = '1';
       TG_MEM['prq:getresp'].text = JSON.stringify(bridgePreview);
       TG_MEM.pqrows.sample.site_name = 'Unreviewed Hub title';`);
  run(`tgPrCb_({message:{chat:{id:889},message_id:4}}, 'ppv:3:' + tgPrH_('sample'));`);
  const pending = JSON.parse(run(`prqProps_().getProperty(prqPublicTransferKey_(889))`));
  assert.deepEqual(pending.values, verified);
  assert.notEqual(pending.values.displayName, 'Unreviewed Hub title');

  let receipt;
  let accepted = false;
  let readbackAvailable = false;
  let sent = 0;
  let reads = 0;
  ctx.tgDir_ = (op, data) => {
    if (op === 'confirmed_profile_preview') return ctx.sitePreview;
    if (op === 'confirmed_profile_receipt') {
      reads++;
      return readbackAvailable ? receipt : {};
    }
    assert.equal(op, 'confirmed_profile_publish');
    sent++;
    assert.equal(data.operationId, pending.operationId);
    assert.deepEqual(JSON.parse(JSON.stringify(data.values)), verified);
    receipt = { providerUserId: pending.providerUserId, pageId: pending.pageId, operationId: pending.operationId,
      sourceRevision: pending.sourceRevision, previousRevision: pending.expectedRevision, state: 'applied',
      fieldKeys: Object.values(expected), cardPages: [51] };
    accepted = true;
    throw new Error('Socket closed after accepted commit');
  };
  assert.match(ctx.prqPublicTransferCommit_(889, pending.operationId), /روشن نیست/);
  assert.equal(accepted, true);
  assert.equal(sent, 1);
  assert.equal(reads, 1);

  readbackAvailable = true;
  ctx.sitePreview.revision = 'd'.repeat(64);
  for (const [field, key] of Object.entries(expected)) ctx.sitePreview.values[key] = verified[field];
  Object.assign(ctx.sitePreview.cardPages[0].cards[0].values, { name: verified.displayName, sp: verified.approach });
  assert.match(ctx.prqPublicTransferCommit_(889, pending.operationId), /انتقال تأیید شد/);
  assert.equal(sent, 1);
  assert.match(ctx.prqPublicTransferCommit_(990, pending.operationId), /تغییر کرده‌اند/);
});

test('a replaced Bridge snapshot or a conflicting card prevents sending any publish operation', () => {
  const { ctx, run } = fixture();
  run(`TG_CFG_.BRIDGE_PUBLIC_PROFILE_PUBLISH = '1';
       tgPrCb_({message:{chat:{id:889},message_id:4}}, 'ppv:3:' + tgPrH_('sample'));`);
  const pending = JSON.parse(run(`prqProps_().getProperty(prqPublicTransferKey_(889))`));
  run("bridgePreview.revision = 'f'.repeat(64); TG_MEM['prq:getresp'].text = JSON.stringify(bridgePreview)");
  assert.match(ctx.prqPublicTransferCommit_(889, pending.operationId), /تغییر کرده‌اند/);
  run(`sitePreview.cardPages[0].state = 'conflict';
       TG_OUTBOX = [];
       tgPrCb_({message:{chat:{id:889},message_id:4}}, 'ppv:3:' + tgPrH_('sample'));`);
  const operations = JSON.parse(run('JSON.stringify(TG_OUTBOX)'));
  assert.ok(operations.every((item) => item.op !== 'confirmed_profile_publish'));
  assert.doesNotMatch(JSON.stringify(operations), /تأیید و انتقال فیلدهای عمومی/);
});

test('a Bridge pilot cannot publish into the public WordPress directory', () => {
  const { ctx, run } = fixture();
  run(`TG_CFG_.BRIDGE_PUBLIC_PROFILE_PUBLISH = '1';
       TG_CFG_.BRIDGE_PILOT_ORIGIN = 'https://pilot.example.invalid';`);
  assert.equal(ctx.prqPublicTransferEnabled_(), false);
});
