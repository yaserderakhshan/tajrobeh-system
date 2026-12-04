import { openSync, readFileSync, writeFileSync, closeSync, renameSync, unlinkSync, fsyncSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { receptionEventPage } from './event-feed.mjs'

// Local, single-host ingest adapter. Not a Cloudflare/Bridge database or public API.
// File lock fails closed. A crash-left lock needs explicit operator recovery.
const fields = ['source', 'sourceId', 'kind', 'occurredAt', 'recordedAt', 'leadCode',
  'appointmentId', 'appointmentVersion', 'appointmentVersionAtRecord', 'verified',
  'outcome', 'sessionId', 'leadLinkVerified']
const key = row => JSON.stringify([row.source, row.sourceId])
function sanitize(input) {
  const row = {}
  for (const field of fields) if (input[field] !== undefined) row[field] = input[field]
  receptionEventPage([{ ...row, sequence: 1 }])
  return row
}
function comparable(row) {
  const event = receptionEventPage([{ ...row, sequence: 1 }]).events[0]
  delete event.sequence
  return JSON.stringify(event)
}

export class ReceptionJournal {
  constructor(path) { this.path = path }
  rows() {
    let value
    try { value = JSON.parse(readFileSync(this.path, 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') return []; throw error }
    if (value.version !== 1 || !Array.isArray(value.rows)) throw new Error('invalid_journal')
    receptionEventPage(value.rows)
    if (value.rows.some((row, i) => row.sequence !== i + 1)) throw new Error('invalid_journal_sequence')
    return value.rows
  }
  append(input) {
    const incoming = sanitize(input)
    let lock
    try { lock = openSync(`${this.path}.lock`, 'wx', 0o600) }
    catch (error) { if (error.code === 'EEXIST') throw new Error('journal_busy'); throw error }
    const temp = `${this.path}.${randomUUID()}.tmp`
    try {
      const rows = this.rows()
      const existing = rows.find(row => key(row) === key(incoming))
      if (existing) {
        if (comparable(existing) !== comparable(incoming)) throw new Error('conflicting_event')
        return { eventId: key(existing), sequence: existing.sequence, replay: true }
      }
      if (rows.length >= 10000) throw new Error('journal_capacity_requires_migration')
      const row = { ...incoming, sequence: rows.length + 1 }
      rows.push(row)
      // Atomic replacement with file and parent directory sync before acknowledging.
      const fd = openSync(temp, 'wx', 0o600)
      try { writeFileSync(fd, JSON.stringify({ version: 1, rows })); fsyncSync(fd) }
      finally { closeSync(fd) }
      renameSync(temp, this.path)
      const directory = openSync(dirname(this.path), 'r')
      try { fsyncSync(directory) } finally { closeSync(directory) }
      return { eventId: key(row), sequence: row.sequence, replay: false }
    } finally {
      try { unlinkSync(temp) } catch (error) { if (error.code !== 'ENOENT') throw error }
      closeSync(lock)
      unlinkSync(`${this.path}.lock`)
    }
  }
  page(options) { return receptionEventPage(this.rows(), options) }
}
