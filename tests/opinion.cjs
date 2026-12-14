const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:8794/';
const click = (p, cmd) => p.click(`[data-cmd="${cmd}"]`);
const phase = (p, name) => p.waitForSelector(`main[data-phase="${name}"]`);
const submit = (p, action) =>
  p.click(`[data-action="${action}"] button.primary`);

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  const names = [
    'Марія',
    'Олег',
    'Леся',
    'Назар',
    'Максим',
    'Юрій',
    'Надія',
    'Софія',
  ];
  const ps = [];
  try {
    let code;
    for (const [i, name] of names.entries()) {
      const p = await browser.newPage({
        viewport: { width: i === 0 ? 320 : 390, height: 780 },
      });
      p.setDefaultTimeout(12000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('dialog', (d) => d.accept());
      ps.push(p);
      await p.goto(url + (i ? '?code=' + code : ''));
      if (i === 0) {
        await click(p, 'setup:opinion');
        await p.fill('[name=creator]', name);
        await p.click('#setup button');
        code = await p.innerText('.code');
      } else {
        await p.fill('#nick', name);
        await p.click('#join button.primary');
        await p.waitForSelector('#profile');
      }
    }
    const [admin, guest] = ps;
    for (const p of ps) await click(p, 'agree');
    await phase(admin, 'opinionWrite');
    await click(admin, 'inspire');
    await admin.fill('[name=question]', 'Що залишаємо на сніданок?');
    await admin.fill('[name=a]', 'Холодну піцу');
    await admin.fill('[name=b]', 'Гарячий бутерброд');
    await submit(admin, 'dilemma');
    for (const p of ps.slice(1)) await click(p, 'passDilemma');
    for (const [i, p] of ps.entries()) {
      await phase(p, 'opinionVote');
      await p.check(`[name=side][value=${i < 4 ? 'a' : 'b'}]`);
      await submit(p, 'pickSide');
    }
    await phase(guest, 'opinionForecast');
    if (process.env.SHOTS)
      await admin.screenshot({
        path: process.env.SHOTS + '/opinion-forecast.png',
        fullPage: true,
      });
    const slider = guest.locator('input[type=range]');
    const dots = guest.locator('.opDots i');
    assert.equal(await dots.count(), 7);
    assert.equal(await guest.locator('.opDots .blue').count(), 3);
    const rect = await guest.locator('.opRail').boundingBox();
    await guest.mouse.move(rect.x + (rect.width * 3) / 7, rect.y + 24);
    await guest.mouse.down();
    await guest.mouse.move(rect.x + (rect.width * 2) / 7, rect.y + 24, {
      steps: 6,
    });
    await guest.mouse.up();
    assert.equal(await slider.inputValue(), '2');
    assert.equal(await guest.locator('.opDots .blue').count(), 2);
    assert.equal(await guest.innerText('[data-side-count=b]'), '5');
    await guest.check('[name=boost]');
    await click(admin, 'control:pause');
    await guest.waitForSelector('.stageBody[inert]');
    await click(admin, 'control:resume');
    await guest.waitForSelector('.stageBody:not([inert])');
    assert.equal(await slider.inputValue(), '2');
    assert.ok(await guest.isChecked('[name=boost]'));
    await click(guest, 'moveSplit:1');
    assert.equal(await slider.inputValue(), '3');
    await slider.press('End');
    assert.equal(await guest.locator('.opDots .blue').count(), 7);
    await slider.press('Home');
    assert.equal(await guest.locator('.opDots .blue').count(), 0);
    await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '1');
    for (const p of ps) {
      assert.equal(await p.locator('.opNames').count(), 0);
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await submit(p, 'forecast');
    }
    for (const p of ps) {
      await phase(p, 'result');
      for (const [i, side] of ['a', 'b'].entries()) {
        const list = p.locator(`.opGroup.op-${side} .opNames span`);
        assert.deepEqual(
          (await list.allTextContents()).map((s) => s.replace(' · ти', '')),
          names.slice(4 * i, 4 * i + 4),
        );
      }
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.match(await p.innerText('.opPersonal'), /Без твого голосу/);
    }
    assert.match(await guest.innerText('.opPersonal'), /\+2/);
    if (process.env.SHOTS)
      await admin.screenshot({
        path: process.env.SHOTS + '/opinion-result.png',
        fullPage: true,
      });
    await admin.click('#roomTools summary');
    await click(admin, 'close');
    await guest.waitForSelector('#entry');
    assert.deepEqual(errors, []);
    console.log(
      'OK opinion: 8 independent phones, drag, keys, pause, boost and named results without a board',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
