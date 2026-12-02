/**
 * برنامهٔ خصوصی مدرسه؛ قرارداد e17955cd4.
 * chatId و requestId تازه در raw query امضاشده‌اند؛ عضویت جاری را بریج می‌سنجد.
 * هر تلاش HTTP یک UUID تازه دارد. کش به هویت، گروه و بازه محدود است و no-store رعایت می‌شود.
 * خطای مسیر خصوصی هرگز به تقویم قدیمی یا دادهٔ کش‌شده برنمی‌گردد.
 * BRIDGE_SCHOOL_PERSONAL_READ مستقل از پرچم قدیمی و پیش‌فرض خاموش است.
 */
var BRS_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/school/bot/schedule';
var BRS_MAX_CACHE = 90000;
var BRS_UNAVAILABLE = 'برنامهٔ مدرسه فعلاً قابل تأیید نیست. کمی بعد دوباره تلاش کنید.';
function brsChat_(chat) { return /^[1-9][0-9]{0,18}$/.test(String(chat)); }
function brsDays_(days) { return Math.max(1, Math.min(366, Math.floor(Number(days) || 120))); }
function brsRequestId_() {
  if (brsDry_() && TG_MEM['brs:ids'] && TG_MEM['brs:ids'].length) return TG_MEM['brs:ids'].shift();
  return Utilities.getUuid();
}
function brsQuery_(cohort, days, chat, requestId, sessionId) {
  if (sessionId !== undefined && (chat === undefined || !brsSessionId_(sessionId))) return '';
  if (chat !== undefined && (!brsChat_(chat) || typeof requestId !== 'string' || requestId === '00000000-0000-0000-0000-000000000000' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId))) return '';
  return (chat === undefined ? '' : 'chatId=' + chat + '&') + (cohort ? 'cohort=' + encodeURIComponent(cohort) + '&' : '') +
    'days=' + brsDays_(days) + (sessionId === undefined ? '' : '&sessionId=' + sessionId) + (chat === undefined ? '' : '&requestId=' + requestId);
}
function brsCacheDrop_(key) {
  try { if (brsDry_()) delete TG_MEM['brs:cache:' + key]; else CacheService.getScriptCache().remove('brs:' + key); } catch (e) {}
}
function brsBodyOk_(body) {
  if (!body || !Array.isArray(body.cohorts) || body.cohorts.length > 1000) return false;
  var count = 0, seen = {};
  return body.cohorts.every(function (co) {
    if (!co || typeof co.code !== 'string' || !co.code || co.code.length > 128 || !Array.isArray(co.sessions) || co.sessions.length > 1000) return false;
    var code = tgSchCircNorm_(co.code); if (seen[code]) return false; seen[code] = true;
    var sessionIds = {};
    return co.sessions.every(function (session) {
      count++; if (count > 5000 || !session ||
        !((typeof session.id === 'number' && Number.isSafeInteger(session.id) && session.id > 0) || (typeof session.id === 'string' && session.id.length > 0 && session.id.length <= 128)) || ['Scheduled', 'Held', 'Cancelled'].indexOf(session.status) < 0 ||
        typeof session.startsAtUtc !== 'string' || !Number.isFinite(Date.parse(session.startsAtUtc))) return false;
      var id = JSON.stringify([typeof session.id, session.id]); if (sessionIds[id]) return false; sessionIds[id] = true;
      return ['topic', 'kind', 'hostName', 'placeNote', 'meetingUrl'].every(function (key) { return session[key] == null || (typeof session[key] === 'string' && session[key].length <= 4096); });
    });
  });
}
function brsDry_() { return typeof TG_DRY !== 'undefined' && TG_DRY; }
function brsOn_() { return String(cfg_('BRIDGE_SCHOOL_READ', '')) === '1'; }
function brsPersonalOn_() { return brsOn_() && String(cfg_('BRIDGE_SCHOOL_PERSONAL_READ', '')) === '1'; }
function brsUrl_() {
  var u = String(cfg_('BRIDGE_SCHOOL_URL', '') || '').trim();
  if (/^(off|0|خاموش)$/i.test(u) || brPilotOrigin_() !== null) return '';
  if (!u) return BRS_URL_DEF;
  return /^https:\/\/bridge\.tajrobeh\.life\//.test(u) ? u : '';
}
function brsCacheGet_(k) {
  try { var v = brsDry_() ? TG_MEM['brs:cache:' + k] : CacheService.getScriptCache().get('brs:' + k); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
function brsCachePut_(k, o) {
  try { var s = JSON.stringify(o); if (s.length > BRS_MAX_CACHE) return; if (brsDry_()) TG_MEM['brs:cache:' + k] = s; else CacheService.getScriptCache().put('brs:' + k, s, 21600); } catch (e) {}
}
function brsHttp_(url, headers) {
  if (brsDry_()) { (TG_MEM['brs:reqs'] = TG_MEM['brs:reqs'] || []).push({ url: url, h: headers }); return TG_MEM['brs:resp'] || { code: 0, etag: '', text: '' }; }
  try {
    var r = UrlFetchApp.fetch(url, { method: 'get', headers: headers, muteHttpExceptions: true, followRedirects: false });
    var hd = r.getHeaders() || {};
    return { code: r.getResponseCode(), etag: String(hd.ETag || hd.Etag || hd.etag || ''), cacheControl: String(hd['Cache-Control'] || hd['cache-control'] || ''), text: r.getContentText() };
  } catch (e) { return { code: 0, etag: '', text: '' }; }
}
/* ← {code, body(object)} یا null (خاموش، بی راز، خطا، ۴۰۱، ۴۰۴)؛ ۳۰۴ همان نسخهٔ نهان را برمی‌گرداند */
function brsFetch_(cohort, days, chat, sessionId) {
  if (!brsOn_() || (chat !== undefined && !brsPersonalOn_())) return null;
  var url = brsUrl_(), sec = typeof brHandoffSecret_ === 'function' ? brHandoffSecret_() : '';
  if (!url || !sec) return null;
  var q = brsQuery_(cohort, days, chat, chat === undefined ? undefined : brsRequestId_(), sessionId);
  if (!q) return null;
  var now = Math.floor((brsDry_() && TG_MEM['brs:now'] ? Number(TG_MEM['brs:now']) : Date.now()) / 1000), ts = String(now);
  var key = brHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, q.replace(/&requestId=[a-f0-9-]+$/, ''), Utilities.Charset.UTF_8)), hit = brsCacheGet_(key);
  var h = { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_('school-bot-schedule.v1:' + ts + ':' + q, sec) };
  if (hit && hit.e) h['If-None-Match'] = hit.e;
  var r = brsHttp_(url + '?' + q, h);
  if (r.code === 304 && hit) {
    try { var cached = JSON.parse(hit.b); brsCacheDrop_(key); if (!brsBodyOk_(cached)) return null;
      if (!/no-store/i.test(r.cacheControl || '')) brsCachePut_(key, hit);
      return { code: 304, body: cached };
    } catch (e) { brsCacheDrop_(key); return null; }
  }
  if (r.code !== 200) { brsCacheDrop_(key); try { Logger.log('brsFetch_: پل HTTP ' + r.code); } catch (eL) {} return null; }
  brsCacheDrop_(key);
  if (typeof r.text !== 'string' || r.text.length > 1048576) return null;
  var body; try { body = JSON.parse(r.text); } catch (e2) { return null; }
  if (!brsBodyOk_(body)) return null;
  if (chat === undefined && body.cohorts.some(function (co) { return co.sessions.some(function (session) { return !!session.meetingUrl || !!session.placeNote; }); })) return null;
  if (/no-store/i.test(r.cacheControl || '')) brsCacheDrop_(key);
  else if (r.etag) brsCachePut_(key, { e: r.etag, b: r.text });
  return { code: 200, body: body };
}
function brsEsc_(s) { return typeof tgEsc_ === 'function' ? tgEsc_(s) : String(s); }
/* حلقهٔ شیت (یا ردیف حلقه) ← متن برنامه؛ null یعنی از پل نخوانده شد و مسیر شیت و تقویم برود */
function brsText_(circle, days, chat) {
  if (!brsPersonalOn_()) return null;
  if (!circle || !circle.code || !brsChat_(chat)) return BRS_UNAVAILABLE;
  var code = tgSchCircNorm_(circle.code), r = brsFetch_(code, days || 14, chat);
  if (!r || !brsBodyOk_(r.body)) return BRS_UNAVAILABLE;
  var co = null; r.body.cohorts.forEach(function (c) { if (tgSchCircNorm_(c.code) === code) co = c; });
  if (!co) return BRS_UNAVAILABLE;
  return brsSessionsText_(co.sessions, days);
}
function brsSessionsText_(sessions, days) {
  var now = brsDry_() && TG_MEM['brs:now'] ? Number(TG_MEM['brs:now']) : Date.now(), lim = now + (days || 14) * 86400000;
  var ev = (sessions || []).filter(function (x) {
    var t = Date.parse(x.startsAtUtc); return x.status === 'Scheduled' && t >= now && t <= lim;
  }).sort(function (a, b) { return Date.parse(a.startsAtUtc) - Date.parse(b.startsAtUtc); }).slice(0, 20);
  return ev.map(brsSessionLine_).join('\n');
}
function brsSessionLine_(x) {
  var d = new Date(Date.parse(x.startsAtUtc));
  var tail = x.hostName ? ' · استاد ' + brsEsc_(x.hostName) : '';
  if (x.status === 'Scheduled' && x.meetingUrl && /^https:\/\//.test(x.meetingUrl)) tail += ' · <a href="' + brsEsc_(x.meetingUrl).replace(/"/g, '&quot;') + '">ورود به جلسه</a>';
  else if (x.status === 'Scheduled' && x.placeNote) tail += ' · ' + brsEsc_(x.placeNote);
  return '• ' + tgJDateFull_(d, TG_TZ) + ' ساعت ' + Utilities.formatDate(d, TG_TZ, 'HH:mm') + '\n  ' + brsEsc_(x.topic || x.kind || 'جلسه') + tail;
}
function brsSessionId_(id) {
  return typeof id === 'string' && id !== '00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
}
/* خواندن دقیق و تازه؛ خروجی به هیچ کارت یا پیوند قبلی تکیه نمی‌کند. */
function brsOccurrence_(chat, sessionId, expectedRevision) {
  if (!brsPersonalOn_() || !brsChat_(chat) || !brsSessionId_(sessionId) ||
    (expectedRevision != null && !/^[a-f0-9]{32}$/.test(expectedRevision))) return { ok: false };
  var result = brsFetch_('', 14, chat, sessionId), rows = [];
  if (!result) return { ok: false };
  result.body.cohorts.forEach(function (co) { rows = rows.concat(co.sessions); });
  if (rows.length !== 1 || rows[0].id !== sessionId || !/^[a-f0-9]{32}$/.test(rows[0].revision || '')) return { ok: false };
  var current = JSON.parse(JSON.stringify(rows[0]));
  if (current.status !== 'Scheduled') { current.meetingUrl = null; current.placeNote = null; }
  var change = current.latestChange;
  if (change != null && (typeof change.kind !== 'string' || !change.kind || typeof change.changedAtUtc !== 'string' || !Number.isFinite(Date.parse(change.changedAtUtc)))) return { ok: false };
  return { ok: true, session: current, revision: current.revision,
    changed: expectedRevision != null && expectedRevision !== current.revision, latestChange: change || null };
}
function brsOccurrenceText_(chat, sessionId, expectedRevision) {
  var result = brsOccurrence_(chat, sessionId, expectedRevision);
  if (!result.ok) return BRS_UNAVAILABLE;
  if (result.session.status === 'Cancelled') return 'این جلسه لغو شده است.';
  if (result.session.status === 'Held') return 'این جلسه برگزار شده است.';
  return (result.changed ? 'برنامهٔ این جلسه تغییر کرده است.\n' : '') + brsSessionLine_(result.session);
}

function brsUserText_(chat, days) {
  if (!brsPersonalOn_()) return null;
  if (!brsChat_(chat)) return BRS_UNAVAILABLE;
  var result = brsFetch_('', days || 14, chat);
  if (!result || !brsBodyOk_(result.body)) return BRS_UNAVAILABLE;
  return result.body.cohorts.map(function (co) {
    var text = brsSessionsText_(co.sessions, days);
    return text ? brsEsc_(co.title || co.code) + '\n' + text : '';
  }).filter(String).join('\n\n');
}

function brsTests() {
  var out = [], pass = 0, fail = 0;
  function ok(n, c) { c ? pass++ : fail++; out.push((c ? '✅ ' : '❌ ') + n); }
  var kD = TG_DRY, kM = TG_MEM, kC = TG_CFG_;
  TG_DRY = true; TG_MEM = { 'br:token': 'tok' }; TG_CFG_ = {};
  var NOW = Date.UTC(2026, 10, 15, 6, 0) / 1000, circle = { code: 'CLIN-۱۵/۱' };
  var body = { cohorts: [{ code: 'CLIN-15/1', title: 'حلقه ۱۵/۱', sessions: [
    { id: 1, kind: 'Clinical', topic: 'کیس‌خوانی', startsAtUtc: new Date((NOW + 86400) * 1000).toISOString(), timeZoneId: 'Asia/Tehran', mode: 'Online', meetingUrl: 'https://meet.example/abc', hostName: 'استاد نمونه', status: 'Scheduled' },
    { id: 2, kind: 'Clinical', topic: 'لغو شده', startsAtUtc: new Date((NOW + 2 * 86400) * 1000).toISOString(), status: 'Cancelled' },
    { id: 3, kind: 'Clinical', topic: 'گذشته', startsAtUtc: new Date((NOW - 86400) * 1000).toISOString(), status: 'Held' },
    { id: 4, kind: 'Clinical', topic: 'حضوری', startsAtUtc: new Date((NOW + 3 * 86400) * 1000).toISOString(), mode: 'InPerson', placeNote: 'ونک', status: 'Scheduled' }] }] };
  try {
    TG_MEM['brs:now'] = NOW * 1000;   /* میلی‌ثانیه */
    ok('پل: کلید خاموش، هیچ درخواستی نمی‌رود و null', brsText_(circle, 14, '901') === null && !(TG_MEM['brs:reqs'] || []).length);
    TG_CFG_ = { BRIDGE_SCHOOL_READ: '1', BRIDGE_SCHOOL_PERSONAL_READ: '1' };
    TG_MEM['brs:resp'] = { code: 200, etag: 'W/"v1"', text: JSON.stringify(body) };
    var t = brsText_(circle, 14, '901'), rq = TG_MEM['brs:reqs'][0];
    ok('پل: درخواست امضاشده با پرسمان خام و سرآیندها', /\?chatId=901&cohort=CLIN-15%2F1&days=14&requestId=[a-f0-9-]{36}$/.test(rq.url) && /^v1=/.test(rq.h['Tajrobeh-Signature']) && rq.h['Tajrobeh-Timestamp'] === String(NOW) && !rq.h['If-None-Match']);
    ok('پل: فقط Scheduled و آینده، لغو و گذشته نه', /کیس‌خوانی/.test(t) && /حضوری/.test(t) && !/لغو شده/.test(t) && !/گذشته/.test(t));
    ok('پل: لینک جلسه به‌صورت پیوند (نه نشانی خام) و استاد', /<a href="https:\/\/meet\.example\/abc">ورود به جلسه<\/a>/.test(t) && /استاد استاد نمونه/.test(t) && /ونک/.test(t));
    TG_MEM['brs:resp'] = { code: 304, etag: '', text: '' };
    var t2 = brsText_(circle, 14, '901'), rq2 = TG_MEM['brs:reqs'][1];
    ok('پل: ۳۰۴ با If-None-Match و امضای تازه، همان برنامه', rq2.h['If-None-Match'] === 'W/"v1"' && t2 === t);
    TG_MEM['brs:resp'] = { code: 401, etag: '', text: '{}' };
    ok('پل: خطای احراز به برنامهٔ پشتیبان خصوصی برنمی‌گردد', brsText_(circle, 14, '901') === BRS_UNAVAILABLE);
    TG_MEM['brs:resp'] = { code: 200, etag: '', text: JSON.stringify({ cohorts: [{ code: 'CLIN-13', sessions: [] }] }) };
    ok('پل: گروه نیامده قابل تأیید نیست', brsText_(circle, 14, '901') === BRS_UNAVAILABLE);
    TG_MEM['brs:resp'] = { code: 200, etag: '', text: JSON.stringify({ cohorts: [{ code: 'CLIN-15/1', sessions: [] }] }) };
    ok('پل: گروه بی جلسه رشتهٔ خالی (نه null)', brsText_(circle, 14, '901') === '');
    TG_CFG_ = { BRIDGE_SCHOOL_READ: '1', BRIDGE_SCHOOL_PERSONAL_READ: '1', BRIDGE_SCHOOL_URL: 'https://evil.example/x' };
    ok('پل: آدرس غیر bridge.tajrobeh.life رد می‌شود', brsUrl_() === '');
  } finally { TG_DRY = kD; TG_MEM = kM; TG_CFG_ = kC; }
  Logger.log(out.join('\n'));
  return { pass: pass, fail: fail, text: out.filter(function (l) { return l.indexOf('❌') === 0; }).join('\n') };
}
