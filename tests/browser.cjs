const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:8794/';
const errors = [];
const click = (page, cmd) => page.locator(`[data-cmd="${cmd}"]`).click();
const shot = async (page, label) => {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    label + ' overflow',
  );
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/${label}.png`,
      fullPage: true,
    });
};
async function run(browser) {
  async function open(width, path = '') {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    page.setDefaultTimeout(9000);
    await page.goto(url + path);
    return page;
  }
  const host = await open(1280);
  await host.getByText('6 000 раундів', { exact: false }).waitFor();
  await shot(host, 'home');
  const search = host.getByRole('searchbox', {
    name: 'Пошук за назвою або темою',
  });
  await search.fill('АУКЦІОН');
  assert.equal(await host.locator('.cover:visible').count(), 2);
  await host.selectOption('#partySize', '3');
  assert.equal(await host.locator('.cover:visible').count(), 1);
  await host.locator('.cover:visible button').press('Enter');
  await host.locator('[data-cmd=home]').press('Enter');
  assert.equal(await search.inputValue(), 'АУКЦІОН');
  assert.equal(await host.inputValue('#partySize'), '3');
  await search.fill('Свідки');
  await click(host, 'resetFilters');
  assert.equal(await host.locator('.cover:visible').count(), 15);
  await click(host, 'setup');
  await host.fill('[name=creator]', 'Свідок 0');
  const level = host.getByRole('combobox', { name: 'Складність', exact: true });
  assert.deepEqual(await level.getByRole('option').allTextContents(), [
    'Легко',
    'Звичайно',
    'Складно',
    'Експерт',
  ]);
  await level.selectOption('X');
  await host.click('#setup button');
  await click(host, 'copy');
  assert.equal(
    await host.innerText('.lobbyHeading small'),
    'Експерт · до 12 балів',
  );
  const code = await host.innerText('.code');
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  assert.equal(invite, url + '?code=' + code);
  await click(host, 'qr');
  await host.waitForSelector('#qr img:visible, #qr canvas:visible');
  await host.keyboard.press('Escape');
  const pages = [host];
  for (let i = 1; i < 4; i++) {
    const p = await open([0, 360, 320, 390][i], i === 1 ? '' : '?code=' + code);
    pages.push(p);
    if (i === 1) {
      await shot(p, 'mobile');
      // Only the final two expansion rounds remain for this group.
      await p.evaluate(() =>
        localStorage.setItem(
          'sv2:history',
          JSON.stringify(Array.from({ length: 5998 }, (_, id) => id)),
        ),
      );
      await click(p, 'entry');
      await p.fill('#code', 'XX');
      await p.click('#entry button');
      await p.locator('#entry [role=alert]').waitFor();
      await p.fill(
        '#code',
        code.slice(0, 3).toLowerCase() + ' ' + code.slice(3).toLowerCase(),
      );
      await p.click('#entry button');
    }
    await p.fill('#nick', 'Свідок ' + i);
    if (i === 2) {
      for (const t of [0, 1])
        await p
          .locator(`[data-cmd="team:${t}"]`)
          .getByText('Свідок ' + t)
          .waitFor();
      await shot(p, 'join');
    }
    await click(p, 'team:' + (i % 2));
    await p.click('#join button.primary');
    await p.waitForSelector('#profile');
  }
  await shot(host, 'lobby');
  await click(host, 'select:3');
  await click(host, 'move');
  await host.waitForSelector('[data-cmd=agree]:disabled');
  await click(host, 'shuffle');
  await host.waitForSelector('[data-cmd=agree]:enabled');
  await click(host, 'select:2');
  await pages[1].goto('about:blank');
  await host.getByText('Поза мережею').waitFor();
  await pages[1].goto(invite);
  await pages[1].waitForSelector('#profile');
  await host.getByText('4 онлайн').waitFor();
  assert.equal(
    await host.locator('[data-cmd=move]').count(),
    0,
    'an old selection must not reappear after reconnect',
  );
  const { catalog } = await import('../worker/src/cases.mjs');
  const answers = [];
  for (const p of pages) await click(p, 'agree');
  const texts = [];
  for (const p of pages) {
    await p.waitForSelector('.paper');
    const cards = await p.locator('.paper').allInnerTexts();
    texts.push(...cards);
    // Identify the dealt case from a clue so both teams can solve both cases.
    const clue = cards[0].split('\n').at(-1);
    const own = (scene) => scene.some((item) => item.clues.includes(clue));
    const pair = catalog.slice(5998, 6000).find((pair) => pair.some(own));
    const other = pair.find((scene) => !own(scene));
    answers.push([...pair.find(own), ...other].map((item) => item.label));
  }
  assert.equal(new Set(texts.map((t) => t.split('\n').at(-1))).size, 12);
  await shot(pages[1], 'study');
  const help = pages[1].getByRole('button', { name: 'Як грати' });
  await help.press('Enter');
  await pages[1].waitForSelector('#guide[open] .roundPath [aria-current=step]');
  assert.match(await pages[1].innerText('#guide .helpNow'), /Запам’ятай/);
  await pages[1].keyboard.press('Escape');
  assert.ok(await help.evaluate((el) => document.activeElement === el));
  const menu = host.locator('#roomTools > summary');
  await menu.press('Enter');
  await host.keyboard.press('Tab');
  await host.keyboard.press('Escape');
  assert.ok(
    await menu.evaluate(
      (el) => !el.parentElement.open && document.activeElement === el,
    ),
  );
  await click(host, 'control:pause');
  await pages[1].waitForSelector('.paper', { state: 'detached' });
  await click(host, 'control:resume');
  await host.waitForSelector('.paper');
  await host.click('#roomTools summary');
  await click(host, 'control:skip');
  await host.waitForSelector('.talkcard.active');
  await shot(host, 'talk');
  const first = await host.getAttribute(
    '.talkcard.active [data-talk-clock]',
    'data-talk-clock',
  );
  await host.getByText('Говорить зараз', { exact: false }).first().waitFor();
  async function pass() {
    for (const p of pages) await p.waitForSelector('main[data-phase=talk]');
    const team = [];
    for (const p of pages)
      if (await p.locator('[data-cmd=agree]').count()) team.push(p);
    assert.equal(team.length, 2);
    for (const p of team) await click(p, 'agree');
  }
  await pass();
  for (const p of pages)
    await p.waitForSelector(
      `.talkcard.active [data-talk-clock="${1 - Number(first)}"]`,
    );
  await shot(host, 'talk-active');
  for (const p of [pages[0], pages[1]]) {
    await p.waitForFunction(() =>
      /Перекажіть підказки з пам’яті|Слухайте суперників/.test(
        document.querySelector('#instruction')?.textContent || '',
      ),
    );
  }
  await pass();
  await host.waitForSelector('#ballot');
  assert.equal(await host.locator('[data-cmd=force]').count(), 0);
  for (const i of [0, 1, 2, 3]) {
    const p = pages[i];
    await p.waitForSelector('[data-cmd=submit]');
    assert.ok(await p.isDisabled('[data-cmd=submit]'));
    assert.equal(await p.locator('#bonus select:visible').count(), 3);
    if (i === 2 || i === 3) await shot(p, 'answers-' + i);
    if (i === 2) {
      await p.click('a[href="#bonus"]');
      await p.waitForFunction(
        () =>
          document.querySelector('#bonus').getBoundingClientRect().top <
          innerHeight,
      );
    }
    const fields = await p.locator('#own select, #bonus select').all();
    for (const [j, select] of fields.entries())
      await select.selectOption(answers[i][j]);
    assert.equal(await p.isDisabled('[data-cmd=submit]'), false);
    await click(p, 'submit');
    if (i < 3)
      await p.getByText('Твої відповіді прийнято', { exact: false }).waitFor();
    if (!i)
      await host.getByText('Відповіли: 1 з 2', { exact: false }).waitFor();
  }
  const board = await open(1024, '?board=' + code);
  for (const p of [...pages, board]) {
    await p.getByText('Розгадка раунду').waitFor();
    assert.match(await p.innerText('.score'), /Сови\s*9[\s\S]*Лисиці\s*9/);
    const both = p
      .locator('section.panel > .line')
      .filter({ hasText: /✓ \+2.*✓ \+1/s });
    assert.equal(await both.count(), 6);
  }
  assert.equal(await board.locator('main button').count(), 0);
  const history = await host.evaluate(() =>
    JSON.parse(localStorage.getItem('sv2:history')),
  );
  assert.equal(history.length, 1);
  assert.ok([5998, 5999].includes(history[0]));
  await shot(host, 'result');
  const original = await pages[0].innerText('.score');
  await host.click('#review-0 summary');
  async function approve() {
    for (const p of pages)
      await p.getByRole('heading', { name: 'Спільне рішення' }).waitFor();
    const voters = [];
    for (const p of pages)
      if (await p.locator('[data-cmd="ruleVote:yes"]').count()) voters.push(p);
    assert.equal(voters.length, 2);
    for (const p of voters) await click(p, 'ruleVote:yes');
    await host
      .getByRole('heading', { name: 'Спільне рішення' })
      .waitFor({ state: 'detached' });
  }
  const who = host.locator('#review-0').getByRole('group', { name: 'Хто?' });
  await who
    .getByRole('button', { name: 'Лисиці · Зняти 1 бал' })
    .press('Enter');
  await approve();
  await host
    .locator('.gold')
    .filter({ hasText: 'Спільне рішення' })
    .first()
    .waitFor();
  assert.match(await host.innerText('.score'), /Сови\s*9[\s\S]*Лисиці\s*8/);
  await board
    .locator('.score')
    .getByText(/Лисиці\s*8/)
    .waitFor();
  await shot(host, 'correction');
  await who.getByRole('button', { name: 'Лисиці · Зарахувати 1 бал' }).click();
  await approve();
  await host.getByText('Спільне рішення').waitFor({ state: 'detached' });
  assert.equal(await pages[0].innerText('.score'), original);
  for (const p of pages) await click(p, 'agree');
  await pages[3].waitForSelector('.paper');
  await pages[2].goto('about:blank');
  await host.getByText('Свідок 2 (офлайн)', { exact: false }).first().waitFor();
  await pages[2].goto(invite);
  await pages[2].waitForSelector('.paper');
  await host.click('#roomTools summary');
  assert.ok(await host.isEnabled('[data-cmd="control:restart"]'));
  await click(host, 'close');
  await pages[3].waitForSelector('#code');
  assert.deepEqual(errors, []);
  console.log(
    'OK: difficulty, invitation, QR, rosters, shuffle, reconnect, 12 clues, pause, skip, interrogation, independent scores on players and board, correction, next round, close',
  );
}
chromium
  .launch({ channel: 'chrome' })
  .then(async (b) => {
    try {
      await run(b);
    } finally {
      await b.close();
    }
  })
  .catch((e) => {
    console.error(e, errors);
    process.exitCode = 1;
  });
