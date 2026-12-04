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
  assert.equal(report.fields.find((field) => field.key === 'bio').state, 'unmapped');
  const wire = JSON.parse(run(`JSON.stringify(TG_OUTBOX)`));
  assert.deepEqual(wire.map(({ op }) => op), ['confirmed_profile_preview']);
  assert.deepEqual(Object.keys(wire[0].data).sort(), ['op', 'pageId', 'providerUserId']);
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
