import test from 'node:test'
import assert from 'node:assert/strict'
import { reminderView } from './reminder-view.mjs'
const origin = 'https://bridge.example.test'
const routes = [{ origin, pathPrefix: '/appointments/' }]
const data = { startsAt: '2026-12-02T10:00:00Z', timeZone: 'Asia/Tehran',
  targetUrl: `${origin}/appointments/opaque-test`, acknowledgeToken: 'ACK', changeToken: 'CHANGE' }
test('neutral reminder includes timezone and opaque buttons without clinical data', () => {
  const result = reminderView({ ...data, patientName: 'PRIVATE', drug: 'PRIVATE', amount: 'PRIVATE' }, routes)
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false)
  assert.ok(result.text.includes('Asia/Tehran'))
  assert.equal(result.reply_markup.inline_keyboard[0][1].text, 'درخواست تغییر')
  assert.equal(result.parse_mode, undefined)
})
test('foreign users get their explicit timezone, invalid local time is rejected', () => {
  assert.ok(reminderView({ ...data, timeZone: 'Europe/Berlin' }, routes).text.includes('Europe/Berlin'))
  assert.throws(() => reminderView({ ...data, startsAt: '2026-12-02T10:00:00' }, routes), /invalid_time/)
  assert.throws(() => reminderView({ ...data, timeZone: 'Unknown/Zone' }, routes))
})
test('untrusted destinations and overlong or ambiguous actions are rejected', () => {
  for (const targetUrl of ['https://other.example.test/x', 'http://bridge.example.test/x',
    'https://user:pass@bridge.example.test/x', 'javascript:alert(1)']) { // pii:ok synthetic URL credentials
    assert.throws(() => reminderView({ ...data, targetUrl }, routes), /invalid_link/)
  }
  assert.throws(() => reminderView({ ...data, acknowledgeToken: 'a'.repeat(65) }, routes), /invalid_callback/)
  assert.throws(() => reminderView({ ...data, acknowledgeToken: data.changeToken }, routes), /ambiguous_callback/)
})


test('impossible calendar dates and unrelated same-origin routes are rejected', () => {
  for (const startsAt of ['2026-02-31T10:00:00Z', '2026-04-31T10:00:00Z', '2026-12-02T24:00:00Z']) {
    assert.throws(() => reminderView({ ...data, startsAt }, routes), /invalid_time/)
  }
  for (const path of ['/logout', '/appointments/', '/appointments/id/other',
    '/appointments/id?redirect=elsewhere', '/appointments/id#other']) {
    assert.throws(() => reminderView({ ...data, targetUrl: origin + path }, routes), /invalid_link/)
  }
  assert.ok(reminderView({ ...data, startsAt: '2028-02-29T10:00:00Z' }, routes))
  assert.throws(() => reminderView(data, [origin]), /invalid_link/)
})
