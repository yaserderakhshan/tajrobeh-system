import test from 'node:test';
import assert from 'node:assert/strict';
import { redirectMatches } from '../health-policy.mjs';
const target = { from: 'https://www.example.test/', to: 'https://example.test/', code: 301 };
test('equivalent absolute root URLs pass, wrong host, path and missing headers do not', () => {
  assert.equal(redirectMatches(301, 'https://example.test', target), true);
  assert.equal(redirectMatches(308, 'https://example.test/', target), true);
  for (const value of ['', '/', 'https://other.example.test/', 'https://example.test/wrong']) assert.equal(redirectMatches(301, value, target), false);
  assert.equal(redirectMatches(200, target.to, target), false);
});
