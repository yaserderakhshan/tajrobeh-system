// Neutral Telegram rendering. Opaque action tokens are minted/verified by the owner.
function callback(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > 64 ||
      !/^[A-Za-z0-9._:-]+$/.test(value)) throw new Error('invalid_callback')
  return value
}
export function reminderView({ startsAt, timeZone, targetUrl, acknowledgeToken, changeToken }, allowedRoutes) {
  const parts = typeof startsAt === 'string' && startsAt.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/)
  if (!parts || Number(parts[1]) < 1000 || Number(parts[2]) < 1 || Number(parts[2]) > 12 ||
      Number(parts[3]) < 1 || Number(parts[3]) > new Date(Date.UTC(Number(parts[1]), Number(parts[2]), 0)).getUTCDate() ||
      Number(parts[4]) > 23 || Number(parts[5]) > 59 || Number(parts[6]) > 59 ||
      !Number.isFinite(Date.parse(startsAt))) throw new Error('invalid_time')
  if (typeof timeZone !== 'string' || !timeZone) throw new Error('invalid_timezone')
  const date = new Intl.DateTimeFormat('fa-IR', { timeZone, dateStyle: 'medium', timeStyle: 'short' })
  const url = new URL(targetUrl)
  if (!Array.isArray(allowedRoutes) || !allowedRoutes.some(route => route &&
      route.origin === url.origin && typeof route.pathPrefix === 'string' &&
      /^\/(?:[A-Za-z0-9_-]+\/)+$/.test(route.pathPrefix) && url.pathname.startsWith(route.pathPrefix) &&
      /^[A-Za-z0-9_-]{1,120}$/.test(url.pathname.slice(route.pathPrefix.length))) ||
      url.search || url.hash ||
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
