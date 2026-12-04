/**
 * prq.gs · v170.124 · ۲۱ آبان ۱۴۰۵ · سمت بات صف بازبینی پروفایل در پل (K404.6، K406، E10/E11، K423)
 *
 * با BRIDGE_PROFILE_QUEUE=1 (پیش‌فرض خاموش) بات پروفایل را خودش منتشر نمی‌کند و فقط هر فیلد عوض‌شده را به پل می‌دهد؛ گارد، انتشار و دوباره‌تلاش با پل است (D6).
 * قرارداد صف: POST /api/v2/legacy/bot-profile-changes؛ امضا: «legacy-profile-changes.v1:<ts>:<بدنه>» با سرآیندهای Tajrobeh-Timestamp و Tajrobeh-Signature
 * (همان طرح خوراک اسلات)؛ بدنه {items:[{key, telegramChatId, fieldKey, oldValue, newValue, at}]}؛ key = هش chat|field|at (ایدمپوتنت)؛ پل درمانگر را از چت تلگرام می‌یابد.
 * رسید باید برای تک‌تک کلیدهای همان دسته نتیجهٔ معتبر داشته باشد. Created و Existing در صف خواندن وضعیت دنبال می‌شوند.
 * خواندن وضعیت کلید از GET جداگانه است و انتشار را از دریافت اولیه متمایز می‌کند.
 */
var PRQ_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/legacy/bot-profile-changes';   /* قرارداد نهایی D6 ۰۴:۵۵: مسیرهای Legacy (نه /v2/bot) */
var PRQ_CITY_URL = 'https://bridge.tajrobeh.life/api/v2/legacy/bot-confirmed-profile-city';
var PRQ_PENDING_PREFIX = 'PRQ_PENDING_';
var PRQ_STATUS_URL_LIMIT = 2000;
function prqDry_() { return typeof TG_DRY !== 'undefined' && TG_DRY; }
function prqOn_() { return String(cfg_('BRIDGE_PROFILE_QUEUE', '')) === '1'; }
function prqUrl_() {
  var u = String(cfg_('BRIDGE_PROFILE_URL', '') || '').trim();
  if (/^(off|0|خاموش)$/i.test(u)) return '';
  if (brPilotOrigin_() === null && u && u.indexOf('https://bridge.tajrobeh.life/') !== 0) return '';
  return brScopedUrl_(PRQ_URL_DEF, u);
}
function prqKey_(chat, field, at) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(chat) + '|' + field + '|' + at, Utilities.Charset.UTF_8);
  return brHex_(d).slice(0, 32);
}
/* آیتم‌های تغییر: فقط فیلدهای عوض‌شده؛ old از عکس‌فوری قبلی، new از ردیف هاب */
function prqItems_(v, snap, changed, chat, atMs) {
  var at = new Date(Number(atMs) || Date.now()).toISOString();
  return changed.map(function (k) {
    return { key: prqKey_(chat, k, at), telegramChatId: String(chat), fieldKey: k, oldValue: praS_(snap && snap.raw ? snap.raw[k] : ''), newValue: praS_(v[k]), at: at };
  });
}
function prqHttp_(method, url, body, headers) {
  if (prqDry_()) { (TG_MEM['prq:reqs'] = TG_MEM['prq:reqs'] || []).push({ m: method, url: url, body: body, h: headers }); var r = TG_MEM[method === 'get' ? 'prq:getresp' : 'prq:resp'] || { code: 200, text: '{}' }; return typeof r === 'function' ? r(body) : r; }
  try {
    var o = { method: method, headers: headers, muteHttpExceptions: true, followRedirects: false };
    if (body) { o.contentType = 'application/json'; o.payload = body; }
    var x = UrlFetchApp.fetch(url, o); return { code: x.getResponseCode(), text: x.getContentText() };
  } catch (e) { return { code: 0, text: '' }; }
}
/* پیشوند POST: legacy-profile-changes.v1 و GET: legacy-profile-changes-read.v1 (D6 ۲۱ آبان؛ امضای یکی روی دیگری پذیرفته نیست) */
function prqSign_(text, read) {
  var sec = typeof brHandoffSecret_ === 'function' ? brHandoffSecret_() : '';
  if (!sec) return null;
  var ts = String(Math.floor((prqDry_() && TG_MEM['prq:now'] ? Number(TG_MEM['prq:now']) : Date.now()) / 1000));
  var msg = (read ? 'legacy-profile-changes-read.v1:' : 'legacy-profile-changes.v1:') + ts + ':' + text;
  if (prqDry_()) (TG_MEM['prq:signed'] = TG_MEM['prq:signed'] || []).push(msg);
  return { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_(msg, sec) };
}
/* فقط هنگام باز کردن مستقیم سؤال شهر. شمارهٔ چت داخل نشانی یا لاگ نمی‌رود. */
function prqCityViewEnabled_() { return String(cfg_('BRIDGE_CONFIRMED_PROFILE_CITY', '')) === '1'; }
function prqCityWriteChats_() {
  if (!prqCityViewEnabled_()) return [];
  return String(cfg_('BRIDGE_CONFIRMED_PROFILE_CITY_WRITE_CHATS', '')).split(',').map(function (id) { return id.trim(); })
    .filter(function (id) { return /^[1-9][0-9]{0,18}$/.test(id); });
}
function prqCityWriteEnabled_(chat) { return prqCityWriteChats_().indexOf(String(chat)) >= 0; }
function prqConfirmedCity_(chat) {
  if (!prqCityViewEnabled_() || !/^[1-9][0-9]{0,18}$/.test(String(chat))) return null;
  var url = brScopedUrl_(PRQ_CITY_URL);
  if (!url) return null;
  var sec = brHandoffSecret_();
  if (!sec) return null;
  var ts = String(Math.floor((prqDry_() && TG_MEM['prq:now'] ? Number(TG_MEM['prq:now']) : Date.now()) / 1000));
  var msg = 'legacy-confirmed-profile-city.v1:' + ts + ':chatId=' + chat;
  var headers = { 'Tajrobeh-Chat-Id': String(chat), 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_(msg, sec) };
  var res = prqHttp_('get', url, '', headers);
  if (res.code !== 200 || res.text.length > 1024) return null;
  var data; try { data = JSON.parse(res.text); } catch (e) { return null; }
  if (!data || Object.keys(data).length !== 2 ||
      !(data.city === null || (typeof data.city === 'string' && data.city.length > 0 && data.city.length <= 100)) ||
      !(data.revision === null || (typeof data.revision === 'string' &&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(data.revision)))) return null;
  return { city: data.city, revision: data.revision };
}
function prqCityPrompt_(chat, draft, snapshot) {
  var confirmed = arguments.length > 2 ? snapshot : prqConfirmedCity_(chat);
  if (!confirmed) return '';
  var lines = ['شهر تأییدشده در بریج · ' + (confirmed.city === null ? 'ثبت نشده' : tgEsc_(confirmed.city))];
  if (draft && draft !== confirmed.city) lines.push('مقدار ذخیره‌شده در بات · ' + tgEsc_(draft));
  return lines.join('\n') + '\n\n';
}
/* مینی‌اپ فقط با برگهٔ امضاشدهٔ همان چت می‌تواند نسخه‌ای را که دیده بفرستد. */
function prqCityTicket_(chat, snapshot) {
  var key = brHandoffSecret_();
  if (!key || !snapshot) return '';
  var wire = brB64_(Utilities.newBlob(JSON.stringify([String(chat), snapshot.city, snapshot.revision, Date.now()])).getBytes());
  return wire + '.' + brSign_('profile-city-editor.v1:' + wire, key);
}
function prqReadCityTicket_(chat, ticket) {
  if (typeof ticket !== 'string' || ticket.length > 1024) return null;
  var parts = ticket.split('.'), key = brHandoffSecret_();
  if (!key || parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) ||
      !tgSafeEq_(parts[1], brSign_('profile-city-editor.v1:' + parts[0], key))) return null;
  try {
    var payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0] + '==='.slice((parts[0].length + 3) % 4))).getDataAsString());
    var now = Date.now();
    if (!Array.isArray(payload) || payload.length !== 4 || payload[0] !== String(chat) ||
        !Number.isSafeInteger(payload[3]) || payload[3] > now || now - payload[3] > 30 * 60000) return null;
    return { city: payload[1], revision: payload[2], at: payload[3] };
  } catch (e) { return null; }
}
function prqCityItem_(chat, snapshot, text) {
  var proposal = JSON.stringify([snapshot.revision, snapshot.city, text]);
  return { key: prqKey_(chat, 'city-edit.v1', proposal), telegramChatId: String(chat), fieldKey: 'city',
    oldValue: snapshot.city, newValue: text, at: new Date(snapshot.at || Date.now()).toISOString(),
    expectedCityRevision: snapshot.revision };
}
function prqSendCity_(chat, item) {
  var receipt = prqPost_([item]);
  if (receipt.state !== 'ok') return { ok: false, error: 'unknown' };
  var result = receipt.by[item.key];
  if (result.result !== 'Created' && result.result !== 'Existing') return { ok: false, error: result.reason || 'rejected' };
  var pending = {};
  pending[item.key] = { c: String(chat), f: 'city', t: Date.now() };
  prqPendPut_(pending);
  prqRememberCity_(chat, item);
  return { ok: true, status: 'Queued' };
}
function prqRememberCity_(chat, item) {
  var property = 'PRQ_CITY_LAST_' + chat, props = prqProps_(), time = Date.parse(item.at);
  var lock = prqDry_() ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(250)) return;
  try {
    var previous = prqReadPendingJson_(props.getProperty(property));
    if (previous && previous.at > time) return;
    var tracked = {};
    tracked[property] = JSON.stringify({ key: item.key, at: time });
    props.setProperties(tracked);
  } finally { if (lock) lock.releaseLock(); }
}
function prqCityStatus_(chat) {
  var value = prqProps_().getProperty('PRQ_CITY_LAST_' + chat);
  var tracked = prqReadPendingJson_(value);
  var key = tracked ? tracked.key : value;
  if (!key || !/^[a-f0-9]{32}$/.test(key)) return null;
  var url = prqUrl_(), query = 'keys=' + key, headers = prqSign_(query, true);
  if (!url || !headers) return 'Unknown';
  var res = prqHttp_('get', url + '?' + query, '', headers);
  if (res.code !== 200 || res.text.length > 2048) return 'Unknown';
  try {
    var data = JSON.parse(res.text);
    var item = data.items.length === 1 ? data.items[0] : null;
    return item && item.key === key && ['Pending', 'Published', 'Rejected', 'Failed', 'RolledBack'].indexOf(item.status) >= 0
      ? item.status : 'Unknown';
  } catch (e) { return 'Unknown'; }
}
/* همان برداشت و متن در تلاش دوباره حفظ می‌شود. هیچ تغییر محلی از این مسیر منتشر نمی‌شود. */
function prqSubmitCity_(chat, st, text) {
  var source = st.cityReview;
  var refresh = { inline_keyboard: [[{ text: 'بازخوانی شهر', callback_data: 'pq:f:city' }]] };
  if (!st.cityWrite && !source) {
    return tgSend_(chat, 'برای ثبت تغییر، ابتدا شهر را از بریج بازخوانی کنید.', refresh);
  }
  if (!st.cityWrite) {
    if (text.length > 100) return tgSend_(chat, 'نام شهر را تا ۱۰۰ نویسه بنویسید.');
    if (text === source.city) return tgSend_(chat, 'شهر همان مقدار تأییدشده است.');
    st.cityWrite = prqCityItem_(chat, source, text);
    tgPqSet_(chat, st);
  }
  var item = st.cityWrite;
  var retry = { inline_keyboard: [[{ text: 'بررسی دوبارهٔ همین درخواست', callback_data: 'pq:city_retry' }]] };
  if (text && text !== item.newValue) return tgSend_(chat, 'ابتدا نتیجهٔ درخواست قبلی شهر را بررسی کنید.', retry);
  var result = prqSendCity_(chat, item);
  if (result.error === 'unknown') return tgSend_(chat, 'هنوز رسید بریج نرسیده است. همان درخواست را دوباره بررسی کنید.', retry);
  if (result.ok) {
    tgDel_('pq', chat);
    return tgSend_(chat, 'درخواست تغییر شهر در بریج ثبت شد. بعد از انتشار، مقدار تأییدشده به‌روز می‌شود.');
  }
  delete st.cityWrite;
  st.cityReview = null;
  tgPqSet_(chat, st);
  return tgSend_(chat, result.error === 'revision-conflict'
    ? 'شهر از زمان باز کردن فرم تغییر کرده است. مقدار تازه را بازخوانی کنید.'
    : 'درخواست شهر ثبت نشد. شهر را دوباره بازخوانی کنید.', refresh);
}
/* ← {state:'ok'|'skip'|'fail', by:{key:{result,reason}}}. ok = رسید ۲۰۰ و همهٔ key ها در رسید. تلاش دوباره فقط برای خطای انتقال (fail). */
function prqPost_(items) {
  if (!items.length) return { state: 'ok', by: {} };
  var url = prqUrl_(); if (!url) return { state: 'skip', by: {} };
  var by = {}, chunks = [], i;
  for (i = 0; i < items.length; i += 100) chunks.push(items.slice(i, i + 100));   /* سقف قرارداد ۲۰۰ آیتم و ۲۵۶ کیلوبایت */
  for (i = 0; i < chunks.length; i++) {
    var body = JSON.stringify({ items: chunks[i] }), h = prqSign_(body);
    if (!h) return { state: 'skip', by: by };
    var r = prqHttp_('post', url, body, h);
    if (r.code === 401) { try { tgErr_('prqPost_', 'امضا یا ساعت رد شد (۴۰۱)'); } catch (e0) {} return { state: 'fail', by: by }; }
    if (r.code !== 200) return { state: 'fail', by: by };
    var rec; try { rec = JSON.parse(r.text); } catch (e) { return { state: 'fail', by: by }; }
    var expected = new Set(chunks[i].map(function (item) { return item.key; }));
    var versioned = new Set(chunks[i].filter(function (item) {
      return Object.prototype.hasOwnProperty.call(item, 'expectedCityRevision');
    }).map(function (item) { return item.key; }));
    var results = ['Created', 'Existing', 'Unmatched', 'Ambiguous', 'Rejected'];
    if (!rec || !Array.isArray(rec.items)) return { state: 'fail', by: by };
    for (var k = 0; k < rec.items.length; k++) {
      var item = rec.items[k];
      if (!item || results.indexOf(item.result) < 0 || !expected.delete(item.key) ||
          (versioned.has(item.key) && item.versioned !== true)) return { state: 'fail', by: by };
      by[item.key] = { result: item.result, reason: String(item.reason || '') };
    }
    if (expected.size) return { state: 'fail', by: by };
  }
  return { state: 'ok', by: by };
}
function prqProps_() {
  if (!prqDry_()) return PropertiesService.getScriptProperties();
  var store = TG_MEM['prq:props'] = TG_MEM['prq:props'] || {};
  return {
    getProperty: function (key) { return store[key] || null; },
    getProperties: function () { return Object.assign({}, store); },
    setProperties: function (values) { Object.assign(store, values); },
    deleteProperty: function (key) { delete store[key]; }
  };
}
function prqPendGet_() {
  var props = prqProps_(), stored = props.getProperties(), pend = Object.create(null);
  var legacy = prqReadPendingJson_(stored.PRQ_PEND);
  if (legacy) {
    prqPendPut_(legacy);
    props.deleteProperty('PRQ_PEND');
    stored = props.getProperties();
  }
  Object.keys(stored).forEach(function (key) {
    if (key.indexOf(PRQ_PENDING_PREFIX) !== 0) return;
    var id = key.slice(PRQ_PENDING_PREFIX.length), record = prqReadPendingJson_(stored[key]);
    if (/^[A-Za-z0-9_-]{1,128}$/.test(id) && record && record.c && record.f) pend[id] = record;
  });
  return pend;
}
function prqReadPendingJson_(value) {
  if (!value) return null;
  try {
    var parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (e) { return null; }
}
function prqPendPut_(o) {
  var props = prqProps_(), values = {};
  Object.keys(o).forEach(function (key) {
    var property = PRQ_PENDING_PREFIX + key;
    if (!props.getProperty(property)) values[property] = JSON.stringify(o[key]);
  });
  if (Object.keys(values).length) props.setProperties(values);
}
/* جای praAutoOne_ وقتی کلید روشن است؛ همان شکل خروجی. Rejected با دلیل شناخته‌شده ← همان پیام و مقدار قبلیِ همیشگی به درمانگر. */
function prqOne_(r) {
  var v = r.v, now = praNow_(), id = String(v.id || '');
  if (/نمی‌رود/.test(String(v.status || ''))) { tgPqPut_(id, { rstamp: String(now) }); return { state: 'blocked', bad: {}, changed: [] }; }
  var chat = praMemberChat_(v);
  if (!chat) { tgPqPut_(id, { rstamp: String(now), review: tgPqNow_() + ' · بی چت؛ به پل نرفت' }); return { state: 'none', bad: {}, changed: [] }; }
  var snap = praJ_(v.pub_snap), g = praGuard_(v, snap), items = prqItems_(v, snap, g.changed, chat, tgPrStamp_(v) || now);
  var res = prqPost_(items);
  if (res.state !== 'ok') return { state: res.state === 'skip' ? 'none' : 'fail', ok: false, bad: {}, changed: g.changed };
  var put = {}, bad = {}, notes = [], pend = {};
  items.forEach(function (it) {
    var x = res.by[it.key] || {}, f = it.fieldKey;
    if (x.result === 'Rejected' && PRA_WHY[x.reason]) { bad[f] = x.reason; put[f] = it.oldValue; }
    else if (x.result === 'Rejected') notes.push(praLabel_(f) + ': پل ردش کرد (' + (x.reason || '-') + ')');
    else if (x.result === 'Unmatched') notes.push('چت به درمانگری وصل نیست');
    else if (x.result === 'Ambiguous') notes.push('چت به بیش از یک درمانگر وصل است');
    else if (x.result === 'Created' || x.result === 'Existing') {
      pend[it.key] = { c: String(chat), f: f, t: now };
    }
  });
  if (Object.keys(pend).length) prqPendPut_(pend);
  put.pub_snap = JSON.stringify(praSnapOf_(Object.assign({}, v, put), now));
  put.rstamp = String(now); put.notified = String(tgPrStamp_(v));
  put.review = tgPqNow_() + ' · به صف پل رفت' + (notes.length ? ' · ' + notes.join(' · ') : '');
  put.guard_note = Object.keys(bad).map(function (k) { return praLabel_(k) + ': ' + (PRA_WHY[bad[k]] || bad[k]); }).join(' · ');
  tgPqPut_(id, put);
  if (Object.keys(bad).length) { try { tgSend_(chat, praBadText_(bad, items.length > Object.keys(bad).length), praBadKb_(bad)); } catch (eM) { tgErr_('prqOne_ پیام', eM); } }
  return { state: items.length ? 'pub' : 'none', ok: true, bad: bad, changed: g.changed };
}
/* هر ≥۳۰ دقیقه یک دسته با چرخش کلیدها. وضعیت نامعلوم یا شکست پردازش برای پیگیری نگه داشته می‌شود. */
function prqPoll_() {
  if (!prqOn_() && !prqCityWriteChats_().length) return 0;
  var url = prqUrl_(); if (!url) return 0;
  var now = praNow_(), props = prqProps_();
  var lock = prqDry_() ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(1)) return 0;
  var pend, keys = [], q = 'keys=', h;
  try {
    if (now - Number(props.getProperty('PRQ_POLL_AT') || 0) < 30 * 60000) return 0;
    pend = prqPendGet_();
    var ordered = Object.keys(pend).sort(), cursor = props.getProperty('PRQ_POLL_CURSOR') || '';
    var start = ordered.findIndex(function (key) { return key > cursor; });
    if (start < 0) start = 0;
    for (var i = 0; i < Math.min(ordered.length, 100); i++) {
      var key = ordered[(start + i) % ordered.length];
      var appended = (keys.length ? ',' : '') + key;
      if (url.length + 1 + q.length + appended.length > PRQ_STATUS_URL_LIMIT) break;
      q += appended;
      keys.push(key);
    }
    if (!keys.length || !(h = prqSign_(q, true))) return 0;
    props.setProperties({ PRQ_POLL_AT: String(now), PRQ_POLL_CURSOR: keys[keys.length - 1] });
  } finally { if (lock) lock.releaseLock(); }
  var r = prqHttp_('get', url + '?' + q, '', h);
  if (r.code !== 200) return 0;
  var rec; try { rec = JSON.parse(r.text); } catch (e) { return 0; }
  var expected = new Set(keys);
  var statuses = ['Pending', 'Published', 'Rejected', 'Failed', 'RolledBack', 'Unknown'];
  if (!rec || !Array.isArray(rec.items) || rec.items.length !== keys.length ||
    !rec.items.every(function (item) { return item && statuses.indexOf(item.status) >= 0 && expected.delete(item.key); })) return 0;
  var n = 0, stale = false;
  rec.items.forEach(function (x) {
    var p = pend[x.key];
    if (x.status === 'Rejected') {
      try { var bad = {}; bad[p.f] = 'x'; tgSend_(p.c, '🙏 ممنون از به‌روزرسانی. بخش «' + praLabel_(p.f) + '» از پروفایل شما منتشر نشد و نسخهٔ قبلی همین بخش روی سایت ماند. با دکمهٔ زیر همان پرسش دوباره باز می‌شود.', praBadKb_(bad)); n++; } catch (eN) {}
    }
    if (['Rejected', 'Published', 'RolledBack'].indexOf(x.status) >= 0) props.deleteProperty(PRQ_PENDING_PREFIX + x.key);
    else if (now - (p.t || 0) > 3 * 86400000) stale = true;
  });
  if (stale) tgErr_('prqPoll_', 'تغییر پروفایل بیش از سه روز بی‌نتیجه مانده است');
  return n;
}
function prqTests() {
  var out = [], pass = 0, fail = 0;
  function ok(n, c) { c ? pass++ : fail++; out.push((c ? '✅ ' : '❌ ') + n); }
  var kD = TG_DRY, kM = TG_MEM, kC = TG_CFG_, kO = TG_OUTBOX;
  TG_DRY = true; TG_MEM = { 'br:token': 'tok' }; TG_CFG_ = {}; TG_OUTBOX = [];
  var rec = function (by) { return function (body) { var its = JSON.parse(body).items; return { code: 200, text: JSON.stringify({ received: its.length, items: its.map(function (x) { return { key: x.key, result: (by && by[x.key]) || 'Created', reason: '' }; }) }) }; }; };
  try {
    var snap = { raw: { title: 'قدیم', headline: 'جمله', method: '' } }, v = { title: 'جدید', headline: 'جمله', method: 'روش تازه' };
    var it = prqItems_(v, snap, ['title', 'method'], 901, Date.UTC(2026, 10, 15, 6, 0));
    ok('صف پل: فقط فیلد عوض‌شده با قدیم و جدید و at ISO', it.length === 2 && it[0].fieldKey === 'title' && it[0].oldValue === 'قدیم' && it[0].newValue === 'جدید' && it[1].oldValue === '' && /^2026-11-15T06:00:00/.test(it[0].at) && it[0].telegramChatId === '901');
    ok('صف پل: key ایدمپوتنت و ثابت، هر فیلد جدا', it[0].key === prqItems_(v, snap, ['title'], 901, Date.UTC(2026, 10, 15, 6, 0))[0].key && it[0].key !== it[1].key && it[0].key.length === 32);
    ok('صف پل: کلید خاموش', prqOn_() === false);
    ok('شهر تأییدشده: کلید خاموش، بدون تماس شبکه', prqConfirmedCity_('901') === null && !TG_MEM['prq:reqs']);
    TG_CFG_ = { BRIDGE_CONFIRMED_PROFILE_CITY: '1' };
    TG_MEM['prq:now'] = Date.UTC(2026, 10, 15, 6, 0);
    TG_MEM['prq:getresp'] = { code: 200, text: JSON.stringify({ city: 'شهر نمونه', revision: null }) };
    var cityPrompt = prqCityPrompt_('901', 'پیش‌نویس <نمونه>'), cityCall = TG_MEM['prq:reqs'][0];
    ok('شهر تأییدشده: فقط درخواست مستقیم، امضا با دامنه‌ جدا و شناسه در سرآیند', cityCall.url === PRQ_CITY_URL &&
       cityCall.h['Tajrobeh-Chat-Id'] === '901' &&
       cityCall.h['Tajrobeh-Signature'] === brSign_('legacy-confirmed-profile-city.v1:' + cityCall.h['Tajrobeh-Timestamp'] + ':chatId=901', brHandoffSecret_()));
    ok('شهر تأییدشده: مقدار بریج از پیش‌نویس پاک‌شده برای نمایش جداست', /شهر نمونه/.test(cityPrompt) && /پیش‌نویس &lt;نمونه&gt;/.test(cityPrompt));
    TG_MEM['prq:getresp'] = { code: 200, text: '{"city":null,"revision":null}' };
    ok('شهر تأییدشده: مقدار تهی از قطع ارتباط متمایز است', /ثبت نشده/.test(prqCityPrompt_('901', '')));
    TG_MEM['prq:getresp'] = { code: 503, text: '' };
    ok('شهر تأییدشده: در قطعی سؤال محلی همچنان باز می‌شود', prqCityPrompt_('901', 'شهر قدیم') === '');
    TG_CFG_ = { BRIDGE_CONFIRMED_PROFILE_CITY: '1', BRIDGE_CONFIRMED_PROFILE_CITY_WRITE_CHATS: '901' };
    ok('ثبت نسخه‌دار فقط برای چت پایلوت', prqCityWriteEnabled_('901') && !prqCityWriteEnabled_('902'));
    var cityState = { cityReview: { city: 'شهر بریج', revision: null } };
    var attempted = [];
    TG_MEM['prq:resp'] = function (body) {
      attempted.push(body);
      var item = JSON.parse(body).items[0];
      return { code: 200, text: JSON.stringify({ items: [{ key: item.key, result: 'Existing', versioned: attempted.length > 1 }] }) };
    };
    prqSubmitCity_('901', cityState, 'شهر تازه');
    var transmitted = JSON.parse(attempted[0]).items[0];
    ok('ثبت نسخه‌دار: پاسخ قدیمی را رسید نمی‌داند و نسخهٔ نخست را تهی صریح می‌فرستد',
       transmitted.oldValue === 'شهر بریج' && transmitted.expectedCityRevision === null &&
       !!tgPqGet_('901').cityWrite && !prqPendGet_()[transmitted.key]);
    prqSubmitCity_('901', tgPqGet_('901'), '');
    ok('ثبت نسخه‌دار: بازپخش همان بدنه و ثبت کارِ پیگیری پس از رسید معتبر',
       attempted[0] === attempted[1] && prqPendGet_()[transmitted.key].f === 'city' && !tgGetVal_('pq', '901'));
    prqProps_().deleteProperty(PRQ_PENDING_PREFIX + transmitted.key);
    TG_MEM['prq:reqs'] = [];
    delete TG_MEM['prq:getresp'];

    TG_CFG_ = { BRIDGE_PROFILE_QUEUE: '1' };
    TG_MEM['pra:now'] = TG_MEM['prq:now'] = Date.UTC(2026, 10, 15, 6, 0);
    TG_MEM['prq:resp'] = rec({});
    var r1 = prqPost_(it), q0 = TG_MEM['prq:reqs'][0];
    ok('صف پل: مسیر Legacy نهایی، امضای تازه، بدنهٔ items، رسید Created', r1.state === 'ok' && q0.url === 'https://bridge.tajrobeh.life/api/v2/legacy/bot-profile-changes' && q0.m === 'post' && /^v1=/.test(q0.h['Tajrobeh-Signature']) && r1.by[it[0].key].result === 'Created');
    TG_MEM['prq:resp'] = { code: 500, text: '' };
    ok('صف پل: ۵xx، ۴۰۱ یا ۴۰۴ (مسیر بسته تا روشن شدن کلید پل) یعنی fail و تیک بعد دوباره', prqPost_(it).state === 'fail' && (TG_MEM['prq:resp'] = { code: 401, text: '' }) && prqPost_(it).state === 'fail');
    TG_MEM['prq:resp'] = function (body) { var its = JSON.parse(body).items.slice(1); return { code: 200, text: JSON.stringify({ items: its.map(function (x) { return { key: x.key, result: 'Created' }; }) }) }; };
    ok('صف پل: رسیدی که یک key را ندارد یعنی fail', prqPost_(it).state === 'fail');
    function receipt(items) { return { code: 200, text: JSON.stringify({ items: items }) }; }
    var accepted = it.map(function (item) { return { key: item.key, result: 'Created' }; });
    ok('صف پل: پاسخ بدشکل، نتیجهٔ ناشناخته و کلید تکراری یا بی‌ربط معتبر نیست',
      [receipt({}), receipt([accepted[0], { key: it[1].key, result: 'Other' }]),
        receipt([accepted[0], accepted[0], accepted[1]]), receipt(accepted.concat([{ key: 'other', result: 'Created' }]))]
        .every(function (response) { TG_MEM['prq:resp'] = response; return prqPost_(it).state === 'fail'; }));
    var oldProfile = { id: 'ther:sample', chat: '901', title: 'عنوان قبلی', stamp: String(TG_MEM['prq:now']) };
    var edited = Object.assign({}, oldProfile, { title: 'عنوان تازه', pub_snap: JSON.stringify(praSnapOf_(oldProfile, TG_MEM['prq:now'])) });
    TG_MEM.pqrows = { 'ther:sample': edited };
    var recoveredKey = prqItems_(edited, praJ_(edited.pub_snap), ['title'], '901', TG_MEM['prq:now'])[0].key;
    var attempt = 0;
    TG_MEM['prq:resp'] = function () {
      return attempt++ === 0 ? { code: 0, text: '' } : receipt([{ key: recoveredKey, result: 'Existing' }]);
    };
    var lost = prqOne_({ v: edited }), recovered = prqOne_({ v: edited });
    ok('صف پل: رسید ازدست‌رفته و پاسخ Existing همان ویرایش را وارد پیگیری وضعیت می‌کند',
      lost.state === 'fail' && recovered.ok && prqPendGet_()[recoveredKey].c === '901');
    TG_MEM['prq:resp'] = rec({}); TG_MEM['prq:reqs'] = [];
    var many = []; for (var i = 0; i < 250; i++) many.push({ key: 'k' + i, telegramChatId: '1', fieldKey: 'f', oldValue: '', newValue: 'x', at: 'a' });
    ok('صف پل: ۲۵۰ آیتم در ۳ فراخوانی (سقف ۲۰۰)', prqPost_(many).state === 'ok' && TG_MEM['prq:reqs'].length === 3);
    ok('صف پل: بی تغییر چیزی نمی‌فرستد', prqPost_([]).state === 'ok' && TG_MEM['prq:reqs'].length === 3);
    TG_CFG_ = { BRIDGE_PROFILE_QUEUE: '1', BRIDGE_PROFILE_URL: 'https://evil.example/x' };
    ok('صف پل: آدرس غیر bridge.tajrobeh.life رد می‌شود', prqUrl_() === '' && prqPost_(it).state === 'skip');
    TG_CFG_ = { BRIDGE_PROFILE_QUEUE: '1' };
    TG_MEM['prq:reqs'] = []; TG_OUTBOX = [];
    TG_MEM['prq:props'] = {};
    prqPendPut_({ A: { c: '901', f: 'title', t: TG_MEM['prq:now'] }, B: { c: '902', f: 'method', t: TG_MEM['prq:now'] }, C: { c: '903', f: 'title', t: TG_MEM['prq:now'] } });
    TG_MEM['prq:getresp'] = { code: 200, text: JSON.stringify({ items: [{ key: 'A', status: 'Rejected' }, { key: 'B', status: 'Published' }, { key: 'C', status: 'Failed' }] }) };
    var n = prqPoll_(), q1 = TG_MEM['prq:reqs'][0];
    ok('خوانش وضعیت: GET با keys امضاشده، Rejected یک پیام، Published حذف، Failed می‌ماند', n === 1 && q1.m === 'get' && /\?keys=A,B,C$/.test(q1.url) && Object.keys(prqPendGet_()).join() === 'C' && TG_OUTBOX.some(function (x) { return x.kind === 'msg' && String(x.chat) === '901' && /منتشر نشد/.test(x.text); }));
    ok('امضا: GET با پیشوند read جدا، POST با پیشوند خودش', (TG_MEM['prq:signed'] || []).some(function (m) { return /^legacy-profile-changes\.v1:\d+:\{/.test(m); }) && (TG_MEM['prq:signed'] || []).some(function (m) { return /^legacy-profile-changes-read\.v1:\d+:keys=A,B,C$/.test(m); }));
    ok('خوانش وضعیت: دو بار پشت سر هم نه (۳۰ دقیقه)', prqPoll_() === 0 && TG_MEM['prq:reqs'].length === 1);
    ok('خوانش وضعیت: متن پیام خط تیرهٔ وسط جمله ندارد', !/[—–]/.test(TG_OUTBOX.map(function (x) { return x.text || ''; }).join(' ')));
    var backlog = {};
    for (var j = 0; j < 340; j++) backlog[j.toString(16).padStart(32, '0')] = { c: '901', f: 'title', t: TG_MEM['pra:now'] };
    var legacyEntry = { Legacy: { c: '902', f: 'method', t: TG_MEM['pra:now'] } };
    TG_MEM['prq:props'] = { PRQ_PEND: JSON.stringify(legacyEntry) };
    prqPendPut_(backlog);
    var props = prqProps_();
    props.setProperties({ PRQ_PENDING_broken: 'not-json' });
    var migrated = prqPendGet_();
    ok('۳۴۰ کلید تازه و دادهٔ قدیمی در خوانش صف می‌مانند و ورودی خراب بقیه را نمی‌بندد',
      Object.keys(migrated).length === 341 && migrated.Legacy.f === 'method' && !props.getProperty('PRQ_PEND'));
    var visited = new Set(), urlsFit = true, attempts = 0;
    TG_MEM['prq:getresp'] = function () {
      var url = TG_MEM['prq:reqs'][TG_MEM['prq:reqs'].length - 1].url;
      urlsFit = urlsFit && url.length <= PRQ_STATUS_URL_LIMIT;
      var keys = url.split('?keys=')[1].split(',');
      keys.forEach(function (key) { visited.add(key); });
      if (attempts++ === 0) return receipt([{ key: keys[0], status: 'Published' }]);
      return receipt(keys.map(function (key) { return { key: key, status: 'Unknown' }; }));
    };
    TG_MEM['pra:now'] += 4 * 86400000;
    for (var a = 0; a < 6; a++) {
      prqPoll_();
      TG_MEM['pra:now'] += 30 * 60000;
    }
    ok('خوانش صف با نشانی کوتاه در تمام دسته‌ها می‌چرخد و پاسخ ناقص یا Unknown را نهایی نمی‌گیرد',
      urlsFit && visited.size === 341 && Object.keys(prqPendGet_()).length === 341);
  } finally { TG_DRY = kD; TG_MEM = kM; TG_CFG_ = kC; TG_OUTBOX = kO; }
  Logger.log(out.join('\n'));
  return { pass: pass, fail: fail, text: out.filter(function (l) { return l.indexOf('❌') === 0; }).join('\n') };
}

/* !164: independent, versioned education contract; default off. Never falls back to legacy degree writes. */
var PRQ_EDUCATION_URL = 'https://bridge.tajrobeh.life/api/v2/legacy/bot-confirmed-profile-field/education';
function prqEducationEnabled_() { return String(cfg_('BRIDGE_CONFIRMED_PROFILE_EDUCATION', '')) === '1'; }
function prqEducationGuid_(v) { return typeof v === 'string' && v !== '00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v); }
function prqEducationValue_(v) { return v === null || (typeof v === 'string' && v.length <= 200); }
function prqEducationHeaders_(chat, purpose, payload, timestamp) {
  var secret = brHandoffSecret_();
  if (!secret || !/^[1-9][0-9]{0,18}$/.test(String(chat))) return null;
  var ts = timestamp || String(Math.floor(Date.now() / 1000));
  return { 'Tajrobeh-Chat-Id': String(chat), 'Tajrobeh-Timestamp': ts,
    'Tajrobeh-Signature': brSign_(purpose + ts + ':' + payload, secret) };
}
function prqEducationRead_(chat) {
  if (!prqEducationEnabled_()) return { ok: false, error: 'disabled' };
  var url = brScopedUrl_(PRQ_EDUCATION_URL);
  var headers = prqEducationHeaders_(chat, 'legacy-profile-education-read.v1:', 'chatId=' + chat);
  if (!url || !headers) return { ok: false, error: 'unavailable' };
  var response = prqHttp_('get', url, '', headers), value;
  if (response.code !== 200 || response.text.length > 4096) return { ok: false, error: 'unavailable' };
  try { value = JSON.parse(response.text); } catch (e) { return { ok: false, error: 'invalid_receipt' }; }
  if (!value || Object.keys(value).length !== 4 || value.field !== 'education' ||
      !prqEducationGuid_(value.providerUserId) || !prqEducationValue_(value.value) ||
      !(value.revision === null || prqEducationGuid_(value.revision))) return { ok: false, error: 'invalid_receipt' };
  return { ok: true, snapshot: value };
}
function prqEducationItem_(chat, snapshot, value) {
  if (!snapshot || snapshot.field !== 'education' || !prqEducationGuid_(snapshot.providerUserId) ||
      !prqEducationValue_(snapshot.value) || !prqEducationValue_(value) ||
      !(snapshot.revision === null || prqEducationGuid_(snapshot.revision))) return null;
  var body = { field: 'education', expectedProviderUserId: snapshot.providerUserId,
    expectedRevision: snapshot.revision, expectedValue: snapshot.value, value: value };
  body.key = prqKey_(chat, 'education-edit.v1', JSON.stringify(body));
  return body;
}
function prqEducationReceipt_(response, key) {
  var item;
  if (response.code !== 200 && response.code !== 202) return null;
  if (response.text.length > 4096) return null;
  try { item = JSON.parse(response.text); } catch (e) { return null; }
  if (!item || Object.keys(item).length !== 4 || item.key !== key || item.field !== 'education' ||
      !prqEducationGuid_(item.requestId) || ['pending', 'approved', 'rejected', 'published'].indexOf(item.state) < 0) return null;
  return item;
}
function prqEducationResult_(chat, key) {
  if (!prqEducationEnabled_() || !/^[A-Za-z0-9_-]{1,96}$/.test(String(key))) return { ok: false, error: 'unavailable' };
  var url = brScopedUrl_(PRQ_EDUCATION_URL), payload = 'chatId=' + chat + '\nkey=' + key;
  var headers = prqEducationHeaders_(chat, 'legacy-profile-education-result.v1:', payload);
  if (!url || !headers) return { ok: false, error: 'unavailable' };
  var response = prqHttp_('get', url + '/requests/' + key, '', headers);
  if (response.code === 404) return { ok: false, error: 'not_found' };
  var receipt = prqEducationReceipt_(response, key);
  return receipt ? { ok: true, receipt: receipt } : { ok: false, error: 'unknown' };
}
function prqEducationIntentSet_(props, property, expected, next) {
  var lock = prqDry_() ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(250)) return false;
  try {
    if (props.getProperty(property) !== expected) return false;
    if (next === null) props.deleteProperty(property);
    else { var saved = {}; saved[property] = next; props.setProperties(saved); }
    return true;
  } finally { if (lock) lock.releaseLock(); }
}
function prqEducationSubmit_(chat, item) {
  if (!prqEducationEnabled_() || !item || !/^[a-f0-9]{32}$/.test(String(item.key))) return { ok: false, error: 'unavailable' };
  var rebuilt = prqEducationItem_(chat, { field: item.field, providerUserId: item.expectedProviderUserId,
    value: item.expectedValue, revision: item.expectedRevision }, item.value);
  if (!rebuilt || JSON.stringify(rebuilt) !== JSON.stringify(item)) return { ok: false, error: 'invalid_request' };
  var property = 'PRQ_EDUCATION_INTENT_' + chat, props = prqProps_(), previous = props.getProperty(property);
  if (previous) {
    if (previous !== JSON.stringify(item)) {
      var old; try { old = JSON.parse(previous); } catch (e) { return { ok: false, error: 'unknown' }; }
      var oldResult = prqEducationResult_(chat, old.key);
      if (!oldResult.ok || ['published', 'rejected'].indexOf(oldResult.receipt.state) < 0) return { ok: false, error: 'pending_request' };
    } else {
      var result = prqEducationResult_(chat, item.key);
      if (result.ok || result.error !== 'not_found') return result;
    }
  }
  // Recheck identity even when both providers have a confirmed empty baseline.
  var fresh = prqEducationRead_(chat);
  if (!fresh.ok) return fresh;
  if (fresh.snapshot.providerUserId !== item.expectedProviderUserId || fresh.snapshot.revision !== item.expectedRevision ||
      fresh.snapshot.value !== item.expectedValue) return { ok: false, error: 'revision_conflict' };
  var url = brScopedUrl_(PRQ_EDUCATION_URL), body = JSON.stringify(item);
  var headers = prqEducationHeaders_(chat, 'legacy-profile-education-submit.v1:', 'chatId=' + chat + '\n' + body);
  if (!url || !headers) return { ok: false, error: 'unavailable' };
  // Keep the exact intent before network I/O, and never replace a concurrent edit.
  if (!prqEducationIntentSet_(props, property, previous, body)) return { ok: false, error: 'pending_request' };
  var response = prqHttp_('post', url + '/requests', body, headers);
  var receipt = prqEducationReceipt_(response, item.key);
  if (receipt) return { ok: true, receipt: receipt };
  if (response.code !== 409) return { ok: false, error: 'unknown' };
  var readback = prqEducationResult_(chat, item.key);
  if (readback.ok) return readback;
  if (readback.error === 'not_found') {
    var current = prqEducationRead_(chat);
    if (current.ok && current.snapshot.providerUserId === item.expectedProviderUserId &&
        (current.snapshot.revision !== item.expectedRevision || current.snapshot.value !== item.expectedValue)) {
      prqEducationIntentSet_(props, property, body, null);
    }
  }
  return { ok: false, error: 'revision_conflict' };
}
function prqEducationEditorEnabled_(chat) {
  return prqEducationEnabled_() && String(cfg_('BRIDGE_CONFIRMED_PROFILE_EDUCATION_WRITE_CHATS', '')).split(',')
    .map(function (v) { return v.trim(); }).filter(function (v) { return /^[1-9][0-9]{0,18}$/.test(v); }).indexOf(String(chat)) >= 0;
}
function prqEducationPrepare_(chat, st) {
  if (!st.educationReview) {
    var result = prqEducationRead_(chat);
    if (!result.ok) return null;
    st.educationReview = result.snapshot;
    tgPqSet_(chat, st);
  }
  return 'تحصیلات تأییدشده در بریج · ' + (st.educationReview.value === null ? 'ثبت نشده' : tgEsc_(st.educationReview.value)) + '\n\n';
}
function prqEducationStatusKb_(retry) {
  var rows = [[{ text: 'وضعیت درخواست', callback_data: 'pq:education_status' }]];
  if (retry) rows.push([{ text: 'تلاش دوبارهٔ همین درخواست', callback_data: 'pq:education_retry' }]);
  rows.push([{ text: 'بازخوانی تحصیلات', callback_data: 'pq:f:degree' }]);
  return { inline_keyboard: rows };
}
function prqEducationFeedback_(chat, result) {
  var labels = { pending: 'درخواست تحصیلات ثبت شد؛ هنوز منتشر نشده است.', approved: 'درخواست تحصیلات تأیید شد؛ انتشار هنوز نهایی نشده است.',
    rejected: 'درخواست تحصیلات پذیرفته نشد. مقدار تأییدشده را بازخوانی کنید.', published: 'انتشار تحصیلات در بریج تأیید شد. مقدار فعلی را می‌توانید بازخوانی کنید.' };
  var text = result.ok ? labels[result.receipt.state] : result.error === 'revision_conflict'
    ? 'اطلاعات یا پیوند حساب تغییر کرده است. تحصیلات را دوباره بازخوانی کنید.'
    : result.error === 'pending_request' ? 'ابتدا وضعیت درخواست قبلی را بررسی کنید.' : 'هنوز نتیجهٔ قطعی نرسیده است. همین درخواست را پیگیری کنید.';
  return tgSend_(chat, text, prqEducationStatusKb_(!result.ok && ['unknown', 'not_found'].indexOf(result.error) >= 0));
}
function prqEducationAnswer_(chat, st, text) {
  if (!st.educationReview) return tgSend_(chat, 'ابتدا تحصیلات تأییدشده را بازخوانی کنید.', prqEducationStatusKb_(false));
  if (!text || text.length > 200) return tgSend_(chat, 'تحصیلات را تا ۲۰۰ نویسه بنویسید.');
  var item = prqEducationItem_(chat, st.educationReview, text);
  var result = prqEducationSubmit_(chat, item);
  prqEducationFeedback_(chat, result);
  // Pending is not a confirmed profile value. Do not write to legacy degree/site here.
  if (result.ok) return tgPqNext_(chat, st);
}
function prqEducationStatusAction_(chat, retry) {
  if (!prqEducationEditorEnabled_(chat)) return tgSend_(chat, 'این مسیر فعلاً در دسترس نیست.');
  var raw = prqProps_().getProperty('PRQ_EDUCATION_INTENT_' + chat), item;
  try { item = JSON.parse(raw || 'null'); } catch (e) { item = null; }
  if (!item || !/^[a-f0-9]{32}$/.test(String(item.key))) return tgSend_(chat, 'درخواستی برای پیگیری ثبت نشده است.');
  return prqEducationFeedback_(chat, retry ? prqEducationSubmit_(chat, item) : prqEducationResult_(chat, item.key));
}
function prqEducationTicket_(chat, snapshot) {
  var key = brHandoffSecret_();
  if (!key || !snapshot) return '';
  var wire = brB64_(Utilities.newBlob(JSON.stringify([String(chat), snapshot.providerUserId, snapshot.value, snapshot.revision, Date.now()])).getBytes());
  return wire + '.' + brSign_('profile-education-editor.v1:' + wire, key);
}
function prqReadEducationTicket_(chat, ticket) {
  if (typeof ticket !== 'string' || ticket.length > 4096) return null;
  var parts = ticket.split('.'), key = brHandoffSecret_();
  if (!key || parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) ||
      !tgSafeEq_(parts[1], brSign_('profile-education-editor.v1:' + parts[0], key))) return null;
  try {
    var data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0] + '==='.slice((parts[0].length + 3) % 4))).getDataAsString());
    if (!Array.isArray(data) || data.length !== 5 || data[0] !== String(chat) || !prqEducationGuid_(data[1]) ||
        !prqEducationValue_(data[2]) || !(data[3] === null || prqEducationGuid_(data[3])) ||
        !Number.isSafeInteger(data[4]) || data[4] > Date.now() || Date.now() - data[4] > 30 * 60000) return null;
    return { field: 'education', providerUserId: data[1], value: data[2], revision: data[3] };
  } catch (e) { return null; }
}
function tgPqApiEducation_(chat) {
  if (!prqEducationEditorEnabled_(chat) || !tgPqWho_(chat).ther) return { ok: false, error: 'noid' };
  var read = prqEducationRead_(chat);
  if (!read.ok) return read;
  var raw = prqProps_().getProperty('PRQ_EDUCATION_INTENT_' + chat), status = null, item;
  try { item = JSON.parse(raw || 'null'); } catch (e) { item = null; }
  if (item && item.key) { var result = prqEducationResult_(chat, item.key); status = result.ok ? result.receipt.state : 'unknown'; }
  return { ok: true, education: read.snapshot.value, ticket: prqEducationTicket_(chat, read.snapshot), status: status };
}
function tgPqApiSaveEducation_(chat, p) {
  var source = prqReadEducationTicket_(chat, p.educationTicket);
  if (!source) return { ok: false, error: 'refresh', msg: 'تحصیلات را دوباره بازخوانی کنید.' };
  var text = String(p.v == null ? '' : p.v).trim();
  if (p.skip || !text || text.length > 200 || tgOkBad_(text)) return { ok: false, error: 'bad', msg: 'تحصیلات را تا ۲۰۰ نویسه و بدون اطلاعات تماس بنویسید.' };
  if (text === source.value) return { ok: true, status: 'unchanged' };
  var result = prqEducationSubmit_(chat, prqEducationItem_(chat, source, text));
  return result.ok ? { ok: true, status: result.receipt.state } : result;
}

/* B16: پیش‌نمایش فقط‌خواندنیِ صفحهٔ تأییدشده و کارت‌های پیوندخورده. */
cfg_('BRIDGE_PUBLIC_PROFILE_PREVIEW', '');
cfg_('BRIDGE_PUBLIC_PROFILE_PUBLISH', '');
var PRQ_PUBLIC_PROFILE_URL = BR_ORIGIN_DEF + '/api/v2/legacy/bot-confirmed-public-profile-preview';
var PRQ_PUBLIC_PROFILE_FIELDS = {
  displayName: ['نام نمایشی', ['site_name'], 'display', 'name'],
  approach: ['رویکرد', ['site_sp', 'approach'], 'sp', 'sp'],
  topics: ['حوزه‌های کار', ['focus'], 'focus'],
  languages: ['زبان‌ها', ['langs'], 'langs'],
  city: ['شهر', ['site_city', 'city'], 'city', 'city'],
  country: ['کشور', [], 'country'],
  sessionModes: ['شیوهٔ جلسه', ['mode'], 'mode'],
  education: ['تحصیلات', ['degree'], 'degree'],
  bio: ['معرفی', [], 'bio']
};

function prqPublicPreviewEnabled_() {
  return String(cfg_('BRIDGE_PUBLIC_PROFILE_PREVIEW', '')) === '1';
}

function prqPublicValue_(raw) {
  if (typeof raw !== 'string') return null;
  var value = raw.trim();
  return value && value.length <= 4000 && !/[<>]/.test(value) && !tgOkBad_(value) ? value : null;
}

function prqPublicRevision_(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function prqPublicBridgeRead_(chat) {
  var url = brScopedUrl_(PRQ_PUBLIC_PROFILE_URL);
  var headers = prqEducationHeaders_(chat, 'legacy-confirmed-public-profile-preview.v1:', 'chatId=' + chat);
  if (!url || !headers) return null;
  var response = prqHttp_('get', url, '', headers);
  if (response.code !== 200 || response.text.length > 20000) return null;
  var value = praJ_(response.text);
  return value && prqEducationGuid_(value.providerUserId) && value.fields && value.fields.userId === value.providerUserId &&
    /^[A-Z]{2}$/.test(value.regionCode) && Number.isSafeInteger(value.pageId) && value.pageId > 0 &&
    prqPublicRevision_(value.revision) ? value : null;
}

function prqPublicHubPath_(url) {
  var match = /^https:\/\/tajrobeh\.life(\/team\/[^/?#\s]+)\/?$/i.exec(String(url || '').trim());
  if (!match) return '';
  try {
    var path = decodeURIComponent(match[1]) + '/';
    return /^\/team\/[^/\s?#]+\/$/.test(path) ? path : '';
  } catch (error) { return ''; }
}

function prqPublicProfilePreview_(selected) {
  if (!prqPublicPreviewEnabled_() || !selected || !selected.v) return { state: 'unavailable' };
  if (!selected.v.id) return { state: 'identity_conflict' };
  var requested = selected.v;
  var members = String(requested.chat || '').trim().split(/[,،;\s]+/).filter(Boolean);
  if (members.length !== 1 || !/^[1-9]\d{0,15}$/.test(members[0])) return { state: 'identity_conflict' };
  var chat = members[0];
  var rows = tgPrAll_().filter(function (row) {
    return String(row.v.chat || '').trim().split(/[,،;\s]+/).indexOf(chat) >= 0;
  });
  if (rows.length !== 1 || rows[0].v.id !== requested.id || rows[0].row !== selected.row)
    return { state: 'identity_conflict' };
  var v = rows[0].v;
  if (!/T/.test(v.roles || '') || /نمی‌رود/.test(v.status || '') || /فقط برای تیم/.test(v.consent || ''))
    return { state: 'not_public' };
  var hubPath = prqPublicHubPath_(v.page);
  if (!hubPath) return { state: 'page_unmapped' };
  var confirmed = prqPublicBridgeRead_(chat);
  if (!confirmed) return { state: 'bridge_unavailable' };
  var site;
  try { site = tgDir_('confirmed_profile_preview', { providerUserId: confirmed.providerUserId, pageId: confirmed.pageId, nonce: Utilities.getUuid() }); }
  catch (error) { return { state: 'site_unavailable' }; }
  if (!site || site.providerUserId !== confirmed.providerUserId || site.pageId !== confirmed.pageId ||
      site.path !== hubPath || !prqPublicRevision_(site.revision) || !site.values || !Array.isArray(site.cardPages))
    return { state: 'page_conflict' };

  var cards = [];
  for (var i = 0; i < site.cardPages.length; i++) {
    var page = site.cardPages[i];
    if (!page || !Number.isSafeInteger(page.pageId) || page.pageId <= 0 || !prqPublicRevision_(page.revision) ||
        !Array.isArray(page.cards) || ['matched', 'conflict'].indexOf(page.state) < 0 ||
        cards.some(function (item) { return item.pageId === page.pageId; })) return { state: 'page_conflict' };
    if (page.state === 'matched' && page.cards.length !== 1) return { state: 'page_conflict' };
    var card = page.state === 'matched' ? page.cards[0] : null;
    if (card && ['thc', 'p3', 'supc'].indexOf(card.kind) < 0) return { state: 'page_conflict' };
    cards.push({ pageId: page.pageId, revision: page.revision, state: page.state,
      label: prqPublicValue_(page.label), values: card ? card.values : null });
  }
  cards.sort(function (a, b) { return a.pageId - b.pageId; });
  var fields = Object.keys(PRQ_PUBLIC_PROFILE_FIELDS).map(function (key) {
    var field = PRQ_PUBLIC_PROFILE_FIELDS[key];
    var approved = prqPublicValue_(confirmed.fields[key]);
    var candidate = null;
    field[1].some(function (hubKey) { candidate = prqPublicValue_(v[hubKey]); return candidate !== null; });
    var published = field[2] ? prqPublicValue_(site.values[field[2]]) : null;
    return { key: key, label: field[0], candidate: candidate, approved: approved, page: published,
      state: !approved ? 'needs_confirmation' : !field[2] ? 'unmapped' :
        approved === published ? 'same' : (candidate && candidate !== approved ? 'source_conflict' : 'different'),
      cards: field[3] ? cards.map(function (entry) {
        var current = entry.values ? prqPublicValue_(entry.values[field[3]]) : null;
        return { pageId: entry.pageId, label: entry.label, current: current, state: entry.state === 'conflict' ? 'conflict' :
          current === null ? 'unobserved' : !approved ? 'needs_confirmation' : approved === current ? 'same' : 'different' };
      }) : [] };
  });
  var baseline = { bridge: confirmed.revision, page: site.revision, cards: cards.map(function (entry) {
    return [entry.pageId, entry.revision];
  }), hub: brHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
      JSON.stringify(fields.map(function (field) { return [field.key, field.candidate]; })), Utilities.Charset.UTF_8)) };
  return { state: 'preview', providerUserId: confirmed.providerUserId, pageId: confirmed.pageId, path: hubPath,
    region: confirmed.regionCode, baseline: baseline, fields: fields, cardCoverage: cards.length ? 'linked_only' : 'unknown' };
}

function prqPublicProfileText_(preview) {
  var errors = {
    unavailable: 'پیش‌نمایش در دسترس نیست.',
    not_public: 'این پروفایل برای انتشار عمومی مجاز نیست.',
    identity_conflict: 'شناسهٔ تلگرام این پروفایل در هاب یکتا نیست.',
    page_unmapped: 'نشانی صفحهٔ تیم روی ردیف هاب ثبت نشده یا معتبر نیست.',
    bridge_unavailable: 'بریج پروفایل عمومی تأییدشده و صفحهٔ یکتا را برنگرداند.',
    site_unavailable: 'بازخوانی صفحه و کارت‌ها از سایت ممکن نشد.',
    page_conflict: 'شناسه یا نسخهٔ صفحه و کارت‌ها با پیش‌نمایش نمی‌خواند.'
  };
  if (preview.state !== 'preview') return errors[preview.state] || errors.unavailable;
  var url = 'https://tajrobeh.life' + encodeURI(preview.path);
  var lines = ['<b>پیش‌نمایش انتقال پروفایل</b>', '<a href="' + tgEsc_(url) + '">صفحهٔ تیم</a>', ''];
  var status = { same: 'یکسان', different: 'متفاوت', needs_confirmation: 'نیاز به تأیید', unmapped: 'بدون نگاشت',
    source_conflict: 'اختلاف هاب و بریج' };
  preview.fields.forEach(function (f) {
    lines.push('• ' + f.label + ' · ' + status[f.state]);
    if (f.approved && f.state !== 'same') {
      lines.push('  بریج · ' + tgEsc_(tgPrCut_(f.approved, 100)) + '  |  سایت · ' + tgEsc_(tgPrCut_(f.page || 'بدون شاهد', 100)));
    }
    var changed = f.cards.filter(function (c) { return c.state === 'different' || c.state === 'conflict'; });
    changed.slice(0, 3).forEach(function (card) {
      var label = tgEsc_(tgPrCut_(card.label || 'برگهٔ ' + tgFa_(card.pageId), 40));
      var detail = card.state === 'conflict' ? 'چند کارت با همان پیوند' : tgEsc_(tgPrCut_(card.current, 45));
      lines.push('  کارت ' + label + ' · ' + detail);
    });
    if (changed.length > 3) lines.push('  و ' + tgFa_(changed.length - 3) + ' برگهٔ دیگر');
  });
  if (preview.cardCoverage === 'unknown') lines.push('', 'کارتِ دارای پیوند قطعی پیدا نشد.');
  return lines.join('\n');
}

/* B16: فقط نُه فیلد در پیش‌نمایش، و هفت فیلد همین قرارداد در ثبت گروهی. */
function prqPublicTransferEnabled_() {
  // The legacy WordPress directory points at the public site. A Bridge pilot never enters this write path.
  return prqPublicPreviewEnabled_() && String(cfg_('BRIDGE_PUBLIC_PROFILE_PUBLISH', '')) === '1' && brPilotOrigin_() === null;
}

function prqPublicTransferIntent_(preview, row, op) {
  if (!preview || preview.state !== 'preview') return null;
  var values = {};
  var blocked = preview.fields.some(function (field) {
    return field.cards.some(function (card) { return card.state === 'conflict'; });
  });
  if (blocked) return null;
  preview.fields.forEach(function (field) {
    if (!field.approved || field.key === 'city' || field.key === 'education') return;
    if (field.approved !== field.page || field.cards.some(function (card) { return card.state === 'different'; }))
      values[field.key] = field.approved;
  });
  if (!Object.keys(values).length) return null;
  return { row: row.row, sheetId: row.v.id, operationId: op, at: praNow_(), path: preview.path,
    providerUserId: preview.providerUserId, pageId: preview.pageId, sourceRevision: preview.baseline.bridge,
    expectedRevision: preview.baseline.page, cardPages: preview.baseline.cards.map(function (item) {
      return { pageId: item[0], revision: item[1] };
    }), values: values };
}

function prqPublicTransferKey_(chat) { return 'PRQ_PUBLIC_ACTION_' + String(chat); }

function prqPublicTransferShow_(chat, row) {
  var preview = prqPublicProfilePreview_(row), text = prqPublicProfileText_(preview);
  if (!prqPublicTransferEnabled_()) return tgSend_(chat, text);
  var props = prqProps_(), property = prqPublicTransferKey_(chat);
  var before = props.getProperty(property), pending = praJ_(before);
  if (pending && pending.started && !prqPublicTransferReceipt_(pending)) {
    return tgSend_(chat, text + '\n\nرسید درخواست قبلی هنوز در دسترس نیست.', { inline_keyboard: [
      [{ text: 'بازخوانی رسید', callback_data: 'pr:ppa:' + pending.operationId }]
    ] });
  }
  var intent = prqPublicTransferIntent_(preview, row, Utilities.getUuid());
  if (!intent) return tgSend_(chat, text);
  var raw = JSON.stringify(intent);
  if (Utilities.newBlob(raw).getBytes().length > 8000 || !prqEducationIntentSet_(props, property, before, raw))
    return tgSend_(chat, text + '\n\nثبت پیش‌نمایش ممکن نشد. دوباره پیش‌نمایش را باز کنید.');
  return tgSend_(chat, text, { inline_keyboard: [
    [{ text: 'تأیید و انتقال فیلدهای عمومی', callback_data: 'pr:ppa:' + intent.operationId }]
  ] });
}

function prqPublicTransferReceipt_(intent) {
  var seen;
  try {
    seen = tgDir_('confirmed_profile_receipt', { providerUserId: intent.providerUserId,
      pageId: intent.pageId, operationId: intent.operationId, nonce: Utilities.getUuid() });
  } catch (error) { return null; }
  var expectedFields = Object.keys(intent.values).map(function (field) { return PRQ_PUBLIC_PROFILE_FIELDS[field][2]; }).sort();
  var expectedCards = intent.values.displayName || intent.values.approach ? intent.cardPages.map(function (card) { return card.pageId; }) : [];
  return seen && seen.providerUserId === intent.providerUserId && seen.pageId === intent.pageId &&
    seen.operationId === intent.operationId && seen.sourceRevision === intent.sourceRevision &&
    seen.previousRevision === intent.expectedRevision && seen.state === 'applied' &&
    Array.isArray(seen.fieldKeys) && JSON.stringify(seen.fieldKeys.slice().sort()) === JSON.stringify(expectedFields) &&
    JSON.stringify(seen.cardPages) === JSON.stringify(expectedCards) ? seen : null;
}

function prqPublicTransferReadback_(intent) {
  var site;
  try { site = tgDir_('confirmed_profile_preview', { providerUserId: intent.providerUserId, pageId: intent.pageId, nonce: Utilities.getUuid() }); }
  catch (error) { return false; }
  if (!site || site.providerUserId !== intent.providerUserId || site.pageId !== intent.pageId ||
      site.path !== intent.path || !site.values || !Array.isArray(site.cardPages) ||
      !prqPublicRevision_(site.revision) || site.revision === intent.expectedRevision) return false;
  return Object.keys(intent.values).every(function (key) {
    var field = PRQ_PUBLIC_PROFILE_FIELDS[key];
    var value = intent.values[key];
    if (prqPublicValue_(site.values[field[2]]) !== value) return false;
    if (!field[3]) return true;
    return intent.cardPages.every(function (page) {
      var hits = site.cardPages.filter(function (candidate) { return candidate.pageId === page.pageId; });
      var card = hits.length === 1 && hits[0].state === 'matched' && hits[0].cards.length === 1 ? hits[0].cards[0] : null;
      return card && prqPublicValue_(card.values[field[3]]) === value;
    });
  });
}

function prqPublicTransferCommit_(chat, op) {
  var unavailable = 'انتقال پروفایل در دسترس نیست.';
  var changed = 'پروفایل، صفحه یا کارت‌ها تغییر کرده‌اند. پیش‌نمایش تازه را بررسی کنید.';
  var unknown = 'نتیجهٔ ثبت هنوز روشن نیست. از همین دکمه رسید را بازخوانی کنید.';
  if (!prqPublicTransferEnabled_() || !prqEducationGuid_(op)) return unavailable;
  var props = prqProps_(), property = prqPublicTransferKey_(chat), raw = props.getProperty(property);
  var intent = praJ_(raw);
  if (!intent || intent.operationId !== op) return changed;
  if (intent.started) {
    if (!prqPublicTransferReceipt_(intent)) return unknown;
    return prqPublicTransferReadback_(intent) ? 'انتقال تأیید شد. صفحه و کارت‌های پیوندخورده بازخوانی شدند.'
      : 'رسید ثبت پیدا شد. بازخوانی صفحه یا کارت‌ها هنوز به بررسی نیاز دارد.';
  }
  if (praNow_() - intent.at > 15 * 60000) return changed;
  var row = tgPrRow_(intent.row);
  if (!row || row.v.id !== intent.sheetId) return changed;
  var fresh = prqPublicTransferIntent_(prqPublicProfilePreview_(row), row, op);
  if (!fresh) return changed;
  fresh.at = intent.at;
  if (JSON.stringify(fresh) !== raw) return changed;

  // Persist the action before transport. Any later attempt starts with receipt lookup.
  intent.started = true;
  if (!prqEducationIntentSet_(props, property, raw, JSON.stringify(intent))) return unknown;
  var receipt;
  try {
    tgDir_('confirmed_profile_publish', { providerUserId: intent.providerUserId, pageId: intent.pageId,
      operationId: op, sourceRevision: intent.sourceRevision, expectedRevision: intent.expectedRevision,
      cardPages: intent.cardPages, values: intent.values });
  } catch (error) {
    if (/^سایت 409:/.test(String(error.message || ''))) {
      receipt = prqPublicTransferReceipt_(intent);
      if (!receipt) {
        prqEducationIntentSet_(props, property, JSON.stringify(intent), null);
        return changed;
      }
    }
  }
  if (!receipt && !prqPublicTransferReceipt_(intent)) return unknown;
  return prqPublicTransferReadback_(intent) ? 'انتقال تأیید شد. صفحه و کارت‌های پیوندخورده بازخوانی شدند.'
    : 'رسید ثبت پیدا شد. بازخوانی صفحه یا کارت‌ها هنوز به بررسی نیاز دارد.';
}
