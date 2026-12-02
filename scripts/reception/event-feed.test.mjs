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
    appointmentId: 'intro-test', appointmentVersion: 'v1', appointmentVersionAtRecord: 'v2' }),
    record(2, { kind: 'intro_outcome', verified: true, outcome: 'held' })]).events
  assert.equal(events[0].evidence, 'stale')
  assert.equal(events[0].outcome, 'unknown')
  assert.equal(events[1].outcome, 'unknown')
})
test('self-reported therapy start never proves the first session', () => {
  const result = page([record(1, { kind: 'therapy_start_declared', verified: true }),
    record(2, { kind: 'first_session_held', verified: true, sessionId: 'session-1', leadLinkVerified: true })])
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


test('source and source ID pairs cannot collide', () => {
  const events = page([record(1, { source: 'bot:gas', sourceId: '42' }),
    record(2, { source: 'bot', sourceId: 'gas:42' })]).events
  assert.notEqual(events[0].eventId, events[1].eventId)
})
test('historical outcome remains immutable after reschedule; full and incremental replay agree', () => {
  const original = record(1, { kind: 'intro_outcome', appointmentId: 'intro-1',
    appointmentVersion: 'v1', appointmentVersionAtRecord: 'v1', outcome: 'held', verified: true })
  const first = page([original])
  const moved = record(2, { kind: 'intro_rescheduled', appointmentId: 'intro-1', appointmentVersion: 'v2' })
  // Mutable read-time metadata must never reinterpret the recorded outcome.
  const journal = [{ ...original, currentAppointmentVersion: 'v2' }, moved]
  const incremental = [...first.events, ...page(journal, { cursor: first.checkpoint }).events]
  const full = page(journal).events
  assert.deepEqual(incremental, full)
  assert.equal(full[0].outcome, 'held')
  function view(events) {
    return events.reduce((state, event) => {
      if (event.kind === 'intro_rescheduled') return { version: event.appointmentVersion, outcome: 'unknown' }
      if (event.kind === 'intro_outcome') return { version: event.appointmentVersion, outcome: event.outcome }
      return state
    }, {})
  }
  assert.deepEqual(view(incremental), view(full))
  assert.deepEqual(view(full), { version: 'v2', outcome: 'unknown' })
})
test('session evidence and definite lead attribution are separate', () => {
  const events = page([
    record(1, { kind: 'first_session_held', verified: true, leadCode: null }),
    record(2, { kind: 'first_session_held', verified: true, sessionId: 'session-2', leadCode: null }),
    record(3, { kind: 'first_session_held', verified: true, sessionId: 'session-3' }),
    record(4, { kind: 'first_session_held', verified: true, sessionId: 'session-4', leadLinkVerified: true }),
  ]).events
  assert.deepEqual(events.map(e => e.confirmsFirstSession), [false, false, false, true])
  assert.deepEqual(events.map(e => e.sessionEvidence), ['unknown', 'recorded', 'recorded', 'recorded'])
  assert.deepEqual(events.map(e => e.leadAttribution), ['unknown', 'unknown', 'unknown', 'confirmed'])
})
