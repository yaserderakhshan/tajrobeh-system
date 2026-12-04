// The Bridge harness supplies a synthetic lead, current Telegram link and loopback host.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadBot } from '../../.github/scripts/gas-local.mjs'

const pilot = 'https://bridge.example.test'
const api = '/api/v2/reception/bot/structured-intake/'
const endpoints = ['preview', 'record', 'receipt']

async function sendToLoopback() {
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  const { baseUrl, kind, options } = JSON.parse(input)
  const base = new URL(baseUrl)
  assert.equal(base.protocol, 'http:')
  assert.equal(base.hostname, '127.0.0.1')
  assert.ok(base.port && base.href === base.origin + '/')
  assert.ok(endpoints.includes(kind))
  const response = await fetch(base.origin + api.slice(4) + kind, {
    method: 'POST', headers: { ...options.headers, 'content-type': 'application/json' },
    body: options.payload, redirect: 'error', signal: AbortSignal.timeout(10_000),
  })
  const body = await response.text()
  assert.ok(body.length <= 8192)
  console.log(JSON.stringify({ status: response.status, body }))
}

function run() {
  const { BRIDGE_QA_URL: baseUrl, BRIDGE_QA_BOT_KEY: key, BRIDGE_QA_CHAT, BRIDGE_QA_SOURCE_LEAD,
    BRIDGE_QA_REQUEST, BRIDGE_QA_REVISION = '0' } = process.env
  const chat = Number(BRIDGE_QA_CHAT)
  const revision = Number(BRIDGE_QA_REVISION)
  assert.ok(baseUrl && key && Number.isSafeInteger(chat) && chat > 0)
  const bot = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)))
  assert.deepEqual(bot.loadErrors, [])
  const { ctx } = bot
  const target = { sourceLeadCode: BRIDGE_QA_SOURCE_LEAD, requestId: BRIDGE_QA_REQUEST }
  assert.ok(ctx.brStructuredIntakeValid_(chat, { ...target, actionId: BRIDGE_QA_REQUEST, expectedRevision: revision }))
  ctx.TG_DRY = true
  ctx.TG_MEM = {}
  ctx.brPilotOrigin_ = () => pilot
  ctx.cfg_ = () => String(chat)
  ctx.brHandoffSecret_ = () => key
  ctx.Utilities.newBlob = raw => ({ getBytes: () => Buffer.from(raw) })
  ctx.tgLock_ = () => ({ tryLock: () => true, releaseLock() {} })
  ctx.tgApiWho_ = () => ({ chat })
  ctx.brLeadHandoffState_ = () => ({ ...target })
  const properties = new Map()
  ctx.PropertiesService = { getScriptProperties: () => ({
    getProperty: prop => properties.get(prop), setProperty: (prop, value) => properties.set(prop, value),
  }) }
  const calls = []
  ctx.UrlFetchApp.fetch = (url, opts) => {
    const kind = url.slice((pilot + api).length)
    assert.equal(url, pilot + api + kind)
    assert.ok(endpoints.includes(kind))
    assert.equal(opts.followRedirects, false)
    const result = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--loopback'], {
      input: JSON.stringify({ baseUrl, kind, options: opts }), encoding: 'utf8', timeout: 12_000, maxBuffer: 16_384,
    }))
    calls.push({ kind, status: result.status })
    if (kind === 'record') throw Error('fixture: response discarded after Bridge commit')
    return { getResponseCode: () => result.status, getContentText: () => result.body }
  }

  const preview = ctx.brStructuredIntakeApi_({ revision, answers: { service: 'couple', attendance: 'one_first' } }, false)
  assert.equal(preview.ok, true, JSON.stringify(calls))
  assert.equal(preview.review.answers.attendance, 'one_first')
  const confirmation = { actionId: preview.review.actionId, confirmed: true }
  assert.equal(ctx.brStructuredIntakeApi_({ actionId: preview.review.actionId }, true).ok, false)
  const first = ctx.brStructuredIntakeApi_(confirmation, true)
  assert.equal(first.ok, true, JSON.stringify(calls))
  // Advance the clock before the same signed body is read again.
  const after = Date.now() + 1500
  bot.run('Date.now = () => ' + after)
  ctx.TG_MEM = {}
  const replay = ctx.brStructuredIntakeApi_(confirmation, true)
  assert.equal(replay.ok, true, JSON.stringify(calls))
  assert.equal(first.receipt.actionId, replay.receipt.actionId)
  assert.equal(first.receipt.revision, revision + 1)
  assert.deepEqual(calls, ['preview', 'record', 'receipt', 'receipt'].map(kind => ({ kind, status: 200 })))
  console.log(JSON.stringify({ receipt: first.receipt, calls, realTelegramCalls: 0 }))
}

if (process.argv[2] === '--loopback') await sendToLoopback()
else run()
