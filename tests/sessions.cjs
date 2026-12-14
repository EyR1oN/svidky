const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:8794/';
async function run(browser) {
  const context = await browser.newContext();
  context.on('dialog', (d) => d.accept());
  context.setDefaultTimeout(9000);
  async function create(mode) {
    const page = await context.newPage();
    await page.goto(url);
    await page.click(`[data-cmd="setup:${mode}"]`);
    await page.fill('[name=creator]', 'Творець');
    await page.click('#setup button');
    return { page, code: await page.innerText('.code') };
  }
  const a = await create('hotline');
  const b = await create('chat');
  async function close(page) {
    await page.click('#roomTools summary');
    await page.click('[data-cmd=close]');
    await page.waitForSelector('#entry');
  }
  try {
    await a.page.reload();
    assert.equal(
      await a.page.innerText('.code'),
      a.code,
      'reload opened the wrong room',
    );
    await a.page.click('#brand');
    assert.ok(
      (await a.page.innerText('[data-cmd=resume]')).includes(a.code),
      'return button points to another tab',
    );
    await a.page.click('[data-cmd=resume]');
    assert.equal(await a.page.innerText('.code'), a.code);
    await close(a.page);
    assert.equal(await b.page.innerText('.code'), b.code);
    const home = await context.newPage();
    await home.goto(url);
    await home.click('[data-cmd=resume]', { timeout: 5000 });
    assert.equal(await home.innerText('.code'), b.code);
    await close(home);
    await b.page.waitForSelector('.collection');
    await b.page.click('#brand');
    assert.equal(
      await b.page.locator('[data-cmd=resume]').count(),
      0,
      'a closed room is still offered for restore',
    );
    console.log('OK: separate creator tabs, reload, close and restore');
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
