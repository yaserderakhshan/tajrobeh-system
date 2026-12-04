import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'

const root = fileURLToPath(new URL('../../bot', import.meta.url))

test('only the exact WordPress roster receipt advances freshness and promotes the signing key', () => {
  const { ctx } = loadBot(root)
  const props = new Map()
  const errors = [], events = []
  ctx.Logger = { log: value => events.push(JSON.parse(value)) }
  let posts = 0, promotions = 0, body = '', status = 200, networkError = false
  ctx.TG_DRY = false
  ctx.PropertiesService = { getScriptProperties: () => ({
    getProperty: key => props.get(key),
    setProperty: (key, value) => props.set(key, value),
    setProperties: values => Object.entries(values).forEach(([key, value]) => props.set(key, value)),
    deleteProperty: key => props.delete(key),
  }) }
  ctx.ssRotGet_ = key => key.endsWith('_NEXT') ? 'next' : 'prior'
  ctx.ssRotPromote_ = () => { promotions++ }
  ctx.tgApiThPub_ = () => ({ at: 1, list: [{ display: 'Synthetic' }] })
  ctx.tgHash_ = () => 'fixture-hash'
  ctx.tgErr_ = value => errors.push(value)
  ctx.UrlFetchApp = { fetch() {
    posts++
    if (networkError) throw new Error('synthetic transport detail')
    return { getResponseCode: () => status, getContentText: () => body }
  } }

  for (const invalid of ['<html>Example</html>', '{"ok":false,"n":1}', '{"ok":true,"n":2}']) {
    body = invalid
    assert.match(ctx.tgThPush_(), /رسید نامعتبر/)
    assert.equal(props.has('TH_PUSH_AT'), false)
    assert.equal(promotions, 0)
  }
  assert.equal(posts, 3)
  assert.ok(errors.every(error => !error.includes('Example')))
  body = '{"ok":false,"error":"cache_not_confirmed"}'
  status = 503
  assert.equal(ctx.tgThPush_(), '503')
  assert.equal(props.has('TH_PUSH_AT'), false)
  networkError = true
  assert.throws(() => ctx.tgThPush_(), /synthetic transport detail/)
  assert.equal(props.has('TH_PUSH_AT'), false)
  networkError = false
  body = '{"ok":true,"n":1}'
  status = 200
  assert.equal(ctx.tgThPush_(), '200')
  assert.equal(props.get('TH_PUSH_H'), 'fixture-hash')
  assert.ok(Number(props.get('TH_PUSH_AT')) > 0)
  assert.equal(promotions, 1)
  assert.equal(ctx.tgThPush_(), 'بی‌تغییر')
  assert.equal(posts, 6)
  assert.deepEqual(events, [
    ...Array.from({ length: 3 }, () => ({ component: 'therapist-roster-push', result: 'receipt-invalid', http: 200 })),
    { component: 'therapist-roster-push', result: 'http-rejected', http: 503 },
    { component: 'therapist-roster-push', result: 'request-failed' },
    { component: 'therapist-roster-push', result: 'receipt-verified', http: 200 },
  ])
})

test('a scheduler tick just before the roster deadline leaves the next tick available', () => {
  const { ctx } = loadBot(root)
  const start = Date.UTC(2026, 11, 3, 10)
  ctx.TG_DRY = true
  ctx.TG_MEM = {
    'bgp:BG_CP_ACTIVE': '0',
    'v16810:BG_TH_AT': String(start),
    'v16810:TH_PUSH_AT': String(start + 350),
  }
  ctx.bgOk_ = () => true
  function runsRosterAfter(elapsed) {
    ctx.TG_MEM['v16810:now'] = String(start + elapsed)
    ctx.TG_MEM['v16810:calls'] = []
    ctx.tgTick5({})
    return ctx.TG_MEM['v16810:calls'].includes('tgThPush_')
  }

  assert.equal(runsRosterAfter(59.75 * 60000), false)
  assert.equal(runsRosterAfter(60 * 60000), false)
  assert.equal(runsRosterAfter(64.75 * 60000), true)
  assert.equal(runsRosterAfter(69.75 * 60000), false)
})
