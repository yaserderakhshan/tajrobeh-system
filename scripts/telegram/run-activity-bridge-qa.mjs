import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { activityRuntime, update } from '../../.github/scripts/gas-activity-fixture.mjs'

const self = fileURLToPath(import.meta.url)
const botDir = fileURLToPath(new URL('../../bot/', import.meta.url))
function loopback(value) {
  const url = new URL(value)
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error('B24 accepts an explicit, synthetic IPv4 loopback server only')
  return url
}

if (process.argv[2] === '--http') {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  const url = loopback(input.url)
  assert.match(url.pathname, /^\/v2\/telegram\/bot\/activity\/(batch|summary)$/)
  const response = await fetch(url, {
    method: 'POST',
    headers: input.headers,
    body: input.body,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  console.log(JSON.stringify({ status: response.status, body: await response.text() }))
} else {
  assert.equal(process.env.BRIDGE_QA_ENVIRONMENT, 'synthetic')
  const origin = loopback(process.env.BRIDGE_QA_URL)
  const chat = process.env.BRIDGE_QA_CHAT,
    observer = process.env.BRIDGE_QA_OBSERVER
  const token = process.env.BRIDGE_QA_BOT_TOKEN
  const eventTime = Number(process.env.BRIDGE_QA_EVENT_MS)
  assert.match(token, /^fixture-[0-9a-f]{48}$/)
  assert.match(chat, /^[1-9]\d+$/)
  assert.match(observer, /^[1-9]\d+$/)
  assert.ok(Number.isSafeInteger(eventTime))
  const f = activityRuntime(botDir, token, Date.now())
  const trace = [],
    bodies = [],
    signedHeaders = [],
    statuses = [],
    summaries = []
  f.ctx.UrlFetchApp.fetch = (virtualUrl, options) => {
    const route = new URL(virtualUrl)
    assert.equal(route.origin, 'https://qa.example.test')
    assert.match(route.pathname, /^\/api\/v2\/telegram\/bot\/activity\/(batch|summary)$/)
    const endpoint = new URL(route.pathname.slice(4), origin)
    const reply = JSON.parse(
      execFileSync(process.execPath, [self, '--http'], {
        input: JSON.stringify({
          url: endpoint.href,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...options.headers },
          body: options.payload,
        }),
        encoding: 'utf8',
        timeout: 30000,
      }),
    )
    const kind = route.pathname.endsWith('/batch') ? 'batch' : 'summary'
    trace.push({ kind, status: reply.status })
    assert.equal(reply.status, 200, kind + ' returned ' + reply.status)
    if (kind === 'batch') {
      bodies.push(options.payload)
      signedHeaders.push(options.headers['Tajrobeh-Signature'])
      statuses.push(JSON.parse(reply.body).items.map((r) => r.status))
      if (bodies.length === 1) throw new Error('injected loss after HTTP 200')
    } else summaries.push(JSON.parse(reply.body))
    return { getResponseCode: () => reply.status, getContentText: () => reply.body }
  }

  f.ctx.tgWatchMenu_ = () => ({})
  f.ctx.tgWatchRoute_(observer, {}, '👥 آمار تلگرام')
  assert.equal(summaries.length, 1)
  update(f, chat, eventTime)
  assert.equal(f.sh().getLastRow(), 2)
  assert.throws(() => f.ctx.audFlush_(), /injected loss/)
  assert.equal(f.sh().getRange(2, 3).getValue(), 'Pending')
  f.ctx.testNow += 1000
  f.ctx.audFlush_()
  assert.equal(f.sh().getRange(2, 3).getValue(), 'Recorded')
  assert.equal(f.sh().getRange(2, 4).getValue(), '')
  assert.equal(bodies[0], bodies[1])
  assert.notEqual(signedHeaders[0], signedHeaders[1])
  assert.deepEqual(statuses, [['Recorded'], ['Recorded']])
  update(f, chat, eventTime)
  f.ctx.audFlush_()
  f.ctx.tgWatchRoute_(observer, {}, '👥 آمار تلگرام')
  assert.equal(bodies.length, 2)
  assert.equal(summaries.length, 2)
  assert.equal(summaries[1].observedAccounts - summaries[0].observedAccounts, 1)
  assert.match(f.sent.at(-1), /حساب‌های مشاهده‌شده/)
  assert.ok(!f.sent.at(-1).includes(chat) && !f.sent.at(-1).includes(observer))
  assert.equal(f.fetches.length, 0)
  console.log(
    JSON.stringify({
      trace,
      observedAccountDelta: 1,
      ledgerRows: 1,
      matchingReplay: true,
      recordedCopies: 1,
      realTelegramCalls: 0,
    }),
  )
}
