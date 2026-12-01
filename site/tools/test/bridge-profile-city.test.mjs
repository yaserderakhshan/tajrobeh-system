import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('شهر وردپرس روی حساب و صفحهٔ منطبق نسخه می‌گیرد و رسید بازپخش می‌شود', () => {
  const script = fileURLToPath(new URL('./bridge-profile-city-test.php', import.meta.url));
  assert.equal(execFileSync('php', [script], { encoding: 'utf8' }).trim(), 'OK');
});
