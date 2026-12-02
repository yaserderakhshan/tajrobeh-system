// Internal, read-only projection. No transport, credentials, Sheets access or writes.
// sourceId must be an immutable source record ID, never a row number or timestamp.
const kinds = new Set(['account_registered', 'lead_created', 'first_contact',
  'proposal_sent', 'proposal_accepted', 'intro_booked', 'intro_rescheduled',
  'intro_outcome', 'therapy_start_declared', 'first_session_held'])

function integer(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('invalid_sequence')
  return value
}
function instant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
      !Number.isFinite(Date.parse(value))) throw new Error('invalid_time')
  return new Date(value).toISOString()
}
function identifier(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(value)) throw new Error('invalid_reference')
  return value
}
function project(row) {
  const sequence = integer(row.sequence)
  const source = identifier(row.source)
  const sourceId = identifier(row.sourceId)
  if (!kinds.has(row.kind)) throw new Error('unsupported_event')
  const missingVersion = row.kind === 'intro_outcome' &&
    (!row.appointmentId || !row.appointmentVersion || !row.appointmentVersionAtRecord)
  const stale = row.kind === 'intro_outcome' && !missingVersion && row.appointmentVersion !== row.appointmentVersionAtRecord
  // Unknown is never inferred as a negative outcome. A declared start is not attendance.
  const evidence = stale ? 'stale' : row.kind === 'therapy_start_declared' ? 'self_reported'
    : row.verified === true && !missingVersion ? 'recorded' : 'unknown'
  const outcome = row.kind === 'intro_outcome' && evidence === 'recorded' &&
    ['held', 'cancelled', 'no_show'].includes(row.outcome) ? row.outcome : 'unknown'
  return {
    sequence, eventId: JSON.stringify([source, sourceId]), source, kind: row.kind,
    occurredAt: instant(row.occurredAt), recordedAt: instant(row.recordedAt),
    leadCode: row.leadCode == null ? null : identifier(row.leadCode),
    appointmentId: row.appointmentId == null ? null : identifier(row.appointmentId),
    appointmentVersion: row.appointmentVersion == null ? null : identifier(row.appointmentVersion),
    appointmentVersionAtRecord: row.appointmentVersionAtRecord == null ? null : identifier(row.appointmentVersionAtRecord),
    sessionId: row.sessionId == null ? null : identifier(row.sessionId),
    evidence, outcome,
    sessionEvidence: row.kind === 'first_session_held' && row.verified === true && row.sessionId ? 'recorded' : 'unknown',
    leadAttribution: row.kind === 'first_session_held' && row.verified === true && row.sessionId &&
      row.leadCode && row.leadLinkVerified === true ? 'confirmed' : 'unknown',
    confirmsFirstSession: row.kind === 'first_session_held' && row.verified === true && !!row.sessionId &&
      !!row.leadCode && row.leadLinkVerified === true,
  }
}
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
function decode(cursor) {
  try {
    if (typeof cursor !== 'string' || cursor.length > 1024) throw new Error()
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    if (value.v !== 1 || !Number.isSafeInteger(value.after) || value.after < 0 ||
        (value.through !== null && (!Number.isSafeInteger(value.through) || value.through < value.after)) ||
        (value.lead !== null && identifier(value.lead) !== value.lead)) throw new Error()
    return value
  } catch { throw new Error('invalid_cursor') }
}

/** Input is one authorized team's immutable append-only journal, already scoped upstream.
 * Sequence is assigned on persistent ingestion, NOT event time or mutable Sheets row.
 * This helper is not an authorization boundary and must not be exposed as an endpoint.
 */
export function receptionEventPage(rows, { cursor, limit = 50, leadCode = null } = {}) {
  if (!Array.isArray(rows) || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('invalid_page')
  const lead = leadCode == null ? null : identifier(leadCode)
  const state = cursor ? decode(cursor) : { v: 1, after: 0, through: null, lead }
  if (state.lead !== lead) throw new Error('cursor_filter_mismatch')
  const ids = new Map(), sequences = new Map()
  for (const raw of rows) {
    const row = project(raw)
    const previous = ids.get(row.eventId)
    if (previous) {
      // Replaying the same immutable record is harmless; a reused ID is corruption.
      if (JSON.stringify(previous) !== JSON.stringify(row)) throw new Error('conflicting_event')
      continue
    }
    if (sequences.has(row.sequence)) throw new Error('conflicting_sequence')
    ids.set(row.eventId, row); sequences.set(row.sequence, row.eventId)
  }
  let high = 0
  for (const sequence of sequences.keys()) high = Math.max(high, sequence)
  const through = state.through ?? high
  if (high < state.after || high < through) throw new Error('journal_incomplete')
  const eligible = [...ids.values()].filter(row => row.sequence > state.after && row.sequence <= through &&
    (lead === null || row.leadCode === lead)).sort((a, b) => a.sequence - b.sequence)
  const events = eligible.slice(0, limit)
  const more = eligible.length > events.length
  return {
    events,
    nextCursor: more ? encode({ v: 1, after: events.at(-1).sequence, through, lead }) : null,
    // Reuse only after consuming all pages; later appends start a fresh snapshot.
    checkpoint: more ? null : encode({ v: 1, after: through, through: null, lead }),
    coverage: { proposalAcceptance: 'unknown', introOutcome: 'unknown', firstSession: 'unknown' },
  }
}
