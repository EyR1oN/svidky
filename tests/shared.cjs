const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:8794/';
const click = (p, cmd) => p.click(`[data-cmd="${cmd}"]`);
const phase = (p, name) => p.waitForSelector(`main[data-phase="${name}"]`);
async function tools(p) {
  await p.waitForSelector('#roomTools');
  if (!(await p.locator('#roomTools').evaluate((el) => el.open)))
    await p.click('#roomTools summary');
}
async function checkStage(ps, board) {
  const current = await board.getAttribute('main', 'data-phase');
  for (const p of ps) {
    await phase(p, current);
    const layout = await p.evaluate(() => ({
      guide: document.querySelector('main .stageGuide h1')?.textContent,
      stage: document.querySelector('main .turnBar .stepLabel')?.innerText,
      materialTop: document
        .querySelector('main .stageBody')
        ?.getBoundingClientRect().top,
      width: document.documentElement.scrollWidth - innerWidth,
      duplicate: document.querySelectorAll('[data-cmd="agree"]').length > 1,
    }));
    assert.ok(
      layout.guide || (await p.locator('.accepted').count()),
      `${current}: no instruction`,
    );
    assert.ok(layout.width <= 0, `${current}: overflow ${layout.width}px`);
    assert.match(layout.stage, /Етап|Лот/);
    assert.ok(
      layout.materialTop < 420,
      `${current}: task below first screen (${layout.materialTop})`,
    );
    assert.equal(layout.duplicate, false);
  }
}
async function run(browser, mode) {
  const errors = [];
  const pages = [];
  async function open(path, width) {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    pages.push(p);
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    await p.goto(url + path);
    return p;
  }
  try {
    const creator = await open('', 320);
    await click(creator, mode === 'witness' ? 'setup' : 'setup:' + mode);
    assert.equal(await creator.locator('[name=playStyle]').count(), 0);
    assert.equal(await creator.locator('#setup option[value=host]').count(), 0);
    assert.doesNotMatch(
      await creator.innerText('#setup'),
      /лише веду|граю разом з усіма|твоя участь/i,
    );
    await creator.fill('[name=creator]', 'Перший');
    await creator.click('#setup button');
    const code = await creator.innerText('.code');
    assert.equal(
      await creator.locator('[data-cmd="control:start"]').count(),
      0,
    );
    assert.equal(await creator.locator('.inviteCard .boardLink').count(), 0);
    await tools(creator);
    await creator.click('#boardTools summary');
    const link = await creator.getAttribute('#boardTools a', 'href');
    assert.equal(link, url + '?board=' + code);
    await creator.click('#roomTools > summary');
    const board = await open(new URL(link).search, 1280);
    await board.getByText('Публічне табло', { exact: true }).waitFor();
    const ps = [creator];
    for (let i = 1; i < 4; i++) {
      const p = await open('?code=' + code, 350 + 10 * i);
      ps.push(p);
      await p.fill('#nick', 'Гравець ' + (i + 1));
      if (await p.locator('#join .grid').count())
        await click(p, 'team:' + (i % 2));
      await p.click('#join button.primary');
      await p.waitForSelector('#profile');
    }
    await creator.getByText('4 онлайн', { exact: false }).waitFor();
    const ready = mode === 'wordtrap' ? 'ready' : 'agree';
    for (const p of ps) await click(p, ready);
    await creator.waitForSelector('main:not([data-phase=lobby])[data-phase]');
    const initial = await creator.getAttribute('main', 'data-phase');
    await phase(board, initial);
    await checkStage(ps, board);
    if (mode === 'wordtrap') {
      for (const [i, p] of ps.entries()) {
        if (i === 0) continue;
        const miner = await p.locator('[data-action=plant]').count();
        assert.equal(
          await creator
            .locator(`[data-cmd="control:skipPlayer:${i + 1}"]`)
            .count(),
          miner,
        );
      }
    }
    if (mode === 'chat') {
      await creator.setViewportSize({ width: 320, height: 640 });
      await creator.fill('#sayText', 'Хто вже тут?');
      await creator.press('#sayText', 'Enter');
      await creator.waitForSelector('.bubble.mine');
      assert.ok(
        await creator.evaluate(
          () =>
            document.querySelector('#chatLog').getBoundingClientRect().bottom <=
            document.querySelector('.say').getBoundingClientRect().top + 1,
        ),
        'the composer must not cover the latest message',
      );
    }
    assert.equal(
      await board
        .locator(
          'main button,main form,.trapSecret,.phoneSecret,.chatIdentity,.signal,#clues .paper',
        )
        .count(),
      0,
    );
    await click(creator, 'control:pause');
    await board.getByText('Гра на паузі', { exact: true }).waitFor();
    await tools(creator);
    await click(creator, 'control:transfer:2');
    const admin = ps[1];
    await admin.waitForSelector('[data-cmd="control:resume"]');
    await creator.waitForSelector('[data-cmd="control:resume"]', {
      state: 'detached',
    });
    await click(admin, 'control:resume');
    await admin.waitForSelector('[data-cmd="control:pause"]');
    await tools(admin);
    const turn = await admin.getAttribute('main', 'data-turn');
    await click(admin, 'control:restart');
    await admin.waitForSelector(
      `main:not([data-turn="${turn}"]) [data-cmd="control:pause"]`,
    );
    if (mode === 'echo') {
      const photo = async (page, label) => {
        if (process.env.SHOTS)
          await page.screenshot({
            path: `${process.env.SHOTS}/echo-${label}.png`,
            fullPage: true,
          });
      };
      let author;
      for (const p of ps) {
        await p.waitForSelector(`main:not([data-turn="${turn}"]) .echoGrid`);
        if (await p.getByLabel('Твоя підказка').count()) author = p;
        assert.equal(await p.locator('.echoPicture img').count(), 5);
      }
      assert.ok(author);
      const [a, b, c] = ps.filter((p) => p !== author);
      assert.equal(await board.locator('.echoPicture').count(), 0);
      const table = async (p) =>
        p
          .locator('.echoPicture img')
          .evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src')));
      const hands = await Promise.all([author, a, b, c].map(table));
      assert.equal(new Set(hands.flat()).size, 20);
      await author.locator('.echoZoom').first().click();
      await author.keyboard.press('ArrowRight');
      await author.locator('#echoViewer img').evaluate((img) => img.decode());
      await photo(author, 'zoom');
      await author
        .getByRole('button', { name: 'Обрати №2', exact: true })
        .click();
      await author.getByLabel('Твоя підказка').fill('Я тебе тримаю');
      await photo(author, 'hint');
      await author.locator('form[data-action=echoHint] .primary').click();
      await phase(board, 'echoReply');
      await author.getByText(/Підказку надіслано/).waitFor();
      await checkStage([a, b, c], board);
      assert.equal(await board.locator('.echoPicture').count(), 0);
      await photo(a, 'reply');
      for (const p of [a, b, c]) {
        await p.getByRole('radio').first().check();
        await p.locator('[data-action=echoReply] .primary').click();
      }
      await phase(board, 'echoVote');
      await checkStage(ps, board);
      const order = await table(board);
      assert.deepEqual(
        new Set(order),
        new Set([hands[0][1], hands[1][0], hands[2][0], hands[3][0]]),
      );
      assert.equal(
        await board
          .locator('main button, main form, .own, .echoCaption')
          .count(),
        0,
      );
      assert.deepEqual(await table(c), order);
      assert.equal(await a.getByRole('radio').count(), 3);
      await photo(board, 'board');
      await photo(author, 'vote');
      for (const [p, src] of [
        [author, hands[1][0]],
        [a, hands[0][1]],
        [b, hands[3][0]],
        [c, hands[2][0]],
      ]) {
        await p.locator(`.echoPicture:has(img[src="${src}"]) input`).check();
        await p.locator('[data-action=echoVote] .primary').click();
        if (p === author) {
          await p.getByText(/Вибір прийнято/).waitFor();
          await p.reload();
          await p.getByText(/Вибір прийнято/).waitFor();
          assert.equal(
            await p.locator('.echoTile.chosen img').getAttribute('src'),
            src,
          );
          assert.equal(await board.locator('.chosen,.echoCaption').count(), 0);
        }
      }
      await phase(board, 'result');
      for (const p of ps) {
        await phase(p, 'result');
        assert.equal(await p.locator('.echoMatch b').count(), 2);
        assert.equal(await p.locator('.echoCaption').count(), 4);
        assert.equal(
          await p.innerText('.roundDelta'),
          p === author || p === a ? '+4 за раунд' : '+3 за раунд',
        );
      }
      await photo(creator, 'result');
      for (const p of ps) await click(p, 'agree');
      await phase(board, 'echoHint');
      await phase(a, 'echoHint');
      assert.deepEqual((await table(a)).slice(0, 4), hands[1].slice(1));
      await tools(admin);
      await click(admin, 'control:skip');
      await phase(board, 'result');
    } else if (mode === 'double') {
      const listeners = [];
      let narrator;
      for (const p of ps) {
        await p.waitForSelector(`main:not([data-turn="${turn}"]) .stageGuide`);
        if (await p.locator('.pairCard').count()) narrator = p;
        else listeners.push(p);
      }
      assert.equal(listeners.length, 3);
      const kept = await narrator.innerText('[data-cmd="pairCard:3"]');
      await click(narrator, 'pairCard:3');
      await click(narrator, 'refreshPair');
      await narrator.waitForSelector(
        '[data-cmd="pairCard:0"][aria-pressed=true]',
      );
      assert.equal(await narrator.innerText('[data-cmd="pairCard:0"]'), kept);
      await click(narrator, 'pairCard:5');
      await narrator.click('[data-action=pickPair] button.primary');
      await phase(board, 'doubleGuess');
      await checkStage(ps, board);
      assert.equal(await board.locator('.doublePair').count(), 0);
      const answers = ['кіт — начальник', 'кіт/начальник', 'лікарня, готель'];
      await listeners[0].fill('[data-action=pairGuess] input', answers[0]);
      await click(narrator, 'noMore');
      await listeners[0]
        .getByText('Підказки закінчилися.', { exact: false })
        .first()
        .waitFor();
      assert.equal(
        await listeners[0].inputValue('[data-action=pairGuess] input'),
        answers[0],
      );
      for (const [i, p] of listeners.entries()) {
        if (i) await p.fill('[data-action=pairGuess] input', answers[i]);
        await p.click('[data-action=pairGuess] button.primary');
      }
      await phase(board, 'doubleJudge');
      await checkStage(ps, board);
      for (const [i, p] of listeners.entries()) {
        const row = board
          .locator('.pairAnswer')
          .filter({ hasText: answers[i] });
        assert.ok(
          (await row.innerText()).includes(
            ps.indexOf(p) === 0 ? 'Перший' : `Гравець ${ps.indexOf(p) + 1}`,
          ),
        );
      }
      for (const p of ps) {
        for (const el of await p.locator('.pairMarks input[value="2"]').all())
          await el.check();
        await p.click('[data-action=pairRatings] button.primary');
      }
      await phase(board, 'doubleConfirm');
      await checkStage(ps, board);
      await click(narrator, 'agree');
      await narrator.waitForSelector('#readyStep button.quiet');
      for (const p of listeners.slice(0, 2))
        await p.locator('.pairEdit button').first().click();
      await narrator.waitForSelector('#readyStep button.primary');
      await narrator
        .locator('.pairAnswer strong')
        .first()
        .filter({ hasText: '+0' })
        .waitFor();
      for (const p of ps) await click(p, 'agree');
      await phase(board, 'result');
      await narrator.getByText('+3 за раунд', { exact: false }).waitFor();
    } else if (mode === 'wordbid') {
      const bidders = [];
      const guessers = [];
      for (const p of ps) {
        await p.waitForSelector(
          `main:not([data-turn="${turn}"]) [data-cmd="control:pause"],main:not([data-turn="${turn}"]) .stageGuide`,
        );
        if (await p.locator('.bidSecret').count()) bidders.push(p);
        else guessers.push(p);
      }
      assert.equal(bidders.length, 2);
      const word = await bidders[0].innerText('.bidSecret strong');
      assert.equal(await board.locator('.bidSecret').count(), 0);
      const [a, b] = (await bidders[0].locator('.bidOptions').count())
        ? bidders
        : bidders.reverse();
      for (const [p, n] of [
        [a, 7],
        [b, 3],
        [a, 0],
      ]) {
        await p.check(`.bidOptions input[value="${n}"]`);
        await p.click('[data-action=wordBid] button.primary');
      }
      await phase(board, 'wordHint');
      await checkStage(ps, board);
      await b.fill('[data-action=hint] input', 'нова тестпідказка');
      assert.match(await b.innerText('[data-action=hint] output'), /2 \/ 3/);
      await b.click('[data-action=hint] button.primary');
      await b.waitForSelector('.accepted');
      assert.equal(await a.locator('.bidHint').count(), 0);
      await a.check('[data-action=predict] input[value=yes]');
      await a.click('[data-action=predict] button.primary');
      await phase(board, 'wordGuess');
      await checkStage(ps, board);
      assert.match(await board.innerText('.bidHint'), /нова тестпідказка/);
      for (const [i, guesser] of guessers.entries()) {
        assert.equal(await guesser.locator('.bidSecret').count(), 0);
        await guesser.fill(
          '[data-action=wordGuess] input',
          i ? word : word + 'ь',
        );
        await guesser.click('[data-action=wordGuess] button.primary');
      }
      await phase(board, 'wordVote');
      await checkStage(ps, board);
      assert.equal(await board.innerText('.bidSecret strong'), word);
      for (const p of ps) {
        assert.equal(
          await p.locator('[data-action=wordVote] fieldset').count(),
          2,
        );
        for (const radio of await p
          .locator('[data-action=wordVote] input[value=yes]')
          .all())
          await radio.check();
        await p.click('[data-action=wordVote] button.primary');
      }
      await phase(board, 'result');
      await b.getByText('+6 за раунд', { exact: false }).waitFor();
      await a.getByText('+1 за раунд', { exact: false }).waitFor();
      for (const p of guessers)
        await p.getByText('+2 за раунд', { exact: false }).waitFor();
    } else if (mode === 'twin' || mode === 'mind') {
      const form = mode === 'twin' ? 'respond' : 'imitate';
      for (const [index, p] of ps.entries()) {
        await p.waitForSelector(
          `main:not([data-turn="${turn}"]) [data-action="${form}"]`,
        );
        await p.fill('[name=text]', String(index + 10));
        await p.click(`[data-action="${form}"] button.primary`);
      }
      if (mode === 'twin') {
        await phase(board, 'discuss');
        await checkStage(ps, board);
        assert.equal(await board.locator('#clock').count(), 0);
        for (let i = 0; i < 4; i++) {
          const next = await Promise.any(
            ps.map(async (p) => {
              await p.waitForSelector(`[data-cmd="doneSpeaking:${i}"]`);
              return p;
            }),
          );
          assert.match(await next.innerText('.stageGuide'), /Твоя черга/);
          await click(next, 'doneSpeaking:' + i);
        }
        await phase(board, 'suspect');
      }
    } else {
      await tools(admin);
      await click(admin, 'control:skip');
    }
    await board.waitForSelector(
      `main:not([data-phase="${initial}"])[data-phase]`,
    );
    if (mode === 'witness')
      assert.equal(await board.locator('[data-talk-clock]').count(), 2);
    for (
      let i = 0;
      i < 13 && (await board.getAttribute('main', 'data-phase')) !== 'result';
      i++
    ) {
      const current = await board.getAttribute('main', 'data-turn');
      await checkStage(ps, board);
      await admin.waitForSelector(`main[data-turn="${current}"]`);
      await tools(admin);
      await click(admin, 'control:skip');
      await board.waitForSelector(`main:not([data-turn="${current}"])`);
      assert.equal(await board.locator('main button,main form').count(), 0);
    }
    await phase(board, 'result');
    if (mode === 'wordbid' || mode === 'hotline') {
      assert.doesNotMatch(await board.innerText('main'), /Участь:/);
      for (const p of ps) {
        await phase(p, 'result');
        assert.equal(await p.locator('[data-cmd=agree]').count(), 0);
        assert.equal(
          await p.locator('[data-cmd="control:skip"]').count(),
          Number(p === admin),
        );
      }
      await admin.getByRole('button', { name: /Наступний раунд/ }).click();
      for (const p of pages) await phase(p, initial);
    }
    await tools(admin);
    await click(admin, 'lobby');
    await phase(creator, 'lobby');
    for (const p of pages)
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    let closing = admin;
    if (mode === 'chat') {
      for (const p of ps) await click(p, 'agree');
      await phase(board, 'chatting');
      await admin.close();
      await click(creator, 'control:pause');
      await board.getByText('Гра на паузі', { exact: true }).waitFor();
      await creator.waitForSelector('[data-cmd="control:resume"]', {
        timeout: 30000,
      });
      // The new admin is still connected but idle. Elect another while paused.
      for (const p of ps.slice(2)) {
        await tools(p);
        await click(p, 'elect:3');
      }
      closing = ps[2];
      await click(closing, 'control:resume');
      await board.getByText('Гра на паузі', { exact: true }).waitFor({
        state: 'detached',
      });
    }
    await tools(closing);
    await click(closing, 'close');
    await board.waitForSelector('.collection');
    assert.deepEqual(errors, []);
    console.log('OK shared', mode);
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const mode of process.argv.slice(3).length
      ? process.argv.slice(3)
      : [
          'witness',
          'mind',
          'chat',
          'debate',
          'parasite',
          'hotline',
          'auction',
          'butterfly',
          'exchange',
          'twin',
          'wordtrap',
          'wordbid',
          'double',
          'opinion',
          'echo',
        ])
      await run(browser, mode);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
