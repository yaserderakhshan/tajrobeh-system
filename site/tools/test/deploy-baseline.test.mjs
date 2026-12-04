import test from 'node:test';
import assert from 'node:assert/strict';
import { snippetBaseline } from '../deploy-baseline.mjs';
import { hash } from '../site-lib.mjs';
const repository = 'merged but unpublished';
const live = 'reviewed historical live source';
const revision = 'a'.repeat(40);
function input() {
  return { entry: { reviewedBaseline: { revision, liveHash: hash(live), repositoryHash: hash(repository) } },
    repository, before: 'b'.repeat(40), file: 'site/snippets/example.php',
    git: (...args) => args[0] === 'show' ? live : '' };
}
test('ordinary snippets use the existing repository baseline', () => {
  assert.equal(snippetBaseline({ ...input(), entry: {} }), repository);
});
test('reviewed ancestor source is used only for the exact unpublished repository version', () => {
  assert.equal(snippetBaseline(input()), live);
  assert.throws(() => snippetBaseline({ ...input(), repository: 'new repository edit' }), /no longer matches/);
});
test('wrong revision, source hash or non-ancestor fails closed', () => {
  const value = input();
  value.entry.reviewedBaseline.revision = 'main';
  assert.throws(() => snippetBaseline(value), /Invalid/);
  assert.throws(() => snippetBaseline({ ...input(), git: (...args) => args[0] === 'show' ? 'different source' : '' }), /hash mismatch/);
  assert.throws(() => snippetBaseline({ ...input(), git: () => { throw new Error('not ancestor'); } }), /not ancestor/);
});
