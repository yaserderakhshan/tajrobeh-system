import test from 'node:test'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'
const directory = fileURLToPath(new URL('../../bot', import.meta.url))
const ids = ['3d4a0b57-7a8a-41f2-958e-3c746fb2f001', '3d4a0b57-7a8a-41f2-958e-3c746fb2f002']
function setup() {
  const loaded = loadBot(directory)
  assert.deepEqual(loaded.loadErrors, [])
  loaded.run('TG_DRY=true; TG_MEM={}; TG_CFG_={BRIDGE_SCHOOL_READ:"1",BRIDGE_SCHOOL_PERSONAL_READ:"1"};')
  const b = loaded.ctx
  b.brHandoffSecret_ = () => 'fixture-key'
  b.TG_MEM['brs:now'] = 1796200000000
  return b
}
const body = { cohorts: [{ code: 'CLIN-15/1', sessions: [] }] }
function response(b, code = 200, cacheControl = '') {
  b.TG_MEM['brs:resp'] = { code, text: JSON.stringify(body), etag: '"fixture"', cacheControl }
}
test('Main Dev shared raw-query signatures match actual GAS signer', () => {
  const b = setup()
  const expected = [
    'v1=94492e3d1c9e37a05cd20a1c86027d8407ff9a697a225937bbd63245dc2c6eae', // pii:ok synthetic HMAC
    'v1=5ae4bbacbe90c0402216eaf49cf1e21a97239c2aa82193d57bcbd998a3e81ec5', // pii:ok synthetic HMAC
  ]
  ids.forEach((id, i) => assert.equal(b.brSign_('school-bot-schedule.v1:1796200000:' + b.brsQuery_('CLIN-15/1', 30, '12345678', id), 'fixture-key'), expected[i])) // pii:ok synthetic chat
})
test('same-second conditional reads use fresh signed nonce', () => {
  const b = setup(); b.TG_MEM['brs:ids'] = [...ids]; response(b)
  assert.equal(b.brsFetch_('CLIN-15/1', 30, '901').code, 200)
  response(b, 304)
  assert.equal(b.brsFetch_('CLIN-15/1', 30, '901').code, 304)
  const [a, c] = b.TG_MEM['brs:reqs']
  assert.notEqual(a.h['Tajrobeh-Signature'], c.h['Tajrobeh-Signature'])
  assert.equal(c.h['If-None-Match'], '"fixture"')
})
test('identity, cohort and window never share cached private bodies', () => {
  const b = setup(); response(b)
  for (const [chat, cohort, days] of [['901', 'A', 14], ['902', 'A', 14], ['901', 'B', 14], ['901', 'A', 30]]) b.brsFetch_(cohort, days, chat)
  assert.equal(b.TG_MEM['brs:reqs'].filter(r => r.h['If-None-Match']).length, 0)
})
test('revocation and invalid JSON erase cache; no stale or legacy fallback', () => {
  const b = setup(); response(b); b.brsFetch_('', 14, '901')
  response(b, 404)
  assert.equal(b.brsUserText_('901', 14), b.BRS_UNAVAILABLE)
  assert.equal(Object.keys(b.TG_MEM).filter(k => k.startsWith('brs:cache:')).length, 0)
  response(b); b.brsFetch_('', 14, '901')
  b.TG_MEM['brs:resp'].text = 'invalid'
  assert.equal(b.brsUserText_('901', 14), b.BRS_UNAVAILABLE)
  assert.equal(Object.keys(b.TG_MEM).filter(k => k.startsWith('brs:cache:')).length, 0)
})
test('no-store never persists private response or sends stale conditional request', () => {
  const b = setup(); response(b, 200, 'private, no-store')
  b.brsFetch_('', 14, '901'); b.brsFetch_('', 14, '901')
  assert.equal(Object.keys(b.TG_MEM).filter(k => k.startsWith('brs:cache:')).length, 0)
  assert.equal(b.TG_MEM['brs:reqs'][1].h['If-None-Match'], undefined)
})
test('legacy master alone cannot activate private contract, and public chats are rejected', () => {
  const b = setup(); b.TG_CFG_.BRIDGE_SCHOOL_PERSONAL_READ = ''
  assert.equal(b.brsUserText_('901', 14), null)
  b.TG_CFG_.BRIDGE_SCHOOL_PERSONAL_READ = '1'
  assert.equal(b.brsUserText_('-901', 14), b.BRS_UNAVAILABLE)
  assert.equal((b.TG_MEM['brs:reqs'] || []).length, 0)
})
test('existing rendering regression suite passes', () => {
  const result = setup().brsTests()
  assert.equal(result.fail, 0, result.text)
})

test('malformed occurrence identity and private metadata leakage fail closed', () => {
  const b = setup()
  const session = { id: 'fixture-session', status: 'Scheduled', startsAtUtc: '2026-12-03T08:00:00Z' }
  assert.equal(b.brsBodyOk_({ cohorts: [{ code: 'A', sessions: [session, session] }] }), false)
  assert.equal(b.brsBodyOk_({ cohorts: [{ code: 'A', sessions: [{ ...session, id: null }] }] }), false)
  for (const extra of [{ meetingUrl: 'https://meeting.example/private' }, { placeNote: 'private place' }]) {
    b.TG_MEM['brs:resp'] = { code: 200, text: JSON.stringify({ cohorts: [{ code: 'A', sessions: [{ ...session, ...extra }] }] }) }
    assert.equal(b.brsFetch_('A', 14), null)
  }
})
const sessionId = '51000000-0000-4000-8000-000000000001' // pii:ok synthetic occurrence UUID
const otherSessionId = '51000000-0000-4000-8000-000000000002' // pii:ok synthetic occurrence UUID
const revision = 'a'.repeat(32)
function occurrenceResponse(b, patch = {}) {
  const session = { id: sessionId, revision, status: 'Scheduled', startsAtUtc: '2027-06-03T08:00:00Z',
    meetingUrl: 'https://meeting.example/new', latestChange: { kind: 'Rescheduled', changedAtUtc: '2026-12-02T08:00:00Z' }, ...patch }
  b.TG_MEM['brs:resp'] = { code: 200, cacheControl: 'private, no-store', text: JSON.stringify({ cohorts: [{ code: 'A', sessions: [session] }] }) }
}
test('exact occurrence outside the display window is freshly read with signed sessionId', () => {
  const b = setup(); occurrenceResponse(b)
  const result = b.brsOccurrence_('901', sessionId, 'b'.repeat(32))
  assert.equal(result.ok, true)
  assert.equal(result.changed, true)
  assert.equal(result.latestChange.kind, 'Rescheduled')
  const request = b.TG_MEM['brs:reqs'][0]
  const query = request.url.split('?')[1]
  assert.match(query, new RegExp('&sessionId=' + sessionId + '&requestId='))
  assert.equal(request.h['Tajrobeh-Signature'], 'v1=' + createHmac('sha256', 'fixture-key').update('school-bot-schedule.v1:1796200000:' + query).digest('hex'))
  assert.match(b.brsOccurrenceText_('901', sessionId, 'b'.repeat(32)), /برنامهٔ این جلسه تغییر کرده/)
})
test('reschedule, link replacement and cancellation never reuse the old link', () => {
  const b = setup(); occurrenceResponse(b)
  assert.match(b.brsOccurrenceText_('901', sessionId, revision), /meeting.example\/new/)
  occurrenceResponse(b, { revision: 'c'.repeat(32), meetingUrl: 'https://meeting.example/replaced' })
  const text = b.brsOccurrenceText_('901', sessionId, revision)
  assert.match(text, /replaced/); assert.doesNotMatch(text, /\/new/)
  occurrenceResponse(b, { revision: 'd'.repeat(32), status: 'Cancelled', meetingUrl: 'https://meeting.example/stale' })
  const result = b.brsOccurrence_('901', sessionId, revision)
  assert.equal(result.session.meetingUrl, null)
  assert.equal(b.brsOccurrenceText_('901', sessionId, revision), 'این جلسه لغو شده است.')
  response(b, 404)
  assert.equal(b.brsOccurrenceText_('901', sessionId, revision), b.BRS_UNAVAILABLE)
})
test('missing revision, wrong occurrence and malformed audit head cannot display a link', () => {
  const b = setup()
  for (const patch of [{ revision: null }, { id: otherSessionId }, { latestChange: { kind: 'Rescheduled' } }]) {
    occurrenceResponse(b, patch)
    assert.equal(b.brsOccurrenceText_('901', sessionId, revision), b.BRS_UNAVAILABLE)
  }
  occurrenceResponse(b, { latestChange: null })
  assert.equal(b.brsOccurrence_('901', sessionId, revision).ok, true)
  assert.equal(b.brsOccurrence_('-901', sessionId, revision).ok, false)
  assert.equal(b.brsQuery_('', 14, undefined, undefined, sessionId), '')
})
