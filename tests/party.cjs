const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:8794/';
const click = (p, key) => p.click(`[data-cmd="${key}"]`);
const scenarios = {
  async wordtrap(h, ps) {
    const explainers = new Set(),
      guessers = new Set();
    for (let i = 1; i <= ps.length; i++) {
      await h.getByText(`Раунд ${i} / ${ps.length}`).waitFor();
      await h.getByRole('heading', { name: 'Ставимо пастки' }).waitFor();
      assert.equal(await h.locator('.trapSecret').count(), 0);
      assert.equal(
        await h.evaluate(
          () =>
            JSON.parse(localStorage.getItem('sv2:decks:wordtrap'))?.trapWords
              .length || 0,
        ),
        i - 1,
      );
      const traps = [];
      for (const p of ps) {
        await p.getByRole('heading', { name: 'Ставимо пастки' }).waitFor();
        if (await p.locator('[data-action=plant]').count()) traps.push(p);
        else if (await p.locator('.trapSecret').count()) explainers.add(p);
        else guessers.add(p);
      }
      assert.equal(traps.length, 2);
      assert.equal(
        await traps[0]
          .locator('.trapSecret strong')
          .evaluate((el) => getComputedStyle(el).color),
        'rgb(18, 35, 55)',
      );
      if (i === 1 && process.env.SHOTS)
        await traps[0].screenshot({
          path: `${process.env.SHOTS}/trap-entry.png`,
          fullPage: true,
        });
      for (const [n, p] of traps.entries()) {
        await p.fill('[name=text]', i === 1 ? 'Засідочка 0' : `Засідочка ${n}`);
        await p.click('[data-action=plant] button');
        await p.getByText('✓ Збережено:', { exact: false }).waitFor();
      }
      await h.getByText('Пасток: 2 з 2').waitFor();
      await click(h, 'next');
      const [miner] = traps;
      await h.getByRole('heading', { name: 'Перевірка мінерів' }).waitFor();
      for (const p of [h, ...ps]) {
        await p.getByRole('heading', { name: 'Перевірка мінерів' }).waitFor();
        assert.equal(
          await p.locator('.trapEntry').count(),
          traps.includes(p) ? 2 : 0,
        );
        if (!traps.includes(p))
          assert.ok(!(await p.innerText('main')).includes('Засідочка'));
      }
      if (i === 1) {
        const row = (p) => p.locator('.trapEntry').first();
        await row(traps[1]).getByRole('button', { name: 'Вилучити' }).click();
        await row(miner).locator('del').waitFor();
        await h.getByText('Активні: 1 · Вилучено: 1').waitFor();
        await miner.reload();
        await row(miner).locator('del').waitFor();
        if (process.env.SHOTS)
          await miner.screenshot({
            path: `${process.env.SHOTS}/trap-inspect.png`,
            fullPage: true,
          });
        await row(miner).getByRole('button', { name: 'Повернути' }).click();
        await row(traps[1]).getByRole('button', { name: 'Вилучити' }).waitFor();
        await h.getByText('Активні: 2 · Вилучено: 0').waitFor();
      }
      await click(h, 'next');
      await click(miner, 'heard');
      await h.getByText('Сигналів від слухачів: 1').waitFor();
      assert.ok(!(await h.innerText('main')).includes('Засідочка'));
      if (i === 1) {
        await miner.reload();
        await miner.getByText('✓ Позначено', { exact: false }).waitFor();
        if (process.env.SHOTS)
          await miner.screenshot({
            path: `${process.env.SHOTS}/trap-live.png`,
            fullPage: true,
          });
      }
      await click(h, 'next');
      await h.getByText('Засідочка 0', { exact: true }).first().waitFor();
      if (i === 1) {
        assert.equal(
          await h.getByText('Засідочка 0', { exact: true }).count(),
          2,
        );
        assert.equal(
          await h
            .getByRole('button', { name: 'Не звучало', exact: true })
            .count(),
          1,
        );
        await h.getByRole('button', { name: '✓ Прозвучало' }).click();
        await click(h, 'rule:yes');
      } else await click(h, 'rule:no');
      await h
        .getByRole('heading', {
          name: i === 1 ? 'Слово відгадано без пасток' : 'Пастка спрацювала!',
        })
        .waitFor();
      assert.equal(
        await h.evaluate(
          () =>
            JSON.parse(localStorage.getItem('sv2:decks:wordtrap')).trapWords
              .length,
        ),
        i,
      );
      if (i < ps.length) await click(h, 'next');
    }
    assert.equal(explainers.size, ps.length);
    assert.equal(guessers.size, ps.length);
    await h.getByRole('heading', { name: 'Фінал' }).waitFor();
    await click(h, 'lobby');
    await h.waitForSelector('.code');
  },
  async debate(h, ps) {
    const theme = 'Чи всі <чайники> мають право голосу?';
    await ps[0].click('#proposal summary');
    await ps[0].fill('[name=text]', theme);
    await ps[0].click('[data-action=propose] button');
    await click(h, 'choose:0');
    await h.getByText(theme, { exact: true }).waitFor();
    await click(h, 'next');
    await h.getByText('До оцінювання', { exact: false }).waitFor();
    await click(h, 'next');
    const jury = [];
    for (const p of ps) {
      await p.getByRole('heading', { name: 'Оцінювання' }).waitFor();
      if (await p.locator('[data-action=rate]').count()) jury.push(p);
    }
    assert.equal(jury.length, 2);
    for (const p of jury) {
      for (const key of ['idea0', 'case0', 'idea1', 'case1'])
        await p.check(`[name=${key}][value="5"]`);
      if (process.env.SHOTS)
        await p.screenshot({
          path: `${process.env.SHOTS}/rating.png`,
          fullPage: true,
        });
      await p.click('[data-action=rate] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await h.getByText('+2 за виступ').first().waitFor();
    assert.equal(await h.getByText('+2 за виступ').count(), 2);
  },
  async twin(h, ps) {
    const questions = await Promise.all(ps.map((p) => p.innerText('.paper')));
    assert.equal(new Set(questions).size, 2);
    assert.equal(await h.locator('.paper').count(), 0);
    const numeric =
      (await ps[1].getAttribute('[name=text]', 'inputmode')) === 'decimal';
    const draft = numeric ? '42' : 'Ще пишу';
    await ps[1].fill('[name=text]', draft);
    await Promise.all([
      ps[1].waitForEvent('websocket'),
      ps[1].evaluate(() => window.dropTestConnection()),
    ]);
    await ps[1].waitForSelector('[name=text]');
    assert.equal(await ps[1].inputValue('[name=text]'), draft);
    await ps[1].focus('[name=text]');
    for (const [i, p] of ps.entries()) {
      if (i === 1) {
        await p.getByText('Відповіли: 1 / 4').waitFor();
        assert.equal(await p.inputValue('[name=text]'), draft);
        assert.ok(
          await p
            .locator('[name=text]')
            .evaluate((el) => el === document.activeElement),
        );
      }
      await p.fill(
        '[name=text]',
        numeric ? String(100 + i) : `Моя відповідь ${i}`,
      );
      await p.click('[data-action=respond] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await h
      .locator('.twinGrid')
      .getByText(numeric ? '103' : 'Моя відповідь 3')
      .waitFor();
    const second = await h.locator('.twinRow .twinText').nth(1).innerText();
    await click(h, 'speaker:1');
    await ps[0].locator('.twinFocus .twinText').getByText(second).waitFor();
    await click(h, 'next');
    for (const p of ps) {
      await p.locator('[name=pick]').first().check();
      await p.click('[data-action=suspect] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    const odd =
      ps[
        questions.findIndex(
          (q) => questions.filter((x) => x === q).length === 1,
        )
      ];
    await odd.locator('[data-action=bonus] input').first().check();
    await odd.click('[data-action=bonus] button');
    await h.getByText('✓ Вибір зафіксовано').waitFor();
    await click(h, 'next');
  },
  async roles(h, ps) {
    await h.getByText('Увійди в роль', { exact: true }).waitFor();
    await ps[0].fill('#sayText', 'Може комусь потрібен сир?');
    await ps[0].press('#sayText', 'Enter');
    await h.getByText('Гравець 1', { exact: false }).first().waitFor();
    await click(h, 'next');
    for (const p of ps) {
      await p.waitForSelector('[data-action=unmask]');
      const lists = await p.locator('.chatGuess fieldset').all();
      assert.equal(lists.length, 3);
      for (const list of lists) {
        await list.locator('..').locator(':scope > summary').click();
        assert.equal(await list.locator('input').count(), 5);
        await list.locator('input').first().check();
      }
      await p.click('[data-action=unmask] button.primary');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await h.getByText('замало повідомлень', { exact: false }).first().waitFor();
  },
  async chat(h, ps) {
    const [a, b] = ps;
    const draft = 'Та я тут уперше!';
    await b.fill('#sayText', draft);
    await click(h, 'pause');
    await b.waitForSelector('#sayText[readonly]');
    await click(h, 'pause');
    await b.waitForSelector('#sayText:not([readonly])');
    assert.equal(await b.inputValue('#sayText'), draft);
    await a.fill('#sayText', '<img src=x> Це точно наш чат?');
    await a.press('#sayText', 'Enter');
    await b
      .locator('#chatLog')
      .getByText('<img src=x>', { exact: false })
      .waitFor();
    assert.equal(await b.inputValue('#sayText'), draft);
    assert.equal(await h.locator('.chatIdentity,#chatLog img').count(), 0);
    await b.press('#sayText', 'Enter');
    await h.getByText(draft).waitFor();
    const alias = await a.innerText('.chatIdentity');
    await a.reload();
    assert.equal(await a.innerText('.chatIdentity'), alias);
    await click(b, 'react:0');
    await b.waitForSelector('.laugh[aria-pressed=true]');
    assert.equal(await h.locator('.laugh').count(), 0);
    await ps[2].fill('#sayText', 'Репліка '.repeat(29));
    await ps[2].press('#sayText', 'Enter');
    await b.locator('.bubble').nth(2).waitFor();
    await b.locator('#chatLog').evaluate((el) => {
      el.style.height = '115px';
      el.scrollTop = 0;
    });
    await ps[3].fill('#sayText', 'Остання репліка');
    await ps[3].press('#sayText', 'Enter');
    await b.getByText('Нові повідомлення: 1').waitFor();
    assert.equal(await b.locator('#chatLog').evaluate((el) => el.scrollTop), 0);
    await click(b, 'latest');
    await b.waitForSelector('#chatJump', { state: 'hidden' });
    await click(h, 'next');
    for (const p of ps) {
      await p.waitForSelector('[data-action=unmask]');
      assert.equal(await p.locator('.chatGuess details').count(), 3);
      await p.click('#historyChat summary');
      await p.getByText('Остання репліка', { exact: false }).first().waitFor();
      if (p === b) {
        await p.click('#chatLog [data-cmd="react:0"]');
        await p.getByText('Обрано: 0/3', { exact: false }).waitFor();
      }
      await p.click('#historyChat summary');
      for (const [i, s] of (await p.locator('select').all()).entries()) {
        await s.selectOption({ index: i + 1 });
        if (i === 0)
          assert.ok(
            await p
              .locator('select')
              .nth(1)
              .evaluate((el) => el.options[1].matches(':disabled')),
          );
      }
      await p.click('[data-action=unmask] button.primary');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await h.getByText('впізнали:', { exact: false }).first().waitFor();
  },
  async hotline(h, ps) {
    const callers = new Set(),
      operators = new Set();
    for (let i = 1; i <= ps.length; i++) {
      await h.getByText(`Раунд ${i} / ${ps.length}`, { exact: true }).waitFor();
      for (const p of ps) await p.waitForSelector('.callPanel.ring');
      assert.equal(await h.locator('.phoneSecret').count(), 0);
      const actors = [];
      for (const p of ps)
        if (await p.locator('.phoneSecret').count()) actors.push(p);
      assert.equal(actors.length, 2);
      if (i === 1) {
        const before = await actors[0].innerText('.phoneSecret');
        await actors[0].reload();
        assert.equal(await actors[0].innerText('.phoneSecret'), before);
        if (process.env.SHOTS)
          await actors[0].screenshot({
            path: `${process.env.SHOTS}/secret.png`,
            fullPage: true,
          });
      }
      callers.add(await h.innerText('.lineUser:not(.answering) strong'));
      operators.add(await h.innerText('.answering strong'));
      const secrets = await Promise.all(
        actors.map((p) => p.innerText('.phoneSecret h2')),
      );
      await click(h, 'next');
      await h.waitForSelector('.callPanel.phone #clock');
      const accuser =
        actors[
          (await actors[0].innerText('.phoneSecret')).includes('ЗВИНУВАЧУЄШ')
            ? 0
            : 1
        ];
      const defender = actors.find((p) => p !== accuser);
      await click(h, 'evidence:0');
      await accuser.getByText('Доказ 1', { exact: true }).waitFor();
      assert.equal(
        await defender.getByText('Доказ 1', { exact: true }).count(),
        0,
      );
      await click(h, 'next');
      for (const p of ps) {
        if (p === defender) continue;
        await p.waitForSelector('[data-action=identify]');
        assert.equal(await p.locator('.picks input').count(), 6);
        if (i === 1 && !actors.includes(p) && process.env.SHOTS)
          await p.screenshot({
            path: `${process.env.SHOTS}/listen.png`,
            fullPage: true,
          });
        for (const f of await p.locator('.picks').all()) {
          const labels = await f.locator('label').allTextContents();
          const index = labels.findIndex((x) => secrets.includes(x.trim()));
          assert.ok(index >= 0);
          await f.locator('input').nth(index).check();
        }
        await p.click('[data-action=identify] button');
        await p.getByText('✓ Вибір прийнято').waitFor();
      }
      await h.getByText('Відповіли: 3 з 3').waitFor();
      await click(h, 'next');
      await h.getByText('Справжній мотив').waitFor();
      if (i === 1) {
        await h.click('#review-1 summary');
        await click(h, 'adjust:1::false');
        await ps[0]
          .getByText('бонус знято ведучим', { exact: false })
          .waitFor();
        await click(h, 'adjust:1::true');
        await ps[0]
          .getByText('бонус знято ведучим', { exact: false })
          .waitFor({ state: 'detached' });
      }
      if (i < ps.length) await click(h, 'next');
    }
    assert.equal(callers.size, ps.length);
    assert.equal(operators.size, ps.length);
    await h.getByRole('heading', { name: 'Фінал' }).waitFor();
    if (process.env.SHOTS)
      await h.screenshot({
        path: `${process.env.SHOTS}/reveal.png`,
        fullPage: true,
      });
    await click(h, 'lobby');
    await h.waitForSelector('.code');
  },
  async funds(h, ps) {
    assert.equal(await h.locator('.rankItem').count(), 2);
    await h.locator('.rankItem').filter({ hasText: 'Бики' }).waitFor();
    for (let round = 1; round <= 3; round++) {
      await h.getByText(`Раунд ${round} / 3`, { exact: true }).waitFor();
      if (round === 1) {
        await ps[0].selectOption('[name=proposal]', 'buy:0');
        await ps[0].click('[data-action=recommend] .primary');
        await ps[2].getByText('Пораду надіслано', { exact: false }).waitFor();
        await ps[1].waitForSelector('.incoming');
      }
      await click(h, 'next');
      for (const [i, p] of ps.entries()) {
        await p.waitForSelector('[data-action=order]');
        if (round === 1 && i === 1) {
          await p.selectOption('[name=decision]', 'use');
          await ps[3].selectOption('[name=decision]', 'honest');
        } else if (round === 1) {
          if (i === 3) {
            await p.getByText('Пораду вже прийняв', { exact: false }).waitFor();
            assert.equal(await p.inputValue('[data-asset="0"]'), '0');
          }
          await click(p, 'plus:0');
        }
        if (round === 2) await click(p, 'minus:0');
        await p.click('[data-action=order] .primary');
      }
      await h.getByText('Заявок: 4 / 4', { exact: false }).waitFor();
      await click(h, 'next');
      await h.waitForSelector('.newsFlash');
      if (round < 3) await click(h, 'next');
    }
    for (const p of [h, ...ps])
      await p.getByRole('heading', { name: 'Фінал' }).waitFor();
    assert.equal(await h.locator('.rankItem > small').count(), 2);
    if (process.env.SHOTS)
      await h.screenshot({
        path: `${process.env.SHOTS}/final.png`,
        fullPage: true,
      });
    await h.click('.exchange [data-cmd=lobby]');
    await h.waitForSelector('.code');
  },
  async chaos(h, ps) {
    return scenarios.exchange(h, ps, 'chaos');
  },
  async credit(h, ps) {
    await click(ps[0], 'marketPane:role');
    await ps[0].click('#loan summary');
    await click(ps[0], 'borrow');
    await ps[0]
      .locator('.walletStrip')
      .getByText(/Борг 300/)
      .waitFor();
    return scenarios.exchange(h, ps, 'credit');
  },
  async blitz(h, ps) {
    return scenarios.exchange(h, ps, 'blitz');
  },
  async exchange(h, ps, variant = 'classic') {
    const assets = variant === 'chaos' ? 12 : variant === 'blitz' ? 8 : 10;
    await h.waitForSelector('.quotes');
    assert.equal(await h.locator('.quotes .quote').count(), assets);
    assert.equal(await h.locator('.signal').count(), 0);
    for (const p of ps) assert.equal(await p.locator('.signal').count(), 3);
    await ps[0].getByRole('button', { name: /^Ринок/ }).click();
    await ps[0].waitForSelector('.quotes:visible');
    await click(ps[0], 'marketPane:own');
    const sender = ps[0];
    await sender.locator('.signal summary').first().click();
    const contact = sender
      .locator('.shareList button:visible')
      .filter({ hasText: 'адресат' });
    const recipient =
      ps[Number((await contact.innerText()).match(/\d+/)[0]) - 1];
    await contact.click();
    await recipient
      .locator('.signal small')
      .filter({ hasText: 'від Гравець 1' })
      .waitFor();
    assert.equal(await h.locator('.signal').count(), 0);
    for (const p of ps) {
      assert.equal(
        await p.locator('[name=proposal] option[value^="sell:"]').count(),
        0,
      );
      await p.selectOption('[name=proposal]', 'buy:0');
      if (p === sender) await p.selectOption('[name=guarantee]', '20');
      await p.click('[data-action=recommend] .primary');
      await p.getByText('Пораду надіслано', { exact: false }).waitFor();
    }
    await h.getByText('4 з 4', { exact: true }).waitFor();
    await sender.click('#raise summary');
    await click(sender, 'guarantee:50');
    await recipient.getByText(/Гарантія до 50/).waitFor();
    assert.equal(await h.locator('.adviceCard,.incoming').count(), 0);
    await click(h, 'next');
    await ps[0].selectOption('[name=decision]', 'fraud');
    assert.equal(await ps[0].inputValue('[data-asset="0"]'), '1');
    await ps[0].selectOption('[name=decision]', '');
    assert.equal(await ps[0].inputValue('[data-asset="0"]'), '0');
    await ps[0].selectOption('[name=decision]', 'honest');
    await click(ps[0], 'plus:0');
    await click(ps[0], 'minus:0');
    await click(ps[0], 'marketPane:rank');
    await ps[0].waitForSelector('.rank:visible');
    await click(ps[0], 'marketPane:own');
    await ps[1].click('[data-action=order] .primary');
    await ps[0].getByText('Заявок: 1 / 4', { exact: false }).waitFor();
    assert.equal(await ps[0].inputValue('[data-asset="0"]'), '1');
    assert.equal(await ps[0].inputValue('[name=decision]'), 'honest');
    if (process.env.SHOTS)
      await ps[0].screenshot({ path: `${process.env.SHOTS}/order.png` });
    for (const p of [ps[0], ps[2], ps[3]])
      await p.click('[data-action=order] .primary');
    await h.getByText('Заявок: 4 / 4', { exact: false }).waitFor();
    await click(h, 'next');
    await ps[0].waitForSelector('.newsFlash');
    await h.getByText('Хто кого переконав').waitFor();
    assert.equal(await h.locator('.rankItem .reputation').count(), 4);
    await h.locator('.reputation summary').first().click();
    await h.locator('.reputation[open] p').first().waitFor();
    assert.equal(await h.locator('.adviceRow').count(), 4);
    assert.equal(
      await h
        .locator('.adviceRow')
        .filter({ hasText: 'Угода → закриття' })
        .count(),
      1,
    );
    assert.equal(await h.locator('.candles').count(), assets);
    await click(ps[0], 'marketPane:market');
    await ps[0].click('#quote0 summary');
    await ps[0].waitForSelector('#quote0 .breakdown');
    assert.equal(await ps[0].locator('#quote0 .documentLine').count(), 3);
    if (process.env.SHOTS)
      await h.screenshot({
        path: `${process.env.SHOTS}/report.png`,
        fullPage: true,
      });
  },
  async auction(h, ps) {
    assert.ok(
      await ps[0].locator('caption').evaluate((el) => el.offsetHeight < 65),
    );
    const [a, b] = ps;
    for (const [i, p] of ps.entries()) {
      await p.fill('[name=amount]', i % 2 ? '10' : '30');
      await p.click('[data-action=bid] button.primary');
      await p.getByText('Ставку прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await a.click('#offer summary');
    await a.selectOption('[name=claim]', '0');
    await a.click('[data-action=offer] button');
    await click(b, 'buy');
    await click(b, 'verify:0');
    await b.getByText(/Підтверджено|Блеф!/).waitFor();
    for (const p of ps) {
      await p.selectOption('[name=pick]', '0');
      await p.click('[data-action=solve] button');
      await p.getByText('Голос прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
  },
  async mind(h, ps) {
    await h.getByText('Я виграю мільйон.', { exact: false }).waitFor();
    let focus;
    for (const [i, p] of ps.entries()) {
      await p.waitForSelector('[data-action=imitate]');
      if ((await p.innerText('main')).includes('Це про тебе')) focus = p;
      await p.fill('[name=text]', `Сир ${i}`);
      await p.click('[data-action=imitate] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    assert.ok(focus);
    assert.ok(!(await h.innerText('main')).includes('Сир 0'));
    await click(h, 'next');
    for (const p of ps.filter((p) => p !== focus)) {
      await p.waitForSelector('[data-action=recognize]');
      assert.equal(await p.locator('[name=pick]:disabled').count(), 1);
      await p.locator('[name=pick]:enabled').first().check();
      await p.click('[data-action=recognize] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await h.getByText('ОРИГІНАЛ', { exact: false }).waitFor();
  },
  async butterfly(h, ps) {
    const held = await ps[1].waitForSelector('[name=pick]');
    await ps[1].check('[name=pick][value="0"]');
    for (const p of ps) {
      if (p === ps[1]) {
        await h.getByText('Голосів: 1 / 4').waitFor();
        assert.ok(
          await held.evaluate((el) => el.isConnected),
          'A teammate response replaced the selection',
        );
        assert.ok(await p.isChecked('[name=pick][value="0"]'));
      }
      await p.check('[name=pick][value="1"]');
      await p.click('[data-action=trap] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    for (const p of ps) await p.waitForSelector('.paper');
    await click(h, 'next');
    for (const p of ps) {
      for (const i of [3, 0, 1, 3, 2]) await click(p, 'chainPick:' + i);
      assert.deepEqual(
        await p.locator('.chainCard[aria-pressed=true] b').allTextContents(),
        ['1', '2', '3'],
      );
      await p.click('[data-action=chain] .primary');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await h.click('#review-0 summary');
    const toggle = h.locator('[data-cmd^="adjust:0:0:"]');
    await toggle.click();
    await ps[0].getByText('Рішення ведучого').waitFor();
    await h.getByText('Скасувати зміну').waitFor();
    await toggle.click();
    await ps[0].getByText('Рішення ведучого').waitFor({ state: 'detached' });
  },
  async parasite(h, ps) {
    for (const p of ps) await p.waitForSelector('.paper');
    assert.equal(await h.locator('.paper').count(), 0);
    const invite = ps[0].url();
    await ps[0].goto('about:blank');
    await h.waitForSelector('[data-cmd="redial"]:disabled');
    await ps[0].goto(invite);
    await ps[0].waitForSelector('.paper');
    await h.waitForSelector('[data-cmd="redial"]', { state: 'detached' });
    await click(h, 'next');
    for (const p of ps) {
      await p.selectOption('[name=hunter]', { index: 1 });
      await p.locator('[name=mission]').first().check();
      await p.click('[data-action=guess] button');
      await p.getByText('Відповідь прийнято', { exact: false }).waitFor();
    }
    await click(h, 'next');
    await click(h, 'credit:1');
    await h.getByText('✓ Виконано').waitFor();
    await click(h, 'next');
  },
};
async function run(browser, mode) {
  const errors = [];
  async function open(width, path = '') {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.on('dialog', (d) => d.accept());
    if (mode === 'twin' && path) {
      // Close the real connection without reloading the browser tab.
      await p.addInitScript(() => {
        const Native = window.WebSocket;
        window.WebSocket = class extends Native {
          constructor(...args) {
            super(...args);
            window.dropTestConnection = () => this.close(1000);
          }
        };
      });
    }
    await p.goto(url + path);
    return p;
  }
  const h = await open(1220);
  if (mode === 'mind')
    await h.evaluate(() =>
      localStorage.setItem(
        'sv2:decks:v2:mind',
        JSON.stringify({
          imitations: Array.from({ length: 499 }, (_, i) => i + 1),
        }),
      ),
    );
  await click(
    h,
    'setup:' +
      (['funds', 'credit', 'chaos', 'blitz'].includes(mode)
        ? 'exchange'
        : mode === 'roles'
          ? 'chat'
          : mode),
  );
  if (['credit', 'chaos', 'blitz'].includes(mode)) {
    await h.selectOption('[name=variant]', mode);
    assert.equal(await h.locator('[name=rounds]').isHidden(), mode === 'blitz');
  }
  if (mode === 'roles') {
    await h.selectOption('[name=chatMode]', 'roles');
    await h.selectOption('[name=minutes]', '7');
  }
  if (mode === 'twin') {
    assert.equal(await h.locator('summary').getByText('Як грати').count(), 0);
    await h.click('#help');
    await h
      .getByRole('heading', { name: 'Двійник', exact: true })
      .last()
      .waitFor();
    await h.keyboard.press('Escape');
  }
  if (mode === 'funds') {
    await h.selectOption('[name=variant]', 'teams');
    await h.selectOption('[name=rounds]', '3');
  }
  await h.click('#setup button');
  const code = await h.innerText('.code');
  const ps = [];
  try {
    for (let i = 0; i < 4; i++) {
      const p = await open([320, 360, 375, 390][i], '?code=' + code);
      ps.push(p);
      await p.fill('#nick', 'Гравець ' + (i + 1));
      if (await p.locator('#join .grid').count())
        await click(p, 'team:' + (i % 2));
      await p.click('#join button.primary');
      await p.waitForSelector('#profile');
    }
    await h.getByText('4 онлайн', { exact: false }).waitFor();
    await click(h, 'next');
    await ps[0].waitForSelector('.kicker');
    for (const [i, p] of [h, ps[0]].entries()) {
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.SHOTS)
        await p.screenshot({
          path: `${process.env.SHOTS}/${mode}-${i}.png`,
          fullPage: true,
        });
    }
    await scenarios[mode](h, ps);
    if (mode === 'funds' || mode === 'hotline' || mode === 'wordtrap') {
      assert.deepEqual(errors, []);
      console.log('OK', mode);
      return;
    }
    for (const p of [h, ...ps])
      await p.getByRole('heading', { name: 'Рахунок', exact: true }).waitFor();
    await click(h, 'next');
    await ps[0]
      .getByText(
        ['debate', 'mind'].includes(mode) ? 'Раунд 2 / 4' : 'Раунд 2 / 5',
      )
      .waitFor();
    assert.deepEqual(errors, []);
    console.log('OK', mode);
  } finally {
    await h.click('#menu summary');
    await click(h, 'close');
    await h.waitForSelector('.collection');
    for (const p of [h, ...ps]) await p.close();
  }
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    for (const mode of process.argv[3]
      ? [process.argv[3]]
      : Object.keys(scenarios))
      await run(b, mode);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
