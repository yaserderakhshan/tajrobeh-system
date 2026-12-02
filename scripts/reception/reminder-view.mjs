// Neutral Telegram rendering. Opaque action tokens are minted/verified by the owner.
function callback(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > 64 ||
      !/^[A-Za-z0-9._:-]+$/.test(value)) throw new Error('invalid_callback')
  return value
}
export function reminderView({ startsAt, timeZone, targetUrl, acknowledgeToken, changeToken }, allowedOrigins) {
  if (typeof startsAt !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(startsAt) ||
      !Number.isFinite(Date.parse(startsAt))) throw new Error('invalid_time')
  if (typeof timeZone !== 'string' || !timeZone) throw new Error('invalid_timezone')
  const date = new Intl.DateTimeFormat('fa-IR', { timeZone, dateStyle: 'medium', timeStyle: 'short' })
  const url = new URL(targetUrl)
  if (!Array.isArray(allowedOrigins) || !allowedOrigins.includes(url.origin) ||
      url.protocol !== 'https:' || url.username || url.password) throw new Error('invalid_link')
  const ack = callback(acknowledgeToken), change = callback(changeToken)
  if (ack === change) throw new Error('ambiguous_callback')
  return {
    text: `یادآوری نوبت شما\n${date.format(new Date(startsAt))}\nمنطقهٔ زمانی: ${timeZone}`,
    reply_markup: { inline_keyboard: [
      [{ text: 'دیدم', callback_data: ack }, { text: 'درخواست تغییر', callback_data: change }],
      [{ text: 'مشاهدهٔ نوبت', url: url.href }],
    ] },
  }
}
