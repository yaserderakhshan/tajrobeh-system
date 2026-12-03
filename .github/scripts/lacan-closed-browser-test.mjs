import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const fixture = process.argv[2] ? await readFile(process.argv[2], 'utf8') : null;
const url = fixture === null ? 'https://tajrobeh.life/school/lacan/' : 'https://lacan.test/';
const browser = await chromium.launch();

try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({
      locale: 'fa-IR',
      viewport: { width, height: 850 },
      serviceWorkers: 'block',
    });
    try {
      await page.route('**/*', route => {
        const request = route.request();
        if (request.method() !== 'GET') return route.abort();
        if (fixture === null) return route.continue();
        if (request.url() === url) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture });
        return route.abort();
      });
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
      assert.ok(response?.ok(), 'The public page must load successfully');
      const section = page.locator('#apply');
      assert.equal(await section.count(), 1);
      assert.equal(await section.locator('h2').innerText(), 'ثبت‌نام حلقهٔ اول بسته است');
      assert.equal(await section.locator('a[href="/contact-us/"]').count(), 1);
      assert.equal(await page.locator('form[data-form_id="19"], #apply form').count(), 0);
      assert.deepEqual(
        await page.locator('a[href="#apply"]').allTextContents(),
        Array(3).fill('وضعیت ثبت‌نام'),
      );
      console.log(`Lacan at ${width}px: closed registration, three status links, contact available`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
