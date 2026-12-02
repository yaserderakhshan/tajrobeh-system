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
