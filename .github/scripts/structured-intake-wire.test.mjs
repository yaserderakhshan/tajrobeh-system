import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'

const root = fileURLToPath(new URL('../../bot', import.meta.url))
const origin = 'https://bridge-qa.example.test'
const secret = 'qa'
const chat = 1234001 // pii:ok synthetic chat
const edit = {
  sourceLeadCode: 'QA-TELEGRAM-1',
  requestId: '11111111-1111-4111-8111-111111111111', // pii:ok synthetic UUID
  actionId: '22222222-2222-4222-8222-222222222222', // pii:ok synthetic UUID
  expectedRevision: 3,
  answers: { service: 'couple', attendance: 'one_first' },
}
const identity = { requestId: edit.requestId, actionId: edit.actionId }
const receipt = { ...identity, status: 'recorded', revision: 4 }

test('requires explicit same-chat confirmation and reads the exact action after a lost response', () => {
  const { ctx } = loadBot(root)
  const requests = []
  ctx.brPilotOrigin_ = () => origin
  ctx.brHandoffSecret_ = () => secret
  ctx.Utilities.newBlob = raw => ({ getBytes: () => Buffer.from(raw) })
  ctx.UrlFetchApp = { fetch(url, opts) {
    const kind = url.slice(url.lastIndexOf('/') + 1)
    assert.equal(url, origin + '/api/v2/reception/bot/structured-intake/' + kind)
    assert.equal(opts.followRedirects, false)
    const raw = opts.payload
    const signed = 'reception-bot-structured-intake.' + kind + '.v1:' + opts.headers['Tajrobeh-Timestamp'] + ':' + raw
    assert.equal(opts.headers['Tajrobeh-Signature'], 'v1=' + createHmac('sha256', secret).update(signed).digest('hex'))
    requests.push([kind, JSON.parse(raw)])
    if (kind === 'record') throw Error('synthetic lost response')
    const value = kind === 'preview' ? { ...identity, revision: 3, answers: edit.answers, reviewToken: 'qa' } : receipt
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(value) }
  } }

  const preview = ctx.brStructuredIntakePreview_(chat, edit)
  assert.ok(preview)
  assert.equal(ctx.brStructuredIntakeRecord_(chat, preview, false), null)
  assert.equal(ctx.brStructuredIntakeRecord_(chat + 1, preview, true), null)
  assert.equal(requests.length, 1)
  assert.equal(ctx.brStructuredIntakeRecord_(chat, preview, true), null)
  assert.deepEqual({ ...ctx.brStructuredIntakeReadReceipt_(chat, edit) }, receipt)
  assert.deepEqual(requests, [
    ['preview', { chatId: chat, edit }],
    ['record', { chatId: chat, edit, reviewToken: 'qa' }],
    ['receipt', { chatId: chat, sourceLeadCode: edit.sourceLeadCode, ...identity }],
  ])
  ctx.brPilotOrigin_ = () => null
  assert.equal(ctx.brStructuredIntakePreview_(chat, edit), null)
  assert.equal(requests.length, 3)
})

test('structured intake requires the verified receipt for the same lead row and chat', () => {
  const { ctx } = loadBot(root)
  let memo = 'chat_id: ' + chat
  let value = ctx.BR_LEAD_CONFIRMED + '|L-1|' + edit.requestId
  ctx.tgFindLead_ = () => 2
  ctx.tgLeadCode_ = () => 'L-1'
  ctx.tgLeadHeadMap_ = () => ({ [ctx.BR_LEAD_DELIVERY_HEAD]: 13 })
  ctx.tgSS_ = () => ({
    getSheetByName: () => ({ getRange: () => ({ getValues: () => [[memo, value]] }) }),
  })
  assert.deepEqual({ ...ctx.brLeadHandoffState_(chat, true) }, { sourceLeadCode: 'L-1', requestId: edit.requestId })
  assert.equal(ctx.brLeadHandoffState_(chat + 1, true), null)
  value = value.replace('|L-1|', '|L-2|')
  assert.equal(ctx.brLeadHandoffState_(chat, true), null)
  value = ctx.BR_LEAD_CONFIRMED
  assert.equal(ctx.brLeadHandoffReady_(chat), true)
  assert.equal(ctx.brLeadHandoffState_(chat, true), null)
})

test('repeated confirmation uses the stored action and never issues a second record', () => {
  const { ctx } = loadBot(root)
  const props = new Map()
  const calls = []
  ctx.TG_DRY = true
  ctx.TG_MEM = {}
  ctx.cfg_ = () => String(chat)
  ctx.tgApiWho_ = () => ({ chat })
  ctx.brPilotOrigin_ = () => origin
  ctx.brLeadHandoffState_ = () => ({ sourceLeadCode: edit.sourceLeadCode, requestId: edit.requestId })
  ctx.Utilities.getUuid = () => edit.actionId
  ctx.tgLock_ = () => ({ tryLock: () => true, releaseLock() {} })
  ctx.PropertiesService = { getScriptProperties: () => ({
    getProperty: key => props.get(key), setProperty: (key, value) => props.set(key, value),
  }) }
  ctx.brStructuredIntakeHttp_ = (kind, body) => {
    calls.push(kind)
    if (kind === 'preview') return { value: { ...identity, answers: body.edit.answers, revision: 3, reviewToken: 'qa' } }
    return kind === 'record' ? null : { value: receipt }
  }
  assert.equal(ctx.brStructuredIntakeApi_({ revision: 3, answers: edit.answers }, false).ok, true)
  assert.equal(ctx.brStructuredIntakeApi_({ actionId: edit.actionId }, true).ok, false)
  const confirmation = { actionId: edit.actionId, confirmed: true }
  assert.equal(ctx.brStructuredIntakeApi_(confirmation, true).receipt.actionId, edit.actionId)
  assert.equal(ctx.brStructuredIntakeApi_(confirmation, true).receipt.actionId, edit.actionId)
  ctx.TG_MEM = {}
  assert.equal(ctx.brStructuredIntakeApi_(confirmation, true).receipt.actionId, edit.actionId)
  assert.equal(ctx.brStructuredIntakeApi_({ revision: 3, answers: { service: 'child' } }, false).receipt.actionId, edit.actionId)
  assert.deepEqual(calls, ['preview', 'record', 'receipt', 'receipt', 'receipt', 'receipt'])
  const conflicting = { ...edit, actionId: edit.requestId }
  const attempt = ctx.brStructuredIntakeClaim_(chat, { origin, edit: JSON.stringify(conflicting) })
  assert.equal(attempt.conflict, true)
  assert.doesNotMatch([...props.values()][0], /answers|reviewToken|"qa"/)
})
