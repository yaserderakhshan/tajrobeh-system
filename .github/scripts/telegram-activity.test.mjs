import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { activityRuntime, update } from './gas-activity-fixture.mjs'
import { forward } from '../../edge/relay/src/core.js'

const botDir = fileURLToPath(new URL('../../bot/', import.meta.url))
const one = '700000000000001',
  two = '700000000000002',
  token = randomBytes(32).toString('hex')
const before = Date.parse('2026-12-03T20:29:59Z'),
  after = before + 2000

function fixture() {
  const env = activityRuntime(botDir, token, after)
  const { ctx, hub, sent } = env
  const wire = []
  let respond = () => ({ status: 503 })
  ctx.UrlFetchApp.fetch = (url, options) => {
    assert.equal(new URL(url).origin, 'https://qa.example.test')
    assert.equal(options.followRedirects, false)
    const purpose = new URL(url).pathname.split('/').pop()
    assert.equal(new URL(url).pathname, '/api/v2/telegram/bot/activity/' + purpose)
    const ts = options.headers['Tajrobeh-Timestamp']
    const secret = createHmac('sha256', token).update('tajrobeh-handoff-v1').digest('base64url')
    const sig = createHmac('sha256', secret)
      .update('telegram-activity-' + purpose + ':' + ts + ':' + options.payload)
      .digest('hex')
    assert.equal(options.headers['Tajrobeh-Signature'], 'v1=' + sig)
    wire.push({ purpose, body: options.payload, ts })
    const reply = respond(JSON.parse(options.payload), purpose)
    return { getResponseCode: () => reply.status, getContentText: () => JSON.stringify(reply.body) }
  }
  return {
    ...env,
    hub,
    sent,
    wire,
    use(fn) {
      respond = fn
    },
    sh() {
      return hub.getSheetByName(ctx.AUD_ACTIVITY_TAB)
    },
  }
}

const recorded = (body, statuses = []) => ({
  status: 200,
  body: {
    items: body.items.map((row, i) => ({ actionId: row.actionId, status: statuses[i] ?? 'Recorded' })),
  },
})

test('authenticated private messages and callbacks share an immutable account/day row across midnight and cache eviction', () => {
  const f = fixture()
  update(f, one, before)
  const cb = {
    update_id: 13,
    message: undefined,
    callback_query: { from: { id: one }, message: { date: 1, chat: { type: 'private', id: one } } },
  }
  update(f, one, after, cb)
  update(f, one, after, cb)
  const rows = f.sh().getDataRange().getValues()
  assert.equal(rows.length, 3)
  assert.deepEqual(
    rows.slice(1).map((r) => JSON.parse(r[3]).activityDayTehran),
    ['2026-12-03', '2026-12-04'],
  )
  for (const r of rows.slice(1)) f.cache.remove('activity:' + r[0])
  update(f, one, before)
  update(f, one, after, cb)
  update(f, two, after, {
    message: { date: after / 1000, chat: { id: two, type: 'group' }, from: { id: two } },
  })
  update(f, two, after, {
    message: { date: after / 1000, chat: { id: two, type: 'private' }, from: { id: one } },
  })
  update(f, two, after, {
    message: { date: after / 1000, chat: { id: two, type: 'private' }, from: { id: two, is_bot: true } },
  })
  const untrusted = {
    update_id: 19,
    message: { date: after / 1000, chat: { id: two, type: 'private' }, from: { id: two } },
  }
  f.ctx.logError_ = () => {}
  f.ctx.doPost({ parameter: { t: 'wrong' }, postData: { contents: JSON.stringify(untrusted) } })
  assert.equal(f.sh().getLastRow(), 3)
  assert.equal(f.wire.length, 0)
})

test('verified Mini App launch enters the same ledger and rejected launch cannot claim another actor', () => {
  const f = fixture()
  f.ctx.tgApiMe_ = (p) => ({ ok: Boolean(f.ctx.tgApiWho_(p)), roles: [] })
  f.ctx.tgApiCapList_ = () => []
  f.ctx.vkApiFlag_ = () => false
  const date = Math.floor(f.ctx.testNow / 1000)
  const user = JSON.stringify({ id: Number(one) })
  const signingKey = createHmac('sha256', 'WebAppData').update(token).digest()
  const hash = createHmac('sha256', signingKey)
    .update('auth_date=' + date + '\nuser=' + user)
    .digest('hex')
  const good = 'auth_date=' + date + '&user=' + encodeURIComponent(user) + '&hash=' + hash
  f.ctx.tgApiBoot_({ initData: good.replace(one, two) })
  assert.equal(f.sh(), null)
  f.ctx.tgApiBoot_({ initData: good })
  update(f, one, after)
  assert.equal(f.sh().getLastRow(), 2)
  assert.equal(f.wire.length, 0)
})

test('unknown outcome keeps exact batch bytes and fresh timestamp; new rows wait; unrelated receipts do not advance', () => {
  const f = fixture()
  update(f, one, before)
  f.use(() => {
    throw new Error('injected loss')
  })
  assert.throws(() => f.ctx.audFlush_(), /injected loss/)
  const original = f.wire[0].body
  update(f, two, after)
  f.ctx.testNow += 1000
  f.use((body) => ({
    status: 200,
    body: { items: [{ actionId: body.items[0].actionId + 'wrong', status: 'Recorded' }] },
  }))
  f.ctx.audFlush_()
  assert.deepEqual(f.sh().getRange(2, 3, 2, 1).getValues(), [['Pending'], ['Pending']])
  f.ctx.testNow += 1000
  f.use((body) => recorded(body))
  f.ctx.audFlush_()
  assert.equal(f.wire[1].body, original)
  assert.equal(f.wire[2].body, original)
  assert.notEqual(f.wire[0].ts, f.wire[2].ts)
  assert.deepEqual(f.sh().getRange(2, 3, 1, 2).getValues(), [['Recorded', '']])
  assert.equal(JSON.parse(f.sh().getRange(3, 4).getValue()).telegramUserId, two)
  f.use((body) => recorded(body, ['Unlinked']))
  f.ctx.audFlush_()
  assert.equal(f.sh().getRange(3, 3).getValue(), 'Unlinked')
  f.ctx.audFlush_()
  assert.equal(f.wire.length, 4)
})

test('a fresh GAS runtime recovers the first batch after loss without taking in a later row', () => {
  const first = fixture()
  update(first, one, before)
  first.use(() => {
    throw new Error('injected loss')
  })
  assert.throws(() => first.ctx.audFlush_(), /injected loss/)
  update(first, two, after)
  const next = fixture()
  next.ctx.tgSS_ = () => first.hub
  next.ctx.PropertiesService.getScriptProperties = () => first.props
  next.ctx.testNow += 1000
  next.use((body) => recorded(body))
  next.ctx.audFlush_()
  assert.equal(next.wire[0].body, first.wire[0].body)
  assert.notEqual(next.wire[0].ts, first.wire[0].ts)
  assert.deepEqual(first.sh().getRange(2, 3, 2, 1).getValues(), [['Recorded'], ['Pending']])
  next.ctx.audFlush_()
  assert.equal(JSON.parse(next.wire[1].body).items[0].telegramUserId, two)
  assert.deepEqual(first.sh().getRange(2, 3, 2, 1).getValues(), [['Recorded'], ['Recorded']])
})

test('muted webhooks and missed monitoring writes do not leak the activity or misstate receipt-mode acceptance', () => {
  const f = fixture()
  let handled = 0
  f.ctx.tgHandle = () => {
    handled++
  }
  f.ctx.brMuted_ = () => true
  update(f, one, before)
  assert.equal(f.sh(), null)
  assert.equal(handled, 0)
  const diagnostics = []
  f.ctx.tgErr_ = (...args) => diagnostics.push(args)
  f.ctx.audObserve_ = () => {
    throw new Error(one)
  }
  f.ctx.brMuted_ = () => false
  update(f, one, before)
  assert.equal(handled, 1)
  assert.deepEqual(diagnostics, [['audObserve_', 'activity-queue-unavailable']])
  const valid = { message: { date: before / 1000, chat: { id: one, type: 'private' }, from: { id: one } } }
  assert.throws(() => f.ctx.audWebhook_(valid, before, true), /^Error: activity-queue-unavailable$/)
})

test('a concurrent worker cannot claim; a lost worker is recoverable; only 25 per tick and no duplicate on completed window', () => {
  const f = fixture()
  for (let n = 0; n < 28; n++) f.ctx.audObserve_(String(Number(one) + n), after)
  const abandoned = f.ctx.audLocked_(f.ctx.audClaim_)
  assert.equal(abandoned.items.length, 25)
  f.ctx.audFlush_()
  assert.equal(f.wire.length, 0)
  f.ctx.testNow += 300001
  f.use((body) => recorded(body, ['Conflict']))
  f.ctx.audFlush_()
  assert.equal(JSON.parse(f.wire[0].body).items.length, 25)
  assert.equal(f.sh().getRange(2, 3).getValue(), 'Conflict')
  f.ctx.audLocked_(() => f.ctx.audFinish_(abandoned, recorded({ items: abandoned.items }).body))
  assert.equal(f.sh().getRange(2, 3).getValue(), 'Conflict')
  f.ctx.audFlush_()
  assert.equal(JSON.parse(f.wire[1].body).items.length, 3)
  assert.equal(f.triggers.length, 0)
})

test('watch menu uses only Bridge aggregate for the region and never substitutes local numbers for denied or malformed data', () => {
  const f = fixture()
  const asOfUtc = new Date(after).toISOString()
  const summary = {
    regionCode: 'qa',
    asOfUtc,
    dayTehran: '2026-12-04',
    coverage: 'partial',
    observedAccounts: 3,
    newToday: 1,
    activeToday: 2,
    activeWeek: 3,
    activeMonth: 3,
    sources: [
      { source: 'gas', firstObservedDay: '2026-12-03', lastObservedDay: '2026-12-04' },
      { source: 'bridge', firstObservedDay: null, lastObservedDay: null },
    ],
  }
  f.ctx.tgWatchMenu_ = () => ({})
  f.ctx.tgAudienceText_ = () => 'local-only'
  f.use((body, purpose) => {
    assert.equal(purpose, 'summary')
    assert.deepEqual(body, { schemaVersion: 1, telegramUserId: one })
    return { status: 200, body: summary }
  })
  f.ctx.tgWatchRoute_(one, {}, '👥 آمار تلگرام')
  assert.match(f.sent[0], /حساب‌های مشاهده‌شده «۳»/)
  assert.match(f.sent[0], /بریج — پوشش نامعلوم/)
  assert.ok(!f.sent[0].includes(one) && !f.sent[0].includes('local-only'))
  f.use(() => ({ status: 403 }))
  f.ctx.tgWatchRoute_(two, {}, '👥 آمار تلگرام')
  assert.match(f.sent[1], /در دسترس نیست/)
  f.use(() => ({ status: 200, body: { ...summary, observedAccounts: one } }))
  assert.match(f.ctx.audSummary_(one), /در دسترس نیست/)
  f.ctx.tgWatchRoute_(one, {}, 'آمار دفتر بات')
  assert.match(f.sent[2], /فقط دفتر بات.*\nlocal-only/)
  f.ctx.TG_CFG_.BRIDGE_TELEGRAM_ACTIVITY = ''
  f.ctx.tgWatchRoute_(one, {}, '👥 آمار تلگرام')
  update(f, one, after)
  assert.equal(f.sent[3], 'local-only')
  assert.equal(f.sh(), null)
})

test('a relay retry forwards the same trusted arrival time without touching the Telegram body', async () => {
  const calls = []
  const fetcher = async (url, options) => {
    calls.push({ url: new URL(url), body: options.body })
    return new Response('ok', { status: 200 })
  }
  const item = { k: 'tg:12', recv: before, body: '{"update_id":12}', tries: 0 }
  await forward('https://qa.example.test/hook', 'fixture', item, fetcher)
  await forward('https://qa.example.test/hook', 'fixture', { ...item, tries: 1 }, fetcher)
  assert.deepEqual(
    calls.map((c) => c.url.searchParams.get('tj_received_at')),
    [String(before), String(before)],
  )
  assert.deepEqual(
    calls.map((c) => c.body),
    [item.body, item.body],
  )
})
