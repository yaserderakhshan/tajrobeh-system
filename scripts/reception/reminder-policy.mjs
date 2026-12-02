// Offline contract model, not an outbound sender. Caller must persist claims atomically.
export function reminderDecision(notice, current, previous = null) {
  if (!notice.operationId || !notice.appointmentId || !notice.version || !notice.recipientRef) throw new Error('invalid_notice')
  if (previous && previous.operationId === notice.operationId) {
    if (previous.appointmentId !== notice.appointmentId || previous.version !== notice.version ||
        previous.recipientRef !== notice.recipientRef) throw new Error('operation_conflict')
    return { action: 'read_result', status: previous.status }
  }
  if (notice.appointmentId !== current.appointmentId || notice.version !== current.version || current.cancelled) {
    return { action: 'discard', status: 'obsolete' }
  }
  if (!current.linkVerified || current.recipientRef !== notice.recipientRef || current.contactStopped) {
    return { action: 'discard', status: 'recipient_unavailable' }
  }
  return { action: 'claim_before_send', status: 'queued' }
}

export function reminderResponse(action, current) {
  if (!['acknowledge', 'request_change'].includes(action.kind)) throw new Error('unsupported_action')
  if (action.appointmentId !== current.appointmentId || action.version !== current.version ||
      current.cancelled || !current.linkVerified || action.recipientRef !== current.recipientRef) {
    return { accepted: false, status: 'obsolete_or_unlinked' }
  }
  return { accepted: true, status: action.kind === 'acknowledge' ? 'responded' : 'change_requested' }
}
