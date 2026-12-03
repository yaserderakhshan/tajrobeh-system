import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'

const root = fileURLToPath(new URL('../../bot', import.meta.url))

test('only the exact WordPress roster receipt advances freshness and promotes the signing key', () => {
  const { ctx } = loadBot(root)
  const props = new Map()
  const errors = []
  let posts = 0, promotions = 0, body = '', status = 200
  ctx.TG_DRY = false
  ctx.PropertiesService = { getScriptProperties: () => ({
    getProperty: key => props.get(key),
    setProperty: (key, value) => props.set(key, value),
    setProperties: values => Object.entries(values).forEach(([key, value]) => props.set(key, value)),
    deleteProperty: key => props.delete(key),
  }) }
  ctx.ssRotGet_ = key => key.endsWith('_NEXT') ? 'next' : 'prior'
  ctx.ssRotPromote_ = () => { promotions++ }
  ctx.tgApiThPub_ = () => ({ at: 1, list: [{ display: 'Synthetic' }] })
  ctx.tgHash_ = () => 'fixture-hash'
  ctx.tgErr_ = value => errors.push(value)
  ctx.UrlFetchApp = { fetch() {
    posts++
    return { getResponseCode: () => status, getContentText: () => body }
  } }

  for (const invalid of ['<html>Example</html>', '{"ok":false,"n":1}', '{"ok":true,"n":2}']) {
    body = invalid
    assert.match(ctx.tgThPush_(), /رسید نامعتبر/)
    assert.equal(props.has('TH_PUSH_AT'), false)
    assert.equal(promotions, 0)
  }
  assert.equal(posts, 3)
  assert.ok(errors.every(error => !error.includes('Example')))
  body = '{"ok":true,"n":1}'
  assert.equal(ctx.tgThPush_(), '200')
  assert.equal(props.get('TH_PUSH_H'), 'fixture-hash')
  assert.ok(Number(props.get('TH_PUSH_AT')) > 0)
  assert.equal(promotions, 1)
  assert.equal(ctx.tgThPush_(), 'بی‌تغییر')
  assert.equal(posts, 4)
})
