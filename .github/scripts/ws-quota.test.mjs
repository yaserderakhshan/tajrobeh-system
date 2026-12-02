import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
