import test from 'node:test'
import assert from 'node:assert/strict'
import { receptionEventPage as page } from './event-feed.mjs'
const stamp = '2026-12-02T08:00:00Z'
const record = (sequence, extra = {}) => ({ sequence, source: 'fixture', sourceId: `event-${sequence}`,
  occurredAt: stamp, recordedAt: stamp, kind: 'lead_created', leadCode: 'L-test', ...extra })

test('equal timestamps, concurrent append and checkpoint lose no records', () => {
  const rows = [record(1), record(2), record(3)]
  const first = page(rows, { limit: 2 })
  rows.push(record(4, { occurredAt: '2026-12-01T08:00:00Z' }))
  const second = page(rows, { cursor: first.nextCursor, limit: 2 })
  assert.deepEqual([...first.events, ...second.events].map(e => e.sequence), [1, 2, 3])
  assert.equal(second.nextCursor, null)
  assert.deepEqual(page(rows, { cursor: second.checkpoint }).events.map(e => e.sequence), [4])
})
test('immutable replay deduplicates and conflicting replay fails', () => {
  assert.equal(page([record(1), record(1)]).events.length, 1)
  assert.throws(() => page([record(1), record(1, { kind: 'first_contact' })]), /conflicting_event/)
  assert.throws(() => page([record(1), record(1, { sourceId: 'other' })]), /conflicting_sequence/)
})
test('account registration stays independent from a lead; output excludes private fields', () => {
  const event = page([record(1, { kind: 'account_registered', leadCode: null,
    text: 'PRIVATE', phone: 'PRIVATE', name: 'PRIVATE', chatId: 'PRIVATE' })]).events[0]
  assert.equal(event.leadCode, null)
  assert.equal(event.kind, 'account_registered')
  assert.equal(JSON.stringify(event).includes('PRIVATE'), false)
})
test('old intro card and absent outcome remain unknown', () => {
  const events = page([record(1, { kind: 'intro_outcome', verified: true, outcome: 'held',
    appointmentId: 'intro-test', appointmentVersion: 'v1', currentAppointmentVersion: 'v2' }),
    record(2, { kind: 'intro_outcome', verified: true, outcome: 'held' })]).events
  assert.equal(events[0].evidence, 'stale')
  assert.equal(events[0].outcome, 'unknown')
  assert.equal(events[1].outcome, 'unknown')
})
test('self-reported therapy start never proves the first session', () => {
  const result = page([record(1, { kind: 'therapy_start_declared', verified: true }),
    record(2, { kind: 'first_session_held', verified: true })])
  assert.equal(result.events[0].evidence, 'self_reported')
  assert.equal(result.events[0].confirmsFirstSession, false)
  assert.equal(result.events[1].confirmsFirstSession, true)
  assert.equal(result.coverage.firstSession, 'unknown')
})
test('cursor is bound to filter, incomplete journals and invalid versions are rejected', () => {
  const rows = [record(1), record(2)]
  const first = page(rows, { limit: 1, leadCode: 'L-test' })
  assert.throws(() => page(rows, { cursor: first.nextCursor }), /cursor_filter_mismatch/)
  assert.throws(() => page([rows[0]], { cursor: first.nextCursor, leadCode: 'L-test' }), /journal_incomplete/)
  assert.throws(() => page(rows, { cursor: 'bad' }), /invalid_cursor/)
})
