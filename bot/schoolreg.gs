/** QA Hub binding only. No trigger, public endpoint, send, credential or consent inference. */
function srUuid_(v) { return typeof v === 'string' && v !== '00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v); }
function srContext_(c) {
  if (!c || c.privateChat !== true || c.verifiedTelegram !== true || !srUuid_(c.occurrenceId) || typeof c.chatId !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(c.chatId) || (c.chatId.length === 19 && c.chatId > '9223372036854775807')) throw Error('verified_private_qa_context_required');
  return JSON.stringify([c.occurrenceId, c.chatId]);
}
/* Caller supplies an isolated QA sheet, never discovers or opens the live Hub. */
function srHub_(sheet, context, localId, create) {
  var key = srContext_(context), header = 'school_bridge_qa_v1';
  if (!sheet || !srUuid_(localId)) throw Error('qa_sheet_and_local_id_required');
  var lock = (typeof TG_LOCK_HELD !== 'undefined' && TG_LOCK_HELD) ? null : LockService.getScriptLock(); if (lock && !lock.tryLock(1000)) throw Error('qa_hub_busy');
  try {
    if (!sheet.getLastRow()) sheet.appendRow([header]);
    if (sheet.getRange(1, 1).getValue() !== header || sheet.getLastColumn() !== 1) throw Error('isolated_qa_sheet_required');
    var values = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues() : [];
    var found = null;
    values.forEach(function (row, index) {
      if (!row[0]) return;
      var item = JSON.parse(String(row[0]));
      if (item.localId === localId || item.contextKey === key) {
        if (found || item.localId !== localId || item.contextKey !== key) throw Error('qa_hub_identity_conflict');
        found = { row: index + 2, value: item };
      }
    });
    if (found) return found;
    if (!create) throw Error('qa_registration_not_found');
    var value = { schemaVersion: 1, localId: localId, contextKey: key, registrationId: null, consent: null, action: null, observedCurrent: null };
    sheet.appendRow([JSON.stringify(value)]); SpreadsheetApp.flush();
    var row = sheet.getLastRow();
    if (sheet.getRange(row, 1).getValue() !== JSON.stringify(value)) throw Error('qa_hub_write_unconfirmed');
    return { row: row, value: value };
  } finally { if (lock) lock.releaseLock(); }
}
function srHubUpdate_(sheet, context, localId, mutate) {
  /* Script lock is reentrant only through this owner: read before acquiring, then compare under lock. */
  var before = srHub_(sheet, context, localId, false), lock = (typeof TG_LOCK_HELD !== 'undefined' && TG_LOCK_HELD) ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(1000)) throw Error('qa_hub_busy');
  try {
    if (sheet.getRange(before.row, 1).getValue() !== JSON.stringify(before.value)) throw Error('qa_hub_version_conflict');
    var next = mutate(before.value), raw = JSON.stringify(next);
    sheet.getRange(before.row, 1).setValue(raw); SpreadsheetApp.flush();
    if (sheet.getRange(before.row, 1).getValue() !== raw) throw Error('qa_hub_write_unconfirmed');
    return next;
  } finally { if (lock) lock.releaseLock(); }
}
function srHubPrepare_(sheet, context, localId, intent) {
  if (!intent || srContext_(intent.context) !== srContext_(context) || !srUuid_(intent.actionId) ||
    !Number.isInteger(intent.expectedVersion) || intent.expectedVersion < 0 || intent.expectedVersion > 2147483646 ||
    (intent.expectedRegistrationId != null && !srUuid_(intent.expectedRegistrationId)) || !['Confirmed', 'Withdrawn'].includes(intent.status) ||
    intent.explicitChoice !== (intent.status === 'Confirmed' ? 'Telegram' : 'WithdrawTelegram')) throw Error('explicit_consent_intent_required');
  /* Never persist reviewToken, bot key or chat text in the Hub. */
  var action = { id: intent.actionId, expectedVersion: intent.expectedVersion, status: intent.status,
    expectedRegistrationId: intent.expectedRegistrationId || null, explicitChoice: intent.explicitChoice, state: 'prepared' };
  return srHubUpdate_(sheet, context, localId, function (v) {
    if (v.action && v.action.id === action.id) {
      var old = JSON.parse(JSON.stringify(v.action)); old.state = 'prepared';
      if (JSON.stringify(old) !== JSON.stringify(action)) throw Error('qa_action_conflict');
      return v;
    }
    if (v.action && ['prepared', 'unknown'].includes(v.action.state)) throw Error('qa_action_unresolved');
    if (v.registrationId && v.registrationId !== action.expectedRegistrationId) throw Error('qa_registration_binding_changed');
    v.action = action; return v;
  });
}
function srHubResult_(sheet, context, localId, result) {
  if (!result || !srUuid_(result.actionId) || !['acknowledged', 'unknown', 'requires_review', 'rejected'].includes(result.state)) throw Error('qa_result_invalid');
  return srHubUpdate_(sheet, context, localId, function (v) {
    if (!v.action || v.action.id !== result.actionId) throw Error('qa_action_not_current');
    if (v.action.state === 'acknowledged') return v;
    if (result.state === 'acknowledged') {
      var c = result.current;
      if (!c || !srUuid_(c.registrationId) || !Number.isInteger(c.version) || c.version <= v.action.expectedVersion || c.status !== v.action.status ||
        (c.status === 'Confirmed' && c.channel !== 'Telegram') || (c.status === 'Withdrawn' && c.channel === 'InApp') ||
        (v.registrationId && v.registrationId !== c.registrationId) || (v.action.expectedRegistrationId && v.action.expectedRegistrationId !== c.registrationId)) throw Error('qa_receipt_binding_invalid');
      v.registrationId = c.registrationId;
      v.consent = { version: c.version, status: c.status, channel: c.channel || null };
    }
    v.action.state = result.state; return v;
  });
}
function srHubObserve_(sheet, context, localId, review) {
  if (!review || review.state !== 'review' || srContext_(review.context) !== srContext_(context)) throw Error('qa_review_context_invalid');
  return srHubUpdate_(sheet, context, localId, function (v) {
    /* Independent observation cannot acknowledge an unknown action or change the binding. */
    var c = review.current;
    if (!c || !Number.isInteger(c.version) || !['Unregistered', 'Confirmed', 'Withdrawn'].includes(c.status) ||
      (c.registrationId != null && !srUuid_(c.registrationId))) throw Error('qa_observation_invalid');
    v.observedCurrent = { registrationId: c.registrationId || null, version: c.version, status: c.status, channel: c.channel || null };
    return v;
  });
}
/* One durable claim across concurrent callback executions. Unknown is never claimed again. */
function srHubClaim_(sheet, context, localId, actionId) {
  var claimed = false;
  srHubUpdate_(sheet, context, localId, function (v) {
    if (!v.action || v.action.id !== actionId) throw Error('qa_action_not_current');
    if (v.action.state === 'prepared') { v.action.state = 'unknown'; claimed = true; }
    return v;
  });
  return claimed;
}
