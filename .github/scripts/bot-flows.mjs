// آزمون‌های جریان (فقط محلی): مسیرهای واقعی (نه حالت خشک) روی شیت‌های حافظه‌ای gas-local.mjs.
// برای خطاهایی که با شمارهٔ سطر، قفل یا ترتیب نوشتن سروکار دارند و حالت خشک بات آن‌ها را نمی‌بیند.
// هر آزمون یک بات تازه بار می‌کند. همهٔ داده‌ها ساختگی است.
import { loadBot } from './gas-local.mjs';
import { seedFixtures } from './bot-fixtures.mjs';

const LEAD_HEAD = (() => {
  const h = ['تاریخ', 'ساعت', 'منبع', 'نام', 'کانال', 'شماره', 'منطقه', 'اولین پیام', 'وضعیت', 'مسئول', 'تاریخ تماس'];
  h[36] = 'کد لید'; h[37] = 'اعلان بات';
  return Array.from({ length: 38 }, (_, i) => h[i] || '');
})();

function leadsBot(botDir) {
  const b = loadBot(botDir);
  const ss = b.book(b.run('TG_SHEET_ID'));
  const sh = ss.insertSheet(b.run('TG_LEADS'));
  sh.appendRow(LEAD_HEAD);
  const fmt = (ms, p) => b.run(`Utilities.formatDate(new Date(${ms}), TG_TZ, '${p}')`);
  let n = 0;
  const add = (name, daysAgo) => {
    n++;
    const t = Date.now() - daysAgo * 86400000;
    sh.appendRow([fmt(t, 'yyyy-MM-dd'), daysAgo ? '10:00' : fmt(t, 'HH:mm'), 'بات', name, 'تلگرام', '0912000' + String(1000 + n), 'ایران', '', 'تازه', '', '']);
    b.run('bgLeadMark_()');   // v170.23.12.5: سطر تازه در بات با tgAppendLead_ یا onEdit نشانگر می‌زند
    return sh.getLastRow();
  };
  b.run(`tgDutyWho_ = function () { return { p: { name: 'کشیک نمونه', chat: '111', role: 'پذیرش' } }; };
         tgDutyBoss_ = function () { return { name: 'مسئول نمونه', chat: '222', role: 'مسئول پذیرش' }; };
         tgDutyClinic_ = function () { return true; };
         lcPlan_ = function (now) { return { live: true, owner: { name: 'کشیک نمونه', chat: '111', role: 'پذیرش', start: 0, end: 24, days: 'همهٔ روزها' }, at: now, promise: 15 }; };   // v170.23.43: قول پاسخ، مستقل از ساعت آزمون
         BG_DUTY_FROM = 0; BG_DUTY_NIGHT_MIN = 0;   // v170.23.42: آزمون جریان به ساعت روز وابسته نیست
         lcWorkStart_ = function (o, t) { return t; };   // آزمون جریان شب هم سبز بماند: شروع قول همان لحظه، نه ساعت کاری صبح
         var __sent = []; tgSend_ = function (c, t) { __sent.push([String(c), String(t)]); return { ok: true }; };`);
  const tick = () => { b.run('__sent = []'); const r = b.run('tgDutyTick({})'); return { r, alerts: b.run('__sent.map(function (x) { return x[1]; })') }; };
  return { b, sh, add, tick };
}

export function runFlows(botDir) {
  const problems = [];
  const chk = (name, cond, extra) => { if (!cond) problems.push(`جریان: ${name}${extra ? ' · ' + extra : ''}`); };

  // ۱) کشیک لید با کد لید، نه شمارهٔ سطر (۲.۴ گزارش بررسی)
  {
    const { b, sh, add, tick } = leadsBot(botDir);
    for (let i = 1; i <= 5; i++) add('قدیمی ' + i, 2);
    b.props.setProperty('TG_DUTY_LAST', String(sh.getLastRow()));   // حالت نسخهٔ سطرمحور پیش از جابه‌جایی
    let t = tick();
    chk('کشیک: اجرای اول، لیدهای قدیمی هشدار نمی‌گیرند', t.alerts.length === 0, t.r);
    add('تازه الف', 0); add('تازه ب', 0);
    t = tick();
    chk('کشیک: دو لید تازه دو هشدار', t.alerts.length === 2 && /تازه الف/.test(t.alerts[0]) && /تازه ب/.test(t.alerts[1]), t.r);
    sh.deleteRows(2, 3);
    add('تازه پ', 0);
    t = tick();
    chk('کشیک: بعد از حذف سطرها لید تازه گم نمی‌شود', t.alerts.length === 1 && /تازه پ/.test(t.alerts[0]), t.r);
    t = tick();
    chk('کشیک: هشدار تکراری نمی‌رود', t.alerts.length === 0, t.r);
    // «تازه الف» تماس اول گرفت؛ باید با کد خودش بسته شود، نه سطری که حالا جای آن است
    const codeCol = LEAD_HEAD.indexOf('کد لید') + 1;
    let rowA = 0;
    for (let r = 2; r <= sh.getLastRow(); r++) if (sh.getRange(r, 4).getValue() === 'تازه الف') rowA = r;
    const codeA = sh.getRange(rowA, codeCol).getValue();
    sh.getRange(rowA, 11).setValue(b.run(`Utilities.formatDate(new Date(), TG_TZ, 'yyyy-MM-dd')`));
    b.run('bgLeadMark_()');   // ویرایش دستی تب لیدها (onEdit)
    tick();
    const pend = JSON.parse(b.props.getProperty('TG_DUTY_PEND') || '[]').map((x) => x.k);
    chk('کشیک: لیدی که تماس اول گرفت از صف بیرون می‌رود', codeA && pend.indexOf(codeA) < 0 && pend.length === 2, JSON.stringify(pend));
    chk('کشیک: قفل اسکریپت بعد از اجرا آزاد است', b.lockState.held === false);
  }

  // ۲) جابه‌جایی صف قدیمی سطرمحور به کد لید
  {
    const { b, sh, add, tick } = leadsBot(botDir);
    add('قدیمی', 2); const r2 = add('منتظر', 0);
    b.props.setProperty('TG_DUTY_LAST', String(sh.getLastRow()));
    b.props.setProperty('TG_DUTY_PEND', JSON.stringify([{ r: r2, n: 0 }]));
    const t = tick();
    const pend = JSON.parse(b.props.getProperty('TG_DUTY_PEND') || '[]');
    chk('کشیک: صف قدیمی {r} به کد لید تبدیل و هشدارش فرستاده می‌شود', t.alerts.length === 1 && /منتظر/.test(t.alerts[0]) && pend.length === 1 && /^L-\d+$/.test(pend[0].k) && !pend[0].r, JSON.stringify(pend));
  }
  // v170.59: «شروع درمان؟» (ستون ۲۳) = بله در شیت ← وضعیت «شروع درمان» از مسیر اصلی ثبت تغییر، با رویداد لید
  {
    const { b, sh, add } = leadsBot(botDir);
    const r = add('شروع نمونه', 1);
    sh.getRange(r, 9).setValue('معارفه رزرو شد');
    sh.getRange(r, 23).setValue('بله');
    b.run(`tgLeadEdited_(${r}, 23, 23, 'شیت', '')`);
    const ev = b.book(b.run('TG_SHEET_ID')).getSheetByName(b.run('TG_LEAD_EV_TAB'));
    const evRows = ev ? ev.getRange(2, 1, Math.max(ev.getLastRow() - 1, 1), 10).getValues().filter((x) => x[5]) : [];
    chk('شروع درمان؟: «بله» وضعیت را «شروع درمان» می‌کند', sh.getRange(r, 9).getValue() === b.run('TG_ST.START'), String(sh.getRange(r, 9).getValue()));
    chk('شروع درمان؟: رویداد تغییر وضعیت ثبت می‌شود', evRows.some((x) => x[5] === 'وضعیت' && String(x[7]) === b.run('TG_ST.START')), JSON.stringify(evRows.map((x) => [x[5], x[7]])));
    const n0 = evRows.length;
    b.run(`tgLeadEdited_(${r}, 23, 23, 'شیت', 'بله')`);
    const evRows2 = ev.getRange(2, 1, Math.max(ev.getLastRow() - 1, 1), 10).getValues().filter((x) => x[5] === 'وضعیت');
    chk('شروع درمان؟: وقتی وضعیت از قبل «شروع درمان» است، تغییر تازه‌ای نمی‌سازد', evRows2.length === evRows.filter((x) => x[5] === 'وضعیت').length, String(n0));
    const r2 = add('شروع نه', 1);
    sh.getRange(r2, 9).setValue('معارفه رزرو شد'); sh.getRange(r2, 23).setValue('خیر');
    b.run(`tgLeadEdited_(${r2}, 23, 23, 'شیت', '')`);
    chk('شروع درمان؟: «خیر» وضعیت را عوض نمی‌کند', sh.getRange(r2, 9).getValue() === 'معارفه رزرو شد');
  }
  // ۳) فرم سایت (۲.۹): رقم فارسی، فرم اصلاح‌شده، فرم تکراری
  {
    const { b, sh } = leadsBot(botDir);
    const post = (o) => b.run(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(o))} } })`);
    const base = { source: 'سایت › پذیرش › شروع تراپی — نمونه', names: 'مراجع نمونه', phone: '۰۹۱۲۰۰۰۵۵۵۵', message: 'پیام اول' };
    post(base);
    const r1 = sh.getLastRow();
    chk('فرم سایت: شمارهٔ فارسی منطقه می‌گیرد', r1 === 2 && sh.getRange(2, 7).getValue() === 'داخل ایران', String(sh.getRange(2, 7).getValue()));
    post(base);
    chk('فرم سایت: همان فرم دوباره سطر تازه نمی‌سازد', sh.getLastRow() === 2);
    const memo0 = String(sh.getRange(2, 13).getValue());
    post({ ...base, message: 'پیام اصلاح‌شده' });
    chk('فرم سایت: فرم اصلاح‌شده دور ریخته نمی‌شود و روی همان پرونده یادداشت می‌شود', sh.getLastRow() === 2 && String(sh.getRange(2, 13).getValue()) !== memo0);
  }

  // ۴) شمارهٔ بات (۲.۹): نوشتن شکست خورد → بی seen، در صف تکرار، بعد نوشته می‌شود
  {
    const { b, sh, tick } = leadsBot(botDir);
    b.run(`var __realAppend = SpreadsheetApp.openById(TG_SHEET_ID).getSheetByName(TG_LEADS).appendRow;
           var __failOnce = true;
           (function () { var s0 = SpreadsheetApp.openById(TG_SHEET_ID).getSheetByName(TG_LEADS); var real = s0.appendRow.bind(s0);
             s0.appendRow = function (v) { if (__failOnce) { __failOnce = false; throw new Error('Service Spreadsheets timed out'); } return real(v); }; })();`);
    b.run(`tgOnPhone_(5550001, 'مراجع نمونه', '', '09120007777')`);
    chk('شمارهٔ بات: بعد از نوشتن ناموفق seen نمی‌خورد', !b.run(`tgFlag_('seen', 5550001)`));
    chk('شمارهٔ بات: لید در صف تکرار است', JSON.parse(b.props.getProperty('TG_LEAD_RETRY') || '[]').length === 1);
    tick();
    chk('شمارهٔ بات: tgDutyTick لید صف را می‌نویسد', sh.getLastRow() === 2 && String(sh.getRange(2, 6).getValue()).indexOf('09120007777') > -1 && !b.props.getProperty('TG_LEAD_RETRY'));
    b.run(`tgSetFlag_('seen', 5550001, 21600)`);
    b.run(`tgOnPhone_(5550001, 'مراجع نمونه', '', '09120008888')`);
    chk('شمارهٔ بات: شمارهٔ دوم در ۶ ساعت روی همان پرونده یادداشت می‌شود', sh.getLastRow() === 2 && String(sh.getRange(2, 13).getValue()).indexOf('09120008888') > -1, String(sh.getRange(2, 13).getValue()).slice(0, 120));
  }
  // ۵) نوشتن لید زیر قفل و پیدا کردن پروندهٔ درست (۲.۸)
  {
    const { b, sh, add } = leadsBot(botDir);
    b.run(`(function () { var s0 = SpreadsheetApp.openById(TG_SHEET_ID).getSheetByName(TG_LEADS); var real = s0.appendRow.bind(s0);
             s0.appendRow = function (v) { var __pr = LockService.getScriptLock(); if (__pr.tryLock(0)) { __pr.releaseLock(); __lockAtAppend.push('آزاد'); } else __lockAtAppend.push('قفل'); return real(v); }; })();
           var __lockAtAppend = [];`);
    b.run(`tgAppendLead_({ name: 'مراجع نمونه', phone: '09120001111', note: 'chat_id: 1234', extra: {} })`);
    b.run(`doPost({ postData: { contents: JSON.stringify({ source: 'سایت › پذیرش › نمونه', names: 'فرم نمونه', phone: '09120002222', message: 'x' }) } })`);
    const at = b.run('__lockAtAppend');
    chk('لید: سطر تازهٔ بات و فرم سایت زیر قفل نوشته می‌شود', at.length === 2 && at.every((x) => x === 'قفل'), JSON.stringify(at));
    chk('لید: قفل بعد از نوشتن آزاد است', b.lockState.held === false);
    // chat_id: 1234 نباید برای 123 پیدا شود؛ سطر کش‌شدهٔ کهنه دوباره سنجیده می‌شود
    add('دیگری', 0); sh.getRange(sh.getLastRow(), 13).setValue('chat_id: 123');
    const r123 = sh.getLastRow();
    chk('لید: chat_id پیشوندی پرونده را اشتباه نمی‌گیرد', b.run('tgFindLead_(12)') === -1 && b.run('tgFindLead_(123)') === r123 && b.run('tgFindLead_(1234)') === 2);
    b.run(`CacheService.getScriptCache().put('lr123', '2', 21600)`);
    chk('لید: سطر کش‌شدهٔ کهنه دوباره سنجیده می‌شود', b.run('tgFindLead_(123)') === r123);
  }
  // رسید ورودی پس از کنترل رمز و پذیرش مسیر همان آپدیت
  {
    const b = loadBot(botDir);
    b.run(`var __nonce = 'abcdef01-2345-4678-aaaa-000000000001', __handled = 0, __mirror = false;
      tgHookSecret_ = function () { return 'synthetic-hook'; };
      tgHandle = function () { __handled++; };
      brMuted_ = function () { return false; };
      brMirror_ = function (raw, body, relayRetains) { return __mirror && relayRetains; };
      logError_ = function () {};
      function __post(secret, nonce, body) {
        return JSON.parse(doPost({ parameter: { t: secret, relay_receipt: nonce },
          postData: { contents: JSON.stringify(body) } }).getContent());
      }`);
    chk('رسید ورودی تلگرام: رمز اشتباه و تماس قدیمی رسید نسخه‌دار نمی‌گیرند', b.run(`
      __post('wrong', __nonce, { update_id: 9101 }).status === 'ok' && __handled === 0 &&
      __post('synthetic-hook', '', { update_id: 9101 }).status === 'ok' && __handled === 1
    `));
    chk('رسید ورودی تلگرام: همان سری درخواست و آپدیت برمی‌گردد', b.run(`
      var r = __post('synthetic-hook', __nonce, { update_id: 9102 });
      r.receipt === 'telegram-v1' && r.updateId === 9102 && r.nonce === __nonce && __handled === 2
    `));
    chk('رسید ورودی تلگرام: در حالت واگذاری آزمایشی فقط پس از قبول بریج صادر می‌شود', b.run(`
      brMuted_ = function () { return true; };
      var missing = __post('synthetic-hook', __nonce, { update_id: 9103 });
      __mirror = true;
      missing.status === 'ok' && __post('synthetic-hook', __nonce, { update_id: 9103 }).receipt === 'telegram-v1' && __handled === 2
    `));
  }
  // رزرو در چت تا زمانی که مینی‌اپ مستقل در پایلوت آماده است
  {
    const b = loadBot(botDir); seedFixtures(b);
    chk('مینی‌اپ: مقصد تولید تا وقتی پایلوت انتخاب نشده در منو می‌ماند', b.run('tgMiniAppUrl_() === TG_APP_URL'));
    chk('مینی‌اپ پایلوت: مقصد تولید یا تنظیم خالی به رزرو در چت می‌رسد', b.run(
      "TG_CFG_ = { BRIDGE_PILOT_ORIGIN: 'https://bridge-preview.example.test', TG_PILOT_MINI_APP_URL: TG_APP_URL };" +
      "var __zones = 0; tgAskZone_ = function () { __zones++; };" +
      "tgPrivate_({ chat: { id: 7401, type: 'private' }, from: { id: 7401 }, text: '🗓 رزرو سریع وقت' });" +
      "var __button = tgMiniAppButton_('رزرو'); __zones === 1 && __button.callback_data === 'intro:zone' && !__button.web_app"
    ));
    chk('مینی‌اپ پایلوت: نشانی Worker اختصاصی روی دکمهٔ منو قرار می‌گیرد', b.run(
      "TG_CFG_.TG_PILOT_MINI_APP_URL = 'https://tajrobeh-relay-pilot.sample.workers.dev/mini-app';" +  // pii:ok synthetic account
      "tgMenu_().keyboard[0][1].web_app.url === TG_CFG_.TG_PILOT_MINI_APP_URL"
    ));
  }
  // درخواست بدون شماره از پیام خصوصی تلگرام و ثبت روی شیت
  {
    const b = loadBot(botDir); seedFixtures(b);
    b.run(`TG_CFG_ = { BRIDGE_LEAD_RECEIPTS: 'بله', BRIDGE_VERIFIED_TELEGRAM_INTAKE: 'بله', BRIDGE_CONTINUE: 'بله' };
      var __out = []; tgSend_ = function (chat, text, markup) { __out.push([chat, text, markup]); };
      var __m = { chat: { id: 7401, type: 'private' }, from: { id: 7401, first_name: 'مراجع نمونه' }, text: TG_INTAKE_NO_PHONE };
      tgPrivate_(__m);`);
    chk('پذیرش بدون شماره: بدون مرحلهٔ دریافت شماره درخواستی ثبت نمی‌شود',
      b.run('tgFindLead_(7401)') < 2);
    b.run(`tgAskPhone_(7401);
      tgPrivate_({ ...__m, from: { id: 7402 } });
      tgPrivate_({ ...__m, chat: { id: 7401, type: 'group' } });`);
    chk('پذیرش بدون شماره: پیام غیرخصوصی یا فرستندهٔ دیگر پرونده ایجاد نمی‌کند',
      b.run('tgFindLead_(7401)') < 2);
    chk('پذیرش بدون شماره: قطع موقت ثبت، رسید رله و علامت تکراری نمی‌سازد', b.run(`
      var __appendLead = tgAppendLead_, __appendCalls = 0;
      tgHookSecret_ = function () { return 'synthetic-hook'; };
      logError_ = function () {};
      tgAppendLead_ = function (lead) {
        if (++__appendCalls === 1) throw new Error('synthetic sheet interruption');
        return __appendLead(lead);
      };
      function __postIntake() {
        return JSON.parse(doPost({
          parameter: { t: 'synthetic-hook', relay_receipt: 'abcdef01-2345-4678-aaaa-000000000002' },
          postData: { contents: JSON.stringify({ update_id: 9104, message: __m }) }
        }).getContent());
      }
      __postIntake().status === 'ok' && !CacheService.getScriptCache().get('u9104') && tgFindLead_(7401) < 2
    `));
    chk('پذیرش بدون شماره: بازپخش پس از رفع خطا ثبت می‌شود و تکرار بعدی فقط رسید می‌گیرد', b.run(`
      var accepted = __postIntake(), replay = __postIntake();
      accepted.receipt === 'telegram-v1' && accepted.updateId === 9104 &&
      replay.receipt === 'telegram-v1' && replay.nonce === accepted.nonce && __appendCalls === 2
    `));
    const row = b.run('tgFindLead_(7401)');
    const sh = b.book(b.run('TG_SHEET_ID')).getSheetByName(b.run('TG_LEADS'));
    const verifiedCol = b.run('tgLeadCol_(BR_VERIFIED_LEAD_HEAD)');
    const statusCol = b.run('tgLeadCol_(BR_LEAD_DELIVERY_HEAD)');
    const before = sh.getLastRow();
    chk('پذیرش بدون شماره: سطر و بدنهٔ پایدار از هویت چت ساخته می‌شوند',
      row >= 2 && !sh.getRange(row, 6).getValue() &&
      sh.getRange(row, statusCol).getValue() === 'منتظر بریج|0|0' &&
      JSON.parse(sh.getRange(row, verifiedCol).getValue()).telegramChatId === 7401 &&
      JSON.parse(sh.getRange(row, verifiedCol).getValue()).origin === 'Bot');
    chk('پذیرش بدون شماره: زمان معارفه و بررسی ادامهٔ اختیاری در چت در دسترس‌اند', b.run(`
      __out.some(x => JSON.stringify(x[2] || {}).includes('"lgn:match"')) &&
      !__out.some(x => JSON.stringify(x[2] || {}).includes('lgn:continue:match')) &&
      __out.some(x => JSON.stringify(x[2] || {}).includes('z:ir'))
    `));
    b.run(`var __receiptMatches = false, __pilotHttpCalls = 0;
      var __pilot = 'https://bridge-preview.example.test';
      brHandoffSecret_ = function () { return 'synthetic-only-receipt-secret'; };
      UrlFetchApp.fetch = function (url, opts) {
        __pilotHttpCalls++;
        if (opts.method === 'get' && url.startsWith(__pilot + '/api/v2/reception/bot/nurture-booking?'))
          return { getResponseCode: () => 200, getContentText: () => '{"known":true,"booked":false}' };
        if (url !== __pilot + '/api/v2/reception/bot/verified-telegram-leads') throw new Error('unexpected intake endpoint');
        var lead = JSON.parse(opts.payload);
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({
          sourceLeadCode: __receiptMatches ? lead.sourceLeadCode : 'L-999999',
          leadId: '00000000-0000-7000-8000-000000000001'
        }) };
      };`);
    chk('پایلوت بریج: نشانی ناامن و بازنویسی مقصد به تولید صف را دست‌نخورده می‌گذارند', b.run(`
      TG_CFG_.BRIDGE_PILOT_ORIGIN = 'https://bridge.tajrobeh.life:443/';
      var invalid = brLeadSheetTick_() === 0 && !lgMatchRows_().length;
      TG_CFG_.BRIDGE_PILOT_ORIGIN = 'https://bridge-preview.example.test/path';
      invalid = invalid && brLeadSheetTick_() === 0 && !lgMatchRows_().length;
      TG_CFG_.BRIDGE_PILOT_ORIGIN = __pilot;
      TG_CFG_.BRIDGE_LEAD_URL = BR_LEAD_URL_DEF;
      var mismatched = brLeadSheetTick_() === 0 && !brLeadUrl_();
      delete TG_CFG_.BRIDGE_LEAD_URL;
      invalid && mismatched && __pilotHttpCalls === 0
    `) && sh.getRange(row, statusCol).getValue() === 'منتظر بریج|0|0');
    chk('پایلوت بریج: دریافت و بازبینی پروفایل به همان محیط می‌روند و موج قدیمی نمی‌رود', b.run(`
      brTgUrl_() === __pilot + '/api/v2/communication/webhooks/telegram-webhook' &&
      prqUrl_() === __pilot + '/api/v2/legacy/bot-profile-changes' &&
      brLeadReceiptState_('L-1001') === 'unbooked' &&
      !wvUrl_() && !coBase_() && !brSchUrl_()
    `));
    chk('پذیرش بدون شماره: پاسخ موفق با رسید پروندهٔ دیگر پیوند ورود باز نمی‌کند', b.run(`
      var wrong = brLeadSheetTick_();
      __out = []; lgOnCb_(7401, 'lgn:match');
      wrong === 0 && __out.length === 1 && !JSON.stringify(__out[0][2]).includes('"url"')
    `));
    sh.getRange(row, statusCol).setValue(b.run('BR_LEAD_PENDING'));
    chk('پذیرش بدون شماره: رسید قطعی همان پرونده روش‌های ورود اختیاری را باز می‌کند', b.run(`
      __receiptMatches = true;
      var accepted = brLeadSheetTick_();
      __out = []; lgOnCb_(7401, 'lgn:match');
      lgOnCb_(7401, 'lgn:continue:match');
      accepted === 1 && __out.length === 2 &&
      __out[0][2].inline_keyboard[1][0].url === __pilot + '/auth/identify?returnTo=%2Fmatch' &&
      __out[1][2].inline_keyboard[0][0].url.startsWith(__pilot + '/auth/telegram/handoff?returnTo=%2Fmatch#t=')
    `));
    b.run('tgPrivate_(__m)');
    chk('پذیرش بدون شماره: تکرار پیام همان پرونده را برمی‌گرداند', sh.getLastRow() === before);
    chk('پذیرش بدون شماره: یادداشت تماس تأییدنشده به‌عنوان پیوند خوانده نمی‌شود', b.run(`
      var __denied = 'همین شماره از یک حساب تلگرام دیگر هم فرستاده شد (chat_id: 7401). شماره تأییدشده نبود، پس خودکار وصل نشد؛ اگر همین مراجع است، پذیرش وصل کند.';
      tgLeadChat_(__denied) === '' && !tgChatIdIn_(__denied, 7401) &&
      tgLeadChat_(__denied + ' · chat_id: 7402') === '7402'
    `));
  }
  // ۶) مرخصی درمانگر وقت‌ها را می‌بندد (۲.۱)، وقتی شیت تاریخ را Date کرده باشد
  {
    const b = loadBot(botDir); seedFixtures(b);
    const who = 'درمانگر نمونه الف';
    const before = b.run(`tgFreeSlots_('').filter(function (x) { return x.therapist === ${JSON.stringify(who)}; }).map(function (x) { return x.dateIso; })`);
    const d0 = before[2];
    const [y, m, d] = d0.split('-').map(Number);
    const ss = b.book(b.run('TG_SHEET_ID'));
    const off = ss.insertSheet(b.run('TG_OFF_TAB'));
    off.appendRow(['درمانگر', 'از', 'تا', 'ثبت', 'یادداشت']);
    // Sheets رشتهٔ yyyy-MM-dd را Date می‌کند؛ همان را شبیه‌سازی می‌کنیم
    b.run(`SpreadsheetApp.openById(TG_SHEET_ID).getSheetByName(TG_OFF_TAB).appendRow([${JSON.stringify(who)}, new Date(${y}, ${m - 1}, ${d}), new Date(${y}, ${m - 1}, ${d}), new Date(), 'از بات'])`);
    b.run('TG_OFF_X = null');   // ردیف دستی در شیت = اجرای تازه (حافظهٔ یک‌اجرایی v166.26)
    const after = b.run(`tgFreeSlots_('').filter(function (x) { return x.therapist === ${JSON.stringify(who)}; }).map(function (x) { return x.dateIso; })`);
    chk('مرخصی: روز مرخصی (تاریخ‌شده در شیت) از وقت‌های خالی حذف می‌شود', before.indexOf(d0) > -1 && after.indexOf(d0) < 0 && after.length === before.length - before.filter((x) => x === d0).length, d0 + ' · ' + after.length + '/' + before.length);
    const other = b.run(`tgFreeSlots_('').filter(function (x) { return x.therapist === 'درمانگر نمونه ب' && x.dateIso === ${JSON.stringify(d0)}; }).length`);
    chk('مرخصی: وقت درمانگر دیگر در همان روز می‌ماند', other > 0);
    b.run(`SpreadsheetApp.openById(TG_SHEET_ID).getSheetByName(TG_OFF_TAB).appendRow(['درمانگر نمونه ب', '1405/07/01', '1405/07/03', new Date(), 'دستی'])`);
    b.run('TG_OFF_X = null');
    chk('مرخصی: تاریخ شمسی تایپ‌شده هم خوانده می‌شود', b.run(`tgOffRows_().some(function (r) { return r.from === '2026-09-23' && r.to === '2026-09-25'; })`));
  }
  // ۷) «وقت معارفهٔ من» و لغو بعد از ۶ ساعت (۲.۲): از شیت، نه فقط از کش
  {
    const b = loadBot(botDir); seedFixtures(b);
    b.run(`var __sent = []; tgSend_ = function (c, t) { __sent.push([String(c), String(t)]); return { ok: true }; }; tgNotifyTherapistCancel_ = function () {};`);
    const slot = b.run(`tgFreeSlots_('')[3]`);
    const rowA = b.run(`tgWriteSlot_(${JSON.stringify(slot)}, 7001, 'مراجع نمونه الف', 'آزمون', 0)`);
    const sh = b.book(b.run('TG_SHEET_ID')).getSheetByName(b.run('TG_SLOTS'));
    b.run(`CacheService.getScriptCache().remove('meet7001')`);   // گذشت ۶ ساعت
    b.run('__sent = []; tgMyMeeting_(7001)');
    const t1 = b.run('__sent.map(function (x) { return x[1]; }).join(" | ")');
    chk('معارفه: بعد از پاک شدن کش هم «وقت معارفهٔ شما» از شیت می‌آید', /وقت معارفهٔ شما/.test(t1) && t1.indexOf(slot.therapist) > -1, t1.slice(0, 80));
    b.run(`CacheService.getScriptCache().remove('meet7001')`);
    const tokenA = b.run(`tgClientCancelToken_(7001, ${rowA})`);
    b.run(`__sent = []; tgCancelMeeting_(7001, ${JSON.stringify(tokenA)})`);
    chk('معارفه: لغو بعد از ۶ ساعت وقت را آزاد می‌کند', sh.getRange(rowA, 6).getValue() === 'آزاد');
    b.run(`tgWriteSlot_(${JSON.stringify({ ...slot, weekly: false, row: rowA })}, 7001, 'مراجع نمونه الف', 'رزرو دوباره', 0)`);
    chk('معارفه: دکمهٔ رزرو قبلی زمان دوباره‌رزروشدهٔ همان حساب را آزاد نمی‌کند',
      b.run(`tgCancelMeeting_(7001, ${JSON.stringify(tokenA)}).error === 'taken'`) &&
      sh.getRange(rowA, 6).getValue() === 'رزرو شده');
    const freshTokenA = b.run(`tgClientCancelToken_(7001, ${rowA})`);
    b.run(`tgVerifyInitData_ = function () { return { id: 7001, first_name: 'مراجع نمونه' }; };`);
    chk('معارفه: درخواست مینی‌اپ بدون نسخه یا با نسخهٔ قدیمی تأیید لغو نمی‌گیرد',
      b.run(`tgApiCancelMeeting_({}).error === 'bad' && tgApiCancelMeeting_({ cb: ${JSON.stringify(tokenA)} }).error === 'taken'`));
    chk('معارفه: نسخهٔ فعلی از مینی‌اپ لغو می‌شود و تکرار آن اثری ندارد',
      b.run(`tgApiCancelMeeting_({ cb: ${JSON.stringify(freshTokenA)} }).ok &&
        tgApiCancelMeeting_({ cb: ${JSON.stringify(freshTokenA)} }).error === 'taken'`) &&
      sh.getRange(rowA, 6).getValue() === 'آزاد');
    // دکمهٔ لغو کهنه: کش مراجع ب به سطری اشاره می‌کند که حالا مال مراجع پ است
    const rowC = b.run(`tgWriteSlot_(${JSON.stringify(slot)}, 7003, 'مراجع نمونه پ', 'آزمون', 0)`);
    b.run(`tgSetVal_('meet', 7002, JSON.stringify({ t: 'x', d: '2026-01-01', h: '10:00', row: ${rowC} }))`);
    b.run(`__sent = []; tgCancelMeeting_(7002, tgClientCancelToken_(7003, ${rowC}))`);
    chk('معارفه: دکمهٔ لغو کهنه وقت مراجع دیگری را آزاد نمی‌کند', sh.getRange(rowC, 6).getValue() === 'رزرو شده');
  }
  // ۸) رزرو دوباره با شیت سنجیده می‌شود (۲.۱۰): وقت گذشته، وقت ساختگی، وقت درست
  {
    const b = loadBot(botDir); seedFixtures(b);
    b.run(`var __sent = []; tgSend_ = function (c, t) { __sent.push([String(c), String(t)]); return { ok: true }; }; tgOfferSlots_ = function () {}; tgNotifyTherapist_ = function () { return true; };`);
    const ok = b.run(`tgFreeSlots_('').filter(function (x) { return tgSlotUtc_(x).getTime() - Date.now() > TG_MIN_LEAD_MS; })[0]`);
    const yest = b.run(`Utilities.formatDate(new Date(Date.now() - 86400000), TG_TZ, 'yyyy-MM-dd')`);
    chk('رزرو: وقت درست قابل رزرو است', b.run(`tgBookableSlot_(${JSON.stringify(ok)})`)?.weekly === true);
    chk('رزرو: وقت دیروز رد می‌شود', b.run(`tgBookableSlot_(${JSON.stringify({ ...ok, dateIso: yest })})`) === false);
    chk('رزرو: ساعتی که در قاعدهٔ هفتگی نیست رد می‌شود', b.run(`tgBookableSlot_(${JSON.stringify({ ...ok, hhmm: '03:17' })})`) === false);
    const sh = b.book(b.run('TG_SHEET_ID')).getSheetByName(b.run('TG_SLOTS'));
    const before = sh.getLastRow();
    b.run(`tgSetVal_('off', 7101, JSON.stringify([${JSON.stringify({ ...ok, hhmm: '03:17' })}])); __sent = []; tgOnBook_(7101, 'مراجع نمونه', 0)`);
    chk('رزرو: بات وقت ساختگی را رزرو نمی‌کند و همان پیام «گرفته شد» می‌رود', sh.getLastRow() === before && /به کس دیگری رسید/.test(b.run('__sent.map(function (x) { return x[1]; }).join(" ")')));
    b.run(`tgSetVal_('off', 7102, JSON.stringify([${JSON.stringify(ok)}])); __sent = []; tgOnBook_(7102, 'مراجع نمونه', 0)`);
    chk('رزرو: وقت درست رزرو می‌شود', sh.getLastRow() === before + 1 && sh.getRange(sh.getLastRow(), 6).getValue() === 'رزرو شده');
    const oneOff = { therapist: ok.therapist, dateIso: ok.dateIso, hhmm: '23:17' };
    const availableRow = sh.getLastRow() + 1;
    b.run(`tgSS_().getSheetByName(TG_SLOTS).getRange(${availableRow}, 1, 1, 10).setValues([[
      ${JSON.stringify(oneOff.therapist)}, tgSlotUtc_(${JSON.stringify(oneOff)}), 'شب', '23:17', 'آنلاین', 'آزاد',
      'هر دو', '', 'ثبت پذیرش', 'یادداشت قبلی'
    ]]); tgVerifyInitData_ = function () { return { id: 7103, first_name: 'مراجع نمونه' }; };`);
    b.run(`var __slotWriter = tgWriteSlot_, __bookingNotices = 0;
      tgNotifyTherapist_ = function () { __bookingNotices++; return true; };
      tgWriteSlot_ = function () { throw new Error('Synthetic slot write failure'); };`);
    let failedBeforeBooking = false;
    try { b.run(`tgApiBook_(${JSON.stringify(oneOff)})`); } catch { failedBeforeBooking = true; }
    const pendingLead = b.run('tgFindLead_(7103)');
    chk('رزرو مینی‌اپ: قطع پیش از ثبت نوبت، پرونده را باز و بدون اعلان نگه می‌دارد',
      failedBeforeBooking && pendingLead >= 2 && b.run(`!tgLeadRead_(${pendingLead}).booked && __bookingNotices === 0`) &&
      sh.getRange(availableRow, 6).getValue() === 'آزاد');
    b.run('tgWriteSlot_ = __slotWriter');
    const booked = b.run(`tgApiBook_(${JSON.stringify(oneOff)})`);
    const [status, scope, tag, stamp, note] = sh.getRange(availableRow, 6, 1, 5).getValues()[0];
    chk('رزرو مینی‌اپ: وقت یک‌باره روی همان ردیف همراه با مراجع و یادداشت ثبت می‌شود',
      booked.ok && b.run(`tgFindLead_(7103) === ${pendingLead} && tgLeadRead_(${pendingLead}).booked && __bookingNotices === 1`) &&
      sh.getLastRow() === availableRow && status === 'رزرو شده' && scope === 'هر دو' &&
      String(tag).endsWith('tg:7103') && stamp === 'ثبت پذیرش' && String(note).startsWith('یادداشت قبلی'));
    const replay = b.run(`tgApiBook_(${JSON.stringify(oneOff)})`);
    chk('رزرو مینی‌اپ: تکرار برای همان حساب، همان تأیید را بدون نوشتن و اعلان تازه برمی‌گرداند',
      replay.ok && replay.recovered && replay.dateIso === booked.dateIso && replay.hhmm === booked.hhmm &&
      replay.therapist === booked.therapist && sh.getLastRow() === availableRow && b.run('__bookingNotices === 1'));
    b.run(`tgVerifyInitData_ = function () { return { id: 7109, first_name: 'مراجع دیگر' }; };`);
    chk('رزرو مینی‌اپ: حساب دیگر نتیجهٔ رزرو را نمی‌گیرد',
      b.run(`tgApiBook_(${JSON.stringify(oneOff)})`).error === 'taken');
    const another = { ...oneOff, hhmm: '23:27' };
    const nextRow = availableRow + 1;
    b.run(`tgSS_().getSheetByName(TG_SLOTS).getRange(${nextRow}, 1, 1, 10).setValues([[
      ${JSON.stringify(another.therapist)}, tgSlotUtc_(${JSON.stringify(another)}), 'شب', '23:27', 'آنلاین', 'آزاد', 'هر دو', '', '', ''
    ]]); tgVerifyInitData_ = function () { return { id: 7104, first_name: 'مراجع نمونه' }; };
    tgApplySelfBooking_ = function () { throw new Error('Synthetic lead update failure'); };`);
    chk('رزرو مینی‌اپ: پس از ثبت نوبت، خطای تغییر وضعیت پرونده به پذیرش علامت داده می‌شود و تأیید صادر می‌شود',
      b.run(`tgApiBook_(${JSON.stringify(another)}).ok && __bookingNotices === 2`) &&
      sh.getRange(nextRow, 6).getValue() === 'رزرو شده' &&
      String(sh.getRange(nextRow, 10).getValue()).includes('وضعیت پرونده را با این نوبت تطبیق دهید'));
    const interrupted = { ...oneOff, hhmm: '23:37' };
    const interruptedRow = nextRow + 1;
    b.run(`tgSS_().getSheetByName(TG_SLOTS).getRange(${interruptedRow}, 1, 1, 10).setValues([[
      ${JSON.stringify(interrupted.therapist)}, tgSlotUtc_(${JSON.stringify(interrupted)}), 'شب', '23:37', 'آنلاین', 'آزاد', 'هر دو', '', '', ''
    ]]); tgVerifyInitData_ = function () { return { id: 7105, first_name: 'مراجع نمونه' }; };
    tgProjectSelfBooking_ = function () { throw new Error('Synthetic stop after slot write'); };`);
    let lostResponse = false;
    try { b.run(`tgApiBook_(${JSON.stringify(interrupted)})`); } catch { lostResponse = true; }
    chk('رزرو مینی‌اپ: قطع بعد از ثبت نوبت و پیش از کش و اعلان، مانع بازیابی همان تأیید نمی‌شود',
      lostResponse && b.run(`tgApiBook_(${JSON.stringify(interrupted)}).recovered === true && __bookingNotices === 2`) &&
      sh.getLastRow() === interruptedRow && sh.getRange(interruptedRow, 6).getValue() === 'رزرو شده');
    b.run(`tgFreeSlotRow_(${interruptedRow}); tgBookableSlot_ = function () { return false; };`);
    chk('رزرو مینی‌اپ: نوبت لغوشده تأیید بازیابی نمی‌گیرد',
      b.run(`tgApiBook_(${JSON.stringify(interrupted)}).error === 'taken'`));
  }
  // بازیابی اعلان رزرو روی شیت و شبکهٔ ساختگی
  {
    const b = loadBot(botDir); seedFixtures(b);
    b.run(`var __noticeCalls = [], __attempts = 0, __realIntroSend = tgIntroNoticeSend_;
      var __future = Utilities.formatDate(new Date(Date.now() + 3 * 86400000), TG_TZ, 'yyyy-MM-dd');
      var __slot = { therapist: 'درمانگر نمونه الف', dateIso: __future, hhmm: '19:17', weekly: true };
      tgTherapistRows_ = function (fresh) { return [{ name: __slot.therapist, chat: fresh ? '8101' : '8102', status: 'فعال' }]; };
      tgIntroNoticeSend_ = function (c, t) { __noticeCalls.push([c, t]); return true; };
      var __ready = tgWriteSlot_(__slot, 8201, 'مراجع نمونه', 'آزمون', 0);
      var __stopped = tgWriteSlot_({ ...__slot, hhmm: '19:27' }, 8202, 'مراجع نمونه', 'آزمون', 0);
      try { tgDispatchBookedNotice_(__stopped, function () { __attempts++; throw new Error('Estimated process stop'); }); } catch {}
      var __cancelled = tgWriteSlot_({ ...__slot, hhmm: '19:37' }, 8203, 'مراجع نمونه', 'آزمون', 0);
      tgFreeSlotRow_(__cancelled);
      tgMeetRemindTick_(); tgMeetRemindTick_();`);
    const sh = b.book(b.run('TG_SHEET_ID')).getSheetByName(b.run('TG_SLOTS'));
    const note = (row) => String(sh.getRange(b.run(row), 10).getValue());
    chk('بازیابی اعلان: فقط نوبت آماده و به پیوند تازهٔ درمانگر فرستاده می‌شود',
      b.run("__noticeCalls.length === 1 && __noticeCalls[0][0] === '8101' && !__noticeCalls[0][1].includes('مراجع نمونه')") &&
      note('__ready').includes(': رسید]'));
    chk('بازیابی اعلان: پس از شروع نامعلوم یا لغو، ارسال تازه‌ای انجام نمی‌شود',
      b.run('__attempts === 1') && note('__stopped').includes(': نتیجه نامعلوم]') && note('__cancelled').includes(': آماده]'));
    chk('اعلان رزرو: پاسخ نامعلوم HTTP باعث تکرار خودکار درخواست تلگرام نمی‌شود', b.run(`
      var __httpCalls = 0;
      UrlFetchApp.fetch = function () { __httpCalls++; return { getResponseCode: () => 502, getContentText: () => '' }; };
      tgIntroNoticeSend_ = __realIntroSend;
      var __httpRow = tgWriteSlot_({ ...__slot, hhmm: '19:47' }, 8204, 'مراجع نمونه', 'آزمون', 0);
      tgMeetRemindTick_(); tgMeetRemindTick_();
      __httpCalls === 1
    `) && note('__httpRow').includes(': نتیجه نامعلوم]'));
  }
  // ۹) کارت و شبای ساختمان از نقش «روان‌پزشکی» در تب «افراد» (v166.19)؛ همه ساختگی
  {
    const b = loadBot(botDir);
    const ss = b.book(b.run('TG_SHEET_ID'));
    const pe = ss.insertSheet(b.run('TG_PEOPLE_TAB'));
    const base = b.run('TG_PEOPLE_HEAD.slice()');
    pe.appendRow(base.concat(['ستون دیگر']));
    const row = (name, roles, status) => { const r = base.map(() => ''); r[0] = name; r[3] = roles; r[5] = status; return r; };
    pe.appendRow(row('نفر نمونه الف', 'پذیرش، روان‌پزشکی', 'غیرفعال'));
    pe.appendRow(row('نفر نمونه ب', 'درمانگر', 'فعال'));
    pe.appendRow(row('نفر نمونه پ', 'روان‌پزشکی', 'فعال'));
    chk('ساختمان: ستون‌ها خالی‌اند، بخش کارت نمایش داده نمی‌شود و خطا نمی‌دهد', b.run('vkPayBlock_(false)') === '' && b.run('vkPayBlock_(true)') === '');
    const hd = pe.getRange(1, 1, 1, pe.getLastColumn()).getValues()[0];
    chk('ساختمان: سه ستون آخر سطر اول اضافه شد و ستون دیگر دست نخورد', hd.slice(-4).join('|') === 'ستون دیگر|شمارهٔ کارت|شبا|نام صاحب حساب', hd.slice(-4).join('|'));
    const col = (h) => hd.indexOf(h) + 1;
    pe.getRange(2, col('شمارهٔ کارت')).setValue('6037990000000001');   // غیرفعال
    pe.getRange(4, col('شمارهٔ کارت')).setValue('6037990000000003\n6037990000000004');
    pe.getRange(4, col('شبا')).setValue('IR000000000000000000000003\nIR000000000000000000000004');
    pe.getRange(4, col('نام صاحب حساب')).setValue('دارنده نمونه یک\nدارنده نمونه دو');
    b.run('VK_PAY_INFO_ = null');   // اجرای تازه
    const blk = b.run('vkPayBlock_(false)');
    chk('ساختمان: همهٔ کارت‌ها از مسئول فعال روان‌پزشکی، به ترتیب', blk.indexOf('6037990000000003') > -1 && blk.indexOf('6037990000000004') > -1 && blk.indexOf('0001') < 0 && blk.indexOf('دارنده نمونه دو') > blk.indexOf('6037990000000004'), blk.slice(0, 200));
    pe.getRange(4, col('شمارهٔ کارت')).setValue('6037990000000005');
    pe.getRange(4, col('شبا')).setValue('');
    b.run('VK_PAY_INFO_ = null');
    chk('ساختمان: تغییر خانه بی انتشار تازه در اجرای بعد دیده می‌شود', b.run('vkPayBlock_(false)').indexOf('6037990000000005') > -1);
    b.run('VK_PAY_INFO_ = null');
    chk('ساختمان: ستون‌ها دوباره اضافه نمی‌شوند', pe.getRange(1, 1, 1, pe.getLastColumn()).getValues()[0].filter((h) => h === 'شبا').length === 1);
  }
  // ۱۰) اتصال درمانگر فقط با تأیید (۲.۵، v166.21): پیش از تأیید chat_id در پرونده نمی‌نشیند
  {
    const b = loadBot(botDir);
    seedFixtures(b);
    b.run(`var __sent = []; tgSend_ = function (c, t, k) { __sent.push([String(c), String(t)]); return { ok: true }; };`);
    const msg = (x) => b.run(`tgHandle(${JSON.stringify({ update_id: 900000 + Math.floor(Math.random() * 99999), message: Object.assign({ message_id: 1, chat: { id: 9001, type: 'private' }, from: { id: 9001, first_name: 'نمونه', is_bot: false } }, x) })})`);
    const name = 'درمانگر نمونه ب';
    msg({ text: '/start ther' }); msg({ text: name }); msg({ contact: { phone_number: '+989120000123', user_id: 9001 } });
    const sh = b.book(b.run('TG_SHEET_ID')).getSheetByName(b.run('TG_THER'));
    const row = () => { for (let r = 4; r <= sh.getLastRow(); r++) if (sh.getRange(r, 1).getValue() === name) return r; return 0; };
    const chatCell = () => String(sh.getRange(row(), b.run('TG_C_CHAT')).getValue());
    const pend = () => JSON.parse(b.props.getProperty('TG_TQ') || '{}')['9001'];
    chk('اتصال: پیش از تأیید chat_id نوشته نمی‌شود و درخواست ثبت است', row() && chatCell() === '' && pend() && pend().chk === 'none', chatCell());
    chk('اتصال: کارت تأیید به یاسر رفت', b.run(`__sent.some(function (x) { return x[0] === String(TG_OWNER_CHAT) && x[1].indexOf('درخواست اتصال حساب') > -1; })`));
    b.run(`tgOnTq_({}, 'ok:9001', '5555', 'غریبه', '')`);
    chk('اتصال: بیرون از پذیرش تأیید نمی‌شود', chatCell() === '' && !!pend());
    b.run(`tgOnTq_({}, 'ok:9001', String(TG_OWNER_CHAT), 'یاسر', '')`);
    chk('اتصال: با تأیید یاسر chat_id نوشته شد و درخواست بسته شد', chatCell() === '9001' && !pend(), chatCell());
    chk('اتصال: قفل آزاد است', b.lockState.held === false);
  }
  // ورودی آزمایشی با وبهوک فعال، تریگر به‌جامانده و خطای گذرای تلگرام
  {
    const b = loadBot(botDir);
    b.run(`
      var methods = [], hookInfo = {ok: true, result: {url: 'https://example.invalid/relay'}};
      var allowSwitch = false;
      tgApi_ = function (method, body) {
        methods.push(method);
        const result = method === 'getWebhookInfo' ? hookInfo :
          method === 'getUpdates' ? {ok: true, result: []} :
          {ok: allowSwitch && body.drop_pending_updates === false, result: allowSwitch};
        return {getContentText: function () { return JSON.stringify(result); }};
      };
      ScriptApp.newTrigger('tgPoll').timeBased().everyMinutes(1).create();
      tgPoll();
    `);
    chk('وبهوک موجود تریگر کهنه را جمع کرد', !b.triggers.length && b.props.getProperty('TG_INBOUND_MODE') === 'webhook');
    b.run('tgPoll(); tgUsePolling(); tgPoll();');
    chk('تغییر حالت ناموفق پولینگ را روشن نکرد', b.run("methods.join(',')") === 'getWebhookInfo,deleteWebhook');
    b.run("hookInfo = {ok:false}; try { tgInspectInbound_(); } catch (e) {}");
    chk('خطای بررسی، وبهوک را حذف نکرد', b.run("methods.filter(x => x === 'deleteWebhook').length") === 1);
    b.run("allowSwitch = true; tgUsePolling(); tgUsePolling(); hookInfo = {ok:true,result:{url:''}};");
    const poll = b.triggers.filter(t => t.fn === 'tgPoll');
    chk('یک تریگر پولینگ بعد از اجرای دوباره', poll.length === 1);
    b.run("methods = []; tgPoll({triggerUid:'stale'});");
    chk('تریگر قدیمی مالک ورودی نیست', b.run('methods.length') === 0);
    b.run(`tgPoll({triggerUid:${JSON.stringify(poll[0]?.uid)}})`);
    chk('مالک پولینگ با وبهوک خالی پیام را بررسی کرد', b.run("methods.join(',')") === 'getWebhookInfo,getUpdates');
  }
  return problems;
}
