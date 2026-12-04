/** Normal event registration adapter. QA flag + explicit chat/occurrence allowlists, all off by default. */
var SRE_HEADER = 'school_bridge_qa_v1';
function sreGuardChat_(chat) {
  if (String(cfg_('BRIDGE_SCHOOL_REGISTRATION_QA', '')) !== '1') return false;
  var chats = cfg_('BRIDGE_SCHOOL_REGISTRATION_QA_CHATS', []);
  try { if (typeof chats === 'string') chats = JSON.parse(chats); } catch (e) { return false; }
  return Array.isArray(chats) && chats.indexOf(String(chat)) >= 0;
}
function sreTarget_(source, chat) {
  if (!sreGuardChat_(chat)) return null;
  try {
    var chats = cfg_('BRIDGE_SCHOOL_REGISTRATION_QA_CHATS', []), map = cfg_('BRIDGE_SCHOOL_REGISTRATION_QA_OCCURRENCES', {});
    if (typeof chats === 'string') chats = JSON.parse(chats);
    if (typeof map === 'string') map = JSON.parse(map);
    if (!Array.isArray(chats) || chats.indexOf(String(chat)) < 0 || !map || typeof map !== 'object' || Array.isArray(map) || !srUuid_(map[source])) return null;
    var ids = Object.keys(map).map(function (k) { return map[k]; });
    if (ids.filter(function (id) { return id === map[source]; }).length !== 1) throw Error('registration_mapping_ambiguous');
    return { occurrenceId: map[source], chatId: String(chat), privateChat: true, verifiedTelegram: true };
  } catch (e) { throw Error('registration_qa_configuration_invalid'); }
}
function srePrivate_(chat, m, actor) {
  if (!m || !m.chat || m.chat.type !== 'private' || String(m.chat.id) !== String(chat) || !actor || actor.is_bot === true || String(actor.id) !== String(chat)) throw Error('registration_private_actor_required');
}
function sreLock_() {
  if (typeof TG_LOCK_HELD !== 'undefined' && TG_LOCK_HELD) return null;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) throw Error('registration_busy'); return lock;
}
function sreStore_(sh) {
  if (sh.getRange(1, 11).getValue() !== SRE_HEADER) throw Error('registration_metadata_header_invalid');
  return { getLastRow: function () { return sh.getLastRow(); }, getLastColumn: function () { return 1; },
    getRange: function (r, c, nr, nc) {
      if (c !== 1 || (nc && nc !== 1)) throw Error('registration_metadata_range_invalid');
      var range = sh.getRange(r, 11, nr || 1, 1);
      function check() {
        if (r === 1) return;
        sh.getRange(r, 1, nr || 1, 11).getValues().forEach(function (row) {
          if (!row[10]) return;
          var value = JSON.parse(String(row[10])), context = sreTarget_(String(row[1]), String(row[8]));
          if (!context || value.sourceCode !== String(row[1]) || value.contextKey !== srContext_(context)) throw Error('registration_source_binding_changed');
        });
      }
      return { getValue: function () { check(); return range.getValue(); }, getValues: function () { check(); return range.getValues(); },
        setValue: function (value) { check(); range.setValue(value); check(); return this; } };
    },
    appendRow: function () { throw Error('registration_source_row_required'); } };
}
function sreRegister_(ev, name, phone, role, code, chat, m) {
  var context = sreTarget_(String(ev.id), chat); if (!context) return null;
  srePrivate_(chat, m, m && m.from);
  var lock = sreLock_();
  try {
    var sh = tgEvSheet_(), n = sh.getLastRow(), header = sh.getRange(1, 11).getValue();
    if (header && header !== SRE_HEADER) throw Error('registration_metadata_header_conflict');
    var rows = n > 1 ? sh.getRange(2, 1, n - 1, 11).getValues() : [], count = 0, same = null;
    rows.forEach(function (r) {
      if (String(r[1]) !== String(ev.id)) return;
      count++;
      if (String(r[8]) === String(chat)) {
        if (same || !r[10]) throw Error('registration_legacy_or_duplicate_requires_review');
        var v = JSON.parse(String(r[10]));
        if (!srUuid_(v.localId) || v.sourceCode !== String(ev.id) || v.contextKey !== srContext_(context)) throw Error('registration_identity_conflict');
        same = v;
      } else if (phone && String(r[4]) === String(phone)) throw Error('registration_phone_conflict');
    });
    if (same) return { ok: true, link: ev.link, localRegistrationId: same.localId, reused: true };
    if (ev.cap && count >= ev.cap) return { ok: false, why: T_EV_FULL };
    if (!header) sh.getRange(1, 11).setValue(SRE_HEADER);
    var value = { schemaVersion: 1, localId: Utilities.getUuid(), contextKey: srContext_(context), sourceCode: String(ev.id), registrationId: null, consent: null, action: null, observedCurrent: null };
    sh.appendRow(tgCellRow_([tgJDateFull_(new Date(), TG_TZ), ev.id, ev.title, name || '', String(phone || ''), role || '', code || '', 'بات', String(chat), 'ثبت شد', JSON.stringify(value)]));
    SpreadsheetApp.flush();
    var stored = sreFind_(sh, chat, value.localId);
    if (stored.value.contextKey !== value.contextKey) throw Error('registration_write_unconfirmed');
    return { ok: true, link: ev.link, localRegistrationId: value.localId, reused: false };
  } finally { if (lock) lock.releaseLock(); }
}
function sreFind_(sh, chat, localId) {
  if (!srUuid_(localId)) throw Error('registration_id_invalid');
  sreStore_(sh);
  var rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 11).getValues() : [], found = null;
  rows.forEach(function (r) {
    if (!r[10]) return;
    var v = JSON.parse(String(r[10])); if (v.localId !== localId) return;
    var context = sreTarget_(String(r[1]), chat);
    if (found || !context || String(r[8]) !== String(chat) || v.sourceCode !== String(r[1]) || v.contextKey !== srContext_(context)) throw Error('registration_identity_conflict');
    found = { value: v, context: context };
  });
  if (!found) throw Error('registration_not_found'); return found;
}
function sreHttp_(method, payload) {
  var path = brScopedUrl_('https://bridge.tajrobeh.life/api/v2/school/bot/public-occurrence-registration');
  if (!path) return { code: 0 };
  var ts = String(Math.floor(Date.now() / 1000)), purpose = method === 'GET' ? 'read' : 'write', key = brHandoffSecret_();
  if (!key) return { code: 0 };
  var request = { url: path + (method === 'GET' ? '?' + payload : ''), method: method,
    headers: { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_('school-bot-public-occurrence-registration-' + purpose + '.v1:' + ts + ':' + payload, key) } };
  if (method !== 'GET') { request.body = payload; request.headers['Content-Type'] = 'application/json'; }
  if (TG_DRY) {
    (TG_MEM['sre:requests'] = TG_MEM['sre:requests'] || []).push(request);
    return typeof TG_MEM['sre:http'] === 'function' ? TG_MEM['sre:http'](request) : { code: 0 };
  }
  try {
    var response = UrlFetchApp.fetch(request.url, { method: method.toLowerCase(), headers: request.headers, payload: request.body, muteHttpExceptions: true, followRedirects: false });
    var text = response.getContentText();
    if (text.length > 16384) return { code: 0 };
    return { code: response.getResponseCode(), body: JSON.parse(text) };
  } catch (e) { return { code: 0 }; }
}
function sreCurrent_(v) {
  if (!v || !Number.isInteger(v.version) || v.version < 0 || v.version > 2147483646 || !['Unregistered', 'Confirmed', 'Withdrawn'].includes(v.status) ||
    ![null, 'Telegram', 'InApp'].includes(v.channel || null) || (v.registrationId != null && !srUuid_(v.registrationId)) || (v.status === 'Confirmed' && !srUuid_(v.registrationId))) throw Error('registration_readback_invalid');
  return { registrationId: v.registrationId || null, version: v.version, status: v.status, channel: v.channel || null };
}
function sreReview_(item) {
  var c = item.context, query = 'occurrenceId=' + c.occurrenceId + '&chatId=' + c.chatId + '&requestId=' + Utilities.getUuid();
  var r = sreHttp_('GET', query);
  if (r.code !== 200 || !r.body || typeof r.body.reviewToken !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(r.body.reviewToken)) throw Error('registration_review_unavailable');
  var current = sreCurrent_(r.body);
  if (item.value.registrationId && current.registrationId !== item.value.registrationId) throw Error('registration_binding_changed');
  return { state: 'review', context: c, current: current, reviewToken: r.body.reviewToken, receivedAt: Math.floor(Date.now() / 1000) };
}
function sreShow_(chat, localId, m, actor) {
  if (!sreGuardChat_(chat)) throw Error('registration_channel_disabled');
  srePrivate_(chat, m, actor);
  var sh = tgEvSheet_(), item = sreFind_(sh, chat, localId), review = sreReview_(item);
  srHubObserve_(sreStore_(sh), item.context, localId, review);
  var buttons = [[{ text: 'بازخوانی وضعیت', callback_data: 'ev:srview:' + localId }]];
  if (review.current.channel !== 'InApp' && !(item.value.action && ['unknown', 'prepared'].includes(item.value.action.state))) {
    var handle = Utilities.getUuid().replace(/-/g, '');
    CacheService.getScriptCache().put('sre:' + handle, JSON.stringify({ localId: localId, review: review, actionId: Utilities.getUuid() }), 300);
    buttons.unshift([{ text: review.current.status === 'Confirmed' ? 'قطع اعلان تلگرام' : 'فعال‌کردن اعلان تلگرام', callback_data: 'ev:srchoose:' + handle }]);
  }
  return tgSend_(chat, item.value.action && ['unknown', 'prepared'].includes(item.value.action.state) ? 'وضعیت درخواست نیاز به بررسی دارد.' : 'اعلان این رویداد: ' + (review.current.status === 'Confirmed' ? (review.current.channel === 'Telegram' ? 'تلگرام فعال' : 'در بریج فعال') : 'غیرفعال'), { inline_keyboard: buttons });
}
function sreCallback_(cq, act, value) {
  var m = cq && cq.message, chat = m && m.chat && m.chat.id;
  if (!sreGuardChat_(chat)) throw Error('registration_channel_disabled');
  srePrivate_(chat, m, cq && cq.from);
  if (act === 'srview') return sreShow_(chat, value, m, cq.from);
  var raw = /^[a-f0-9]{32}$/.test(value) ? CacheService.getScriptCache().get('sre:' + value) : null;
  if (!raw) throw Error('registration_review_expired');
  var cached = JSON.parse(raw), sh = tgEvSheet_(), item = sreFind_(sh, chat, cached.localId), review = cached.review;
  if (srContext_(item.context) !== srContext_(review.context) || Date.now() / 1000 - review.receivedAt >= 300 || Date.now() / 1000 < review.receivedAt) throw Error('registration_review_expired');
  var status = review.current.status === 'Confirmed' ? 'Withdrawn' : 'Confirmed';
  if (review.current.channel === 'InApp' || (status === 'Withdrawn' && review.current.channel !== 'Telegram')) throw Error('registration_channel_conflict');
  var intent = { context: item.context, actionId: cached.actionId, expectedVersion: review.current.version, expectedRegistrationId: review.current.registrationId,
    status: status, explicitChoice: status === 'Confirmed' ? 'Telegram' : 'WithdrawTelegram' };
  var store = sreStore_(sh), prepared = srHubPrepare_(store, item.context, cached.localId, intent);
  if (prepared.action.state !== 'prepared') return tgSend_(chat, prepared.action.state === 'acknowledged' ? 'این درخواست قبلاً ثبت شده است.' : 'نتیجهٔ درخواست قبلی نامعلوم است.');
  if (!srHubClaim_(store, item.context, cached.localId, intent.actionId)) return tgSend_(chat, 'وضعیت درخواست نیاز به بررسی دارد.');
  var body = JSON.stringify({ occurrenceId: item.context.occurrenceId, chatId: item.context.chatId, requestId: Utilities.getUuid(), actionId: intent.actionId,
    expectedVersion: intent.expectedVersion, status: status, reviewToken: review.reviewToken });
  if (body.length > 1024 || /[^\x20-\x7e]|\\/.test(body)) throw Error('registration_payload_invalid');
  var response = sreHttp_('PUT', body), result = { actionId: intent.actionId, state: [409, 422].includes(response.code) ? 'requires_review' : response.code >= 400 && response.code < 500 ? 'rejected' : 'unknown' };
  if (response.code === 200) {
    try { var current = sreCurrent_(response.body);
      if (current.status === status && current.version > intent.expectedVersion && current.registrationId && (status !== 'Confirmed' || current.channel === 'Telegram') &&
        (status !== 'Withdrawn' || current.channel !== 'InApp') && (!intent.expectedRegistrationId || current.registrationId === intent.expectedRegistrationId)) result = { actionId: intent.actionId, state: 'acknowledged', current: current };
    } catch (e) {}
  }
  srHubResult_(store, item.context, cached.localId, result);
  return tgSend_(chat, result.state === 'acknowledged' ? 'وضعیت اعلان ثبت شد.' : 'وضعیت درخواست نیاز به بازخوانی دارد.', { inline_keyboard: [[{ text: 'بازخوانی وضعیت', callback_data: 'ev:srview:' + cached.localId }]] });
}
