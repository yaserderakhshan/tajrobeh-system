import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadBot } from './gas-local.mjs'

const runtime = loadBot(fileURLToPath(new URL('../../bot', import.meta.url)))
assert.deepEqual(runtime.loadErrors, [])
runtime.run('TG_DRY=true; TG_MEM={}; TG_OUTBOX=[];')
const bot = runtime.ctx

test('profile intake keeps the original photo selection and a stable private receipt', () => {
  const message = { message_id: 7, date: 1700000000, photo: [
    { file_id: 'large-file', width: 900, height: 800, file_size: 100 },
    { file_id: 'thumbnail', width: 50, height: 50 }
  ] }
  const input = bot.tgPqImageInput_(message)
  const receipt = bot.tgPqImageReceipt_('901', message, input)
  assert.equal(input.file.file_id, 'large-file')
  assert.equal(receipt.width, 900)
  assert.equal(receipt.height, 800)
  assert.equal(receipt.bytes, 100)
  assert.equal(receipt.kind, 'photo')
  assert.equal(bot.tgPqImageReceipt_('901', message, input).actionId, receipt.actionId)
  assert.notEqual(bot.tgPqImageReceipt_('902', message, input).actionId, receipt.actionId)
  bot.tgPqSave_('901', { id: 'qa-photo' }, { k: 'photo', t: 'photo' }, 'tg:photo:large-file', receipt)
  const { v } = bot.tgPqRec_('qa-photo', false)
  assert.equal(bot.tgPqAcceptedImage_(v, 'large-file').actionId, receipt.actionId)
  assert.equal(bot.tgPqAcceptedImage_(v, 'thumbnail'), null)
  assert.ok(!v.photo_receipt.includes('large-file'))
})

test('an image document without dimensions does not borrow dimensions from its thumbnail', () => {
  const message = { message_id: 8, date: 1700000010, document: { file_id: 'original', mime_type: 'image/png',
    thumbnail: { width: 90, height: 90 } } }
  const receipt = bot.tgPqImageReceipt_('901', message, bot.tgPqImageInput_(message))
  assert.equal(receipt.kind, 'document')
  assert.equal(receipt.width, null)
  assert.equal(receipt.height, null)
  assert.equal(bot.tgPqAcceptedImage_({}, 'old-file'), null)
  assert.equal(bot.tgPqImageInput_({ document: { file_id: 'pdf', mime_type: 'application/pdf' } }), null)
})

test('archive binds to the same accepted input and replay reuses the saved archive', () => {
  const local = loadBot(fileURLToPath(new URL('../../bot', import.meta.url))).ctx
  const msg = { message_id: 9, date: 1700000020, photo: [{ file_id: 'photo-0123456789', width: 900, height: 900 }] }
  const receipt = local.tgPqImageReceipt_('901', msg, local.tgPqImageInput_(msg))
  const row = { photo: 'tg:photo:photo-0123456789', photo_receipt: JSON.stringify(receipt),
    drive: 'photo: old-archive#0123456789' }
  let writes = 0
  local.TG_DRY = false
  local.tgPqRec_ = () => ({ v: row })
  local.tgPqPut_ = (_, values) => Object.assign(row, values)
  local.tgTgFile_ = () => ({ path: 'input.jpg', blob: { setName: () => ({}) } })
  local.tgPqFolder_ = () => ({ createFile: () => {
    writes++
    return { getUrl: () => 'archive', getId: () => 'archive-qa' }
  } })
  assert.equal(local.tgPqArchive_('qa', 'qa', 'photo'), 'archive#0123456789')
  assert.equal(JSON.parse(row.photo_archive_receipt).actionId, receipt.actionId)
  assert.equal(local.tgPqArchive_('qa', 'qa', 'photo'), 'archive#0123456789')
  assert.equal(writes, 1)
})

test('page publication independently reads the receipt for the accepted input', () => {
  const local = loadBot(fileURLToPath(new URL('../../bot', import.meta.url))).ctx
  const message = { message_id: 11, date: 1700000030, document: { file_id: 'accepted', mime_type: 'image/png' } }
  const receipt = local.tgPqImageReceipt_('901', message, local.tgPqImageInput_(message))
  const plan = { name: 'qa', fid: 'accepted', v: { name: 'qa', roles: 'T', photo_receipt: JSON.stringify(receipt) } }
  const seen = []
  local.tgDir_ = (op, body) => {
    seen.push(op)
    if (op === 'person') {
      assert.equal(body.person.photo_action, receipt.actionId)
      return { id: 42, url: 'https://qa.invalid/team/test', photo_receipt: { actionId: receipt.actionId } }
    }
    assert.equal(body.postId, 42)
    return { postId: 42, actionId: receipt.actionId, variants: { hero: { mediaId: 1 } } }
  }
  const result = local.tgPrPage_(plan, 'fixture-image')
  assert.deepEqual(seen, ['person', 'person_photo_receipt'])
  assert.equal(JSON.parse(result.put.photo_page_receipt).variants.hero.mediaId, 1)
  local.tgDir_ = op => op === 'person' ?
    { id: 42, url: 'https://qa.invalid/team/test', photo_receipt: { actionId: receipt.actionId } } : { postId: 99, actionId: receipt.actionId }
  assert.equal(local.tgPrPage_(plan, 'fixture-image').put.photo_page_receipt, undefined)
})
