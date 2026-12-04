import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { loadBot } from '../../../.github/scripts/gas-local.mjs'

const botDir = fileURLToPath(new URL('../../../bot/', import.meta.url))
const label = '📚 ژورنال کلاب'
const message = { chat: { id: 61, type: 'private' }, from: { id: 61 } }

test('School offers the verified Telegram user a fixed mini app entry from the ordinary student menu', () => {
  const { ctx } = loadBot(botDir)
  const settings = { BRIDGE_PILOT_ORIGIN: 'https://school-qa.example.test' }
  const sent = []
  ctx.cfg_ = (key, fallback) => settings[key] ?? fallback
  ctx.tgSend_ = (...args) => sent.push(args)
  const available = role => ctx.tgSchoolMenu_(role).keyboard.flat().includes(label)

  assert.equal(available('دانشجو'), false)
  assert.equal(ctx.tgSchoolJournalWebAppEntry_('61', message, label), false)
  assert.equal(sent.length, 0)
  settings.BRIDGE_SCHOOL_JOURNAL_MINI_APP = '1'
  assert.equal(available('دانشجو'), true)
  assert.equal(available('استاد'), false)

  for (const invalid of [
    { ...message, chat: { id: 61, type: 'group' } },
    { ...message, from: { id: 62 } },
    { ...message, from: { id: 61, is_bot: true } },
  ]) assert.equal(ctx.tgSchoolJournalWebAppEntry_('61', invalid, label), false)
  assert.equal(ctx.tgSchoolJournalWebAppEntry_('61', message, '/journal unexpected'), false)
  assert.equal(ctx.tgSchoolJournalWebAppEntry_('61', message, label), true)

  const [chat, , keyboard] = sent[0]
  assert.equal(chat, '61')
  const url = new URL(keyboard.inline_keyboard[0][0].web_app.url)
  assert.equal(url.origin, settings.BRIDGE_PILOT_ORIGIN)
  assert.equal(url.pathname, '/auth/telegram/mini-app')
  assert.deepEqual([...url.searchParams], [['returnTo', '/school/calendar']])
  assert.equal(url.hash, '')
  assert.equal(sent.length, 1)
  settings.BRIDGE_PILOT_ORIGIN = 'https://school-qa.example.test/untrusted'
  assert.equal(available('دانشجو'), false)
  assert.equal(ctx.tgSchoolJournalWebAppEntry_('61', message, '/journal'), false)
  assert.equal(sent.length, 1)
})
