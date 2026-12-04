import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'
import vm from 'node:vm'
const source = readFileSync(new URL('../../bot/ws.gs', import.meta.url), 'utf8')
const tick = source.match(/function wsTick\(e\) \{[\s\S]*?\n\}/)[0]
function run({ paused = false, allowed = false } = {}) {
  const calls = []
  const context = vm.createContext({
    ciPaused_: () => paused,
    bgOk_: (tier, name) => { calls.push([tier, name]); return allowed },
    bgFlush_: () => calls.push('flush'),
    wsKey_: () => { calls.push('key'); return false },
    Date,
  })
  vm.runInContext(tick + '\nwsTick({})', context)
  return calls
}
test('exhausted soft budget skips site work before site or Sheets access', () => {
  assert.deepEqual(run(), [['heavy', 'wsTick'], 'flush'])
})
test('available budget preserves the existing site key check', () => {
  assert.deepEqual(run({ allowed: true }), [['heavy', 'wsTick'], 'key'])
})
test('deployment pause remains the first guard', () => {
  assert.deepEqual(run({ paused: true }), [])
})

function botForStats() {
  const { ctx, loadErrors } = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)))
  assert.deepEqual(loadErrors, [])
  ctx.TG_DRY = false
  return ctx
}

test('nightly report is counted only when not already measured by the watchdog', () => {
  const ctx = botForStats()
  const tracked = []
  ctx.tgRunStat_ = name => tracked.push(name)
  ctx.ciPaused_ = () => false
  ctx.tgDailyMayTry_ = () => true
  ctx.tgDailyTryMark_ = () => {}
  ctx.Utilities.formatDate = (_date, _zone, format) => format === 'H' ? '22' : '2026-12-03'
  ctx.tgDayWin_ = () => { throw Error('stop before reports or Telegram are accessed') }
  ctx.tgErr_ = () => {}
  assert.throws(() => ctx.tgDaily(), /stop before reports/)
  assert.deepEqual(tracked, ['tgDaily'])
  ctx.tgDailyTick_()
  assert.deepEqual(tracked, ['tgDaily'])
  assert.equal(ctx.TG_DAILY_T0, 0)
})

test('runtime totals use one locked update and keep other trigger samples', () => {
  const ctx = botForStats()
  const data = new Map()
  const writes = []
  let locked = false
  ctx.Utilities.formatDate = () => '2026-12-03'
  ctx.LockService.getScriptLock = () => ({
    tryLock(ms) { assert.equal(ms,250); assert.equal(locked,false); locked = true; return true },
    releaseLock() { assert.equal(locked,true); locked = false },
  })
  ctx.PropertiesService.getScriptProperties = () => ({
    getProperty(name) { assert.ok(locked); return data.get(name) },
    setProperty(name, value) { assert.ok(locked); data.set(name, value); writes.push(name) },
    getKeys() { assert.ok(locked); return [...data.keys()] },
    deleteProperty(name) { assert.ok(locked); data.delete(name) },
  })
  ctx.tgRunStat_('tgWatchdog', Date.now() - 1500)
  ctx.tgRunStat_('wsTick', Date.now() - 500)
  assert.equal(locked,false)
  assert.deepEqual(writes, ['RS:2026-12-03','RS:2026-12-03'])
  const result = JSON.parse(data.get(writes[0]))
  assert.ok(result.tgWatchdog[1] >= 1500)
  assert.ok(result.wsTick[1] >= 500)
  assert.equal(result._c, 1)
  ctx.LockService.getScriptLock = () => ({ tryLock: () => false, releaseLock: () => assert.fail('unheld lock') })
  ctx.tgRunStat_('tgTick5+', Date.now())
  assert.equal(writes.length, 2)
})
