import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ReceptionJournal } from './journal.mjs'
const time = '2026-12-02T10:00:00Z'
const event = id => ({ source: 'fixture', sourceId: id, kind: 'account_registered',
  leadCode: null, occurredAt: time, recordedAt: time })
function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'reception-journal-'))
  try { run(join(dir, 'journal.json')) } finally { rmSync(dir, { recursive: true, force: true }) }
}
test('persisted receipt survives restart and lost response retry creates no second event', () => fixture(path => {
  const receipt = new ReceptionJournal(path).append({ ...event('one'), text: 'PRIVATE', phone: 'PRIVATE' })
  const replay = new ReceptionJournal(path).append(event('one'))
  assert.equal(replay.sequence, receipt.sequence)
  assert.equal(replay.eventId, receipt.eventId)
  assert.equal(replay.replay, true)
  assert.equal(new ReceptionJournal(path).page().events.length, 1)
  assert.equal(readFileSync(path, 'utf8').includes('PRIVATE'), false)
}))
test('conflicting identity is rejected without changing persisted history', () => fixture(path => {
  const journal = new ReceptionJournal(path)
  journal.append(event('one'))
  assert.throws(() => journal.append({ ...event('one'), kind: 'lead_created', leadCode: 'L-test' }), /conflicting_event/)
  assert.equal(journal.page().events.length, 1)
}))
test('durable page checkpoint supports subsequent appends without timestamp identity', () => fixture(path => {
  const journal = new ReceptionJournal(path)
  journal.append(event('one')); journal.append(event('two'))
  const first = journal.page({ limit: 1 })
  journal.append(event('three'))
  const second = new ReceptionJournal(path).page({ cursor: first.nextCursor })
  assert.deepEqual(second.events.map(row => row.sequence), [2])
  assert.deepEqual(journal.page({ cursor: second.checkpoint }).events.map(row => row.sequence), [3])
}))
test('concurrent or crash-left lock fails closed without writing', () => fixture(path => {
  writeFileSync(`${path}.lock`, '')
  assert.throws(() => new ReceptionJournal(path).append(event('one')), /journal_busy/)
  assert.equal(new ReceptionJournal(path).page().events.length, 0)
}))
