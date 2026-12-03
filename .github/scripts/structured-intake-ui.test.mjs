import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const page = readFileSync(new URL('../../site/pages/503886-app.html', import.meta.url), 'utf8')
const source = page.slice(page.indexOf('function structuredIntake(w)'), page.indexOf('function pickSlot(s, t, from)'))
const flush = () => new Promise(resolve => setImmediate(resolve))

test('Mini App shows the reviewed branch and reuses the same confirmation after disconnect', async () => {
  const elements = {}, requests = [], panel = { innerHTML: '' }
  const elt = id => elements[id] ||= { value: '', disabled: false, textContent: '' }
  let submits = 0
  vm.runInNewContext(source + '\nstructuredIntake(panel)', {
    panel, $: elt, home() {}, reset() {}, esc: String,
    async call(api, body) {
      requests.push({ api, body: JSON.parse(JSON.stringify(body)) })
      if (api === 'need.review') return { ok: true, review: { actionId: 'fixture-action', answers: body.answers } }
      if (++submits === 1) throw Error('fixture disconnect')
      return { ok: true }
    },
  })
  elt('tjIntakeService').value = 'couple'
  elt('tjIntakeService').onchange()
  elt('tjIntakeAttendance').value = 'one_first'
  elt('tjIntakeResidence').value = 'abroad'
  elt('tjIntakeReview').onclick()
  await flush()
  assert.match(panel.innerHTML, /زوج.*ابتدا یک نفر.*خارج از ایران/)
  assert.equal(requests[0].body.answers.residence, 'abroad')
  assert.equal(requests.length, 1)
  elt('tjIntakeConfirm').onclick()
  await flush()
  assert.match(elt('tjIntakeStatus').textContent, /ارتباط قطع شد/)
  elt('tjIntakeConfirm').onclick()
  await flush()
  assert.deepEqual(requests[1], requests[2])
  assert.match(elt('tjIntakeStatus').textContent, /ثبت شد/)
})
