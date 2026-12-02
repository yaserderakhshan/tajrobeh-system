import test from 'node:test';
import assert from 'node:assert/strict';
import { redirectMatches, schoolScriptRepair, SCHOOL_OLD_GUARD as old, SCHOOL_NEW_GUARD as next } from '../health-policy.mjs';
const target = { from: 'https://www.example.test/', to: 'https://example.test/', code: 301 };
test('equivalent absolute root URLs pass, wrong host, path and missing headers do not', () => {
  assert.equal(redirectMatches(301, 'https://example.test', target), true);
  assert.equal(redirectMatches(308, 'https://example.test/', target), true);
  for (const value of ['', '/', 'https://other.example.test/', 'https://example.test/wrong']) assert.equal(redirectMatches(301, value, target), false);
  assert.equal(redirectMatches(200, target.to, target), false);
});
function fixture() {
  return { todo: [{ kind: 'page', id: 294, old: `<script>${old}run();}</script>`, new: `<script>${next}run();}</script>` }],
    errors: ['/school/ خطای PHP در صفحه'], baseline: { '/school/': { text: `<html><script>${old.replace('&&', '&#038;&#038;')}run();}</script></html>` } } };
}
const check = x => schoolScriptRepair(x.todo, x.errors, x.baseline);
test('only the single audited condition repair can reach private staging', () => {
  const f = fixture();
  assert.equal(check(f), f.todo[0]);
  f.todo[0].new += '<script>unrelated();</script>';
  assert.equal(check(f), null);
});
test('other failures, other pages or mixed publications remain blocked', () => {
  const f = fixture();
  assert.equal(check({ ...f, errors: [...f.errors, '/ HTTP 500'] }), null);
  assert.equal(check({ ...f, todo: [...f.todo, { kind: 'snippet', id: 504078 }] }), null);
  assert.equal(check({ ...f, todo: [{ ...f.todo[0], id: 999 }] }), null);
  f.baseline['/school/'].text += 'Fatal error';
  assert.equal(check(f), null);
});
