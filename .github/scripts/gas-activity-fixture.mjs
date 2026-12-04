import assert from 'node:assert/strict'
import { loadBot } from './gas-local.mjs'

export function activityRuntime(botDir, token, instant) {
  const env = loadBot(botDir)
  assert.deepEqual(env.loadErrors, [])
  const { ctx } = env
  const hub = env.book('activity-synthetic')
  const insert = hub.insertSheet.bind(hub)
  hub.insertSheet = (name) => {
    const sheet = insert(name)
    const range = sheet.getRange.bind(sheet)
    sheet.getRange = (...args) => {
      const r = range(...args)
      r.createTextFinder = (text) => ({
        matchEntireCell(exact) {
          assert.equal(exact, true)
          return this
        },
        findNext() {
          const index = r.getValues().findIndex((row) => row[0] === text)
          return index < 0 ? null : range(r.getRow() + index, args[1])
        },
      })
      return r
    }
    return sheet
  }
  ctx.tgSS_ = () => hub
  ctx.TG_CFG_ = { BRIDGE_TELEGRAM_ACTIVITY: 'بله', BRIDGE_PILOT_ORIGIN: 'https://qa.example.test' }
  env.props.setProperty('TELEGRAM_TOKEN', token)
  ctx.testNow = instant
  env.run('Date.now = () => testNow')
  const sent = []
  ctx.tgSend_ = (_chat, text) => {
    sent.push(text)
    return text
  }
  ctx.tgHookSecret_ = () => 'fixture-hook'
  ctx.tgHandle = () => {}
  ctx.brMirrorUpdate_ = () => false
  ctx.tgUserTouch_ = () => {}
  return { ...env, hub, sent, sh: () => hub.getSheetByName(ctx.AUD_ACTIVITY_TAB) }
}

export function update(env, id, at, override = {}) {
  const body = {
    update_id: 12,
    message: { date: Math.floor(at / 1000), chat: { id, type: 'private' }, from: { id } },
    ...override,
  }
  env.ctx.doPost({
    parameter: { t: 'fixture-hook', tj_received_at: String(at) },
    postData: { contents: JSON.stringify(body) },
  })
}
