import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'

const root = fileURLToPath(new URL('../../bot', import.meta.url))

test('an idle cutover tick leaves persisted receipts untouched', () => {
  const { ctx } = loadBot(root)
  const now = 1800000000
  ctx.TG_DRY = true
  ctx.TG_MEM = { 'br:now': String(now * 1000) }
  ctx.coBase_ = () => 'https://bridge.example.test/'
  ctx.brHandoffSecret_ = () => 'test-only-synthetic'
  const state = Object.fromEntries(
    ctx.CO_SECTIONS.map(({ s }) => [s, { at: now - 60, code: 200, n: 1 }]),
  )
  state._down = now - 30
  const persisted = JSON.stringify(state)
  let writes = 0
  ctx.lgProp_ = (key, value) => {
    assert.equal(key, 'BRC')
    if (value !== undefined) writes++
    return persisted
  }
  ctx.coRows_ = () => assert.fail('an idle tick must not read the hub')

  assert.equal(ctx.coTick_(), 'same')
  assert.equal(writes, 0)
})
