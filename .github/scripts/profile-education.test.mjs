import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { loadBot } from './gas-local.mjs'
const directory = fileURLToPath(new URL('../../bot', import.meta.url))
const provider = '11000000-0000-4000-8000-000000000001' // pii:ok synthetic UUID
const other = '11000000-0000-4000-8000-000000000009' // pii:ok synthetic UUID
const requestId = '11000000-0000-4000-8000-000000000002' // pii:ok synthetic UUID
function setup() {
  const bot = loadBot(directory)
  assert.deepEqual(bot.loadErrors, [])
  bot.run('TG_DRY=true; TG_MEM={}; TG_OUTBOX=[];')
  bot.ctx.prqEducationEnabled_ = () => true
  bot.ctx.brScopedUrl_ = url => url
  bot.ctx.brHandoffSecret_ = () => 'test-only-education'
  return bot.ctx
}
const snapshot = () => ({ field: 'education', providerUserId: provider, value: null, revision: null })
const response = (code, value) => ({ code, text: JSON.stringify(value) })
test('all three Bridge signature vectors match the actual GAS signer', () => {
  const bot = setup()
  const vectors = JSON.parse(readFileSync(new URL('../../site/tools/test/bot-education-vectors.json', import.meta.url)))
  for (const vector of vectors) {
    assert.equal(bot.prqEducationHeaders_(vector.chat, vector.purpose, vector.payload, vector.timestamp)['Tajrobeh-Signature'], vector.signature)
  }
})
test('failed reads are never confirmed null; malformed or oversized fields are rejected', () => {
  const bot = setup()
  for (const value of [response(404, {}), response(200, { field: 'education', value: null, revision: null }),
    response(200, { ...snapshot(), value: 'a'.repeat(201) })]) {
    bot.prqHttp_ = () => value
    assert.equal(bot.prqEducationRead_('901').ok, false)
  }
  bot.prqHttp_ = () => response(200, snapshot())
  assert.equal(bot.prqEducationRead_('901').snapshot.value, null)
})
test('unknown POST keeps identical intent and reads same key before any retry', () => {
  const bot = setup(), calls = []
  const item = bot.prqEducationItem_('901', snapshot(), 'Degree Example')
  bot.prqHttp_ = (method, url, body) => {
    calls.push({ method, url, body })
    if (method === 'post') return response(0, {})
    return response(200, snapshot())
  }
  assert.equal(bot.prqEducationSubmit_('901', item).error, 'unknown')
  const receipt = { key: item.key, requestId, field: 'education', state: 'pending' }
  bot.prqHttp_ = (method, url) => { calls.push({ method, url }); return response(200, receipt) }
  assert.equal(bot.prqEducationSubmit_('901', item).receipt.state, 'pending')
  assert.equal(calls.filter(call => call.method === 'post').length, 1)
  assert.ok(calls.at(-1).url.endsWith('/requests/' + item.key))
  assert.equal(bot.prqEducationSubmit_('901', bot.prqEducationItem_('901', snapshot(), 'Changed')).error, 'pending_request')
})
test('changed provider with empty baselines cannot submit the old intent', () => {
  const bot = setup(), item = bot.prqEducationItem_('901', snapshot(), 'Degree Example'), calls = []
  bot.prqHttp_ = (method) => { calls.push(method); return response(200, { ...snapshot(), providerUserId: other }) }
  assert.equal(bot.prqEducationSubmit_('901', item).error, 'revision_conflict')
  assert.deepEqual(calls, ['get'])
})
test('receipt must match key and field; pending never means publication', () => {
  const bot = setup(), item = bot.prqEducationItem_('901', snapshot(), 'Degree Example')
  assert.equal(bot.prqEducationReceipt_(response(202, { key: 'other', requestId, field: 'education', state: 'published' }), item.key), null)
  assert.equal(bot.prqEducationReceipt_(response(202, { key: item.key, requestId, field: 'education', state: 'pending' }), item.key).state, 'pending')
  assert.equal(bot.prqEducationReceipt_(response(202, {}), item.key), null)
})


test('chat education answer is consumed, stays in Telegram and never writes legacy degree', () => {
  const bot = setup(), messages = []
  const state = { ther: true, todo: ['degree'], i: 0, educationReview: snapshot() }
  let advanced = 0
  bot.prqEducationEditorEnabled_ = () => true
  bot.tgPqGet_ = () => state
  bot.tgSend_ = (_chat, text) => messages.push(text)
  bot.tgPqSave_ = () => { throw new Error('legacy_write_forbidden') }
  bot.tgPqNext_ = () => { advanced++ }
  bot.prqEducationSubmit_ = () => ({ ok: true, receipt: { state: 'pending' } })
  assert.equal(bot.tgPqStep_('901', { text: 'Example Degree' }), true)
  assert.equal(advanced, 1)
  assert.ok(messages.some(text => text.includes('هنوز منتشر نشده')))
})
test('unavailable authoritative education read blocks the editor instead of showing confirmed empty', () => {
  const bot = setup(), messages = []
  bot.prqEducationEditorEnabled_ = () => true
  bot.prqEducationRead_ = () => ({ ok: false, error: 'unavailable' })
  bot.tgPqSet_ = () => {}
  bot.tgSend_ = (_chat, text) => messages.push(text)
  bot.tgPqAsk_('901', { ther: true, todo: ['degree'], i: 0 })
  assert.ok(messages[0].includes('خوانده نشد'))
  assert.equal(messages[0].includes('ثبت نشده'), false)
})

test('Mini App snapshot ticket is bound to chat, signed content and provider', () => {
  const bot = setup(), ticket = bot.prqEducationTicket_('901', snapshot())
  assert.equal(bot.prqReadEducationTicket_('901', ticket).providerUserId, provider)
  assert.equal(bot.prqReadEducationTicket_('902', ticket), null)
  assert.equal(bot.prqReadEducationTicket_('901', ticket + 'x'), null)
  assert.equal(bot.prqEducationItem_('901', snapshot(), 'a'.repeat(201)), null)
})
test('Mini App auth is required and an old education ticket cannot fall back to legacy save', () => {
  const bot = setup()
  bot.tgVerifyInitData_ = () => null
  assert.equal(bot.tgApiPq_({ api: 'pqeducation', initData: 'invalid' }).error, 'auth')
  bot.prqEducationEditorEnabled_ = () => false
  bot.tgPqApiWho_ = () => ({ w: 'T', who: { ther: true }, rec: { v: {} }, id: 'fixture' })
  bot.tgPqPut_ = () => { throw new Error('legacy_write_forbidden') }
  assert.equal(bot.tgPqApiSave_('901', { k: 'degree', v: 'Example Degree', educationTicket: 'old' }).error, 'refresh')
})
