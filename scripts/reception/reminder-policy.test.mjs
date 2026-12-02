import test from 'node:test'
import assert from 'node:assert/strict'
import { reminderDecision as decide, reminderResponse as respond } from './reminder-policy.mjs'
const notice = { operationId: 'op-test', appointmentId: 'visit-test', version: 'v1', recipientRef: 'recipient-test' }
const current = { ...notice, linkVerified: true, cancelled: false, contactStopped: false }
test('reschedule and cancellation invalidate pending reminder and old buttons', () => {
  for (const changed of [{ ...current, version: 'v2' }, { ...current, cancelled: true }]) {
    assert.equal(decide(notice, changed).action, 'discard')
    assert.equal(respond({ ...notice, kind: 'acknowledge' }, changed).accepted, false)
  }
})
test('queued, API accepted and uncertain attempts are read before any retry', () => {
  for (const status of ['queued', 'api_accepted', 'uncertain', 'failed', 'responded']) {
    assert.deepEqual(decide(notice, current, { ...notice, status }), { action: 'read_result', status })
  }
  assert.throws(() => decide({ ...notice, recipientRef: 'other' }, current,
    { ...notice, status: 'uncertain' }), /operation_conflict/)
})
test('unlinked or opted-out recipient cannot be sent or acknowledge', () => {
  assert.equal(decide(notice, { ...current, contactStopped: true }).action, 'discard')
  assert.equal(decide(notice, { ...current, linkVerified: false }).action, 'discard')
  assert.equal(respond({ ...notice, kind: 'acknowledge' }, { ...current, linkVerified: false }).accepted, false)
})
test('valid response and request to change remain separate from booking mutation', () => {
  assert.equal(decide(notice, current).action, 'claim_before_send')
  assert.deepEqual(respond({ ...notice, kind: 'request_change' }, current), { accepted: true, status: 'change_requested' })
  assert.equal(current.version, 'v1')
})

test('missing callback identity and incomplete current state fail closed', () => {
  assert.deepEqual(respond({ kind: 'request_change' }, { linkVerified: true }),
    { accepted: false, status: 'invalid_input' })
  for (const key of ['appointmentId', 'version', 'recipientRef']) {
    assert.equal(respond({ ...notice, [key]: undefined, kind: 'acknowledge' }, current).accepted, false)
    assert.equal(respond({ ...notice, kind: 'request_change' }, { ...current, [key]: undefined }).accepted, false)
  }
  assert.equal(decide(notice, { linkVerified: true }).action, 'discard')
  assert.equal(respond({ ...notice, kind: 'acknowledge' }, { ...current, cancelled: undefined }).accepted, false)
})

test('missing or unknown prior status requires readback with explicit unknown', () => {
  for (const status of [undefined, null, '', 'delivered_maybe']) {
    assert.deepEqual(decide(notice, current, { ...notice, status }),
      { action: 'read_result', status: 'unknown' })
  }
})
