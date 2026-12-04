/**
 * bridge.gs · v170.99 · ۲ آبان ۱۴۰۵ · پیوند بات فعلی با پل (INBOX E29، E31)
 *
 * ۱) رونوشت آپدیت چت‌های آزمایشی (E29): بعد از پاسخ عادی بات، اگر chat در فهرست BRIDGE_TEST_CHATS (تب پنهان تنظیمات؛
 *    خالی = فقط مالک) بود، بدنهٔ خام همان آپدیت به BRIDGE_TG_URL پل می‌رود، با سربرگ X-Telegram-Bot-Api-Secret-Token
 *    و راز BRIDGE_TG_SECRET (Script Property، از صندوق راز secrets.gs). شکست هرگز پاسخ بات را نمی‌گیرد: try/catch و یک خط لاگ.
 *    v170.103 (E36): نشانی پیش‌فرض BR_TG_URL_DEF و راز ساخته‌شده از توکن بات (brSecret_)، پس بی دست انسان روشن است؛
 *    BRIDGE_TEST_MUTE پاسخ بات قدیمی را برای چت‌های آزمایشی خاموش می‌کند.
 * ۲) گیرندهٔ پشتیبان رمزشدهٔ پل (E31): POST به همان /exec با بدنهٔ JSON
 *    {kind: 'bridge_backup', date: '<ISO>', sha256: '<hex>', name: '<اختیاری>', data: '<base64>', sig: '<hex>'}
 *    sig = HMAC-SHA256 با راز TG_BRIDGE_HANDOFF_SECRET روی «date + sha256». Apps Script سربرگ درخواست را نمی‌بیند، پس امضا در بدنه است.
 *    اختلاف ساعت بیش از ۱۰ دقیقه، هش نادرست یا امضای نادرست: رد و هیچ نوشتنی. پرونده بی تغییر در پوشهٔ «پشتیبان پل» درایو؛
 *    ۳۰ تای آخر می‌ماند و قدیمی‌ترها به سطل زباله می‌روند (نه حذف دائمی). بات پرونده را باز یا رمزگشایی نمی‌کند. لاگ: فقط تاریخ و اندازه.
 *
 * از v170.109 این فایل «آداپتور پل» است: هر چیزی که با پل حرف می‌زند همین‌جاست.
 *   نشانی‌ها: BR_HANDOFF_URL (ورود)، BR_LEAD_URL_DEF (لید)، BR_TG_URL_DEF (رونوشت آپدیت)؛ گیرندهٔ پشتیبان (E31) در doPost.
 *   ۳) توکن handoff ورود و دعوت (brToken_، brUrl_؛ E24، E38) برای login.gs و panel.gs.
 *   ۴) لید تازهٔ بات (brLeadPush_، صف ۴۲۹، شمار روزانه؛ E39، E40) برای tgAppendLead_.
 *   رابط کاربری (فرمان، دکمه، دعوت) در login.gs و panel.gs می‌ماند.
 */
var BR_MIRROR_HDR = 'X-Telegram-Bot-Api-Secret-Token';
var BR_BK_FOLDER = 'پشتیبان پل';
var BR_BK_KEEP = 30;
/* v170.130 (D، OPS-3): پشتیبان تکه‌تکه شد (هر شب حدود ۴ پرونده)، پس ۳۰ پرونده فقط حدود ۷ شب است. اگر جای آزاد درایو
   دست‌کم BR_BK_ROOM_MIN باشد ۱۲۰ پرونده (حدود ۳۰ شب) می‌ماند، وگرنه همان ۳۰. سقف بی‌پایان (۰ یا منفی) = جا هست. */
var BR_BK_KEEP_BIG = 120;
var BR_BK_ROOM_MIN = 5 * 1024 * 1024 * 1024;
function brBkKeep_(used, limit) {
  if (used === undefined) { try { used = DriveApp.getStorageUsed(); limit = DriveApp.getStorageLimit(); } catch (e) { return BR_BK_KEEP; } }
  if (!(Number(limit) > 0)) return BR_BK_KEEP_BIG;
  return Number(limit) - Number(used) >= BR_BK_ROOM_MIN ? BR_BK_KEEP_BIG : BR_BK_KEEP;
}
function brBkKeepInfo_() {
  try { var u = DriveApp.getStorageUsed(), l = DriveApp.getStorageLimit(), g = function (b) { return (b / 1073741824).toFixed(1); };
    return 'درایو ' + g(u) + ' از ' + (l > 0 ? g(l) : '∞') + ' گیگ · نگه‌داشت پشتیبان ' + brBkKeep_(u, l) + ' پرونده'; } catch (e) { return 'جای درایو خوانده نشد'; }
}
var BR_BK_SKEW_MS = 10 * 60000;
var BR_ORIGIN_DEF = 'https://bridge.tajrobeh.life';
var BR_HANDOFF_URL = BR_ORIGIN_DEF + '/auth/telegram/handoff#t=';
cfg_('BRIDGE_PILOT_ORIGIN', '');

function brPilotOrigin_() {
  var setting = String(cfg_('BRIDGE_PILOT_ORIGIN', '') || '').trim();
  if (!setting) return null;
  var match = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?)(?::([0-9]{1,5}))?\/?$/i.exec(setting);
  if (!match || match[1].length > 253) return '';
  var host = match[1].toLowerCase();
  var port = match[2] ? Number(match[2]) : 443;
  if (port < 1 || port > 65535 || 'https://' + host === BR_ORIGIN_DEF) return '';
  return 'https://' + host + (port === 443 ? '' : ':' + port);
}

function brScopedUrl_(defaultUrl, override) {
  var pilot = brPilotOrigin_();
  if (pilot === null) return override || defaultUrl;
  if (!pilot) return '';
  if (override) return override.indexOf(pilot + '/') === 0 ? override : '';
  return pilot + defaultUrl.slice(BR_ORIGIN_DEF.length);
}
var BR_TTL_S = 180;
/* v170.110 (E46، تصمیم لین A): راز handoff از توکن بات ساخته می‌شود، نه تصادفی؛ هیچ آدمی راز جابه‌جا نمی‌کند.
   راز = base64url بی پرکننده از HMAC-SHA256(کلید = توکن بات به UTF-8، متن = BR_HANDOFF_LABEL). پل همین را می‌سازد (K222).
   همین راز امضای نشانهٔ ورود، سربرگ X-Tajrobeh-Signature لید و امضای پشتیبان (E31) است. */
var BR_HANDOFF_LABEL = 'tajrobeh-handoff-v1';
var BR_LEAD_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/reception/public-leads';

/* chat آپدیت تلگرام (پیام، ویرایش، دکمه، عضویت) */
function brChatOf_(u) {
  u = u || {};
  var m = u.message || u.edited_message || (u.callback_query && u.callback_query.message) || u.my_chat_member || u.chat_member || u.chat_join_request;
  if (m && m.chat) return String(m.chat.id);
  if (u.callback_query && u.callback_query.from) return String(u.callback_query.from.id);
  return '';
}
/* v170.103 (E36): نشانی پیش‌فرض گیرندهٔ پل؛ «off» در BRIDGE_TG_URL خاموش می‌کند، مقدار دیگر جایش می‌نشیند */
var BR_TG_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/communication/webhooks/telegram-webhook';
var BR_SEC_LABEL = 'tajrobeh-bridge-telegram-mirror-v1';
function brTgUrl_() {
  var v = String(cfg_('BRIDGE_TG_URL', '') || '').trim();
  if (/^(off|0|خاموش)$/i.test(v)) return '';
  return brScopedUrl_(BR_TG_URL_DEF, v);
}
/* راز سربرگ بی دست انسان (E36 بند ۳): اگر صندوق رازی نداده، HMAC-SHA256 با کلید توکن همین بات روی BR_SEC_LABEL (۶۴ رقم هگز).
   پل توکن همین بات را دارد (پاسخ آزمایشی را با آن می‌فرستد)، پس همین مقدار را خودش می‌سازد؛ با عوض شدن توکن هر دو سو با هم عوض می‌شوند */
function brSecret_() {
  var s = typeof secProp_ === 'function' ? secProp_('BRIDGE_TG_SECRET') : '';
  if (s) return s;
  var tok = TG_DRY ? String(TG_MEM['br:token'] || '') : String(PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN') || '');
  return tok ? brHex_(Utilities.computeHmacSha256Signature(BR_SEC_LABEL, tok)) : '';
}
/* E36 بند ۴: «بله» در BRIDGE_TEST_MUTE یعنی بات قدیمی به چت‌های آزمایشی جواب نمی‌دهد و فقط رونوشت به پل می‌رود (پیش‌فرض خاموش) */
function brMuted_(u) {
  if (!/^(1|بله|yes|on)$/i.test(String(cfg_('BRIDGE_TEST_MUTE', '') || '').trim()) || !brTgUrl_()) return false;
  var chat = brChatOf_(u);
  return !!chat && brTestChats_().indexOf(chat) > -1;
}
function brTestChats_() {
  var v = String(cfg_('BRIDGE_TEST_CHATS', '') || '').trim();
  return (v ? v.split(/[,،;\s]+/) : [String(TG_OWNER_CHAT)]).filter(String);
}
/** یک POST رونوشت؛ خروجی کد HTTP (در آزمون از TG_MEM) */
function brMirrorPost_(url, raw, sec) {
  var h = {}; h[BR_MIRROR_HDR] = sec;
  if (TG_DRY) { (TG_MEM['br:mirror'] = TG_MEM['br:mirror'] || []).push({ url: url, raw: raw, h: h }); return Number(TG_MEM['br:mirrorCode'] || 200); }
  return UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: raw, headers: h, muteHttpExceptions: true, followRedirects: false }).getResponseCode();
}
var BR_MIRROR_Q_MAX_LEN = 3000;
/** از doPost بعد از tgHandle؛ خروجی: true اگر رونوشت رفت. v170.109: شکست موقت (۴۲۹، ۵xx، شبکه) در صف مشترک پل می‌ماند */
function brMirror_(raw, u, relayRetains) {
  var chat = '', url = '', sec = '';
  try {
    chat = brChatOf_(u);
    if (!chat || brTestChats_().indexOf(chat) < 0) return false;
    url = brTgUrl_(); sec = brSecret_();
    if (!url || !sec) return false;
    var c = brMirrorPost_(url, raw, sec);
    if (c < 300) return true;
    try { Logger.log('brMirror_: پل HTTP ' + c); } catch (eL) {}
    if (!relayRetains && (c === 429 || c >= 500)) brOutQueue_({ t: 'tg', b: raw });
    return false;
  } catch (e) { try { Logger.log('brMirror_: ' + String(e.message || e).slice(0, 120)); } catch (e2) {} if (!relayRetains && url && sec) brOutQueue_({ t: 'tg', b: raw }); return false; }
}

/* ───── پشتیبان (E31) ───── */
function brHex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function brBkJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
/** بررسی و ذخیره؛ خروجی {ok, error?, size?} */
function brBackupIn_(body) {
  var sec = brHandoffSecret_();
  if (!sec) return { ok: false, error: 'no_secret' };
  var date = String(body.date || ''), sha = String(body.sha256 || '').toLowerCase(), sig = String(body.sig || '').toLowerCase();
  var t = new Date(date).getTime(), now = TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now();
  if (!t || Math.abs(now - t) > BR_BK_SKEW_MS) return { ok: false, error: 'date' };
  var want = brHex_(Utilities.computeHmacSha256Signature(date + sha, sec));
  if (!tgSafeEq_(sig, want)) return { ok: false, error: 'sig' };
  var bytes; try { bytes = Utilities.base64Decode(String(body.data || '')); } catch (eB) { return { ok: false, error: 'data' }; }
  if (!bytes.length || brHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)) !== sha) return { ok: false, error: 'sha' };
  var name = 'bridge-backup-' + date.replace(/[^0-9TZ]/g, '').slice(0, 15) + '-' + sha.slice(0, 8) + (String(body.name || '').match(/\.[a-z0-9]{1,8}$/i) || ['.bin'])[0];
  if (TG_DRY) { (TG_MEM['br:files'] = TG_MEM['br:files'] || []).push({ name: name, size: bytes.length }); brBkTrim_(); }
  else {
    var f = brBkFolder_(), blob = Utilities.newBlob(bytes, 'application/octet-stream', name);
    f.createFile(blob);
    brBkTrim_(f);
  }
  Logger.log('پشتیبان پل: ' + date + ' · ' + bytes.length + ' بایت');
  return { ok: true, size: bytes.length };
}
function brBkFolder_() {
  var P = PropertiesService.getScriptProperties(), id = P.getProperty('BR_BK_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(BR_BK_FOLDER), f = it.hasNext() ? it.next() : DriveApp.createFolder(BR_BK_FOLDER);
  P.setProperty('BR_BK_FOLDER', f.getId());
  return f;
}
/* فقط brBkKeep_() تای آخر (۳۰ یا ۱۲۰، بسته به جای درایو)؛ قدیمی‌ترها به سطل زباله */
function brBkTrim_(f) {
  if (TG_DRY) { var a = TG_MEM['br:files'], K = TG_MEM['br:keep'] || BR_BK_KEEP; while (a.length > K) { (TG_MEM['br:trash'] = TG_MEM['br:trash'] || []).push(a.shift().name); } return; }
  var it = f.getFiles(), files = [];
  while (it.hasNext()) files.push(it.next());
  files.sort(function (x, y) { return y.getDateCreated().getTime() - x.getDateCreated().getTime(); });
  files.slice(brBkKeep_()).forEach(function (x) { x.setTrashed(true); });
}

/* ───── رلهٔ پایدار (E19): صف رله در واچ‌داگ؛ یک هشدار برای هر رویداد و یک خط «برگشت» ───── */
/* state: {at, rec0, sent} یا null · h: {pending, oldest_age_s, recovered_24h, failed_24h} · خروجی {state, msg} */
function rlIncident_(state, h, now) {
  h = h || {};
  var pend = Number(h.pending || 0), age = Number(h.oldest_age_s || 0);
  if (!state && pend > 0 && age > 300) {
    return { state: { at: now, rec0: Number(h.recovered_24h || 0), fail0: Number(h.failed_24h || 0) },
      msg: '⚠️ <b>رله: ' + tgFa_(pend) + ' پیام تلگرام در صف</b>\nقدیمی‌ترین ' + tgFa_(Math.round(age / 60)) + ' دقیقه است. بات پاسخ نمی‌دهد؛ رله پیام‌ها را نگه می‌دارد و تا ۲۴ ساعت دوباره می‌فرستد. گم نمی‌شوند.' };
  }
  if (state && pend === 0) {
    var rec = Math.max(0, Number(h.recovered_24h || 0) - Number(state.rec0 || 0)), fail = Math.max(0, Number(h.failed_24h || 0) - Number(state.fail0 || 0));
    return { state: null, msg: '✅ رله برگشت: ' + tgFa_(rec) + ' پیام نگه‌داشته‌شده به بات رسید' + (fail ? '؛ ' + tgFa_(fail) + ' پیام بعد از ۲۴ ساعت نرسید' : '') + '.' };
  }
  return { state: state, msg: '' };
}
function tgRelayHealth_(hookUrl) {
  if (TG_DRY || !hookUrl) return null;
  var base = (String(hookUrl).match(/^https?:\/\/[^/?#]+/) || [''])[0]; if (!base) return null;
  var r = UrlFetchApp.fetch(base + '/health', { method: 'get', muteHttpExceptions: true, headers: { 'x-telegram-bot-api-secret-token': tgHookSecret_() } });
  if (r.getResponseCode() !== 200) return null;   /* رلهٔ قدیمی /health ندارد */
  var h = null; try { h = JSON.parse(r.getContentText()); } catch (e) { return null; }
  var P = PropertiesService.getScriptProperties(), st = null; try { st = JSON.parse(P.getProperty('TG_RELAY_INC') || 'null'); } catch (e2) {}
  var o = rlIncident_(st, h, Date.now());
  if (o.state) P.setProperty('TG_RELAY_INC', JSON.stringify(o.state)); else P.deleteProperty('TG_RELAY_INC');
  if (o.msg) tgSend_(TG_OWNER_CHAT, o.msg);
  P.setProperty('TG_RELAY_Q', JSON.stringify({ p: Number(h.pending || 0), o: Number(h.oldest_age_s || 0), at: Date.now() }));
  return h;
}

/* ─────────────────────────── آزمون ─────────────────────────── */
try { TG_SUITES.push(['پیوند با پل: رونوشت، صف مشترک و پشتیبان v170.109', 'brTests']); } catch (eSu) {}

/* پیش‌ثبت‌نام دورهٔ بعد. این قرارداد آزمایشی فقط از مقصد غیرتولید استفاده می‌کند. */
function brSchoolInterestId_(value) {
  return typeof value === 'string' && value !== '00000000-0000-0000-0000-000000000000' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}
function brSchoolInterestAvailability_(slug) {
  var origin = brPilotOrigin_();
  if (!origin || typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(slug)) return null;
  try {
    var response = UrlFetchApp.fetch(origin + '/api/v2/public/school/course-funnels/' + slug + '/availability', {
      method: 'get', followRedirects: false, muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200) return null;
    var state = JSON.parse(response.getContentText());
    if (!state || state.slug !== slug || state.canRegister !== false ||
        !brSchoolInterestId_(state.campaignId) || !brSchoolInterestId_(state.nextInterestId)) return null;
    return { slug: slug, campaignId: state.campaignId, nextInterestId: state.nextInterestId };
  } catch (e) { return null; }
}
function brSchoolInterestRecord_(chat, expected, actionId, replay) {
  var origin = brPilotOrigin_(), secret = brHandoffSecret_();
  chat = String(chat);
  if (!origin || !secret || !/^[1-9][0-9]{0,15}$/.test(chat) || !brSchoolInterestId_(actionId) ||
      !expected || typeof expected.slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(expected.slug) ||
      !brSchoolInterestId_(expected.campaignId) || !brSchoolInterestId_(expected.nextInterestId)) {
    return { state: 'unavailable' };
  }
  if (!replay) {
    var current = brSchoolInterestAvailability_(expected.slug);
    if (!current || current.campaignId !== expected.campaignId || current.nextInterestId !== expected.nextInterestId) {
      return { state: 'unavailable' };
    }
  }
  // Bridge resolves a recorded action before checking the current destination. Recover that receipt after remapping.
  var body = JSON.stringify({ slug: expected.slug, chatId: chat, actionId: actionId,
    requestId: Utilities.getUuid(), nextInterestId: expected.nextInterestId });
  var ts = String(Math.floor(Date.now() / 1000));
  try {
    var response = UrlFetchApp.fetch(origin + '/api/v2/school/bot/course-funnel-next-interest', {
      method: 'post', contentType: 'application/json', payload: body, followRedirects: false, muteHttpExceptions: true,
      headers: { 'Tajrobeh-Timestamp': ts,
        'Tajrobeh-Signature': brSign_('school-bot-course-funnel-next-interest.v1:' + ts + ':' + body, secret) }
    });
    if (response.getResponseCode() === 200) {
      var receipt = JSON.parse(response.getContentText());
      if (receipt && receipt.actionId === actionId && receipt.channel === 'Telegram' &&
          receipt.closedCampaignId === expected.campaignId && receipt.nextInterestId === expected.nextInterestId &&
          brSchoolInterestId_(receipt.interestId) && typeof receipt.capturedAtUtc === 'string' &&
          !isNaN(Date.parse(receipt.capturedAtUtc))) return { state: 'recorded', receipt: receipt };
    }
  } catch (e) {}
  return { state: 'unconfirmed' };
}

function brSchoolInterestPilot_(message, actor, slug) {
  if (!message || !message.chat || message.chat.type !== 'private' || !actor ||
      actor.is_bot || String(actor.id) !== String(message.chat.id) || !brPilotOrigin_() ||
      !slug || slug !== String(cfg_('BRIDGE_SCHOOL_INTEREST_QA_SLUG', ''))) return false;
  var chats = cfg_('BRIDGE_SCHOOL_INTEREST_QA_CHATS', []);
  try { if (typeof chats === 'string') chats = JSON.parse(chats); } catch (e) { return false; }
  return Array.isArray(chats) && chats.indexOf(String(actor.id)) !== -1;
}

function brSchoolInterestStart_(message) {
  var command = /^\/start(?:@\w+)?\s+schnext-([a-z0-9][a-z0-9-]{0,31})$/.exec(String(message.text || '').trim());
  if (!command) return false;
  if (!brSchoolInterestPilot_(message, message.from, command[1])) return true;
  var chat = message.chat.id, available = brSchoolInterestAvailability_(command[1]);
  if (!available) {
    tgSend_(chat, 'پیش‌ثبت‌نام دورهٔ بعد در دسترس نیست.');
    return true;
  }
  var actionId = Utilities.getUuid();
  tgSetVal_('nxi:', chat, JSON.stringify({ actionId: actionId, origin: brPilotOrigin_(), expected: available }));
  tgSend_(chat, 'ثبت‌نام حلقهٔ اول بسته است. برای دریافت خبر دورهٔ بعد، درخواستتان را ثبت کنید.', {
    inline_keyboard: [[{ text: 'پیش‌ثبت‌نام دورهٔ بعد', callback_data: 'nxi:' + actionId }]]
  });
  return true;
}

function brSchoolInterestCallback_(query) {
  var data = String(query.data || '');
  if (data.indexOf('nxi:') !== 0) return false;
  var message = query.message, slug = String(cfg_('BRIDGE_SCHOOL_INTEREST_QA_SLUG', ''));
  if (!message || message.date === 0 || !message.chat ||
      !brSchoolInterestPilot_(message, query.from, slug)) return true;
  var chat = message.chat.id, actionId = data.slice(4), pending;
  try { pending = JSON.parse(tgGetVal_('nxi:', chat)); } catch (e) {}
  if (!pending || pending.actionId !== actionId || pending.origin !== brPilotOrigin_() ||
      !pending.expected || pending.expected.slug !== slug) {
    tgSend_(chat, 'این دکمه منقضی شده. پیوند پیش‌ثبت‌نام را دوباره باز کنید.');
    return true;
  }
  var result = brSchoolInterestRecord_(chat, pending.expected, actionId, pending.replay === true);
  if (!pending.replay && result.state !== 'unavailable') {
    pending.replay = true;
    tgSetVal_('nxi:', chat, JSON.stringify(pending));
  }
  if (result.state === 'recorded') {
    tgSend_(chat, 'درخواست دورهٔ بعد ثبت شد.\nکد پیگیری ' + result.receipt.interestId);
  } else if (result.state === 'unavailable') {
    tgSend_(chat, 'پیش‌ثبت‌نام دورهٔ بعد در دسترس نیست.');
  } else {
    tgSend_(chat, 'ثبت درخواست هنوز تأیید نشده. برای بررسی دوباره همان دکمه را بزنید.');
  }
  return true;
}

/* قرارداد آزمایشی پاسخ معارفه. هنوز از هیچ دستور یا callback عمومی فراخوانی نمی‌شود. */
function brIntroFollowUpId_(value) {
  return typeof value === 'string' && value !== '00000000-0000-0000-0000-000000000000' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}
function brIntroFollowUpTarget_(chat, meetingId, revision) {
  return /^[1-9][0-9]{0,18}$/.test(String(chat)) && brIntroFollowUpId_(meetingId) &&
    Number.isInteger(revision) && revision >= 0 && revision <= 2147483647;
}
function brIntroFollowUpReceipt_(value, expected, actionId, choice) {
  return !!(value && value.meetingId === expected.meetingId && value.revision === expected.revision &&
    brIntroFollowUpId_(value.actionId) && (!actionId || value.actionId === actionId) &&
    ['Client', 'Provider'].indexOf(value.side) >= 0 &&
    ['Continue', 'Alternative'].indexOf(value.choice) >= 0 && (!choice || value.choice === choice) &&
    typeof value.recordedAtUtc === 'string' && !isNaN(Date.parse(value.recordedAtUtc)));
}
function brIntroFollowUpHttp_(method, payload) {
  var origin = brPilotOrigin_(), secret = brHandoffSecret_();
  if (!origin || !secret) return null;
  var ts = String(Math.floor(Date.now() / 1000)), isRead = method === 'get';
  var signature = brSign_('reception-bot-intro-follow-up.' + (isRead ? 'read' : 'write') + '.v1:' + ts + ':' + payload, secret);
  var options = { method: method, muteHttpExceptions: true, followRedirects: false,
    headers: { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': signature } };
  if (!isRead) { options.contentType = 'application/json'; options.payload = payload; }
  try {
    var response = UrlFetchApp.fetch(origin + '/api/v2/reception/bot/intro-follow-up' + (isRead ? '?' + payload : ''), options);
    if (response.getResponseCode() !== 200) return null;
    var text = response.getContentText();
    return text.length <= 8192 ? JSON.parse(text) : null;
  } catch (e) { return null; }
}
function brIntroFollowUpRead_(chat, meetingId, revision, actionId, choice) {
  if (!brIntroFollowUpTarget_(chat, meetingId, revision) || (actionId != null && !brIntroFollowUpId_(actionId))) return null;
  var query = 'meetingId=' + meetingId + '&revision=' + revision + '&chatId=' + chat + '&requestId=' + Utilities.getUuid();
  if (actionId) query += '&actionId=' + actionId;
  var review = brIntroFollowUpHttp_('get', query), state = review && review.state;
  if (!state || state.meetingId !== meetingId || state.revision !== revision || typeof state.canRespond !== 'boolean' ||
      typeof review.reviewToken !== 'string' || !review.reviewToken || review.reviewToken.length > 768) return null;
  if (actionId) return brIntroFollowUpReceipt_(state.myResponse, state, actionId, choice) ? state.myResponse : null;
  if (state.myResponse != null && !brIntroFollowUpReceipt_(state.myResponse, state)) return null;
  // The host may omit a null myResponse before any choice has been recorded.
  state = Object.assign({}, state, { myResponse: state.myResponse == null ? null : state.myResponse });
  return { chatId: String(chat), origin: brPilotOrigin_(), state: state, reviewToken: review.reviewToken, reviewedAt: Date.now() };
}
function brIntroFollowUpSubmit_(chat, review, actionId, choice) {
  var state = review && review.state;
  if (!state || state.canRespond !== true || state.myResponse !== null ||
      !brIntroFollowUpTarget_(chat, state.meetingId, state.revision) || !brIntroFollowUpId_(actionId) ||
      review.chatId !== String(chat) || review.origin !== brPilotOrigin_() ||
      ['Continue', 'Alternative'].indexOf(choice) < 0 || typeof review.reviewToken !== 'string' ||
      !review.reviewToken || review.reviewToken.length > 768) return { state: 'unavailable' };
  var request = JSON.stringify({ meetingId: state.meetingId, chatId: String(chat), requestId: Utilities.getUuid(),
    expectedRevision: state.revision, actionId: actionId, choice: choice, reviewToken: review.reviewToken });
  var receipt = brIntroFollowUpHttp_('post', request);
  return brIntroFollowUpReceipt_(receipt, state, actionId, choice)
    ? { state: 'recorded', receipt: receipt } : { state: 'unconfirmed' };
}

function brIntroFollowUpPilotTarget_(message, from) {
  if (!message || !message.chat || message.chat.type !== 'private' || !from || from.is_bot ||
      String(message.chat.id) !== String(from.id) || !brPilotOrigin_()) return null;
  try {
    var allowed = cfg_('BRIDGE_INTRO_FOLLOW_UP_QA_CHATS', []);
    var target = cfg_('BRIDGE_INTRO_FOLLOW_UP_QA_TARGET', '');
    if (typeof allowed === 'string') allowed = JSON.parse(allowed);
    if (typeof target === 'string') target = JSON.parse(target);
    if (Array.isArray(allowed) && allowed.indexOf(String(from.id)) >= 0 && target &&
        brIntroFollowUpTarget_(from.id, target.meetingId, target.revision)) return target;
  } catch (e) {}
  return null;
}
function brIntroFollowUpSaved_(chat) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('BR_INTRO_FOLLOW_UP_QA_' + chat) || 'null');
}
function brIntroFollowUpSame_(record, target) {
  return record && record.origin === brPilotOrigin_() &&
    record.meetingId === target.meetingId && record.revision === target.revision;
}
function brIntroFollowUpClaim_(chat, target, actionId, choice) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(250)) return { state: 'busy' };
  try {
    var saved = brIntroFollowUpSaved_(chat);
    if (brIntroFollowUpSame_(saved, target)) return { state: 'read', saved: saved };
    var intent = { origin: brPilotOrigin_(), meetingId: target.meetingId, revision: target.revision,
      actionId: actionId, choice: choice };
    PropertiesService.getScriptProperties().setProperty('BR_INTRO_FOLLOW_UP_QA_' + chat, JSON.stringify(intent));
    return { state: 'submit', saved: intent };
  } finally { lock.releaseLock(); }
}
function brIntroFollowUpFeedback_(chat, receipt, actionId) {
  if (receipt) {
    var label = receipt.choice === 'Continue' ? 'مایلم ادامه بدهم' : 'گزینهٔ دیگری می‌خواهم';
    return tgSend_(chat, 'پاسخ معارفه ثبت شد: ' + label);
  }
  return tgSend_(chat, 'ثبت پاسخ هنوز تأیید نشده است.', {
    inline_keyboard: [[{ text: 'بررسی وضعیت پاسخ', callback_data: 'iq:' + actionId + ':r' }]]
  });
}
function brIntroFollowUpStart_(message) {
  var command = String(message.text || '').trim();
  var fromNotice = /^\/start(?:@\w+)?\s+if_([a-f0-9]{32})_(0|[1-9][0-9]{0,9})$/.exec(command);
  if (command !== '/introqa' && !fromNotice) return false;
  var target = brIntroFollowUpPilotTarget_(message, message.from);
  if (!target) return true;
  if (fromNotice && (fromNotice[1] !== target.meetingId.replace(/-/g, '') || Number(fromNotice[2]) !== target.revision)) {
    tgSend_(message.chat.id, 'این پیوند مربوط به نسخهٔ فعلی معارفه نیست.');
    return true;
  }
  var chat = message.chat.id, saved = brIntroFollowUpSaved_(chat);
  if (brIntroFollowUpSame_(saved, target)) {
    brIntroFollowUpFeedback_(chat, brIntroFollowUpRead_(chat, saved.meetingId, saved.revision, saved.actionId, saved.choice), saved.actionId);
    return true;
  }
  var review = brIntroFollowUpRead_(chat, target.meetingId, target.revision);
  if (review && review.state.myResponse) brIntroFollowUpFeedback_(chat, review.state.myResponse, review.state.myResponse.actionId);
  else if (!review || !review.state.canRespond) tgSend_(chat, 'ثبت پاسخ برای این نسخهٔ معارفه در دسترس نیست.');
  else {
    var actionId = Utilities.getUuid();
    tgSetVal_('iq:', chat, JSON.stringify({ actionId: actionId, review: review }));
    tgSend_(chat, 'بعد از معارفه مایلید چه‌کار کنید؟', {
      inline_keyboard: [[{ text: 'مایلم ادامه بدهم', callback_data: 'iq:' + actionId + ':c' }],
        [{ text: 'گزینهٔ دیگری می‌خواهم', callback_data: 'iq:' + actionId + ':a' }]]
    });
  }
  return true;
}
function brIntroFollowUpCallback_(query) {
  var match = /^iq:([a-f0-9-]{36}):([car])$/.exec(String(query.data || ''));
  if (!match) return String(query.data || '').indexOf('iq:') === 0;
  var message = query.message;
  var target = message && message.date !== 0 && brIntroFollowUpPilotTarget_(message, query.from);
  if (!target) return true;
  var chat = message.chat.id, actionId = match[1], saved = brIntroFollowUpSaved_(chat);
  if (brIntroFollowUpSame_(saved, target)) {
    brIntroFollowUpFeedback_(chat, brIntroFollowUpRead_(chat, saved.meetingId, saved.revision, saved.actionId, saved.choice), saved.actionId);
    return true;
  }
  var pending;
  try { pending = JSON.parse(tgGetVal_('iq:', chat)); } catch (e) {}
  var preview = pending && pending.review;
  if (!pending || pending.actionId !== actionId || match[2] === 'r' || !preview ||
      !Number.isFinite(preview.reviewedAt) || Date.now() - preview.reviewedAt >= 5 * 60000 ||
      preview.origin !== brPilotOrigin_() ||
      preview.state.meetingId !== target.meetingId || preview.state.revision !== target.revision) {
    tgSend_(chat, 'این دکمه دیگر قابل استفاده نیست. معارفه را دوباره باز کنید.');
    return true;
  }
  var choice = match[2] === 'c' ? 'Continue' : 'Alternative';
  var claimed = brIntroFollowUpClaim_(chat, target, actionId, choice);
  if (claimed.state === 'busy') tgSend_(chat, 'لطفاً دوباره همان دکمه را بزنید.');
  else if (claimed.state === 'read') {
    saved = claimed.saved;
    brIntroFollowUpFeedback_(chat, brIntroFollowUpRead_(chat, saved.meetingId, saved.revision, saved.actionId, saved.choice), saved.actionId);
  } else {
    var result = brIntroFollowUpSubmit_(chat, preview, actionId, choice);
    brIntroFollowUpFeedback_(chat, result.receipt, actionId);
  }
  return true;
}

/** v170.114 (E55): امضای قرارداد پل: «v1=» و هگز کوچک HMAC-SHA256 با راز handoff */
/* v170.126 (E17/E18، ریشهٔ ۴۰۱ همهٔ بدنه‌های فارسی): بدون charset اپس‌اسکریپت نویسهٔ غیر ASCII را UTF-8 امضا نمی‌کند و پل UTF-8 امضا می‌کند (PublicLeadSignature.Compute). کلید هم UTF-8 */
function brSign_(text, sec) { return 'v1=' + brHex_(Utilities.computeHmacSha256Signature(text, sec, Utilities.Charset.UTF_8)); }
/* ───── ۳) توکن handoff ورود ───── */
function brHandoffSecret_() {
  if (TG_DRY && TG_MEM['pnlp:TG_BRIDGE_HANDOFF_SECRET'] !== undefined) return String(TG_MEM['pnlp:TG_BRIDGE_HANDOFF_SECRET'] || '');   /* فقط آزمون‌های قدیمی */
  var tok = TG_DRY ? String(TG_MEM['br:token'] || '') : String(PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN') || '');
  return tok ? brB64_(Utilities.computeHmacSha256Signature(BR_HANDOFF_LABEL, tok)) : '';
}
function brB64_(x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); }
/* شانزده بایت تصادفی (دو UUID تصادفی، بی خط) */
function brJti_() {
  if (TG_DRY && TG_MEM['br:jti']) return TG_MEM['br:jti'];
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 32), b = [];
  for (var i = 0; i < 32; i += 2) { var v = parseInt(hex.substr(i, 2), 16); b.push(v > 127 ? v - 256 : v); }
  return brB64_(b);
}
/** توکن handoff؛ '' اگر رمز نیست. */
function brToken_(tid, ph) {
  var sec = brHandoffSecret_();
  if (!sec || !tid) return '';
  try { brLinkCount_(); } catch (eLc) {}
  var iat = Math.floor(pnlNow_() / 1000), p = { tid: Number(tid), iat: iat, exp: iat + BR_TTL_S, jti: brJti_() };
  if (ph) p.ph = ph;
  var payload = brB64_(JSON.stringify(p));
  return payload + '.' + brB64_(Utilities.computeHmacSha256Signature(payload, sec));
}
function brUrl_(tid) { var url = brScopedUrl_(BR_HANDOFF_URL); var t = url && brToken_(tid); return t ? url + t : ''; }

/* ───── ۴) لید تازهٔ بات به پل ───── */
function brLeadUrl_() {
  var v = String(cfg_('BRIDGE_LEAD_URL', '') || '').trim();
  if (/^(off|0|خاموش)$/i.test(v)) return '';
  return brScopedUrl_(BR_LEAD_URL_DEF, v);
}
/** E40: شکل دقیق public-leads پل (camelCase). fullName اجباری؛ دست‌کم یکی از mobile یا telegramUsername؛ message حداکثر ۵۰۰؛ homepage همیشه خالی (فیلد دام) */
function brLeadBody_(o, code, chat) {
  var um = String(o.note || '').match(/@([A-Za-z0-9_]{4,32})/);
  var mobile = tgLatinDigits_(String(o.phone || '').trim());
  if (mobile.charAt(0) === '@' || (chat && mobile === String(chat))) mobile = '';
  var msg = (code ? '[' + code + '] ' : '') + String(o.firstText || '');
  var body = { fullName: String(o.name || '').trim().slice(0, 200) || 'بدون نام', mobile: mobile, telegramUsername: um ? um[1] : '',
    message: msg.slice(0, 500), source: 'Bot', homepage: '' };
  if (/^L-\d{1,16}$/.test(String(code || ''))) body.sourceLeadCode = code;
  return body;
}
cfg_('BRIDGE_NURTURE_SYNC', '');
cfg_('BRIDGE_LEAD_RECEIPTS', '');
cfg_('BRIDGE_VERIFIED_TELEGRAM_INTAKE', '');
cfg_('BRIDGE_RECEPTION_EVENT_FEED', '');

function brNurtureBooking_(code) {
  if (String(cfg_('BRIDGE_NURTURE_SYNC', '') || '').trim() !== 'بله') return 'unbooked';
  return brLeadBookingState_(code);
}

function brLeadBookingState_(code) {
  var status = brLeadReceiptState_(code);
  return status === 'missing' ? 'unknown' : status;
}

function brLeadReceiptState_(code) {
  if (!/^L-\d{1,16}$/.test(String(code || ''))) return 'unknown';
  var url = brScopedUrl_(BR_ORIGIN_DEF + '/api/v2/reception/bot/nurture-booking');
  if (!url) return 'unknown';
  if (TG_DRY) return TG_MEM['nu:bridge'] ? TG_MEM['nu:bridge'](code) : 'unknown';
  var secret = brHandoffSecret_();
  if (!secret) return 'unknown';
  var query = 'sourceLeadCode=' + encodeURIComponent(code) + '&nonce=' + encodeURIComponent(Utilities.getUuid());
  var ts = String(Math.floor(lgNow_() / 1000));
  var headers = {
    'Tajrobeh-Timestamp': ts,
    'Tajrobeh-Signature': brSign_('reception-bot-nurture-booking.v1:' + ts + ':' + query, secret)
  };
  try {
    var response = UrlFetchApp.fetch(url + '?' + query,
      { method: 'get', headers: headers, muteHttpExceptions: true, followRedirects: false });
    if (response.getResponseCode() !== 200) return 'unknown';
    var outcome = JSON.parse(response.getContentText());
    if (outcome.known === false && outcome.booked === false) return 'missing';
    return outcome.known !== true || typeof outcome.booked !== 'boolean' ? 'unknown' : outcome.booked ? 'booked' : 'unbooked';
  } catch (e) { return 'unknown'; }
}

/** یک POST امضاشده؛ خروجی کد HTTP (در آزمون از TG_MEM) */
function brLeadPost_(url, body, sec) {
  var ts = String(Math.floor(lgNow_() / 1000));
  var h = { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_('reception-public-lead.v1:' + ts + ':' + body, sec) };   /* v170.114: قرارداد لین D (E55) */
  if (TG_DRY) { (TG_MEM['br:leads'] = TG_MEM['br:leads'] || []).push({ url: url, body: body, h: h }); var q = TG_MEM['br:leadCodes']; return Number(q && q.length ? q.shift() : (TG_MEM['br:leadCode'] || 200)); }
  var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: body, headers: h, muteHttpExceptions: true, followRedirects: false });
  return r.getResponseCode();
}
/** وضعیت یک‌جا در یک کلید (BRL): شمار امروز و صف ۴۲۹. جای کلیدهای روزانهٔ BRL:<روز> v170.107 */
function brLeadState_(v) {
  if (v !== undefined) { lgProp_('BRL', JSON.stringify(v)); return v; }
  var day = Utilities.formatDate(new Date(lgNow_()), TG_TZ, 'yyyy-MM-dd'), c = {};
  try { c = JSON.parse(lgProp_('BRL') || '{}') || {}; } catch (e) {}
  if (c.day !== day) c = { day: day, ok: 0, confirmed: 0, fail: 0, ln: 0, q: c.q || [] };
  c.q = c.q || []; return c;
}
var BR_LEAD_Q_MAX = 8;
/** صف مشترک پل. مدخل لید دارای کد تا تعیین تکلیف با مدخل قدیمی یا رونوشت جایگزین نمی‌شود. */
function brOutQueue_(it) {
  try {
    if (it && it.t === 'tg' && String(it.b || '').length > BR_MIRROR_Q_MAX_LEN) return false;
    var st = brLeadState_();
    if (it && it.t === 'lead' && st.q.some(function (entry) { return entry && entry.t === 'lead' && entry.code === it.code; })) return true;
    if (st.q.length >= BR_LEAD_Q_MAX) {
      var replace = st.q.findIndex(function (entry) { return !entry || entry.t !== 'lead'; });
      if (replace < 0) return false;
      st.q.splice(replace, 1);
      st.fail++;
    }
    st.q.push(it);
    brLeadState_(st); return true;
  } catch (e) { return false; }
}
function brLeadReceiptEnabled_() {
  return String(cfg_('BRIDGE_LEAD_RECEIPTS', '') || '').trim() === 'بله';
}

var BR_LEAD_DELIVERY_HEAD = 'وضعیت ارسال به بریج';
var BR_VERIFIED_LEAD_HEAD = 'درخواست تأییدشدهٔ تلگرام برای بریج';
var BR_VERIFIED_LEAD_RECEIPT_HEAD = 'رسید شناسهٔ لید بریج';
var BR_VERIFIED_LEAD_PATH = '/api/v2/reception/bot/verified-telegram-leads';
var BR_VERIFIED_LEAD_URL = BR_ORIGIN_DEF + BR_VERIFIED_LEAD_PATH;
var BR_VERIFIED_LEAD_PURPOSE = 'reception-verified-telegram-lead.v1:';
var BR_LEAD_PENDING = 'منتظر بریج|0|0';
var BR_LEAD_CONFIRMED = 'تأیید در بریج';
var BR_LEAD_SHEET_BATCH = 4;

function brLeadConfirmedRequest_(state, code) {
  var parts = String(state || '').split('|');
  var id = parts[2];
  return parts.length === 3 && parts[0] === BR_LEAD_CONFIRMED && /^L-\d{1,16}$/.test(code) && parts[1] === code &&
    id !== '00000000-0000-0000-0000-000000000000' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ? id : '';
}

function brLeadHandoffState_(chat, requireRequest) {
  try {
    var row = tgFindLead_(chat);
    if (row < 2) return null;
    var sheet = tgSS_().getSheetByName(TG_LEADS);
    var noteIndex = 12;
    var deliveryIndex = tgLeadHeadMap_(sheet)[BR_LEAD_DELIVERY_HEAD];
    if (deliveryIndex === undefined || deliveryIndex <= noteIndex) return null;
    var width = deliveryIndex - noteIndex + 1;
    var fields = sheet.getRange(row, noteIndex + 1, 1, width).getValues()[0];
    if (tgLeadChat_(fields[0]) !== String(chat)) return null;
    var saved = fields[width - 1];
    if (!requireRequest && saved === BR_LEAD_CONFIRMED) return {};
    var code = tgLeadCode_(row), id = brLeadConfirmedRequest_(saved, code);
    return id ? { sourceLeadCode: code, requestId: id } : null;
  } catch (e) { return null; }
}

function brLeadHandoffReady_(chat) {
  return !!brLeadHandoffState_(chat, false);
}

function brLeadTracked_(note) {
  return brLeadReceiptEnabled_() && /chat_id: (\d+)/.test(String(note || ''));
}

function brVerifiedLeadEnabled_() {
  return String(cfg_('BRIDGE_VERIFIED_TELEGRAM_INTAKE', '') || '').trim() === 'بله';
}

function brVerifiedLeadSnapshot_(lead) {
  if (!brVerifiedLeadEnabled_()) return '';
  var chat = lead.verifiedTelegramChatId;
  var origin = lead.source === 'Telegram bot' ? 'Bot' : lead.source === 'Telegram mini app' ? 'MiniApp' : '';
  if (!origin || !Number.isSafeInteger(chat) || chat <= 0) return '';
  var publicIntake = brLeadBody_(lead, '', chat);
  if (publicIntake.mobile || publicIntake.telegramUsername) return '';
  return JSON.stringify({
    telegramChatId: chat, fullName: publicIntake.fullName, origin: origin,
    message: String(lead.firstText || '').trim().slice(0, 500)
  });
}

function brVerifiedLeadSend_(job, secret, pending) {
  if (!brVerifiedLeadEnabled_()) return pending;
  var url = brScopedUrl_(BR_VERIFIED_LEAD_URL);
  if (!url) return pending;
  try {
    var snapshot = JSON.parse(job.verified);
    if (!snapshot || !Number.isSafeInteger(snapshot.telegramChatId) || snapshot.telegramChatId <= 0 ||
        typeof snapshot.fullName !== 'string' || !['Bot', 'MiniApp'].includes(snapshot.origin) || typeof snapshot.message !== 'string') {
      return 'نیاز به بررسی|دادهٔ ثبت تلگرام';
    }
    var body = JSON.stringify({ sourceLeadCode: job.code, telegramChatId: snapshot.telegramChatId,
      fullName: snapshot.fullName, origin: snapshot.origin, message: snapshot.message });
    var ts = String(Math.floor(lgNow_() / 1000));
    var headers = { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_(BR_VERIFIED_LEAD_PURPOSE + ts + ':' + body, secret) };
    var status, content;
    if (TG_DRY) {
      (TG_MEM['br:verifiedRequests'] = TG_MEM['br:verifiedRequests'] || []).push({ url: url, body: body, headers: headers });
      var test = TG_MEM['br:verifiedResponse'] || {};
      status = test.status; content = test.content;
    } else {
      var response = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: body,
        headers: headers, muteHttpExceptions: true, followRedirects: false });
      status = response.getResponseCode(); content = response.getContentText();
    }
    if (status === 400 || status === 409 || status === 422) return 'نیاز به بررسی|HTTP ' + status;
    if (status !== 200) return pending;
    var receipt = JSON.parse(content);
    if (receipt && receipt.sourceLeadCode === job.code && brReceptionUuid_(receipt.leadId)) {
      job.bridgeReceipt = { sourceLeadCode: job.code, leadId: receipt.leadId.toLowerCase(), origin: url.slice(0, -BR_VERIFIED_LEAD_PATH.length) };
      return BR_LEAD_CONFIRMED + '|' + job.code + '|' + receipt.leadId.toLowerCase();
    }
  } catch (e) {}
  return pending;
}

/* Structured intake pilot. The UI owns explicit confirmation and durable action state. */
function brStructuredIntakeHttp_(kind, body) {
  if (!['preview', 'record', 'receipt'].includes(kind)) return null;
  var origin = brPilotOrigin_(), secret = origin && brHandoffSecret_();
  if (!secret) return null;
  var raw = JSON.stringify(body);
  if (!raw || Utilities.newBlob(raw).getBytes().length > 4096) return null;
  var ts = String(Math.floor(Date.now() / 1000));
  var purpose = 'reception-bot-structured-intake.' + kind + '.v1:';
  try {
    var response = UrlFetchApp.fetch(origin + '/api/v2/reception/bot/structured-intake/' + kind, {
      method: 'post', contentType: 'application/json', payload: raw, muteHttpExceptions: true, followRedirects: false,
      headers: { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_(purpose + ts + ':' + raw, secret) }
    });
    var code = response.getResponseCode();
    if (code !== 200) return { code: code };
    var text = response.getContentText();
    if (text.length > 8192) return null;
    return { code: code, value: JSON.parse(text) };
  } catch (e) { return null; }
}

function brStructuredIntakeValid_(chat, edit) {
  var uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  var empty = '00000000-0000-0000-0000-000000000000';
  return Number.isSafeInteger(chat) && chat > 0 && edit &&
    typeof edit.sourceLeadCode === 'string' && edit.sourceLeadCode.length > 0 && edit.sourceLeadCode.length <= 64 &&
    uuid.test(edit.requestId) && edit.requestId !== empty && uuid.test(edit.actionId) && edit.actionId !== empty &&
    Number.isInteger(edit.expectedRevision) && edit.expectedRevision >= 0 && edit.expectedRevision < 2147483647;
}

function brStructuredIntakePreview_(chat, edit) {
  if (!brStructuredIntakeValid_(chat, edit) || !edit.answers) return null;
  var response = brStructuredIntakeHttp_('preview', { chatId: chat, edit: edit });
  var review = response && response.value;
  if (!review || review.requestId !== edit.requestId || review.actionId !== edit.actionId ||
      review.revision !== edit.expectedRevision || !review.answers ||
      typeof review.reviewToken !== 'string' || !review.reviewToken || review.reviewToken.length > 1800) return null;
  return { chatId: chat, origin: brPilotOrigin_(), edit: JSON.stringify(edit), review: review };
}

function brStructuredIntakeReceipt_(response, edit) {
  var r = response && response.value;
  return r && r.requestId === edit.requestId && r.actionId === edit.actionId &&
    r.revision === edit.expectedRevision + 1 && r.status === 'recorded' ? r : null;
}

function brStructuredIntakeRecord_(chat, preview, confirmed) {
  if (confirmed !== true || !preview || preview.chatId !== chat || preview.origin !== brPilotOrigin_()) return null;
  var edit = JSON.parse(preview.edit);
  if (!brStructuredIntakeValid_(chat, edit)) return null;
  return brStructuredIntakeReceipt_(brStructuredIntakeHttp_('record', {
    chatId: chat, edit: edit, reviewToken: preview.review.reviewToken
  }), edit);
}

function brStructuredIntakeReadReceipt_(chat, edit) {
  if (!brStructuredIntakeValid_(chat, edit)) return null;
  return brStructuredIntakeReceipt_(brStructuredIntakeHttp_('receipt', {
    chatId: chat, sourceLeadCode: edit.sourceLeadCode, requestId: edit.requestId, actionId: edit.actionId
  }), edit);
}

function brStructuredIntakeClaim_(chat, preview) {
  var edit = JSON.parse(preview.edit), key = 'BR_STRUCTURED_INTAKE_QA:' + chat;
  var lock = tgLock_();
  if (!lock.tryLock(250)) return null;
  try {
    var properties = PropertiesService.getScriptProperties();
    var saved = JSON.parse(properties.getProperty(key) || 'null');
    if (saved && saved.origin === preview.origin && saved.requestId === edit.requestId &&
        saved.expectedRevision === edit.expectedRevision) {
      return saved.actionId === edit.actionId ? { edit: saved, submit: false } : { conflict: true };
    }
    var intent = { origin: preview.origin, requestId: edit.requestId, sourceLeadCode: edit.sourceLeadCode,
      actionId: edit.actionId, expectedRevision: edit.expectedRevision };
    properties.setProperty(key, JSON.stringify(intent));
    return { edit: intent, submit: true };
  } finally { lock.releaseLock(); }
}

function brStructuredIntakeSaved_(chat, origin, target) {
  try {
    var intent = JSON.parse(PropertiesService.getScriptProperties().getProperty('BR_STRUCTURED_INTAKE_QA:' + chat) || 'null');
    return intent && intent.origin === origin && intent.requestId === target.requestId &&
      intent.sourceLeadCode === target.sourceLeadCode ? intent : null;
  } catch (e) { return null; }
}

function brStructuredIntakeAllowed_(chat) {
  return !!brPilotOrigin_() &&
    String(cfg_('BRIDGE_STRUCTURED_INTAKE_QA_CHATS', '') || '').split(/[,\s]+/).includes(String(chat));
}

/* The linked account is taken from Telegram initData, and the request from its accepted lead row. */
function brStructuredIntakeApi_(p, confirm) {
  var who = tgApiWho_(p), chat = who && Number(who.chat);
  if (!who || !brStructuredIntakeAllowed_(chat)) return { ok: false, error: 'unavailable' };
  var origin = brPilotOrigin_();
  var target = brLeadHandoffState_(chat, true);
  if (!target) return { ok: false, error: 'missing_request' };
  var cacheKey = 'bsi:';
  if (!confirm) {
    var previous = brStructuredIntakeSaved_(chat, origin, target);
    if (previous && previous.expectedRevision === p.revision) {
      var readback = brStructuredIntakeReadReceipt_(chat, previous);
      return readback ? { ok: true, receipt: readback } : { ok: false, error: 'unknown' };
    }
    var a = p.answers || {}, answers = { service: a.service };
    if (a.service === 'couple') answers.attendance = a.attendance;
    if (a.service === 'child') { answers.childAgeBand = a.childAgeBand; answers.guardianConfirmed = a.guardianConfirmed; }
    if (a.service === 'individual') answers.adultConfirmed = a.adultConfirmed;
    answers.residence = a.residence;
    if (!['couple', 'child', 'individual'].includes(answers.service)) return { ok: false, error: 'invalid_answers' };
    var edit = Object.assign(target, { actionId: Utilities.getUuid(), expectedRevision: p.revision, answers: answers });
    var preview = brStructuredIntakePreview_(chat, edit);
    if (!preview) return { ok: false, error: 'review_unavailable' };
    preview.reviewedAt = Date.now();
    tgSetVal_(cacheKey, chat, JSON.stringify(preview));
    return { ok: true, review: { actionId: edit.actionId, revision: edit.expectedRevision, answers: preview.review.answers } };
  }
  if (p.confirmed !== true) return { ok: false, error: 'confirmation_required' };
  try {
    var intent = brStructuredIntakeSaved_(chat, origin, target);
    if (intent && intent.actionId === p.actionId) {
      var readback = brStructuredIntakeReadReceipt_(chat, intent);
      return readback ? { ok: true, receipt: readback } : { ok: false, error: 'unknown' };
    }
    var saved = JSON.parse(tgGetVal_(cacheKey, chat) || 'null');
    if (!saved || saved.origin !== origin || saved.chatId !== chat || saved.review.actionId !== p.actionId ||
        saved.review.requestId !== target.requestId || JSON.parse(saved.edit).sourceLeadCode !== target.sourceLeadCode ||
        Date.now() - saved.reviewedAt >= 5 * 60000) return { ok: false, error: 'review_expired' };
    var claim = brStructuredIntakeClaim_(chat, saved);
    if (!claim) return { ok: false, error: 'busy' };
    if (claim.conflict) return { ok: false, error: 'different_action' };
    var receipt = claim.submit ? brStructuredIntakeRecord_(chat, saved, true) : null;
    if (!receipt) receipt = brStructuredIntakeReadReceipt_(chat, claim.edit);
    return receipt ? { ok: true, receipt: receipt } : { ok: false, error: 'unknown' };
  } catch (e) { return { ok: false, error: 'unknown' }; }
}

function brLeadDeliveryState_(value) {
  var parts = /^منتظر بریج\|(\d+)\|(\d+)(?:\|[a-zA-Z0-9-]+)?$/.exec(String(value || ''));
  return parts ? { due: Number(parts[1]), attempts: Number(parts[2]) } : null;
}

var BR_RECEPTION_EVENT_PATH = '/api/v2/reception/bot/lead-events';
var BR_RECEPTION_EVENT_PURPOSE = 'reception-bot-lead-event.v1:';
var BR_RECEPTION_EVENT_COLUMNS = ['رخداد بریج', 'وضعیت رخداد بریج', 'درخواست رخداد بریج'];
var BR_RECEPTION_EVENT_SCAN = 'BR_RECEPTION_EVENT_SCAN';

function brReceptionEnabled_() {
  return String(cfg_('BRIDGE_RECEPTION_EVENT_FEED', '') || '').trim() === 'بله';
}

function brReceptionUuid_(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) &&
    value !== '00000000-0000-0000-0000-000000000000';
}

function brReceptionRecord_(text) {
  try { return JSON.parse(String(text)); } catch (error) { return null; }
}

function brReceptionHeaders_(sheet, create) {
  var start = TG_LEAD_EV_HEAD.length + 1;
  var cells = sheet.getRange(1, start, 1, BR_RECEPTION_EVENT_COLUMNS.length);
  var current = cells.getValues()[0];
  if (BR_RECEPTION_EVENT_COLUMNS.every(function (header, i) { return header === current[i]; })) return true;
  if (!create || current.some(function (value) { return value !== ''; })) return false;
  cells.setValues([BR_RECEPTION_EVENT_COLUMNS]);
  return true;
}

function brReceptionStage_(sheet, event, now, row) {
  if (event.receptionKind !== 'first_contact' || !/^L-\d{1,16}$/.test(event.code || '') || !brReceptionEnabled_()) return;
  var url = brScopedUrl_(BR_ORIGIN_DEF + BR_RECEPTION_EVENT_PATH);
  if (!url || !brReceptionHeaders_(sheet, true)) throw new Error('Reception feed destination or sheet headers are unavailable.');
  var origin = url.slice(0, -BR_RECEPTION_EVENT_PATH.length);
  var last = sheet.getLastRow(), recordCol = TG_LEAD_EV_HEAD.length + 1;
  if (last > 1) {
    var previous = sheet.getRange(2, 2, last - 1, 1).createTextFinder(event.code)
      .matchEntireCell(true).matchCase(true).findAll();
    if (previous.some(function (hit) {
      var staged = brReceptionRecord_(sheet.getRange(hit.getRow(), recordCol).getValue());
      return staged && staged.sourceLeadCode === event.code && staged.kind === 'first_contact' && staged.origin === origin;
    })) return;
  }
  row.push(JSON.stringify({ sourceId: Utilities.getUuid(), sourceLeadCode: event.code, kind: 'first_contact',
    occurredAt: now.toISOString(), origin: origin }), '', '');
}

function brReceptionReceipt_(sourceLeadCode) {
  var leads = tgSS_().getSheetByName(TG_LEADS);
  if (!leads || leads.getLastRow() < 2) return null;
  var headings = tgLeadHeadMap_(leads);
  var receipt = headings[BR_VERIFIED_LEAD_RECEIPT_HEAD], code = headings[TG_LEAD_CODE_HEAD];
  if (receipt === undefined || code === undefined) return null;
  var hits = leads.getRange(2, code + 1, leads.getLastRow() - 1, 1).createTextFinder(sourceLeadCode)
    .matchEntireCell(true).matchCase(true).findAll();
  if (hits.length !== 1) return null;
  var row = hits[0].getRow();
  if (leads.getRange(row, code + 1).getValue() !== sourceLeadCode) return null;
  return brReceptionRecord_(leads.getRange(row, receipt + 1).getValue());
}

function brReceptionPost_(url, wire, secret) {
  var ts = String(Math.floor(lgNow_() / 1000));
  try {
    var response = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: wire,
      headers: { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_(BR_RECEPTION_EVENT_PURPOSE + ts + ':' + wire, secret) },
      muteHttpExceptions: true, followRedirects: false });
    var status = response.getResponseCode();
    if ([400, 404, 409, 422].indexOf(status) >= 0) return 'review';
    if (status !== 200) return 'retry';
    var receipt = brReceptionRecord_(response.getContentText()), sent = brReceptionRecord_(wire);
    return receipt && receipt.sourceId === sent.sourceId && receipt.sourceLeadCode === sent.sourceLeadCode &&
      receipt.leadId === sent.leadId ? 'sent' : 'retry';
  } catch (error) { return 'retry'; }
}

function brReceptionTick_() {
  if (TG_DRY || !brReceptionEnabled_()) return 0;
  var url = brScopedUrl_(BR_ORIGIN_DEF + BR_RECEPTION_EVENT_PATH), secret = brHandoffSecret_();
  if (!url || !secret) return 0;
  var origin = url.slice(0, -BR_RECEPTION_EVENT_PATH.length);
  var lock = tgLock_(), jobs = [], sheet, start = TG_LEAD_EV_HEAD.length + 1;
  if (!lock.tryLock(1000)) return 0;
  try {
    sheet = tgSS_().getSheetByName(TG_LEAD_EV_TAB);
    if (!sheet || sheet.getLastRow() < 2 || !brReceptionHeaders_(sheet, false)) return 0;
    var properties = PropertiesService.getScriptProperties(), last = sheet.getLastRow(), now = lgNow_();
    var from = Number(properties.getProperty(BR_RECEPTION_EVENT_SCAN));
    if (!Number.isSafeInteger(from) || from < 2 || from > last) from = Math.max(2, last - 79);
    var batch = sheet.getRange(from, start, Math.min(80, last - from + 1), 3).getValues(), i = 0, lookups = 0;
    for (; i < batch.length && lookups < 4; i++) {
      var raw = batch[i][0], event = brReceptionRecord_(raw), state = brReceptionRecord_(batch[i][1]) || {};
      if (!event || !brReceptionUuid_(event.sourceId) || !/^L-\d{1,16}$/.test(event.sourceLeadCode || '') ||
          event.kind !== 'first_contact' || event.origin !== origin || state.final || state.due > now ||
          typeof event.occurredAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(event.occurredAt) ||
          !Number.isFinite(Date.parse(event.occurredAt))) continue;
      lookups++;
      var receipt = brReceptionReceipt_(event.sourceLeadCode);
      if (!receipt || receipt.sourceLeadCode !== event.sourceLeadCode || receipt.origin !== origin || !brReceptionUuid_(receipt.leadId)) continue;
      var wire = JSON.stringify({ sourceId: event.sourceId, sourceLeadCode: event.sourceLeadCode, leadId: receipt.leadId,
        kind: event.kind, occurredAt: event.occurredAt });
      var row = from + i, cell = sheet.getRange(row, start + 1, 1, 2);
      if (batch[i][2] && batch[i][2] !== wire) { cell.setValues([[JSON.stringify({ final: 'review' }), batch[i][2]]]); continue; }
      var attempts = (Number(state.attempts) || 0) + 1;
      var lease = JSON.stringify({ token: Utilities.getUuid(), due: now + 10 * 60000, attempts: attempts });
      cell.setValues([[lease, wire]]);
      jobs.push({ row: row, raw: raw, lease: lease, wire: wire, attempts: attempts });
    }
    SpreadsheetApp.flush();
    properties.setProperty(BR_RECEPTION_EVENT_SCAN, String(from + i > last ? 2 : from + i));
  } finally { lock.releaseLock(); }

  var completed = 0;
  jobs.forEach(function (job) {
    var outcome = brReceptionPost_(url, job.wire, secret);
    if (!lock.tryLock(1000)) return;
    try {
      var current = sheet.getRange(job.row, start, 1, 3).getValues()[0];
      if (current[0] !== job.raw || current[1] !== job.lease || current[2] !== job.wire) return;
      var state = outcome !== 'retry' || job.attempts >= 8 ? { final: outcome === 'sent' ? 'sent' : 'review' }
        : { attempts: job.attempts, due: lgNow_() + Math.min(60, 5 * Math.pow(2, job.attempts - 1)) * 60000 };
      sheet.getRange(job.row, start + 1).setValue(JSON.stringify(state));
      SpreadsheetApp.flush();
      if (outcome === 'sent') completed++;
    } finally { lock.releaseLock(); }
  });
  return completed;
}

function brLeadSheetRetry_(job, url, secret) {
  var delay = Math.min(60, 5 * Math.pow(2, Math.min(4, job.attempts))) * 60000;
  var pending = 'منتظر بریج|' + (lgNow_() + delay) + '|' + (job.attempts + 1);
  if (job.verified) return brVerifiedLeadSend_(job, secret, pending);
  var lookup = brLeadReceiptState_(job.code);
  if (lookup === 'booked' || lookup === 'unbooked') return BR_LEAD_CONFIRMED;
  if (lookup !== 'missing') return pending;

  var body = brLeadBody_(job.lead, job.code, job.chat);
  if (!body.mobile && !body.telegramUsername) return 'نیاز به بررسی|اطلاعات تماس';
  var status;
  try { status = brLeadPost_(url, JSON.stringify(body), secret); } catch (e) { return pending; }
  if (status === 400 || status === 422) return 'نیاز به بررسی|HTTP ' + status;
  return pending;
}

/* صف روی خود سطر لید است. قفل فقط برای برداشتن کار و ثبت وضعیت گرفته می‌شود. */
function brLeadSheetTick_() {
  if (TG_DRY || !brLeadReceiptEnabled_()) return 0;
  var url = brLeadUrl_(), secret = brHandoffSecret_();
  if (!url || !secret) return 0;
  var lock = tgLock_();
  if (!lock.tryLock(1000)) return 0;
  var jobs = [];
  try {
    var sh = tgSS_().getSheetByName(TG_LEADS), last = sh.getLastRow();
    if (last < 2) return 0;
    var column = tgLeadCol_(BR_LEAD_DELIVERY_HEAD);
    var verifiedColumn = tgLeadHeadMap_(sh)[BR_VERIFIED_LEAD_HEAD];
    var now = lgNow_();
    var pending = sh.getRange(2, column, last - 1, 1).getValues();
    for (var i = 0; i < pending.length && jobs.length < BR_LEAD_SHEET_BATCH; i++) {
      var state = brLeadDeliveryState_(pending[i][0]);
      if (!state || state.due > now) continue;
      var row = i + 2, cell = sh.getRange(row, column);
      var values = sh.getRange(row, 1, 1, 13).getValues()[0];
      var code = tgLeadCode_(row);
      if (!/^L-\d{1,16}$/.test(code)) continue;
      var lease = 'منتظر بریج|' + (now + 10 * 60000) + '|' + state.attempts + '|' + Utilities.getUuid();
      cell.setValue(lease);
      var verified = verifiedColumn === undefined ? '' : sh.getRange(row, verifiedColumn + 1).getValue();
      jobs.push({ cell: cell, row: row, lease: lease, code: code, attempts: state.attempts, chat: tgLeadChat_(values[12]), verified: verified,
        lead: { name: values[3], phone: values[5], firstText: values[7], note: values[12] } });
    }
    if (jobs.length) SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  var confirmed = 0;
  jobs.forEach(function (job) {
    var next = brLeadSheetRetry_(job, url, secret);
    if (!lock.tryLock(1000)) return;
    try {
      if (String(job.cell.getValue()) !== job.lease) return;
      if (job.bridgeReceipt) {
        if (String(sh.getRange(job.row, tgLeadCodeCol_()).getValue()).trim() !== job.code) return;
        var receiptCell = sh.getRange(job.row, tgLeadCol_(BR_VERIFIED_LEAD_RECEIPT_HEAD));
        var receipt = JSON.stringify(job.bridgeReceipt);
        var saved = String(receiptCell.getValue() || '');
        if (saved && saved !== receipt) { job.cell.setValue('نیاز به بررسی|تعارض رسید بریج'); return; }
        receiptCell.setValue(receipt);
      }
      job.cell.setValue(next);
      SpreadsheetApp.flush();
      if (next === BR_LEAD_CONFIRMED || brLeadConfirmedRequest_(next, job.code)) confirmed++;
    } finally { lock.releaseLock(); }
  });
  return confirmed;
}

/** بستن تلاش فقط پس از دیدن مرجع پایدار؛ 2xx فرم عمومی به‌تنهایی این شاهد را ندارد. */
function brLeadAttempt_(url, body, sec, code, verify) {
  var track = code && brLeadReceiptEnabled_();
  var status;
  try { status = brLeadPost_(url, body, sec); } catch (e) { status = 0; }
  if (!track) return status >= 200 && status < 300 ? 'ok' : status === 429 ? 'later' : 'fail';
  if (verify && brLeadBookingState_(code) !== 'unknown') return 'confirmed';
  return status === 429 || status === 0 || status >= 500 || (status >= 200 && status < 300) ? 'later' : 'fail';
}
/** خروجی: 'ok' | 'skip' | 'fail' | 'later' (۴۲۹: در صف، تیک بعدی دوباره). هرگز خطا بالا نمی‌دهد. */
function brLeadPush_(o, row) {
  try {
    var mm = String(o && o.note || '').match(/chat_id: (\d+)/);
    var web = !mm && String(o && o.channel || '') === 'فرم سایت';   /* v170.113 (E42، E53): لید فرم سایت هم به پل */
    if (!mm && !web) return 'skip';   /* واتس‌اپ و بقیه: هنوز نه */
    if (row && brLeadTracked_(o.note)) return 'later';
    var url = brLeadUrl_(), sec = brHandoffSecret_();
    if (!url || !sec) return 'skip';
    var code = ''; try { code = row && typeof row === 'number' && typeof tgLeadCode_ === 'function' ? tgLeadCode_(row) : ''; } catch (eC) {}
    var b = brLeadBody_(o, code, mm ? mm[1] : '');
    if (web) { b.source = 'Website'; b.telegramUsername = ''; delete b.sourceLeadCode; if (!b.mobile) return 'skip'; }   /* فرم سایت: موبایل اجباری */
    if (!b.mobile && !b.telegramUsername) return 'skip';   /* پل بی موبایل و یوزرنیم ۴۰۰ می‌دهد */
    var body = JSON.stringify(b), res = brLeadAttempt_(url, body, sec, b.sourceLeadCode);
    if (res === 'later') {
      if (brOutQueue_(b.sourceLeadCode && brLeadReceiptEnabled_() ? { t: 'lead', b: body, code: b.sourceLeadCode } : body)) return res;
      res = 'fail';
    }
    var st = brLeadState_();
    st[res] = (st[res] || 0) + 1;
    brLeadState_(st);
    return res;
  } catch (e) { try { Logger.log('brLeadPush_: ' + String(e.message || e).slice(0, 120)); } catch (e2) {} try { var s2 = brLeadState_(); s2.fail++; brLeadState_(s2); } catch (e3) {} return 'fail'; }
}
/** از tgTick5: در هر دور هر مدخل را حداکثر یک بار بررسی می‌کند. */
function brLeadRetryTick_() {
  var st = brLeadState_(); if (!st.q.length) return 0;
  var n = 0;
  for (var remaining = st.q.length; remaining > 0 && st.q.length; remaining--) {
    var it = st.q[0], tg = it && typeof it === 'object' && it.t === 'tg', sch = it && typeof it === 'object' && it.t === 'sch', c;
    var url = tg ? brTgUrl_() : sch ? brSchUrl_() : brLeadUrl_(), sec = tg ? brSecret_() : sch ? brSchSecret_() : brHandoffSecret_();
    if (it && it.t === 'lead') {
      if (!url || !sec || !brLeadReceiptEnabled_()) {
        st.q.push(st.q.shift());
        continue;
      }
      var res = brLeadBookingState_(it.code) !== 'unknown'
        ? 'confirmed' : brLeadAttempt_(url, it.b, sec, it.code, true);
      if (res === 'later') {
        st.q.push(st.q.shift());
        continue;
      }
      st.q.shift();
      st[res] = (st[res] || 0) + 1;
      if (res === 'confirmed') n++;
      continue;
    }
    if (!url || !sec) { st.q.shift(); continue; }   /* خاموش شد: دور ریخته می‌شود */
    try { c = tg ? brMirrorPost_(url, it.b, sec) : sch ? brSchPost_(url, it.b, sec) : brLeadPost_(url, it, sec); } catch (e) { c = 0; }
    if (sch && (c === 429 || c === 0 || c >= 500)) break;
    if (sch) { st.q.shift(); st.sch = st.sch || { ok: 0, fail: 0 }; if (c >= 200 && c < 300) st.sch.ok++; else st.sch.fail++; continue; }
    if (c === 429 || c === 0 || (tg && c >= 500)) break;
    st.q.shift();
    if (tg) continue;
    if (c >= 200 && c < 300) { st.ok++; n++; } else st.fail++;
  }
  brLeadState_(st);
  return n;
}
/* ───── ۵) خوراک فقط‌خواندنی مچ‌میکینگ درمانگران برای پل (E53 بند ۳) ─────
   GET <exec>?api=br_ther&ts=<ثانیهٔ یونیکس>&sig=v1=<هگز HMAC-SHA256("bot-match-feed.v1:<ts>:api=br_ther", راز handoff)>؛ اختلاف زمان حداکثر ۵ دقیقه.
   فقط فیلدهای درمانگر (همان که مچ بات به کار می‌برد، به‌اضافهٔ کد، شهر، قیمت پایه و چت تلگرام)؛ هیچ دادهٔ مراجع. */
function brTherFeed_(p) {
  var sec = brHandoffSecret_(), ts = Number(p.ts || 0), now = Math.floor((TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now()) / 1000);
  var hit = function (ok) { try { var h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (eH) {} h[ok ? 'ok' : 'auth'] = (h[ok ? 'ok' : 'auth'] || 0) + 1; h[ok ? 'at' : 'authAt'] = new Date(now * 1000).toISOString(); lgProp_('BRF', JSON.stringify(h)); } catch (eS) {} };   /* v170.117 (E62.۴) */
  if (!sec || !ts || Math.abs(now - ts) > 300) { hit(false); return { ok: false, error: 'auth' }; }
  /* v170.114 (E56): متن امضا «bot-match-feed.v1:<ts>:api=br_ther»؛ sig با یا بی پیشوند v1= (Apps Script سرآیند GET را نمی‌بیند، پس امضا در پرسمان است) */
  var want = brSign_('bot-match-feed.v1:' + String(p.ts) + ':api=br_ther', sec).slice(3);
  if (!tgSafeEq_(String(p.sig || '').toLowerCase().replace(/^v1=/, ''), want)) { hit(false); return { ok: false, error: 'auth' }; }
  hit(true);
  /* v170.119 (E64): پاسخ از کش (تیک ۳۰ دقیقه‌ای می‌سازد)؛ ساختن زنده با ۱۵۷ درمانگر و هزار قاعده بیش از مهلت ۳۰ ثانیهٔ پل طول می‌کشید */
  var c = brFeedCacheGet_();
  if (c) return c;
  return brFeedBuild_(now, true);
}

/** ساختن خوراک مچ (درمانگر و وقت‌ها)؛ با keep در کش هم می‌نشیند و زمان ساخت در BRF ثبت می‌شود */
/* v170.127 (D2، ۲۱ آبان): موبایل درمانگر برای جور کردن در پل (۱۲ از ۱۲۴ جور می‌شد). منبع: ستون «شمارهٔ تماس» تب «افراد»، با chat_id یا نام. فقط رقم و «+». */
function brPhone_(v) {
  var d = tgLatinDigits_(String(v == null ? '' : v)).replace(/[^\d+]/g, '');
  if (d.charAt(0) === '+') d = '+' + d.slice(1).replace(/\+/g, ''); else d = d.replace(/\+/g, '');
  return d.replace(/\D/g, '').length >= 10 ? d : '';
}
function brPhoneMap_() {
  var m = {};
  try {
    tgPeopleList_().forEach(function (p) {
      var ph = brPhone_(p.phone); if (!ph) return;
      String(p.chat || '').split(/[,،;\s]+/).forEach(function (c) { c = (c.match(/\d{5,}/) || [''])[0]; if (c) m[c] = ph; });
      if (p.name) m['n:' + tgNorm_(p.name)] = ph;
    });
  } catch (e) {}
  return m;
}
/* telegramId فقط رقم (اولین شناسهٔ عددی؛ خانه‌های چندشناسه‌ای پل را نمی‌خواند) + mobile اگر هست */
function brFeedIdentity_(chatRaw, name, phoneBy) {
  var tid = (tgLatinDigits_(String(chatRaw || '')).match(/\d{5,}/) || [''])[0];
  var o = { telegramId: tid }, mob = (tid && phoneBy[tid]) || phoneBy['n:' + tgNorm_(name)] || '';
  if (mob) o.mobile = mob;
  return o;
}
function brFeedBuild_(now, keep) {
  var t0 = Date.now();
  var rows = {}; try { (TG_DRY ? (TG_MEM['pnl:thers'] || []) : tgTherapistRows_()).forEach(function (t) { rows[tgNorm_(t.name)] = t; }); } catch (eR) {}
  var pub = tgThPubList_(), phoneBy = brPhoneMap_();
  var list = pub.map(function (t) {
    var r = rows[tgNorm_(t.n)] || {};
    var idn = brFeedIdentity_(typeof pnlChatOf_ === 'function' ? pnlChatOf_(r) : String(r.chat || ''), t.n, phoneBy);   /* v170.127 (D2): پل با therapistId، موبایل ۱۰ رقم آخر یا telegramId عددی می‌شناسد، نه v1UserId */
    var o = { name: t.d || t.n, code: String(r.code || ''), telegramId: idn.telegramId, active: !!t.a,
      gender: t.g, approach: t.sp, mode: t.md, city: t.ct || String(r.city || ''), years: t.yr, languages: t.lg, ages: t.ag, focus: t.fc, groups: t.gr, pools: t.pl,
      couples: !!t.cp, abroad: !!(t.ab || r.abroad), inPerson: !!t.ip, style: t.st, tier: t.tr, rate: r.rate == null ? '' : r.rate, timezone: String(r.tz || ''),
      /* v170.120 (E66): rate = ستون «نرخ جلسه (تومان)» هاب، برای یک جلسهٔ درمان فردی به طول sessionMinutes؛ قیمت جدای خارج در بات نیست */
      rateToman: brNum_(r.rate), sessionMinutes: brNum_(r.slen),
      v1UserId: brNum_(r.v1) || undefined,   /* v170.122 (E68): ستون v1_user_id هاب؛ اگر نیست، فیلد نمی‌آید */
      about: t.ab2, page: t.pg };
    if (idn.mobile) o.mobile = idn.mobile;
    return o;
  });
  /* v170.115 (E60): وقت‌های درمانگر از همان داده‌ای که tgFreeSlots_ می‌خواند؛ فقط دادهٔ درمانگر، به وقت تهران */
  var sl = brTherSlots_();
  list.forEach(function (o, i) { var k = tgNorm_(pub[i].n); o.weekly = sl.weekly[k] || []; o.introSlots = sl.intro[k] || []; });
  var out = { ok: true, version: 2, at: new Date(now * 1000).toISOString(), timezone: 'Asia/Tehran', therapists: list };
  try { var h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (eH) {} h.buildMs = Date.now() - t0; h.builtAt = out.at; lgProp_('BRF', JSON.stringify(h)); } catch (eB) {}
  if (keep) brFeedCachePut_(out);
  return out;
}
function brNum_(v) { var d = Number(tgLatinDigits_(String(v == null ? '' : v)).replace(/[^\d.]/g, '')); return d > 0 ? d : null; }
var BR_FEED_CHUNK = 90000;
function brFeedCachePut_(o) {
  try {
    var s = JSON.stringify(o), n = Math.ceil(s.length / BR_FEED_CHUNK), kv = { 'brf:n': String(n) };
    for (var i = 0; i < n; i++) kv['brf:' + i] = s.slice(i * BR_FEED_CHUNK, (i + 1) * BR_FEED_CHUNK);
    if (TG_DRY) { TG_MEM['brf:cache'] = kv; return true; }
    CacheService.getScriptCache().putAll(kv, 21600); return true;
  } catch (e) { return false; }
}
function brFeedCacheGet_() {
  try {
    var c = TG_DRY ? (TG_MEM['brf:cache'] || {}) : null, n;
    if (!TG_DRY) { var sc = CacheService.getScriptCache(); n = Number(sc.get('brf:n') || 0); if (!n) return null; var keys = []; for (var i = 0; i < n; i++) keys.push('brf:' + i); c = sc.getAll(keys); c['brf:n'] = String(n); }
    n = Number(c['brf:n'] || 0); if (!n) return null;
    var s = ''; for (var j = 0; j < n; j++) { if (typeof c['brf:' + j] !== 'string') return null; s += c['brf:' + j]; }
    return JSON.parse(s);
  } catch (e) { return null; }
}
/** از tgTick5 (هر ۳۰ دقیقه): خوراک تازه در کش، و فرستادن همان به پل (راه برعکس، E64، E65: POST legacy/bot-slots/intake، امضای legacy-bot-slots.v1) وقتی عوض شده یا روزی یک بار. پل بعد از ورود منبع حقیقت است */
function brFeedMin_() { var n = Number(cfg_('BR_FEED_MIN', 60)); return n >= 10 && n <= 720 ? n : 60; }
/* v170.124 (E5): brFeedTick_ بی گارد زمان در هر تیک ۵ دقیقه‌ای می‌رفت (از ۱۶ آبان، حدود ۷۶۰ دقیقه در روز) و سهمیه را می‌خورد؛ tgPrTick_ و بقیهٔ سنگین‌ها رد می‌شدند.
   حالا فقط هر BR_FEED_MIN دقیقه (پیش‌فرض ۶۰؛ کش ۶ ساعته است)، ۸ تا ۲۳ تهران، و بالای ۷۵ دقیقهٔ مصرف نمی‌رود. پل فقط وقتی داده عوض شده یا روزی یک بار می‌گیرد. */
function brFeedDue_() {
  var h = typeof bgHour_ === 'function' ? bgHour_() : 12;
  if (h < 8 || h > 23) return false;
  return v16810Due_('BR_FEED_AT', brFeedMin_());
}
function brFeedTick_() {
  var now = Math.floor((TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now()) / 1000);
  var o = brFeedBuild_(now, true), url = brSlotsUrl_(), sec = brHandoffSecret_();
  if (!url || !sec) return 'cache';
  var body = JSON.stringify(o), h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (e) {}
  var sum = brHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(o.therapists), Utilities.Charset.UTF_8)).slice(0, 16);
  if (h.pushSum === sum && now - Number(h.pushAt || 0) < 86400) return 'same';   /* E65: هر بار که عوض شد، وگرنه روزی یک بار */
  var ts = String(now), hd = { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_('legacy-bot-slots.v1:' + ts + ':' + body, sec) }, code = 0;   /* E65: قرارداد لین D */
  try {
    if (TG_DRY) { (TG_MEM['br:slots'] = TG_MEM['br:slots'] || []).push({ url: url, body: body, h: hd }); code = Number(TG_MEM['br:slotsCode'] || 200); }
    else code = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: body, headers: hd, muteHttpExceptions: true, followRedirects: false }).getResponseCode();
  } catch (eP) { code = 0; }
  h.pushCode = code; if (code >= 200 && code < 300) { h.pushSum = sum; h.pushAt = now; }
  lgProp_('BRF', JSON.stringify(h));
  return 'push ' + code;
}
var BR_SLOTS_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/legacy/bot-slots/intake';   /* E65 */
function brSlotsUrl_() {
  var u = String(cfg_('BRIDGE_SLOTS_URL', '') || '').trim();
  if (/^(off|0|خاموش)$/i.test(u)) return '';
  if (brPilotOrigin_() === null && u && u.indexOf(BR_ORIGIN_DEF + '/') !== 0) return '';
  return brScopedUrl_(BR_SLOTS_URL_DEF, u);
}
/** یک‌بارهٔ خودکار v170.119 (E64، فقط‌خواندنی): زمان ساخت خوراک، و درخواست‌های پل تا الان */
function brV170119Stat() {
  var h0 = {}; try { h0 = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (e) {}
  var now = Math.floor((TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now()) / 1000);
  var o = brFeedBuild_(now, true), h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (e2) {}
  return 'ساخت خوراک: ' + h.buildMs + ' میلی‌ثانیه · درمانگر ' + ((o && o.therapists) || []).length + ' · در کش: ' + (brFeedCacheGet_() ? 'بله' : 'نه') +
    ' · درخواست پل تا پیش از این: درست ' + (h0.ok ? h0.ok - 1 : 0) + ' (آخرین ' + (h0.at || '-') + ')، امضای رد ' + (h0.auth || 0) + ' (آخرین ' + (h0.authAt || '-') + ')';
}

/** E60: قاعدهٔ هفتگی (weekday 0 یکشنبه تا 6 شنبه، from/to، kind therapy|intro) و ردیف‌های آزاد معارفه، کلید با نام نرمال */
function brTherSlots_() {
  var weekly = {}, intro = {};
  function addM(hhmm, min) { var p = hhmm.split(':'), t = Number(p[0]) * 60 + Number(p[1]) + min; return ('0' + Math.floor(t / 60) % 24).slice(-2) + ':' + ('0' + t % 60).slice(-2); }
  [[TG_KIND_MEET, 'intro'], [TG_KIND_SESS, 'therapy']].forEach(function (kk) {
    var rules = []; try { rules = tgWeeklyRules_('', kk[0]); } catch (eW) {}
    rules.forEach(function (r) {
      var k = tgNorm_(r.name), len = 0; try { len = tgScLen_(r.name, kk[0]); } catch (eL) { len = TG_SLOT_MIN; }
      (weekly[k] = weekly[k] || []).push({ weekday: Number(r.iso) % 7, from: r.hhmm, to: addM(r.hhmm, len || TG_SLOT_MIN), kind: kk[1] });
    });
  });
  var free = []; try { free = tgFreeSlots_(''); } catch (eF) {}
  /* v170.127 (D2 «معارفهٔ تازه ۰»): وقت آزاد معارفه امروز همه از قاعدهٔ هفتگی ساخته می‌شود (ردیف «آزاد» دستی در «اسلات معارفه» تقریباً نیست)؛
     پیش از این هر وقت weekly کنار گذاشته می‌شد و introSlots همیشه خالی بود. حالا هر وقت آزاد واقعی (رزروشده و مرخصی برداشته) با تاریخ می‌رود. */
  free.forEach(function (x) { var k = tgNorm_(x.therapist); (intro[k] = intro[k] || []).push({ date: x.dateIso, from: x.hhmm, to: addM(x.hhmm, TG_SLOT_MIN) }); });
  return { weekly: weekly, intro: intro };
}

/* ───── v170.117 (E62.۳، Q29): ورودی مدرسهٔ پل برای فرم ۱۹ لکان ─────
   501143 هر ثبت فرم را به بات می‌فرستد؛ بات همان بدنه را (بی کلیدهای داخلی فلوئنت) به پل می‌دهد، با سربرگ
   Tajrobeh-Intake-Secret = base64url(HMAC-SHA256(کلید = راز مشترک بات، «tajrobeh-school-intake-v1»)). راز از بات بیرون نمی‌رود.
   تنظیم: BRIDGE_SCH_URL (off خاموش)، BRIDGE_SCH_FORMS (پیش‌فرض 19). شکست یا ۴۲۹ در صف مشترک BRL (t:'sch') می‌ماند. */
var BR_SCH_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/school/course-registrations/intake';
function brSchUrl_() { var u = String(cfg_('BRIDGE_SCH_URL', '') || '').trim(); if (u === 'off' || brPilotOrigin_() !== null) return ''; return /^https:\/\/bridge\.tajrobeh\.life\//.test(u) ? u : BR_SCH_URL_DEF; }
function brSchSecret_() { var s = brHandoffSecret_(); return s ? brB64_(Utilities.computeHmacSha256Signature('tajrobeh-school-intake-v1', s)) : ''; }
function brSchForms_() { return String(cfg_('BRIDGE_SCH_FORMS', '') || '19').split(/[\s,،]+/).filter(Boolean); }
function brSchPost_(url, body, sec) {
  if (TG_DRY) { (TG_MEM['br:sch'] = TG_MEM['br:sch'] || []).push({ url: url, body: body, h: { 'Tajrobeh-Intake-Secret': sec } }); return Number(TG_MEM['br:schCode'] || 200); }
  var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true, followRedirects: false, headers: { 'Tajrobeh-Intake-Secret': sec } });
  return r.getResponseCode();
}
/** خروجی: 'ok' | 'skip' | 'later' | 'fail' */
function brSchIntake_(raw) {
  try {
    var fid = String(raw && raw.form_id || '');
    if (!fid || brSchForms_().indexOf(fid) < 0) return 'skip';
    var url = brSchUrl_(), sec = brSchSecret_();
    if (!url || !sec) return 'skip';
    var b = {};
    Object.keys(raw).forEach(function (k) { if (/^_fluentform|^__fluent|^_wp_http_referer$/.test(k)) return; b[k] = raw[k]; });
    if (!b.course) b.course = 'lacan';
    b.source = 'Website';
    var body = JSON.stringify(b), c = 0;
    try { c = brSchPost_(url, body, sec); } catch (eP) { c = 0; }
    var st = brLeadState_(); st.sch = st.sch || { ok: 0, fail: 0 };
    if (c >= 200 && c < 300) { st.sch.ok++; brLeadState_(st); return 'ok'; }
    try { Logger.log('brSchIntake_: پل HTTP ' + c); } catch (eL) {}
    if (c === 429 || c === 0 || c >= 500) { brLeadState_(st); brOutQueue_({ t: 'sch', b: body }); return 'later'; }
    st.sch.fail++; brLeadState_(st); return 'fail';
  } catch (e) { return 'fail'; }
}

/** یک‌بارهٔ خودکار v170.117 (E62.۴، فقط‌خواندنی): خوراک مچ از درون با امضای درست، فقط شمارها؛ و درخواست‌های پل تا الان */
function brV170117Stat() {
  var ts = Math.floor((TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now()) / 1000), sec = brHandoffSecret_();
  var f = brTherFeed_({ ts: String(ts), sig: brSign_('bot-match-feed.v1:' + ts + ':api=br_ther', sec) }), T = (f && f.therapists) || [];
  var h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (e) {}
  return 'خوراک: ok=' + !!(f && f.ok) + ' نسخه ' + (f && f.version) + ' · درمانگر ' + T.length + ' · با هفتگی ' + T.filter(function (t) { return (t.weekly || []).length; }).length +
    ' (قاعده ' + T.reduce(function (a, t) { return a + (t.weekly || []).length; }, 0) + ') · با معارفهٔ آزاد ' + T.filter(function (t) { return (t.introSlots || []).length; }).length +
    ' · درخواست پل: درست ' + (h.ok ? h.ok - 1 : 0) + ' (آخرین ' + (h.at || '-') + ')، امضای رد ' + (h.auth || 0) + ' (آخرین ' + (h.authAt || '-') + ')';
}

/** E46 بند ۵: شمار پیوند ورود ساخته‌شدهٔ امروز (در همان کلید BRL) */
function brLinkCount_() { var st = brLeadState_(); st.ln = (st.ln || 0) + 1; brLeadState_(st); }
function brLeadNightLine_() {
  var c = brLeadState_();
  var inv = 0; try { inv = Object.keys(JSON.parse(lgProp_('LG_INV') || '{}')).length; } catch (e2) {}
  return '🌉 پل امروز: ' + tgFa_(c.ok || 0) + ' پاسخ موفق API لید' + (c.confirmed ? '، ' + tgFa_(c.confirmed) + ' لید تأییدشده با کد' : '') + (c.fail ? '، ' + tgFa_(c.fail) + ' شکست' : '') + (c.q.length ? '، ' + tgFa_(c.q.length) + ' در صف تلاش مجدد' : '') + ' · پیوند «ورود به تجربه» امروز: ' + tgFa_(c.ln || 0) + ' · دعوت تا امروز: ' + tgFa_(inv) + ' درمانگر' + (c.sch ? ' · پاسخ موفق API مدرسه: ' + tgFa_(c.sch.ok || 0) + (c.sch.fail ? '، ' + tgFa_(c.sch.fail) + ' شکست' : '') : '');
}
function brTests() {
  var log = [], fail = 0;
  function ok(n, c, d) { if (c) log.push('✓ ' + n); else { fail++; log.push('✗ ' + n + (d ? ' · ' + d : '')); } }
  var keep = { dry: TG_DRY, mem: TG_MEM, own: TG_OWNER_CHAT, cfg: TG_CFG_ };
  TG_DRY = true; TG_OWNER_CHAT = '9001'; TG_MEM = { 'lg:now': String(Date.now()), 'pnlp:BRIDGE_TG_SECRET': 'test-only-bridge-secret-0123456789', 'pnlp:TG_BRIDGE_HANDOFF_SECRET': 'test-only-handoff-secret' };
  try {
    TG_CFG_ = { BRIDGE_TG_URL: 'https://bridge.example.test/tg' };
    var u1 = { update_id: 1, message: { chat: { id: 9001 }, text: 'سلام' } }, u2 = { update_id: 2, message: { chat: { id: 7777 }, text: 'x' } };
    ok('رونوشت فقط برای چت آزمایشی (پیش‌فرض مالک)، بدنهٔ خام و سربرگ راز (روی کد قبلی مردود)', brMirror_(JSON.stringify(u1), u1) === true && brMirror_(JSON.stringify(u2), u2) === false &&
      TG_MEM['br:mirror'].length === 1 && TG_MEM['br:mirror'][0].raw === JSON.stringify(u1) && TG_MEM['br:mirror'][0].h[BR_MIRROR_HDR] === 'test-only-bridge-secret-0123456789');
    TG_CFG_ = { BRIDGE_TG_URL: 'https://bridge.example.test/tg', BRIDGE_TEST_CHATS: '7777, 8888' };
    ok('فهرست چت‌های آزمایشی از تنظیمات؛ دکمه هم', brMirror_('{}', { update_id: 3, callback_query: { from: { id: 8888 }, message: { chat: { id: 8888 } } } }) === true && brMirror_('{}', u1) === false);
    TG_CFG_ = {};
    ok('بی نشانی، رونوشتی نیست و خطایی نمی‌دهد', brMirror_('{}', u2) === false);
    /* E36 */
    TG_MEM['br:mirror'] = [];
    ok('نشانی پیش‌فرض پل بی تنظیم (روی کد قبلی مردود)', brMirror_('{}', u1) === true && TG_MEM['br:mirror'][0].url === BR_TG_URL_DEF && /telegram-webhook$/.test(BR_TG_URL_DEF));
    TG_CFG_ = { BRIDGE_TG_URL: 'off' };
    ok('«off» رونوشت را خاموش می‌کند', brMirror_('{}', u1) === false && brTgUrl_() === '');
    TG_CFG_ = {}; delete TG_MEM['pnlp:BRIDGE_TG_SECRET']; TG_MEM['br:token'] = 'test-only-bot-token';
    var want = brHex_(Utilities.computeHmacSha256Signature('tajrobeh-bridge-telegram-mirror-v1', 'test-only-bot-token'));
    TG_MEM['br:mirror'] = [];
    ok('بی صندوق، راز سربرگ از توکن بات ساخته می‌شود و هر بار همان است (روی کد قبلی مردود)', brMirror_('{}', u1) === true && TG_MEM['br:mirror'][0].h[BR_MIRROR_HDR] === want && want.length === 64 && brSecret_() === want);
    TG_MEM['br:token'] = '';
    ok('بی توکن و بی صندوق، رونوشتی نیست', brMirror_('{}', u1) === false);
    TG_MEM['br:token'] = 'test-only-bot-token';
    ok('بی کلید خاموشی، بات قدیمی به چت آزمایشی هم جواب می‌دهد', brMuted_(u1) === false);
    TG_CFG_ = { BRIDGE_TEST_MUTE: 'بله' };
    ok('با «بله»، فقط چت آزمایشی بی پاسخ بات قدیمی است', brMuted_(u1) === true && brMuted_(u2) === false);
    TG_CFG_ = { BRIDGE_TEST_MUTE: 'بله', BRIDGE_TG_URL: 'off' };
    ok('رونوشت خاموش باشد، خاموشی پاسخ هم اثر ندارد', brMuted_(u1) === false);
    TG_CFG_ = {};
    /* v170.109: صف مشترک بادوام پل برای رونوشت ناموفق */
    TG_MEM['br:mirror'] = []; TG_MEM['br:mirrorCode'] = 503;
    var raw1 = JSON.stringify(u1);
    ok('رونوشت با ۵xx در صف مشترک می‌ماند (روی کد قبلی مردود)', brMirror_(raw1, u1) === false && brLeadState_().q.length === 1 && brLeadState_().q[0].t === 'tg' && brLeadState_().q[0].b === raw1);
    TG_MEM['br:mirrorCode'] = 400;
    ok('۴۰۰ صف نمی‌شود (شکل بد، تکرار بی‌فایده)', brMirror_(raw1, u1) === false && brLeadState_().q.length === 1);
    ok('آپدیت بزرگ صف نمی‌شود', brOutQueue_({ t: 'tg', b: new Array(4000).join('x') }) === false);
    TG_MEM['br:mirrorCode'] = 503;
    ok('تیک: پل هنوز ۵xx، صف می‌ماند', brLeadRetryTick_() === 0 && brLeadState_().q.length === 1);
    TG_MEM['br:mirrorCode'] = 200; var nM = TG_MEM['br:mirror'].length;
    ok('تیک: پل برگشت، همان بدنهٔ خام با سربرگ راز می‌رود و صف خالی', brLeadRetryTick_() === 0 && brLeadState_().q.length === 0 && TG_MEM['br:mirror'].length === nM + 1 &&
      TG_MEM['br:mirror'][nM].raw === raw1 && !!TG_MEM['br:mirror'][nM].h[BR_MIRROR_HDR]);
    ok('doPost پاسخ بات را فقط با brMuted_ کنار می‌گذارد', /brMuted_\(body\);\s*if \(!muted\) \{\s*audWebhook_\(body, Number\(e.parameter.tj_received_at\), receiptRequested\);\s*tgHandle\(body, receiptRequested\);\s*\}/.test(String(doPost)));
    ok('doPost بعد از پاسخ بات رونوشت می‌فرستد و مسیر پشتیبان دارد',
      /tgHandle\(body, receiptRequested\);[\s\S]*brMirror_\(raw, body, muted && receiptRequested\)/.test(String(doPost)) && /bridge_backup/.test(String(doPost)));

    /* پشتیبان */
    var bytes = Utilities.newBlob('پروندهٔ رمزشدهٔ آزمون').getBytes(), b64 = Utilities.base64Encode(bytes);
    var sha = brHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)), now = Date.UTC(2026, 9, 24, 3, 0, 0), date = new Date(now).toISOString();
    TG_MEM['br:now'] = String(now);
    var sig = brHex_(Utilities.computeHmacSha256Signature(date + sha, 'test-only-handoff-secret'));
    var r = brBackupIn_({ kind: 'bridge_backup', date: date, sha256: sha, data: b64, sig: sig, name: 'x.enc' });
    ok('پشتیبان درست ذخیره می‌شود؛ نام تاریخ‌دار (روی کد قبلی مردود)', r.ok && r.size === bytes.length && TG_MEM['br:files'].length === 1 && /^bridge-backup-.*\.enc$/.test(TG_MEM['br:files'][0].name), JSON.stringify(r));
    ok('امضای نادرست رد، هیچ نوشتنی', !brBackupIn_({ date: date, sha256: sha, data: b64, sig: sig.replace(/^./, sig[0] === 'a' ? 'b' : 'a') }).ok && TG_MEM['br:files'].length === 1);
    TG_MEM['br:now'] = String(now + 11 * 60000);
    ok('اختلاف ساعت بیش از ۱۰ دقیقه رد', brBackupIn_({ date: date, sha256: sha, data: b64, sig: sig }).error === 'date');
    TG_MEM['br:now'] = String(now);
    ok('هش نادرست رد', brBackupIn_({ date: date, sha256: sha, data: Utilities.base64Encode(Utilities.newBlob('دیگر').getBytes()), sig: sig }).error === 'sha');
    for (var i = 0; i < 31; i++) TG_MEM['br:files'].push({ name: 'f' + i, size: 1 });
    brBkTrim_();
    ok('فقط ۳۰ تای آخر؛ قدیمی‌ترها به سطل زباله', TG_MEM['br:files'].length === 30 && TG_MEM['br:trash'].length === 2 && TG_MEM['br:trash'][0] === TG_MEM['br:trash'][0]);
    var G = 1073741824;
    ok('نگه‌داشت پشتیبان: جای کافی ۱۲۰، کم ۳۰، بی‌سقف ۱۲۰', brBkKeep_(10 * G, 100 * G) === 120 && brBkKeep_(97 * G, 100 * G) === 30 && brBkKeep_(10 * G, 0) === 120);
    TG_MEM['br:keep'] = 120; for (var j = 0; j < 100; j++) TG_MEM['br:files'].push({ name: 'g' + j, size: 1 }); brBkTrim_();
    ok('با ۱۲۰، ۱۳۰ پرونده به ۱۲۰ می‌رسد', TG_MEM['br:files'].length === 120); delete TG_MEM['br:keep'];
    var i1 = rlIncident_(null, { pending: 3, oldest_age_s: 200, recovered_24h: 5 }, 1);
    var i2 = rlIncident_(null, { pending: 4, oldest_age_s: 400, recovered_24h: 5 }, 2);
    var i3 = rlIncident_(i2.state, { pending: 9, oldest_age_s: 900, recovered_24h: 5 }, 3);
    var i4 = rlIncident_(i3.state, { pending: 0, oldest_age_s: 0, recovered_24h: 14, failed_24h: 0 }, 4);
    ok('E19: هشدار رله فقط بعد از ۵ دقیقه، یک بار برای هر رویداد، و یک خط برگشت با شمار رسیده‌ها (روی کد قبلی مردود)', !i1.msg && /۴ پیام/.test(i2.msg) && !i3.msg && i3.state && /۹ پیام نگه‌داشته‌شده به بات رسید/.test(i4.msg) && i4.state === null, [i2.msg, i4.msg].join(' | '));
    ok('E19: واچ‌داگ صف رله را می‌خواند و کش تکراری ۶ ساعت است', String(tgWatchdog).indexOf('tgRelayHealth_') > -1 && /c\.put\('u' \+ id, '1', 21600\)/.test(String(tgHandle)));
    TG_MEM['pnlp:TG_BRIDGE_HANDOFF_SECRET'] = '';
    ok('بی راز، هیچ پشتیبانی پذیرفته نمی‌شود', brBackupIn_({ date: date, sha256: sha, data: b64, sig: sig }).error === 'no_secret');
  } catch (e) { fail++; log.push('✗ خطا: ' + e + (e && e.stack ? ' ' + String(e.stack).slice(0, 300) : '')); }
  TG_DRY = keep.dry; TG_MEM = keep.mem; TG_OWNER_CHAT = keep.own; TG_CFG_ = keep.cfg;
  Logger.log(log.join('\n') + '\n\n' + (fail ? '❌ ' + fail + ' ایراد' : '✅ پیوند با پل درست است'));
  return tgTestTally_(log, fail);
}

/* ─────────────── v170.123 (E70): خوراک امضاشدهٔ هاب برای برش ───────────────
   راه برعکس، مثل BotSlots: بات هر بخش را به نشانی خودش در پل می‌فرستد.
   POST <پایه>/<section>/intake؛ امضا «legacy-bot-cutover.v1:<section>:<ts>:<بدنهٔ خام>» با راز handoff.
   فقط فهرست سفید ستون‌ها (نام سرستون هاب ← نام انگلیسی). ستون کارت، شبا و نام صاحب حساب هرگز (CO_DENY).
   هر بخش روزی یک بار (BRIDGE_CUTOVER_EVERY_H)؛ شکست ۶ ساعت بعد؛ ۴۰۴ یعنی رابط پل هنوز نیست و تیک می‌ایستد.
   پایه: تنظیم BRIDGE_CUTOVER_URL (off = خاموش). هیچ پیامی به کسی نمی‌رود. */
var CO_URL_DEF = 'https://bridge.tajrobeh.life/api/v2/legacy/bot-cutover/';
var CO_DENY = /کارت|شبا|IBAN|صاحب\s*حساب|حساب\s*بانکی/i;
var CO_CHUNK_CHARS = 600000;   /* سقف ۲ مگابایت پل؛ هر نویسه در UTF-8 حداکثر ۳ بایت */
var CO_CHUNK_ROWS = 3000;
var CO_BUDGET_MS = 120000;
var CO_SAME = { at: 'زمان', leadKey: 'کد لید', who: 'کی', channel: 'کانال', what: 'چه شد', from: 'از', to: 'به', note: 'یادداشت' };
/* f: فیلد ← نام سرستون، یا فهرست نام‌ها، و عدد = جای ستون (۰-پایه) اگر سرستون پیدا نشد. th: فیلد نام درمانگر برای افزودن کد و chat */
var CO_SECTIONS = [
  { s: 'people', tabs: [{ b: 'hub', t: 'افراد' }], key: function (o) { return o.id || o.chatId; },
    f: { id: 'شناسه', name: 'نام', telegramUsername: 'یوزرنیم تلگرام', chatId: 'chat_id', roles: 'نقش‌ها', circleOrCourse: 'حلقه یا دوره', status: 'وضعیت', phone: 'شمارهٔ تماس', email: 'ایمیل', approach: 'رویکرد', acceptsSupervision: 'سوپرویژن می‌پذیرد؟' }, list: ['roles'] },
  { s: 'leads', tabs: [{ b: 'hub', t: 'لیدها' }], key: function (o) { return o.code; },
    f: { code: 'کد لید', createdDate: ['تاریخ', 0], createdTime: ['زمان', 1], source: ['منبع', 2], name: ['نام', 3], channel: ['کانال', 4], contact: ['شماره / شناسه', 5], insideIran: ['داخل یا خارج', 6], firstText: ['متن اولیه', 7],
         status: ['وضعیت', 8], owner: ['مسئول', 9], lastContact: ['آخرین تماس', 10], result: ['نتیجه', 11], note: ['یادداشت', 12], requestType: 'نوع درخواست', topic: 'موضوع اصلی',
         th1: 'درمانگر پیشنهادی ۱', th2: 'درمانگر پیشنهادی ۲', th3: 'درمانگر پیشنهادی ۳', referralDate: 'تاریخ ارجاع', introArranged: 'معارفه هماهنگ شد؟', leadType: 'نوع لید' },
    fix: function (o) { var l = [o.th1, o.th2, o.th3].filter(Boolean); delete o.th1; delete o.th2; delete o.th3; if (l.length) o.suggestedTherapists = l; delete o.code; } },
  { s: 'lead-events', tabs: [{ b: 'hub', t: 'رویدادهای لید' }], key: function (o) { return o.leadKey ? [o.leadKey, o.row || '', o.at || ''].join('|') : ''; },
    f: Object.assign({ row: 'سطر' }, CO_SAME), dt: ['at'], fix: function (o) { delete o.row; } },
  { s: 'lead-sources', tabs: [{ b: 'hub', t: 'کدهای start', kind: 'start' }, { b: 'hub', t: 'نقشهٔ کلمه‌ها', kind: 'word' }],
    key: function (o) { return o.kind === 'start' ? (o.code ? 'start:' + o.code : '') : (o.word ? 'word:' + (o.page || '') + ':' + o.word : ''); },
    f: { code: 'کد', label: ['برچسب', 'برچسب فارسی'], page: 'پیج', word: 'کلمه', destination: 'مقصد', requestType: 'نوع درخواست', sessionMode: 'حالت جلسه', venueKey: 'شناسهٔ مکان', topic: 'موضوع', utm: 'کد UTM' } },
  { s: 'lead-clicks', tabs: [{ b: 'hub', t: 'کلیک‌های تماس' }], key: function (o) { return o.date ? [o.date, o.time || '', o.code || ''].join('|') : ''; },
    f: { date: ['تاریخ', 0], time: ['ساعت', 'زمان', 1], channel: ['کانال', 2], source: ['منبع', 3], page: ['صفحه', 4], owner: ['مسئول', 5], code: ['کد', 6] } },
  { s: 'tasks', tabs: [{ b: 'hub', t: 'کارها' }], key: function (o) { return o.code; },
    f: { code: 'کد', title: 'عنوان', description: 'شرح', team: 'تیم', owner: 'مسئول', ownerChatId: 'chat_id', priority: 'اولویت', due: 'مهلت', status: 'وضعیت', ownerNote: 'یادداشت مسئول',
         createdBy: 'ایجاد توسط', createdAt: 'تاریخ ایجاد', updatedAt: 'آخرین تغییر', link: 'پیوند', recurrence: 'تکرار' }, fix: function (o) { delete o.code; } },
  { s: 'therapist-leave', tabs: [{ b: 'hub', t: 'مرخصی درمانگران' }], key: function (o) { return o.therapist && o.from ? o.therapist + '|' + o.from : ''; }, th: 'therapist',
    f: { therapist: 'درمانگر', from: 'از', to: 'تا', registeredAt: 'ثبت', note: 'یادداشت' } },
  { s: 'therapist-applications', tabs: [{ b: 'hub', t: 'جذب تراپیست', origin: 'reception' }, { b: 'school', t: 'اپلای تراپیست', origin: 'school' }], key: function (o) { return o.code; },
    f: { code: 'کد اپلای', name: ['نام', 'نام کامل'], date: 'تاریخ', stage: 'مرحله', nextAction: 'اقدام بعدی', nextActionDate: 'تاریخ اقدام بعدی', owner: 'مسئول پذیرش', phone: 'شمارهٔ تماس', email: 'ایمیل',
         telegram: ['تلگرام', 'یوزرنیم تلگرام'], chatId: 'chat_id', city: 'شهر', approach: 'رویکرد', yearsOfPractice: 'سال‌های کار', interviewSupervisor: ['سوپروایزر مصاحبه', 'سوپروایزر مصاحبهٔ دوم'],
         interviewAt: ['زمان مصاحبه', 'زمان مصاحبهٔ دوم'], finalResult: 'نتیجهٔ نهایی', note: 'یادداشت' }, fix: function (o) { delete o.code; } },
  { s: 'venues', tabs: [{ b: 'hub', t: 'مکان‌های حضوری' }], key: function (o) { return o.id; },
    f: { id: 'شناسه', city: 'شهر', name: 'نام مکان', kind: 'نوع', owner: 'مسئول', area: 'محله', status: 'وضعیت', order: 'ترتیب', note: 'یادداشت' }, fix: function (o) { delete o.id; } },
  { s: 'venue-rooms', tabs: [{ b: 'hub', t: 'اتاق‌های حضوری' }], key: function (o) { return o.venueKey && o.room ? o.venueKey + '|' + o.room : ''; },
    f: { venueKey: 'مکان (شناسه)', room: 'اتاق', purpose: 'برای', openDays: 'روزهای باز', from: 'از ساعت', to: 'تا ساعت', status: 'وضعیت', note: 'یادداشت' } },
  { s: 'venue-hours', tabs: [{ b: 'hub', t: 'ساعت‌های حضوری' }], th: 'therapist',
    key: function (o) { return o.venueKey && o.therapist && o.weekday ? [o.venueKey, o.therapist, o.weekday, o.from || ''].join('|') : ''; },
    f: { venueKey: 'مکان (شناسه)', therapist: 'درمانگر', weekday: 'روز', from: 'از ساعت', to: 'تا ساعت', room: 'اتاق', acceptsNewClients: 'مراجع تازه می‌پذیرد؟', therapistConfirmed: 'تأیید درمانگر', recurrence: 'تکرار', fromDate: 'از تاریخ' } },
  /* ⛔ بی نام مراجع: ستون پنجم (۴) این تب نام مراجع است و در فهرست نیست */
  { s: 'venue-occupancy', tabs: [{ b: 'hub', t: 'اشغال هفتگی گاندی' }], th: 'therapist',
    key: function (o) { return o.weekday && o.room && o.hour ? [o.weekday, o.room, o.hour].join('|') : ''; },
    f: { weekday: ['روز', 0], room: ['اتاق', 1], hour: ['ساعت', 2], therapist: ['درمانگر', 3], state: ['وضعیت', 5], fromDate: 'از تاریخ' } },
  { s: 'venue-requests', tabs: [{ b: 'hub', t: 'درخواست‌های حضوری' }], key: function (o) { return o.id; }, th: 'therapist', dt: ['at', 'answeredAt'],   /* v170.129 (D 02:29): ۲۲ ردیف همه bad-at */
    f: { id: 'شناسه', at: 'زمان', therapist: 'درمانگر', therapistChatId: 'chat', venueKey: 'مکان', kind: 'نوع', weekday: 'روز', from: 'از ساعت', to: 'تا ساعت', room: 'اتاق', date: 'تاریخ', text: 'متن',
         status: 'وضعیت', receptionAnswer: 'پاسخ پذیرش', answeredAt: 'زمان پاسخ' }, fix: function (o) { delete o.id; } },
  { s: 'school-courses', tabs: [{ b: 'school', t: 'دوره‌ها' }], key: function (o) { return o.code; },
    f: { code: ['کد دوره', 0], name: ['نام دوره', 'نام', 1], sitePage: ['صفحهٔ سایت', 'صفحه در سایت', 'صفحه', 2], status: ['وضعیت', 3], description: ['توضیح', 'شرح'], owner: 'مسئول', botKey: ['کلید بات', 7] }, fix: function (o) { delete o.code; } },
  { s: 'school-circles', tabs: [{ b: 'school', t: 'حلقه‌ها' }], key: function (o) { return o.code; },
    f: { code: ['کد حلقه', 0], courseCode: ['کد دوره', 'دوره', 1], name: ['نام حلقه', 'نام', 2], status: ['وضعیت', 3], studentCount: ['تعداد دانشجو', 'تعداد'], teacher: 'استاد', note: 'یادداشت' }, fix: function (o) { delete o.code; } },
  { s: 'school-faculty', tabs: [{ b: 'school', t: 'استادان و سوپروایزرها' }], key: function (o) { return o.chatId || o.name; },
    f: { name: 'نام', telegramUsername: 'یوزرنیم تلگرام', chatId: 'chat_id', role: 'نقش', field: 'دوره / حوزه', approach: 'رویکرد', acceptsSupervision: 'سوپرویژن می‌پذیرد؟', status: 'وضعیت', phone: 'شمارهٔ تماس',
         department: 'دپارتمان', displayTitle: 'عنوان نمایشی در سایت', latinName: 'نام لاتین', slug: 'اسلاگ صفحه' } },
  { s: 'school-leads', tabs: [{ b: 'school', t: 'لیدهای مدرسه' }], key: function (o) { return o.id; },
    f: { id: 'شناسهٔ درخواست', requestedAt: 'تاریخ درخواست', name: 'نام کامل', telegramUsername: 'یوزرنیم تلگرام', chatId: 'chat_id', requestedRole: 'نقش درخواستی', course: 'دوره', circle: 'حلقه', phone: 'شمارهٔ تماس',
         email: 'ایمیل', fieldAndUniversity: 'رشته و دانشگاه', applicantNote: 'توضیح متقاضی', status: 'وضعیت', reviewer: 'بررسی‌کننده', decidedAt: 'تاریخ تصمیم', schoolNote: 'یادداشت مدرسه',
         leadCode: 'کد لید مدرسه', funnelStage: 'مرحلهٔ قیف', owner: 'مسئول پیگیری' }, fix: function (o) { delete o.id; } },
  { s: 'school-lead-events', tabs: [{ b: 'school', t: 'رویدادهای مدرسه' }], key: function (o) { return o.leadKey ? [o.leadKey, o.row || '', o.at || ''].join('|') : ''; },
    f: Object.assign({ row: 'سطر' }, CO_SAME), dt: ['at'], fix: function (o) { delete o.row; } },
  { s: 'scholarships', tabs: [{ b: 'school', t: 'بورسیه' }], key: function (o) { return o.id; }, dt: ['at'],
    f: { id: 'شناسه', at: 'زمان', name: 'نام', phone: 'شماره', email: 'ایمیل', chatId: 'chat_id', status: 'وضعیت', fieldAndLevel: 'رشته و مقطع', university: 'دانشگاه', areas: 'زمینه‌های همکاری',
         languageLevel: 'سطح زبان', source: 'منبع', note: 'یادداشت', amount: ['مبلغ', 'مبلغ بورسیه'] }, fix: function (o) { delete o.id; } },
  { s: 'alumni', tabs: [{ b: 'school', t: 'دانش‌آموختگان' }], key: function (o) { return o.id; },
    f: { id: 'شناسه', name: 'نام', latinName: 'نام لاتین', slug: 'اسلاگ صفحه', telegramUsername: 'یوزرنیم تلگرام', chatId: 'chat_id', course: 'دوره', circle: 'حلقه', circleCode: 'کد حلقه',
         graduationYear: 'سال پایان', hours: 'ساعت گذرانده', status: 'وضعیت', clinicTherapist: 'تراپیست کلینیک؟', mentor: 'منتور؟', city: 'شهر', approach: 'رویکرد', email: 'ایمیل', publishAllowed: 'اجازهٔ انتشار' },
    fix: function (o) { delete o.id; } }
];
function coSec_(s) { for (var i = 0; i < CO_SECTIONS.length; i++) if (CO_SECTIONS[i].s === s) return CO_SECTIONS[i]; return null; }
function coBase_() { var u = String(cfg_('BRIDGE_CUTOVER_URL', '') || '').trim(); if (/^(off|0|خاموش)$/i.test(u) || brPilotOrigin_() !== null) return ''; if (!u) return CO_URL_DEF; if (!/^https:\/\/bridge\.tajrobeh\.life\//.test(u)) return ''; return /\/$/.test(u) ? u : u + '/'; }
/** همهٔ خانه‌های تب به‌صورت نمایش هاب (تاریخ همان‌طور که در هاب است)؛ در آزمون از TG_MEM['co:<b>:<t>'] */
function coGrid_(b, t, raw) {
  if (TG_DRY) return TG_MEM['co:' + (raw ? 'raw:' : '') + b + ':' + t] || null;
  var ss = b === 'school' ? tgSchSS_() : tgSS_(), sh = ss.getSheetByName(t);
  if (!sh || sh.getLastRow() < 1) return null;
  var rg = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn());
  return raw ? rg.getValues() : rg.getDisplayValues();
}
/* v170.127 (D2 ۱۹:۰۴): پل فقط رشتهٔ «سال/ماه/روز ساعت:دقیقه» را می‌پذیرد. خانهٔ «زمان» رویدادها Date است (tgLeadEv_ با new Date())
   و نمایشش به قالب محلی شیت بستگی دارد (مثلاً ماه/روز/سال)، پس همهٔ ۷۵۶۷ رویداد «تاریخ بد» شدند. حالا از مقدار خام، به وقت تهران با آفست. */
function coAt_(raw, disp) {
  if (raw && typeof raw.getTime === 'function' && !isNaN(raw.getTime())) return Utilities.formatDate(raw, 'Asia/Tehran', "yyyy-MM-dd'T'HH:mm:ss") + '+03:30';   /* ایران از ۱۴۰۱ ساعت تابستانی ندارد */
  var s = tgLatinDigits_(String(disp == null ? '' : disp)).trim();
  if (!s || /^\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}/.test(s)) return s;
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);   /* ماه/روز/سال (قالب امریکایی شیت) */
  if (!m) return s;
  var p2 = function (x) { return ('0' + x).slice(-2); };
  return m[3] + '-' + p2(m[1]) + '-' + p2(m[2]) + (m[4] ? 'T' + p2(m[4]) + ':' + m[5] + ':' + (m[6] || '00') : '');
}
/** ستون هر فیلد: نام سرستون در یکی از سه ردیف اول (ردیفی که بیشترین سرستون آشنا را دارد)، وگرنه جای ثابت. ستون ممنوع هرگز */
function coCols_(sec, grid) {
  var best = -1, hr = 0, cols = {};
  for (var r = 0; r < Math.min(3, grid.length); r++) {
    var hd = grid[r].map(function (x) { return String(x || '').trim(); }), n = 0, c = {};
    Object.keys(sec.f).forEach(function (k) {
      var alts = [].concat(sec.f[k]), j = -1;
      for (var a = 0; a < alts.length && j < 0; a++) if (typeof alts[a] === 'string') j = hd.indexOf(alts[a]);
      if (j >= 0) { n++; c[k] = j; }
    });
    if (n > best) { best = n; hr = r; cols = c; }
  }
  var head = grid[hr] || [];
  Object.keys(sec.f).forEach(function (k) {
    if (cols[k] === undefined) { var alts = [].concat(sec.f[k]); for (var a = 0; a < alts.length; a++) if (typeof alts[a] === 'number') { cols[k] = alts[a]; break; } }
    if (cols[k] !== undefined && CO_DENY.test(String(head[cols[k]] || ''))) delete cols[k];
  });
  return { hr: hr, cols: cols, found: best };
}
/** شناسه‌های درمانگر از تب درمانگران (کد، v1، chat) برای جورکردن در پل */
function coTherIds_() {
  var m = {};
  try { (TG_DRY ? (TG_MEM['pnl:thers'] || []) : tgTherapistRows_()).forEach(function (t) { m[tgNorm_(t.name)] = { code: String(t.code || ''), v1: brNum_(t.v1), chat: typeof pnlChatOf_ === 'function' ? pnlChatOf_(t) : String(t.chat || '') }; }); } catch (e) {}
  return m;
}
/** ردیف‌های یک بخش؛ ردیف تمام‌خالی نمی‌آید، ردیف بی کلید با key خالی می‌آید تا پل بشمارد و رد کند */
function coRows_(sec, ther) {
  var out = [], st = [];
  sec.tabs.forEach(function (tb) {
    var g = coGrid_(tb.b, tb.t);
    if (!g) { st.push({ tab: tb.t, found: false }); return; }
    var cc = coCols_(sec, g), n = 0, gv = sec.dt ? coGrid_(tb.b, tb.t, true) : null;
    for (var i = cc.hr + 1; i < g.length; i++) {
      var o = {}, any = false;
      Object.keys(cc.cols).forEach(function (k) {
        var v = String(g[i][cc.cols[k]] == null ? '' : g[i][cc.cols[k]]).trim();
        if (sec.dt && sec.dt.indexOf(k) > -1) v = coAt_(gv && gv[i] ? gv[i][cc.cols[k]] : null, v);   /* v170.127 */
        if (v) { o[k] = v; any = true; }
      });
      if (!any) continue;
      if (tb.kind) o.kind = tb.kind;
      if (tb.origin) o.origin = tb.origin;
      (sec.list || []).forEach(function (k) { if (o[k]) o[k] = o[k].split(/\s*[،,]\s*/).filter(Boolean); });
      var key = String(sec.key(o) || '').trim();
      if (sec.fix) sec.fix(o);
      if (sec.th && o[sec.th] && ther) {
        var id = ther[tgNorm_(o[sec.th])];
        if (id) { if (id.code) o.therapistCode = id.code; if (id.v1) o.therapistV1UserId = id.v1; if (id.chat && !o.therapistChatId) o.therapistChatId = id.chat; }
      }
      var row = { key: key }; Object.keys(o).forEach(function (k) { row[k] = o[k]; });
      out.push(row); n++;
    }
    st.push({ tab: tb.t, found: true, rows: n, cols: Object.keys(cc.cols).length, of: Object.keys(sec.f).length,
      missing: Object.keys(sec.f).filter(function (k) { return cc.cols[k] === undefined; }) });
  });
  return { rows: out, stat: st };
}
/** تکه‌ها: هر تکه زیر سقف نویسه و ردیف؛ complete فقط روی تکهٔ آخر */
function coChunks_(s, rows) {
  var parts = [], cur = [], size = 0;
  rows.forEach(function (r) { var n = JSON.stringify(r).length + 1; if (cur.length && (size + n > CO_CHUNK_CHARS || cur.length >= CO_CHUNK_ROWS)) { parts.push(cur); cur = []; size = 0; } cur.push(r); size += n; });
  if (cur.length || !parts.length) parts.push(cur);
  return parts.map(function (p, i) { return JSON.stringify({ section: s, version: 1, chunk: i + 1, chunks: parts.length, complete: i === parts.length - 1, rows: p }); });
}
var CO_LAST_ERR = '', CO_LAST_POST = 0;
/* v170.125 (E، فوری A ۱۶:۴۵): زمان امضا برای هر ارسال تازه گرفته می‌شود (پل پنجرهٔ ±۵ دقیقه دارد و تیک بلند «کهنه» می‌شد)؛ کد خطای پل (errorCode، بی دادهٔ شخصی) برای گزارش نگه داشته می‌شود */
function coPost_(url, s, body, sec, now) {
  var ts = String(Math.floor((TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now()) / 1000));
  var hd = { 'Tajrobeh-Timestamp': ts, 'Tajrobeh-Signature': brSign_('legacy-bot-cutover.v1:' + s + ':' + ts + ':' + body, sec) };
  CO_LAST_ERR = '';
  /* سقف پل: ۶ درخواست در دقیقه (D2)؛ هر ارسال دست‌کم ۱۰٫۵ ثانیه بعد از قبلی */
  var gap = CO_LAST_POST ? 10500 - (Date.now() - CO_LAST_POST) : 0;
  if (gap > 0) { if (TG_DRY) (TG_MEM['co:gaps'] = TG_MEM['co:gaps'] || []).push(gap); else Utilities.sleep(gap); }
  CO_LAST_POST = Date.now();
  if (TG_DRY) {
    (TG_MEM['co:sent'] = TG_MEM['co:sent'] || []).push({ url: url, body: body, h: hd });
    var c = TG_MEM['co:code'], code0 = Number(typeof c === 'function' ? c(s) : (c || 200));
    if (code0 < 200 || code0 >= 300) { var e0 = TG_MEM['co:err']; CO_LAST_ERR = String(typeof e0 === 'function' ? e0(s) : (e0 || '')); }
    return code0;
  }
  try {
    var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: body, headers: hd, muteHttpExceptions: true, followRedirects: false }), code = r.getResponseCode();
    if (code < 200 || code >= 300) { try { CO_LAST_ERR = String(JSON.parse(r.getContentText()).errorCode || '').slice(0, 80); } catch (eJ) { CO_LAST_ERR = ''; } }
    return code;
  } catch (e) { CO_LAST_ERR = 'network'; return 0; }
}
/** از tgTick5: بخش‌های سررسیده را به ترتیب E70 بند ۴ می‌فرستد. وضع در BRC: {بخش: {at, code, try, n}} */
function coTick_() {
  var base = coBase_(), sec = brHandoffSecret_();
  if (!base || !sec) return 'off';
  var now = Math.floor((TG_DRY && TG_MEM['br:now'] ? Number(TG_MEM['br:now']) : Date.now()) / 1000), t0 = Date.now();
  var st = {}; try { st = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e) {}
  var every = (Number(tgLatinDigits_(String(cfg_('BRIDGE_CUTOVER_EVERY_H', '') || ''))) || 24) * 3600;
  if (st._down && now < st._down) return 'wait';
  var ther = null, done = [];
  for (var i = 0; i < CO_SECTIONS.length; i++) {
    if (!TG_DRY && Date.now() - t0 > CO_BUDGET_MS) break;
    var S = CO_SECTIONS[i], x = st[S.s] || {};
    if (x.at && now - x.at < every) continue;
    if (x.try && now - x.try < 6 * 3600) continue;
    if (!ther) ther = coTherIds_();
    var R = coRows_(S, ther), code = 0;
    if (!R.stat.some(function (t) { return t.found; })) { x.code = 'notab'; x.try = now; st[S.s] = x; done.push(S.s + ' notab'); continue; }   /* تب نیست: تکهٔ کامل خالی نفرست، پل همه را پاک‌شده می‌شمارد */
    var bodies = coChunks_(S.s, R.rows);
    for (var j = 0; j < bodies.length; j++) { code = coPost_(base + S.s + '/intake', S.s, bodies[j], sec, now); if (code < 200 || code >= 300) break; }
    x.n = R.rows.length; x.code = code;
    if (code < 200 || code >= 300) { x.err = CO_LAST_ERR; try { tgErr_('coTick_ ' + S.s, 'HTTP ' + code + (CO_LAST_ERR ? ' ' + CO_LAST_ERR : '')); } catch (eE) {} } else delete x.err;   /* شکست دیگر بی‌صدا نیست: در «خطاها» می‌آید (v170.125) */
    if (code >= 200 && code < 300) { x.at = now; delete x.try; } else x.try = code === 429 ? now - 6 * 3600 + 150 : now;   /* ۴۲۹ (سقف نرخ پل): ۲٫۵ دقیقه بعد، نه ۶ ساعت */
    st[S.s] = x; done.push(S.s + ' ' + code);
    if (code === 404 || code === 429 || code === 401) { if (code === 404) st._down = now + 6 * 3600; break; }   /* رابط هنوز نیست، نرخ یا امضا: بقیه بماند */
  }
  if (!done.length) return 'same';
  if (!(st._down && now < st._down)) delete st._down;
  lgProp_('BRC', JSON.stringify(st));
  return done.join(' · ');
}
/* v170.125: خلاصهٔ وضع خوراک برش از BRC؛ فقط نام بخش، کد HTTP، errorCode پل و شمار ردیف (بی دادهٔ شخصی) */
function coSummary_() {
  var st = {}; try { st = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e) {}
  var out = Object.keys(st).filter(function (k) { return k.charAt(0) !== '_' && st[k] && typeof st[k] === 'object'; }).map(function (k) {
    var x = st[k]; return k + '=' + (x.code === undefined ? '-' : x.code) + (x.err ? '(' + x.err + ')' : '') + (x.n !== undefined ? '/' + x.n : '') + (x.at ? ' ok' : '');
  });
  return (st._down ? 'ایست تا ' + st._down + ' · ' : '') + (out.join(' · ') || 'هنوز چیزی نرفته');
}
/** یک‌بارهٔ خودکار v170.125 (فوری A ۱۶:۴۵): یک تیک خوراک را همین‌جا می‌زند و کد پل هر بخش را در خلاصهٔ دیپلوی می‌گذارد */
function coV170125State() {
  var r; try { r = coTick_(); } catch (e) { r = 'خطا ' + String(e).slice(0, 80); }
  return 'تیک: ' + r + ' · وضع: ' + coSummary_() + ' · ' + coSplit_();
}
/* آزمون تقسیم (D2): اگر خوراک اسلات و لید عمومی با همان راز ۲۰۰ گرفته‌اند، راز درست است و ایراد در خود خوراک برش است. فقط کد و شمار. */
function coSplit_() {
  var h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (e) {}
  var l = {}; try { l = brLeadState_() || {}; } catch (e2) {}
  return 'اسلات: ' + (h.pushCode === undefined ? 'هنوز نرفته' : h.pushCode) + (h.pushAt ? ' (ok)' : '') + ' · لید عمومی امروز: ok ' + (l.ok || 0) + ' fail ' + (l.fail || 0);
}
/** یک‌بارهٔ خودکار v170.127 (D2 ۱۹:۰۴): فقط بخش lead-events دوباره، با زمان درست. وضع همان بخش در BRC پاک و یک تیک زده می‌شود؛
 *  بخش‌های دیگر دست نمی‌خورند (همه کمتر از ۲۴ ساعت پیش رفته‌اند). خروجی فقط شمار: ردیف، at خالی، at در قالب پل، کد ارسال. */
function coV170127Events() {
  var R; try { R = coRows_(coSec_('lead-events'), null); } catch (e) { return 'خطا ' + String(e).slice(0, 80); }
  var n = R.rows.length, empty = 0, good = 0, nokey = 0;
  R.rows.forEach(function (r) { if (!r.at) empty++; else if (/^\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}([ T]\d{1,2}:\d{2})?/.test(r.at)) good++; if (!r.key) nokey++; });
  var st = {}; try { st = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e2) {}
  delete st['lead-events']; delete st._down; lgProp_('BRC', JSON.stringify(st));
  var t; try { t = coTick_(); } catch (e3) { t = 'خطا ' + String(e3).slice(0, 60); }
  var x = {}; try { x = (JSON.parse(lgProp_('BRC') || '{}') || {})['lead-events'] || {}; } catch (e4) {}
  return 'ردیف ' + n + ' · at قالب پل ' + good + ' · at خالی ' + empty + ' · بی کلید ' + nokey + ' · ارسال lead-events: ' + (x.code === undefined ? '-' : x.code) + (x.err ? '(' + x.err + ')' : '') + (x.at ? ' ok' : '') + ' · تیک: ' + String(t).slice(0, 80);
}
/** یک‌بارهٔ خودکار v170.129 (D 02:29): venue-requests و scholarships با زمان درست دوباره؛ فقط همین دو بخش. خروجی فقط شمار و کد */
function coV170129Resend() {
  var st = {}; try { st = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e) {}
  delete st['venue-requests']; delete st.scholarships; delete st._down; lgProp_('BRC', JSON.stringify(st));
  var t; try { t = coTick_(); } catch (e2) { t = 'خطا ' + String(e2).slice(0, 60); }
  var x = {}; try { x = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e3) {}
  return ['venue-requests', 'scholarships'].map(function (k) { var y = x[k] || {}; return k + '=' + (y.code === undefined ? '-' : y.code) + (y.n !== undefined ? '/' + y.n : '') + (y.at ? ' ok' : ''); }).join(' · ') + ' · تیک: ' + String(t).slice(0, 60);
}
/** یک‌بارهٔ v170.126 (فوری A ۱۶:۴۵، D2 ۴۰۱ همهٔ بخش‌ها): اثر انگشت راز (۸ هگز اول SHA-256؛ خود راز هرگز) + کد HTTP و errorCode یک ارسال خالی و بی‌ضرر (بخش venues، بی ردیف، complete نه).
 *  خروجی CI ۲۰۰ نویسه است، پس کوتاه. D2 همان اثر انگشت را از رازِ پل می‌گیرد و مقایسه می‌کند. */
function coV170126Probe() {
  var sec = typeof brHandoffSecret_ === 'function' ? brHandoffSecret_() : '', base = coBase_();
  var fp = sec ? brHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sec, Utilities.Charset.UTF_8)).slice(0, 8) : 'بی‌راز';
  /* شاهد کدگذاری روی خود اپس‌اسکریپت: بردار Node (UTF-8) ← امضای صریح UTF-8 و امضای بی charset */
  var vecMsg = 'legacy-bot-cutover.v1:people:1794470000:{"section":"people","rows":[{"key":"P-1","name":"درمانگر نمونه"}]}', vec = '2bac692ec2ba03d0ec2407fa1b83d31e6403aa7574a091cd3a250fe30968b8af';
  var u8 = brHex_(Utilities.computeHmacSha256Signature(vecMsg, 'test-key-123', Utilities.Charset.UTF_8)) === vec ? 1 : 0;
  var raw = brHex_(Utilities.computeHmacSha256Signature(vecMsg, 'test-key-123')) === vec ? 1 : 0;
  var code = -1;
  /* بدنهٔ خالی ولی با یک فیلد فارسی: ۲۰۰ یا ۴۰۰ یعنی امضای فارسی پذیرفته شد، ۴۰۱ یعنی هنوز نه */
  if (base && sec) code = coPost_(base + 'venues/intake', 'venues', JSON.stringify({ section: 'venues', version: 1, chunk: 1, chunks: 1, complete: false, rows: [], note: 'آزمون امضای فارسی' }), sec, 0);
  var st = {}; try { st = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e) {}
  var n401 = Object.keys(st).filter(function (k) { return st[k] && st[k].code === 401; }).length;
  var h = {}; try { h = JSON.parse(lgProp_('BRF') || '{}') || {}; } catch (e2) {}
  var l = {}; try { l = brLeadState_() || {}; } catch (e3) {}
  var out = 'fp=' + fp + ' u8=' + u8 + ' raw=' + raw + ' کد=' + code + (CO_LAST_ERR ? ' err=' + String(CO_LAST_ERR).replace('legacy-error.', '') : '') + ' ۴۰۱=' + n401 + ' اسلات=' + (h.pushCode === undefined ? '-' : h.pushCode) + ' لید=' + (l.ok || 0) + '/' + (l.fail || 0);
  /* A (E17.۴): پس از انتشار، وضع خوراک برش و اسلات صفر شود تا هر ۲۰ بخش و اسلات دوباره بروند (ارسال دوباره بی‌زیان است) */
  try { lgProp_('BRC', '{}'); delete h.pushSum; delete h.pushAt; lgProp_('BRF', JSON.stringify(h)); } catch (e4) {}
  return out;
}
function coNightLine_() {
  var st = {}; try { st = JSON.parse(lgProp_('BRC') || '{}') || {}; } catch (e) {}
  var now = Math.floor(Date.now() / 1000), okN = 0, bad = [];
  CO_SECTIONS.forEach(function (S) { var x = st[S.s]; if (x && x.at && now - x.at < 48 * 3600) okN++; else if (x && x.code && !(x.code >= 200 && x.code < 300)) bad.push(S.s + ' ' + x.code); });
  return '🔗 خوراک برش به پل: ' + tgFa_(okN) + ' از ' + tgFa_(CO_SECTIONS.length) + ' بخش در ۴۸ ساعت گذشته رسید' + (bad.length ? ' · مشکل: ' + bad.slice(0, 4).join('، ') : '');
}
try { TG_NIGHT_LINES.push(coNightLine_); } catch (eNl) {}
/** یک‌بارهٔ خودکار v170.123 (E70، فقط‌خواندنی): هر بخش چند ردیف و کدام فیلد سرستونش پیدا نشد. بی دادهٔ شخصی، فقط شمار و نام فیلد */
function coV170123Stat() {
  var ther = coTherIds_(), out = [];
  CO_SECTIONS.forEach(function (S) {
    var R; try { R = coRows_(S, ther); } catch (e) { out.push(S.s + ': خطا'); return; }
    var nk = R.rows.filter(function (r) { return !r.key; }).length;
    out.push(S.s + ': ' + R.rows.length + ' ردیف' + (nk ? ' (' + nk + ' بی کلید)' : '') + ' · ' + R.stat.map(function (t) { return t.found ? t.cols + '/' + t.of + ' ستون' + (t.missing.length ? ' بی: ' + t.missing.join(',') : '') : 'تب نیست'; }).join(' | '));
  });
  return out.join('\n');
}

try { TG_SUITES.push(['خوراک برش هاب برای پل (E70) v170.123', 'coTests']); } catch (eSu2) {}
function coTests() {
  var log = [], fail = 0;
  function ok(n, c, d) { if (c) log.push('✓ ' + n); else { fail++; log.push('✗ ' + n + (d ? ' · ' + d : '')); } }
  var keep = { dry: TG_DRY, mem: TG_MEM, cfg: TG_CFG_ };
  TG_DRY = true; TG_MEM = { 'lg:now': String(Date.now()), 'br:now': '1800000000000', 'pnlp:TG_BRIDGE_HANDOFF_SECRET': 'test-only-handoff-secret' };
  try {
    TG_CFG_ = {};
    TG_MEM['pnl:thers'] = [{ name: 'درمانگر نمونه', code: 'T-1', chat: '5001', v1: '77' }];
    TG_MEM['co:hub:افراد'] = [['نام', 'یوزرنیم تلگرام', 'chat_id', 'نقش‌ها', 'شمارهٔ کارت', 'شناسه'], ['همکار نمونه', 'sample_user', '4001', 'پذیرش، مالی', '6037000000000000', 'P-1'], ['', '', '', '', '', ''], ['بی شناسه', '', '', '', '', '']];   /* pii:ok ساختگی */
    TG_MEM['co:hub:اشغال هفتگی گاندی'] = [['اشغال هفتگی', '', '', '', '', ''], ['روز', 'اتاق', 'ساعت', 'درمانگر', 'مراجع', 'وضعیت'], ['شنبه', '۱', '۱۰', 'درمانگر نمونه', 'مراجع نمونه', 'پر']];
    TG_MEM['co:hub:لیدها'] = [['تاریخ', 'زمان', 'منبع', 'نام', 'کانال', 'شماره / شناسه', 'داخل یا خارج', 'متن اولیه', 'وضعیت', 'مسئول', 'آخرین تماس', 'نتیجه', 'یادداشت', 'درمانگر پیشنهادی ۱', 'درمانگر پیشنهادی ۲', 'کد لید'],
      ['1405/08/19', '10:00', 'سایت', 'مراجع نمونه', 'تلگرام', '@sample', 'خارج', 'سلام', 'تازه', 'پذیرش', '', '', '', 'درمانگر نمونه', 'درمانگر دوم', 'L-1']];
    TG_MEM['co:hub:مرخصی درمانگران'] = [['درمانگر', 'از', 'تا', 'ثبت', 'یادداشت', 'شبا'], ['درمانگر نمونه', '1405/09/01', '1405/09/05', 'x', '', 'IR000000000000000000000000']];   /* pii:ok ساختگی */
    var P = coRows_(coSec_('people'), coTherIds_()).rows;
    ok('ردیف خالی نمی‌آید؛ بی کلید با key خالی می‌آید تا پل بشمارد', P.length === 2 && P[0].key === 'P-1' && P[1].key === '' && P[1].name === 'بی شناسه');
    ok('نقش‌ها فهرست است و ستون کارت هرگز نمی‌رود', P[0].roles.join('|') === 'پذیرش|مالی' && JSON.stringify(P).indexOf('6037') < 0);
    var O = coRows_(coSec_('venue-occupancy'), coTherIds_()).rows;
    ok('اشغال: سرستون از ردیف دوم، بی نام مراجع، با کد و chat و v1 درمانگر', O.length === 1 && O[0].key === 'شنبه|۱|۱۰' && O[0].state === 'پر' && JSON.stringify(O).indexOf('مراجع نمونه') < 0 &&
      O[0].therapistCode === 'T-1' && O[0].therapistChatId === '5001' && O[0].therapistV1UserId === 77);
    var D = coRows_(coSec_('leads'), coTherIds_()).rows;
    ok('لید: کلید کد لید، سه درمانگر پیشنهادی در یک فهرست', D.length === 1 && D[0].key === 'L-1' && D[0].suggestedTherapists.join('|') === 'درمانگر نمونه|درمانگر دوم' && D[0].createdTime === '10:00' && D[0].code === undefined && D[0].th1 === undefined);
    var L = coRows_(coSec_('therapist-leave'), coTherIds_()).rows;
    ok('مرخصی: کلید درمانگر و از؛ شبا نمی‌رود', L.length === 1 && L[0].key === 'درمانگر نمونه|1405/09/01' && JSON.stringify(L).indexOf('IR000') < 0);
    ok('هیچ فیلد هیچ بخشی به ستون ممنوع اشاره نمی‌کند', CO_SECTIONS.every(function (S) { return Object.keys(S.f).every(function (k) { return [].concat(S.f[k]).every(function (h) { return typeof h !== 'string' || !CO_DENY.test(h); }); }); }));
    /* v170.127 (D2): زمان رویداد از مقدار خام (Date) به «yyyy-MM-ddTHH:mm:ss+03:30»؛ نمایش ماه/روز/سال هم به سال-ماه-روز؛ قالب جلالی همان می‌ماند */
    TG_MEM['co:hub:رویدادهای لید'] = [['زمان', 'کد لید', 'سطر', 'کی', 'کانال', 'چه شد'], ['11/10/2026 14:30:05', 'L-1', '5', 'بات', 'تلگرام', 'تماس'], ['11/10/2026 9:05', 'L-2', '6', 'بات', 'تلگرام', 'تماس'], ['1405/08/19 14:30', 'L-3', '7', 'بات', 'تلگرام', 'تماس']];
    TG_MEM['co:raw:hub:رویدادهای لید'] = [['زمان'], [new Date(Date.UTC(2026, 10, 10, 11, 0, 5))], ['11/10/2026 9:05'], ['1405/08/19 14:30']];
    var EV = coRows_(coSec_('lead-events'), null).rows;
    ok('v170.127: at رویداد رشتهٔ پذیرفتهٔ پل است (Date ← وقت تهران با آفست؛ ماه/روز/سال ← سال-ماه-روز؛ جلالی بی‌تغییر) و کلید با همان at', EV.length === 3 && EV[0].at === '2026-11-10T14:30:05+03:30' && EV[0].key === 'L-1|5|2026-11-10T14:30:05+03:30' &&
      EV[1].at === '2026-11-10T09:05:00' && EV[2].at === '1405/08/19 14:30' && EV[0].row === undefined && EV.every(function (r) { return /^\d{4}[\/-]\d{2}[\/-]\d{2}[ T]\d{2}:\d{2}/.test(r.at); }), JSON.stringify(EV.map(function (r) { return r.at; })));
    ok('v170.127 (E20): نشانی اتاق جلسه از لینک‌های صفحهٔ تیم برداشته می‌شود؛ بقیه می‌ماند', tgPrLinksClean_('اینستاگرام: https://instagram.com/x\nجلسه: https://meet.google.com/abc-defg-hij') === 'اینستاگرام: https://instagram.com/x' &&
      tgPrLinksClean_('https://zoom.us/j/1، https://example.com') === 'https://example.com' && tgPrLinksClean_('https://www.skyroom.online/ch/x') === '' && tgPrLinksClean_(' https://whereby.com/room ') === '' &&
      tgPrLinksClean_('https://linkedin.com/in/x') === 'https://linkedin.com/in/x' && tgPrLinksClean_('') === '' && tgPrLinksClean_('https://zoomit.ir/a') === 'https://zoomit.ir/a');
    ok('v170.127: بخش‌های دیگر بی تبدیل زمان', !coSec_('leads').dt && coSec_('school-lead-events').dt.join() === 'at' && coSec_('venue-requests').dt.join() === 'at,answeredAt' && coSec_('scholarships').dt.join() === 'at');
    delete TG_MEM['co:hub:رویدادهای لید']; delete TG_MEM['co:raw:hub:رویدادهای لید'];
    var big = []; for (var i = 0; i < 7000; i++) big.push({ key: 'k' + i, note: 'x' });
    var C = coChunks_('lead-events', big).map(function (b) { return JSON.parse(b); });
    ok('تکه‌ها: ۳ تکه، complete فقط روی آخری، همهٔ ردیف‌ها', C.length === 3 && C[0].chunks === 3 && !C[0].complete && !C[1].complete && C[2].complete && C[0].rows.length + C[1].rows.length + C[2].rows.length === 7000);
    ok('بخش خالی هم یک تکهٔ کامل می‌فرستد (پل پاک‌شده‌ها را بشمارد)', coChunks_('venues', []).length === 1 && JSON.parse(coChunks_('venues', [])[0]).complete === true);
    TG_MEM['co:code'] = 200;
    var r1 = coTick_(), sent = TG_MEM['co:sent'] || [], s0 = sent[0] || {}, ts = s0.h ? s0.h['Tajrobeh-Timestamp'] : '';
    ok('تیک: بخش‌های دارای تب به ترتیب، نشانی هر بخش جدا، امضای legacy-bot-cutover.v1؛ تب ناپیدا فرستاده نمی‌شود', sent.length === 4 && /venues notab/.test(r1) && /\/bot-cutover\/people\/intake$/.test(s0.url) &&
      s0.h['Tajrobeh-Signature'] === brSign_('legacy-bot-cutover.v1:people:' + ts + ':' + s0.body, brHandoffSecret_()) && /^v1=[0-9a-f]{64}$/.test(s0.h['Tajrobeh-Signature']), r1);
    ok('تیک دوم در همان روز چیزی نمی‌فرستد', coTick_() === 'same' && TG_MEM['co:sent'].length === 4);
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:code'] = 404;
    var r3 = coTick_();
    ok('۴۰۴ (رابط پل هنوز نیست): همان بخش اول و ایست ۶ ساعته', TG_MEM['co:sent'].length === 1 && /people 404/.test(r3) && coTick_() === 'wait', r3);
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:code'] = function (s) { return s === 'leads' ? 500 : 200; };
    coTick_();
    var st = JSON.parse(lgProp_('BRC'));
    ok('۵۰۰ در یک بخش بقیه را نمی‌بندد؛ همان بخش ۶ ساعت بعد دوباره', st.leads.try && !st.leads.at && st.people.at && st['therapist-leave'].at && TG_MEM['co:sent'].length === 4);
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:code'] = 401; TG_MEM['co:err'] = 'legacy-error.bot-feed-signature-invalid';
    var r4 = coTick_(), sm = coSummary_();
    ok('v170.125: ۴۰۱ با errorCode پل در خلاصه می‌آید و بقیه بخش‌ها نمی‌روند', /people 401/.test(r4) && /people=401\(legacy-error\.bot-feed-signature-invalid\)/.test(sm) && TG_MEM['co:sent'].length === 1, sm);
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:gaps'] = []; TG_MEM['co:code'] = 200; CO_LAST_POST = 0;
    coTick_();
    ok('v170.125: ارسال‌ها دست‌کم ۱۰٫۵ ثانیه فاصله دارند (سقف ۶ در دقیقه)', TG_MEM['co:sent'].length > 1 && TG_MEM['co:gaps'].length === TG_MEM['co:sent'].length - 1 && TG_MEM['co:gaps'].every(function (g) { return g > 0 && g <= 10500; }), JSON.stringify(TG_MEM['co:gaps']));
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:code'] = 429;
    coTick_();
    var s429 = JSON.parse(lgProp_('BRC')), nowS = Math.floor(Number(TG_MEM['br:now']) / 1000);
    ok('v170.125: ۴۲۹ فقط ۲٫۵ دقیقه صبر می‌کند و بقیه بخش‌ها نمی‌روند', TG_MEM['co:sent'].length === 1 && s429.people.try && (nowS - s429.people.try) >= 6 * 3600 - 151 && (nowS - s429.people.try) < 6 * 3600, JSON.stringify(s429.people));
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:code'] = 401; TG_MEM['co:err'] = 'legacy-error.bot-feed-signature-invalid'; CO_LAST_POST = 0;
    coTick_();
    ok('v170.125: زمان امضا همان لحظهٔ ارسال (ثانیه)، نه آغاز تیک', TG_MEM['co:sent'][0].h['Tajrobeh-Timestamp'] === String(Math.floor(Number(TG_MEM['br:now']) / 1000)));
    lgProp_('BRC', '{}'); TG_MEM['co:sent'] = []; TG_MEM['co:code'] = 200; delete TG_MEM['co:err'];
    var st5 = coV170125State();
    ok('v170.125: آزمون تقسیم: کد اسلات و شمار لید عمومی در همان یک‌باره', /اسلات: .* · لید عمومی امروز: ok \d+ fail \d+/.test(st5), st5);
    ok('v170.125: یک‌بارهٔ وضع: تیک و وضع بخش‌ها، بی ردیف شخصی؛ در فهرست CI', /^تیک: .*people=200\/2 ok/.test(st5) && st5.indexOf('همکار نمونه') < 0 && CI_ONCE_AUTO.indexOf('coV170125State') > -1 && CI_ONCE_ALLOW.indexOf('coV170125State') > -1, st5);
    var VEC_MSG = 'legacy-bot-cutover.v1:people:1794470000:{"section":"people","rows":[{"key":"P-1","name":"درمانگر نمونه"}]}';
    TG_MEM['people'] = [{ name: 'درمانگر نمونه', chat: '50011', phone: '۰۹۱۲۳۴۵۶۷۸۹', roles: ['درمانگر'] }, { name: 'همکار دو', chat: '70022, 70033', phone: '+98 912 000 0001', roles: [] }, { name: 'بی شماره', chat: '80011', phone: '', roles: [] }];   /* pii:ok ساختگی */
    var pm = brPhoneMap_();
    ok('v170.127: خوراک اسلات: موبایل با chat_id یا نام، فقط رقم، رقم فارسی لاتین می‌شود', brFeedIdentity_('50011', 'درمانگر نمونه', pm).mobile === '09123456789' && brFeedIdentity_('70033', 'x', pm).mobile === '+989120000001' && brFeedIdentity_('', 'درمانگر نمونه', pm).mobile === '09123456789' && brFeedIdentity_('80011', 'بی شماره', pm).mobile === undefined);   /* pii:ok ساختگی */
    ok('v170.127: telegramId فقط رقم و اولین شناسه (خانهٔ چندشناسه‌ای)', brFeedIdentity_('70022, 70033', 'x', pm).telegramId === '70022' && brFeedIdentity_('', 'x', pm).telegramId === '' && brFeedIdentity_('۵۰۰۱۱', 'x', pm).telegramId === '50011');   /* pii:ok ساختگی */
    delete TG_MEM['people'];
        ok('v170.126: امضای بدنهٔ فارسی = مقدار UTF-8 از Node crypto (E17/E18)', brSign_(VEC_MSG, 'test-key-123') === 'v1=2bac692ec2ba03d0ec2407fa1b83d31e6403aa7574a091cd3a250fe30968b8af', brSign_(VEC_MSG, 'test-key-123'));
    TG_MEM['co:sent'] = []; TG_MEM['co:code'] = 401; TG_MEM['co:err'] = 'legacy-error.bot-feed-signature-invalid'; CO_LAST_POST = 0;
    lgProp_('BRC', JSON.stringify({ people: { code: 401 }, leads: { code: 401 } })); lgProp_('BRF', JSON.stringify({ pushCode: 401, pushSum: 'x', pushAt: 5, buildMs: 7 }));
    var pr = coV170126Probe();
    ok('v170.126: پروب: اثر انگشت ۸ هگز (نه خود راز)، u8، raw، کد و errorCode، اسلات و لید، کوتاه‌تر از ۲۰۰', /^fp=[0-9a-f]{8} u8=[01] raw=[01] کد=401 err=bot-feed-signature-invalid ۴۰۱=2 اسلات=401 لید=\d+\/\d+$/.test(pr) && pr.length < 200 && pr.indexOf('test-only-handoff-secret') < 0 && TG_MEM['co:sent'].length === 1 && JSON.parse(TG_MEM['co:sent'][0].body).rows.length === 0 && JSON.parse(TG_MEM['co:sent'][0].body).complete === false && CI_ONCE_AUTO.indexOf('coV170126Probe') > -1 && CI_ONCE_ALLOW.indexOf('coV170126Probe') > -1, pr);
    ok('v170.126: پس از پروب BRC خالی و pushSum/pushAt اسلات پاک (ارسال دوباره)', lgProp_('BRC') === '{}' && JSON.parse(lgProp_('BRF')).pushSum === undefined && JSON.parse(lgProp_('BRF')).pushAt === undefined && JSON.parse(lgProp_('BRF')).buildMs === 7);
        ok('v170.125: خط شبانه شمار بخش‌های رسیده', /🔗 خوراک برش به پل: .* از .* بخش/.test(coNightLine_()) && TG_NIGHT_LINES.indexOf(coNightLine_) > -1);
    TG_CFG_ = { BRIDGE_CUTOVER_URL: 'off' };
    ok('خاموش با off؛ نشانی بیرون از پل پذیرفته نمی‌شود', coTick_() === 'off' && (TG_CFG_ = { BRIDGE_CUTOVER_URL: 'https://evil.example/' }, coTick_() === 'off'));
    TG_CFG_ = {};
    ok('یک‌بارهٔ آمار فقط شمار و نام فیلد؛ در فهرست CI', /people: 2 ردیف \(1 بی کلید\)/.test(coV170123Stat()) && coV170123Stat().indexOf('همکار نمونه') < 0 && CI_ONCE_AUTO.indexOf('coV170123Stat') >= 0);
    ok('در tgTick5 صدا زده می‌شود', String(tgTick5).indexOf('coTick_') > -1);
  } catch (e) { fail++; log.push('✗ خطا: ' + e + (e && e.stack ? ' ' + String(e.stack).slice(0, 300) : '')); }
  TG_DRY = keep.dry; TG_MEM = keep.mem; TG_CFG_ = keep.cfg;
  Logger.log(log.join('\n') + '\n\n' + (fail ? '❌ ' + fail + ' ایراد' : '✅ خوراک برش درست است'));
  return tgTestTally_(log, fail);
}
