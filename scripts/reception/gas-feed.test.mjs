import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadBot } from '../../.github/scripts/gas-local.mjs';

const botDir = fileURLToPath(new URL('../../bot/', import.meta.url));
const testOrigin = 'https://reception.example.test';
const secret = randomBytes(32).toString('hex');
const leadCode = 'L-991004';
const leadId = 'c0d0e0f0-0111-4222-8333-044455556666';
const leadReceipt = { sourceLeadCode: leadCode, leadId };
const verifiedPath = '/api/v2/reception/bot/verified-telegram-leads';
const eventPath = '/api/v2/reception/bot/lead-events';
const response = (code, body) => ({
  getResponseCode: () => code,
  getContentText: () => JSON.stringify(body),
});

function fixture({ code = leadCode, chatId = 989811, rawOrigin = testOrigin, key = secret, appClock = () => Date.now() } = {}) {
  const { ctx, run, loadErrors, book } = loadBot(botDir);
  assert.deepEqual(loadErrors, []);
  const hub = book('fixture-hub');
  const lead = hub.insertSheet(run('TG_LEADS'));
  const events = hub.insertSheet(run('TG_LEAD_EV_TAB'));
  const codeHeader = run('TG_LEAD_CODE_HEAD');
  const deliveryHeader = run('BR_LEAD_DELIVERY_HEAD');
  const verifiedHeader = run('BR_VERIFIED_LEAD_HEAD');
  const receiptHeader = run('BR_VERIFIED_LEAD_RECEIPT_HEAD');
  const legacyHeaders = Array(13).fill('');
  const headers = [...legacyHeaders, codeHeader, deliveryHeader, verifiedHeader, 'نتیجه', 'آخرین تماس', 'مسئول', 'وضعیت'];
  lead.appendRow(headers);
  lead.appendRow([...legacyHeaders, code, 'منتظر بریج|1|0',
    JSON.stringify({ telegramChatId: chatId, fullName: 'Synthetic fixture', origin: 'Bot', message: 'Fixture only' }),
    '', '', 'Fixture desk', '']);
  events.appendRow(run('TG_LEAD_EV_HEAD'));
  const range = Object.getPrototypeOf(lead.getRange(1, 1));
  range.createTextFinder = function (value) {
    const thisFinder = {
      matchEntireCell: () => thisFinder,
      matchCase: () => thisFinder,
      findAll: () => this.getValues().flatMap(([cell], index) =>
        cell === value ? [this.sh.getRange(this.getRow() + index, this.getColumn())] : []),
    };
    return thisFinder;
  };
  // Exercise ordinary handlers against a sheet fixture with outbound Telegram disabled.
  let offset = 0;
  let origin = rawOrigin;
  let enabled = false;
  ctx.tgSS_ = () => hub;
  ctx.tgTestLeak_ = () => false;
  ctx.tgWhoDesk_ = () => ({ name: 'Fixture desk' });
  ctx.tgLeadByCode_ = (candidate) => candidate === code ? 2 : 0;
  ctx.tgLeadRead_ = () => ({ owner: 'Fixture desk', status: '', noans: 0 });
  ctx.tgSend_ = () => {};
  ctx.tgLeadCardEdit_ = () => {};
  ctx.lcOnContact_ = () => {};
  ctx.v168NextFix_ = undefined;
  const cfg = ctx.cfg_;
  ctx.cfg_ = (name, fallback) => name === 'BRIDGE_RECEPTION_EVENT_FEED'
    ? (enabled ? 'بله' : fallback) : cfg(name, fallback);
  ctx.lgNow_ = () => appClock() + offset;
  ctx.brScopedUrl_ = (url) => origin + new URL(url).pathname;
  ctx.brHandoffSecret_ = () => key;
  ctx.brLeadReceiptEnabled_ = () => true;
  ctx.brVerifiedLeadEnabled_ = () => true;
  ctx.brLeadUrl_ = () => origin + verifiedPath;
  ctx.UrlFetchApp.fetch = () => assert.fail('Unexpected outbound call');
  run('TG_DRY = false');

  return { ctx, run, lead,
    enable: () => { enabled = true; },
    moveOrigin: () => { origin = 'https://other.example.test'; },
    moveTime: () => { offset += 360001; },
    contact: (status) => ctx.tgOnLead_({ message: { chat: { id: 880041 } }, from: {} }, 'co:' + code + ':' + status),
    receiptCell: () => lead.getRange(2, ctx.tgLeadCol_(receiptHeader)),
    eventRows: () => Array.from(events.getRange(2, 11, Math.max(events.getLastRow() - 1, 1), 3).getValues())
      .filter(([record]) => record),
  };
}

test('ordinary affirmative contact waits for a verified lead receipt and replays unchanged bytes after a lost response', () => {
  const f = fixture();
  f.contact('ok');
  assert.equal(f.eventRows().length, 0);
  f.enable();
  f.contact('na');
  assert.equal(f.eventRows().length, 0);
  f.contact('ok');
  f.contact('ok');
  f.contact('lt');
  f.contact('ok');
  assert.equal(f.eventRows().length, 1);
  assert.equal(f.ctx.brReceptionTick_(), 0);

  const observed = [];
  function send(url, options) {
    assert.equal(options.followRedirects, false);
    if (url === testOrigin + verifiedPath) return response(200, leadReceipt);
    assert.equal(url, testOrigin + eventPath);
    const timestamp = options.headers['Tajrobeh-Timestamp'];
    const signature = createHmac('sha256', secret)
      .update('reception-bot-lead-event.v1:' + timestamp + ':' + options.payload).digest('hex');
    assert.equal(options.headers['Tajrobeh-Signature'], 'v1=' + signature);
    observed.push({ timestamp, wire: options.payload });
    if (observed.length === 1) throw new Error('Socket closed after ingest');
    return response(200, { ...leadReceipt, sourceId: JSON.parse(options.payload).sourceId });
  }
  f.ctx.UrlFetchApp.fetch = (url, options) => {
    const lock = f.ctx.tgLock_();
    assert.equal(lock.tryLock(1000), true);
    lock.releaseLock();
    return send(url, options);
  };

  assert.equal(f.ctx.brLeadSheetTick_(), 1);
  assert.deepEqual(JSON.parse(f.receiptCell().getValue()), { ...leadReceipt, origin: testOrigin });
  assert.equal(f.ctx.brReceptionTick_(), 0);
  assert.equal(f.ctx.brReceptionTick_(), 0);
  f.moveTime();
  assert.equal(f.ctx.brReceptionTick_(), 1);
  assert.equal(f.ctx.brReceptionTick_(), 0);
  assert.equal(observed.length, 2);
  assert.equal(observed[0].wire, observed[1].wire);
  assert.notEqual(observed[0].timestamp, observed[1].timestamp);
  const event = JSON.parse(observed[0].wire);
  const [stored, state, sent] = f.eventRows()[0];
  const durable = JSON.parse(stored);
  assert.deepEqual(event, { sourceId: durable.sourceId, ...leadReceipt, kind: 'first_contact', occurredAt: durable.occurredAt });
  assert.equal(sent, observed[0].wire);
  assert.equal(JSON.parse(state).final, 'sent');
});

test('duplicate sheet code, conflicting verified receipt and changed endpoint never create an event send', () => {
  const f = fixture();
  f.enable();
  f.contact('ok');
  const previous = { ...leadReceipt, leadId: 'aa11bb22-cc33-4dd4-8ee5-ff6677889900', origin: testOrigin };
  f.receiptCell().setValue(JSON.stringify(previous));
  f.ctx.UrlFetchApp.fetch = (url) => {
    assert.equal(url, testOrigin + verifiedPath);
    return response(200, leadReceipt);
  };
  assert.equal(f.ctx.brLeadSheetTick_(), 0);
  assert.deepEqual(JSON.parse(f.receiptCell().getValue()), previous);
  assert.match(f.lead.getRange(2, f.ctx.tgLeadCol_(f.run('BR_LEAD_DELIVERY_HEAD'))).getValue(), /تعارض/);
  f.receiptCell().setValue(JSON.stringify({ ...leadReceipt, origin: testOrigin }));
  f.lead.getRange(3, f.ctx.tgLeadCodeCol_()).setValue(leadCode);
  let sent = 0;
  f.ctx.UrlFetchApp.fetch = () => { sent++; return response(500, {}); };
  assert.equal(f.ctx.brReceptionTick_(), 0);
  f.lead.getRange(3, f.ctx.tgLeadCodeCol_()).clearContent();
  f.moveOrigin();
  assert.equal(f.ctx.brReceptionTick_(), 0);
  assert.equal(sent, 0);
});

test('loopback GAS to Bridge, lost success and independent readback', { skip: !process.env.B07_QA_ORIGIN }, async () => {
  const origin = new URL(process.env.B07_QA_ORIGIN);
  assert.match(origin.origin, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  assert.equal(origin.href, origin.origin + '/');
  const code = process.env.B07_QA_LEAD_CODE;
  const chatId = Number(process.env.B07_QA_CHAT_ID);
  const signingKey = process.env.B07_QA_SIGNING_KEY;
  const teamToken = process.env.B07_QA_TEAM_TOKEN;
  assert.match(code, /^L-\d{1,16}$/);
  assert.ok(Number.isSafeInteger(chatId) && chatId > 0 && signingKey && teamToken);
  assert.doesNotMatch(teamToken, /[^A-Za-z0-9._~-]/);

  function localHttp(path, headers, body) {
    const contract = process.env.B07_QA_API_CONTRACT;
    if (contract) {
      assert.match(contract, /^\d+$/);
      headers['Api-Contract-Number'] = contract;
    }
    headers = { 'Test-Remote-Ip': '203.0.113.184', 'X-Requested-With': 'XMLHttpRequest', ...headers };
    const target = new URL(path, origin);
    assert.equal(target.origin, origin.origin);
    const options = ['--silent', '--show-error', '--max-time', '10', '--noproxy', '*',
      '--write-out', '\n%{http_code}', target.href];
    const config = Object.entries(headers).map(([name, value]) => `header = "${name}: ${value}"`).join('\n');
    const input = body === undefined ? config : config + '\ndata-binary = ' + JSON.stringify(body);
    const raw = execFileSync('curl', ['--config', '-', ...options], { input, encoding: 'utf8' });
    const split = raw.lastIndexOf('\n');
    return { status: Number(raw.slice(split + 1)), content: raw.slice(0, split) };
  }

  const f = fixture({ code, chatId, rawOrigin: origin.origin, key: signingKey });
  const statuses = [];
  const observed = [];
  f.ctx.UrlFetchApp.fetch = (url, options) => {
    const address = new URL(url);
    assert.equal(address.origin, origin.origin);
    const endpoint = address.pathname.replace(/^\/api\//, '/');
    assert.ok(['/v2/reception/bot/verified-telegram-leads', '/v2/reception/bot/lead-events'].includes(endpoint));
    const reply = localHttp(endpoint, { ...options.headers, 'Content-Type': 'application/json' }, options.payload);
    statuses.push(reply.status);
    if (endpoint.endsWith('/lead-events')) {
      observed.push(options.payload);
      if (observed.length === 1 && reply.status === 200) throw new Error('Simulated loss of accepted reply');
    }
    return { getResponseCode: () => reply.status, getContentText: () => reply.content };
  };

  f.enable();
  f.contact('na');
  assert.equal(f.eventRows().length, 0);
  f.contact('ok');
  assert.equal(f.ctx.brReceptionTick_(), 0);
  assert.equal(f.ctx.brLeadSheetTick_(), 1, JSON.stringify(statuses));
  assert.equal(f.ctx.brReceptionTick_(), 0, JSON.stringify(statuses));
  assert.deepEqual(statuses, [200, 200]);

  const eventRow = f.eventRows()[0];
  const events = f.ctx.tgLeadEvSheet_();
  const row = events.getRange(2, 11, events.getLastRow() - 1, 1).getValues().findIndex(([value]) => value === eventRow[0]) + 2;
  assert.ok(row >= 2);
  const retryCell = events.getRange(row, 12);
  assert.equal(retryCell.getValue(), eventRow[1]);
  // Skip the scheduler delay in this fixture while keeping real signature timestamps.
  retryCell.setValue(JSON.stringify({ ...JSON.parse(eventRow[1]), due: 0 }));
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(f.ctx.brReceptionTick_(), 1, JSON.stringify(statuses));
  assert.deepEqual(statuses, [200, 200, 200]);
  assert.equal(observed[0], observed[1]);

  const sent = JSON.parse(observed[0]);
  const check = localHttp('/v2/leads/' + sent.leadId + '/event-feed?limit=100', { Authorization: 'Bearer ' + teamToken });
  assert.equal(check.status, 200);
  const hits = JSON.parse(check.content).events.filter((row) => {
    if (row.kind !== 'first_contact') return false;
    const eventId = JSON.parse(row.eventId);
    return eventId[0] === row.source && eventId[1] === sent.sourceId;
  });
  assert.equal(hits.length, 1);
  assert.equal(Date.parse(hits[0].occurredAt), Date.parse(sent.occurredAt));
});
