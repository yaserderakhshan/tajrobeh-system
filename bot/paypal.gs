/** PayPal entry only: no claim submission, attachment upload, decision or accounting. */
function ppEntryOn_(chat) {
  if (String(cfg_('BRIDGE_PAYPAL_MINI_APP', '')) !== '1') return false;
  try { var allowed = cfg_('BRIDGE_PAYPAL_MINI_APP_CHATS', []); if (typeof allowed === 'string') allowed = JSON.parse(allowed); return Array.isArray(allowed) && allowed.indexOf(String(chat)) >= 0; }
  catch (e) { return false; }
}
function ppEntryUrl_(receiptId) {
  var target = '/wallet/paypal';
  if (receiptId !== undefined && receiptId !== '') {
    if (typeof receiptId !== 'string' || receiptId === '00000000-0000-0000-0000-000000000000' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(receiptId)) return '';
    target += '?receiptId=' + receiptId;
  }
  var url = brScopedUrl_('https://bridge.tajrobeh.life/auth/telegram/mini-app');
  return url ? url + '?returnTo=' + encodeURIComponent(target) : '';
}
function ppEntryChat_(chat, m, text) {
  if (text !== '/paypal' && text !== '/start paypal') return false;
  if (!ppEntryOn_(chat)) return false;
  if (!m || !m.chat || m.chat.type !== 'private' || String(m.chat.id) !== String(chat) || !m.from || m.from.is_bot || String(m.from.id) !== String(chat)) return false;
  var url = ppEntryUrl_(); if (!url) return false;
  tgSend_(chat, 'پی‌پال', { inline_keyboard: [[{ text: 'بازکردن پی‌پال', web_app: { url: url } }]] });
  return true;
}
function ppEntryApi_(p) {
  var who = tgApiWho_(p); if (!who) return { ok: false, error: 'auth' };
  if (!ppEntryOn_(who.chat)) return { ok: false, error: 'unavailable' };
  var url = ppEntryUrl_(p && p.receiptId);
  return url ? { ok: true, paypalMiniAppUrl: url } : { ok: false, error: 'bad' };
}
