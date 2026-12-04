import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const page = readFileSync(new URL('../../site/pages/503886-app.html', import.meta.url), 'utf8')
const start = page.indexOf('  function pqEducationEdit()')
const source = page.slice(start, page.indexOf('  function pqImg(', start))
const flush = () => new Promise(resolve => setImmediate(resolve))
function mount(send) {
  const elements = {}, requests = [], window = { isConnected: true, innerHTML: '' }
  const element = id => elements[id] ||= { disabled: false, value: '', hidden: true, textContent: '' }
  const context = vm.createContext({ shell: () => window, $: element, loading() {}, main() {},
    tap() {}, pqList() {}, showErr() { window.error = true }, esc: String, qa: String,
    call: (api, body) => { requests.push({ api, body: JSON.parse(JSON.stringify(body)) }); return send(api, body) },
  })
  vm.runInContext(source + '\npqEducationEdit()', context)
  return { elements, requests, window }
}
test('Mini App retains the original request after connection loss, without forcing a channel switch', async () => {
  let attempts = 0
  const ui = mount(async api => {
    if (api === 'pqeducation') return { ok: true, education: null, ticket: 'fixture-ticket', status: null }
    if (++attempts === 1) throw new Error('connection_lost')
    return { ok: true, status: 'pending' }
  })
  await flush()
  ui.elements.tjEducationValue.value = 'Degree Example\nUniversity Example'
  ui.elements.tjEducationSubmit.onclick()
  await flush()
  assert.equal(ui.elements.tjEducationValue.readOnly, true)
  assert.equal(ui.elements.tjEducationSubmit.disabled, false)
  ui.elements.tjEducationValue.value = 'Changed after timeout'
  ui.elements.tjEducationSubmit.onclick()
  await flush()
  assert.deepEqual(ui.requests[1].body, ui.requests[2].body)
  assert.equal(ui.requests[2].body.k, 'degree')
  assert.equal(ui.requests[2].body.educationTicket, 'fixture-ticket')
  assert.ok(ui.elements.tjEducationStatus.textContent.includes('هنوز منتشر نشده'))
})
test('unavailable authoritative snapshot shows error and never offers a fake empty editor', async () => {
  const ui = mount(async () => ({ ok: false, error: 'unavailable' }))
  await flush()
  assert.equal(ui.window.error, true)
  assert.equal(ui.elements.tjEducationSubmit, undefined)
  assert.equal(ui.requests.length, 1)
})
