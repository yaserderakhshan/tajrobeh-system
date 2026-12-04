/* Verified private activity. The daily ledger is stored in the bot's private hub.
   Only the worker sends batches. UI refreshes never publish an activity batch. */
var AUD_ACTIVITY_TAB = 'دفتر فعالیت احرازشده';
var AUD_BATCH_LIMIT = 25;
var AUD_RETAIN_DAYS = 30;

function audEnabled_() {
  return !TG_DRY && String(cfg_('BRIDGE_TELEGRAM_ACTIVITY', '')).trim() === 'بله';
}

function audWebhook_(body, receivedAt, requireReceipt) {
  if (!audEnabled_()) return;
  try {
    audUpdateActivity_(body, receivedAt);
  } catch (error) {
    if (requireReceipt) throw new Error('activity-queue-unavailable');
    tgErr_('audObserve_', 'activity-queue-unavailable');
  }
}

function audChat_(v) {
  if (typeof v === 'number' && !Number.isSafeInteger(v)) return '';
  var id = String(v || '');
  return /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id)) ? id : '';
}

function audUpdateActivity_(update, receivedAt) {
  var callback = update.callback_query;
  var message = callback ? callback.message : update.edited_message || update.message;
  var actor = callback ? callback.from : message && message.from;
  var chat = message && message.chat;
  if (!actor || actor.is_bot || !chat || chat.type !== 'private') return;
  var id = audChat_(actor.id);
  if (!id || id !== audChat_(chat.id)) return;
  // A callback's message date belongs to the displayed card. Use the relay's
  // immutable receive time so re-delivery across Tehran midnight keeps its day.
  var instant = callback ? receivedAt : Number(message.edit_date || message.date) * 1000;
  if (Number.isSafeInteger(instant) && instant > 0) audObserve_(id, instant);
}

function audKey_(id, day) {
  return brHex_(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, day + '/' + id, Utilities.Charset.UTF_8)
  );
}

function audSheet_(create) {
  var hub = tgSS_(),
    sh = hub.getSheetByName(AUD_ACTIVITY_TAB);
  if (!sh && create) {
    sh = hub.insertSheet(AUD_ACTIVITY_TAB);
    sh.appendRow(['dayKey', 'observedMs', 'status', 'body']);
    sh.hideSheet();
  }
  return sh;
}

function audLocked_(work) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

function audFind_(sh, col, value) {
  var count = sh.getLastRow() - 1;
  if (count < 1) return 0;
  var match = sh.getRange(2, col, count, 1).createTextFinder(value).matchEntireCell(true).findNext();
  return match ? match.getRow() : 0;
}

function audObserve_(id, millis) {
  if (!audEnabled_() || !audChat_(id)) return;
  var now = Date.now();
  if (
    !Number.isSafeInteger(millis) ||
    millis <= 0 ||
    millis > now + 300000 ||
    now - millis > AUD_RETAIN_DAYS * 86400000
  )
    return;
  var at = new Date(millis),
    day = Utilities.formatDate(at, 'Asia/Tehran', 'yyyy-MM-dd');
  var key = audKey_(id, day),
    cache = CacheService.getScriptCache();
  if (cache.get('activity:' + key)) return;
  audLocked_(function () {
    var sh = audSheet_(true);
    if (!audFind_(sh, 1, key)) {
      var item = {
        actionId: Utilities.getUuid(),
        telegramUserId: id,
        activityDayTehran: day,
        occurredAtUtc: at.toISOString()
      };
      sh.appendRow([key, millis, 'Pending', JSON.stringify(item)]);
      SpreadsheetApp.flush();
    }
    cache.put('activity:' + key, '1', 21600);
  });
}

function audPost_(action, body) {
  var url = brScopedUrl_(BR_ORIGIN_DEF + '/api/v2/telegram/bot/activity/' + action);
  var secret = brHandoffSecret_();
  if (!url || !secret) return null;
  var timestamp = String(Math.floor(Date.now() / 1000));
  var signature = brSign_('telegram-activity-' + action + ':' + timestamp + ':' + body, secret);
  var response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json; charset=utf-8',
    payload: body,
    headers: { 'Tajrobeh-Timestamp': timestamp, 'Tajrobeh-Signature': signature },
    followRedirects: false,
    muteHttpExceptions: true
  });
  return response.getResponseCode() === 200 ? JSON.parse(response.getContentText()) : null;
}

function audClaim_() {
  var props = PropertiesService.getScriptProperties(),
    now = Date.now();
  var prior = JSON.parse(props.getProperty('B24_DISPATCH_LEASE') || 'null');
  if (prior && prior.until > now) return null;
  var sh = audSheet_(false);
  if (!sh) return null;
  var count = Math.min(AUD_BATCH_LIMIT, sh.getLastRow() - 1);
  if (count < 1) return null;
  var window = JSON.parse(props.getProperty('B24_DISPATCH_WINDOW') || 'null');
  if (!window) {
    var first = sh.getRange(2, 1, count, 3).getValues(),
      remove = 0;
    while (
      remove < first.length &&
      first[remove][2] !== 'Pending' &&
      Number(first[remove][1]) < now - AUD_RETAIN_DAYS * 86400000
    )
      remove++;
    if (remove) sh.deleteRows(2, remove);
    var start = audFind_(sh, 3, 'Pending');
    if (!start) return null;
    window = { start: start, count: Math.min(AUD_BATCH_LIMIT, sh.getLastRow() - start + 1) };
    props.setProperty('B24_DISPATCH_WINDOW', JSON.stringify(window));
  }
  var rows = sh.getRange(window.start, 1, window.count, 4).getValues();
  var items = rows
    .filter(function (row) {
      return row[2] === 'Pending';
    })
    .map(function (row) {
      return JSON.parse(row[3]);
    });
  if (!items.length) {
    props.deleteProperty('B24_DISPATCH_WINDOW');
    return null;
  }
  var claim = { token: Utilities.getUuid(), start: window.start, rows: rows, items: items };
  props.setProperty('B24_DISPATCH_LEASE', JSON.stringify({ token: claim.token, until: now + 300000 }));
  return claim;
}

function audFinish_(claim, response) {
  var props = PropertiesService.getScriptProperties();
  var lease = JSON.parse(props.getProperty('B24_DISPATCH_LEASE') || 'null');
  if (!lease || lease.token !== claim.token) return;
  try {
    var receipts = response && response.items;
    if (!Array.isArray(receipts) || receipts.length !== claim.items.length) return;
    if (
      !receipts.every(function (r, i) {
        return (
          r &&
          r.actionId === claim.items[i].actionId &&
          ['Recorded', 'Unlinked', 'Conflict'].indexOf(r.status) >= 0
        );
      })
    )
      return;
    var index = 0;
    var results = claim.rows.map(function (row) {
      if (row[2] !== 'Pending') return row.slice(2, 4);
      var status = receipts[index++].status;
      // Preserve a bounded, private review record for unresolved acts. Acknowledged
      // records retain their dedup key but no longer need the Telegram identity.
      return [status, status === 'Recorded' ? '' : row[3]];
    });
    audSheet_(false).getRange(claim.start, 3, results.length, 2).setValues(results);
    SpreadsheetApp.flush();
    props.deleteProperty('B24_DISPATCH_WINDOW');
  } finally {
    props.deleteProperty('B24_DISPATCH_LEASE');
  }
}

function audFlush_() {
  if (!audEnabled_()) return;
  var claim = audLocked_(audClaim_);
  if (!claim) return;
  var result;
  try {
    result = audPost_('batch', JSON.stringify({ schemaVersion: 1, source: 'gas', items: claim.items }));
  } finally {
    audLocked_(function () {
      audFinish_(claim, result);
    });
  }
}

function audSummary_(chat) {
  var unavailable = 'آمار تلفیقی منطقه فعلاً در دسترس نیست.';
  var id = audChat_(chat);
  if (!id) return unavailable;
  try {
    var snap = audPost_('summary', JSON.stringify({ schemaVersion: 1, telegramUserId: id }));
    if (
      !snap ||
      typeof snap.regionCode !== 'string' ||
      !snap.regionCode ||
      !/^\d{4}-\d{2}-\d{2}$/.test(snap.dayTehran) ||
      !Number.isFinite(Date.parse(snap.asOfUtc)) ||
      !Array.isArray(snap.sources) ||
      ['complete', 'partial'].indexOf(snap.coverage) < 0
    )
      return unavailable;
    var pairs = [
      ['حساب‌های مشاهده‌شده', snap.observedAccounts],
      ['تازه‌وارد امروز', snap.newToday],
      ['فعال امروز', snap.activeToday],
      ['فعال ۷ روز اخیر', snap.activeWeek],
      ['فعال ۳۰ روز اخیر', snap.activeMonth]
    ];
    if (
      !pairs.every(function (p) {
        return Number.isSafeInteger(p[1]) && p[1] >= 0;
      })
    )
      return unavailable;
    var sources = ['gas', 'bridge'].map(function (source) {
      var label = source === 'gas' ? 'بات' : 'بریج';
      var row = snap.sources.find(function (s) {
        return s.source === source;
      });
      var date = /^\d{4}-\d{2}-\d{2}$/;
      return (
        label +
        ' — ' +
        (row && date.test(row.firstObservedDay) && date.test(row.lastObservedDay)
          ? tgFa_(row.firstObservedDay + ' تا ' + row.lastObservedDay)
          : 'پوشش نامعلوم')
      );
    });
    return [
      '<b>آمار تلفیقی تلگرام</b>',
      'منطقه ' + tgEsc_(snap.regionCode) + ' · ' + tgFa_(snap.dayTehran),
      'بازخوانی ' +
        tgFa_(Utilities.formatDate(new Date(snap.asOfUtc), 'Asia/Tehran', 'yyyy-MM-dd HH:mm')) +
        ' تهران'
    ]
      .concat(
        pairs.map(function (p) {
          return p[0] + ' «' + tgFa_(p[1]) + '»';
        }),
        sources,
        snap.coverage === 'partial' ? ['پوشش تاریخچه کامل نیست.'] : []
      )
      .join('\n');
  } catch (e) {
    return unavailable;
  }
}
