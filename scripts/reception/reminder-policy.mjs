// Offline contract model, not an outbound sender. Caller must persist claims atomically.
const reference = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 256
const target = value => value && ['appointmentId', 'version', 'recipientRef'].every(key => reference(value[key]))
const validCurrent = value => target(value) && typeof value.cancelled === 'boolean' &&
  typeof value.linkVerified === 'boolean' && typeof value.contactStopped === 'boolean'
const statuses = new Set(['queued', 'api_accepted', 'uncertain', 'failed', 'responded', 'unknown'])

export function reminderDecision(notice, current, previous = null) {
  if (!target(notice) || !reference(notice.operationId)) throw new Error('invalid_notice')
  if (previous && previous.operationId === notice.operationId) {
    if (previous.appointmentId !== notice.appointmentId || previous.version !== notice.version ||
        previous.recipientRef !== notice.recipientRef) throw new Error('operation_conflict')
    return { action: 'read_result', status: statuses.has(previous.status) ? previous.status : 'unknown' }
  }
  if (!validCurrent(current)) return { action: 'discard', status: 'invalid_current' }
  if (notice.appointmentId !== current.appointmentId || notice.version !== current.version || current.cancelled) {
    return { action: 'discard', status: 'obsolete' }
  }
  if (!current.linkVerified || current.recipientRef !== notice.recipientRef || current.contactStopped) {
    return { action: 'discard', status: 'recipient_unavailable' }
  }
  return { action: 'claim_before_send', status: 'queued' }
}

export function reminderResponse(action, current) {
  if (!target(action) || !validCurrent(current)) return { accepted: false, status: 'invalid_input' }
  if (!['acknowledge', 'request_change'].includes(action.kind)) throw new Error('unsupported_action')
  if (action.appointmentId !== current.appointmentId || action.version !== current.version ||
      current.cancelled || !current.linkVerified || action.recipientRef !== current.recipientRef) {
    return { accepted: false, status: 'obsolete_or_unlinked' }
  }
  return { accepted: true, status: action.kind === 'acknowledge' ? 'responded' : 'change_requested' }
}
