const limitLabel = (n) =>
  `${n} ${n === 1 ? 'слово' : n < 5 ? 'слова' : 'слів'}`;
const points = (n) => (n > 0 ? `+${n}` : String(n));

export function countHint(input) {
  const used = input.value.trim().split(/\s+/).filter(Boolean).length;
  const max = Number(input.dataset.limit);
  const label = input.form.querySelector('output');
  label.textContent = `Слів: ${used} / ${max}${used > max ? ' · скороти підказку' : ''}`;
  label.classList.toggle('urgent', used > max);
  input.setCustomValidity(
    used > max ? 'Скороти підказку до своєї ставки.' : '',
  );
}

function choice(name, title, yes, no) {
  return `<fieldset class="bidDecision"><legend>${title}</legend>
    <label><input type="radio" name="${name}" value="yes" required><span>${yes}</span></label>
    <label><input type="radio" name="${name}" value="no" required><span>${no}</span></label></fieldset>`;
}

function auction({ g, mine, form, nick }) {
  if (mine !== g.bidder)
    return `<p role="status">Торгується: <b>${nick(g.bidder)}</b></p>`;
  const amounts = Array.from({ length: (g.limit ?? 11) - 1 }, (_, i) => i + 1);
  const options = [...amounts, 0]
    .map((n) => {
      const [win, loss] = g.stakes[n] ?? [0, 0];
      return `<label><input type="radio" required name="amount" value="${n}" aria-label="${n ? `${limitLabel(n)}, бонус +${win}, штраф ${loss}` : 'Пас'}"><span>${n || 'Пас'}<small>${n ? `+${win} / ${loss}` : '0'}</small></span></label>`;
    })
    .join('');
  const title = g.limit
    ? 'Зменш ставку або пасуй'
    : g.bids.length
      ? 'Суперник пасує. Назви свій ліміт'
      : 'Скільки слів тобі вистачить?';
  return form(
    'wordBid',
    `<fieldset class="bidOptions"><legend>${title}</legend>${options}</fieldset>
    <small>Більшість вгадала: плюс. Меншість: мінус. Половина: 0.</small>`,
    'Підтвердити хід',
  );
}

function report({ g, nick, esc }) {
  const reason = {
    pass: 'Торги завершилися без ставки',
    noHint: 'Підказку пропущено',
    noAnswers: 'Немає відповідей',
    noVotes: 'Немає голосів',
  }[g.outcome];
  if (reason) return `<h2>${reason}</h2><p>Раунд без балів.</p>`;
  const total = Object.keys(g.answers).length;
  const title =
    2 * g.hits === total
      ? 'Рівно половина'
      : 2 * g.hits > total
        ? 'Більшість відгадала!'
        : 'Більшість не набрана';
  const forecast = g.prediction
    ? g.prediction === 'yes'
      ? 'Так'
      : 'Ні'
    : 'Пропущено';
  const variants = g.variants
    .map((text, i) => {
      const { yes, no, accepted } = g.tally[i];
      const names = g.people
        .filter((p) => g.selection[p.number] === i)
        .map((p) => nick(p.number));
      return `<div class="line"><b>${accepted ? '✓' : '✕'} ${esc(text)}</b> · ${accepted ? '+2' : '0'}<br>
      ${names.join(', ')}<br><small>За: ${yes} · Проти: ${no}${yes === no ? ' · нічия' : ''}</small></div>`;
    })
    .join('');
  return `<h2>${title}</h2><p>Зараховано: ${g.hits} з ${total} відповідей.</p>
    <p>${nick(g.giver)} · пояснення: <b>${points(g.earned[g.giver])}</b><br>
    ${nick(g.rival)} · прогноз «${forecast}»: <b>${points(g.earned[g.rival])}</b></p>${variants}`;
}

export const wordbid = {
  name: 'Аукціон слів',
  tag: 'Дуель · асоціації',
  size: '3+',
  min: 3,
  color: '#9ee5c0',
  meta: '2 000 слів · 1–3 кола',
  description:
    'Поясниш за три слова? А за одне? Двоє торгуються, решта відгадує за однією підказкою.',
  art: `<path d="M16 22h79a11 11 0 0 1 11 11v40a11 11 0 0 1-11 11H60l-26 21V84H16a10 10 0 0 1-10-10V32a10 10 0 0 1 10-10Z"/><g fill="var(--accent)"><circle cx="28" cy="53" r="6"/><circle cx="54" cy="53" r="6"/><circle cx="80" cy="53" r="6"/></g><circle cx="97" cy="94" r="25" fill="var(--accent)"/><path d="M89 88l9-7v26m-8 0h16" fill="none" stroke="#122337" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
  rules: [
    'Двоє бачать слово й торгуються за право його пояснити. За коло кожен один раз починає торги й один раз відповідає на ставку.',
    'Почни зі ставки від 1 до 10 слів. Далі можна тільки знизити ставку або спасувати. Ставка 1 одразу перемагає. Після двох пасів без ставки раунд завершується без балів.',
    'Переможець пише одну підказку в межах ставки. Без спільного кореня, перекладу чи підказок літерами. Суперник до відкриття підказки прогнозує, чи відгадає більше половини. Влучний прогноз дає +1.',
    'Решта гравців незалежно вводить по одній версії. Потім усі, включно з обома учасниками дуелі, бачать слово та анонімні відповіді. Кожен вирішує, чи зарахувати кожен варіант, зокрема синоніми й описки.',
    'Більше «За», ніж «Проти» — кожному автору такої відповіді +2. За нічиєї відповідь не зараховують. За однакові версії голосуємо один раз, але для підсумку рахуємо кожного автора.',
    'Відгадало більше половини тих, хто відповів, — автор підказки отримує бонус. Менше — штраф. Рівно половина — 0 і правильний прогноз «Ні». Бали залежать від ставки: 1 слово +8/−4, 2 +7/−2, 3 +6/−2, 4 +5/−1, 5 +4/−1, 6–7 +3/−1, 8–10 +2/−1.',
  ],
  screen(ctx) {
    const { g, mine, nick, esc, panel, timer, form } = ctx;
    const pair = g.speakers
      .map((n) => `${nick(n)}${mine === n ? ' · ти' : ''}`)
      .join(' ↔ ');
    const revealed = ['wordVote', 'result'].includes(g.phase);
    const secret = g.word
      ? `<div class="bidSecret"><small>${revealed ? 'Загадане слово' : 'Таємне слово · не озвучуй'}</small><strong>${esc(g.word)}</strong></div>`
      : '';
    const bids = g.bids
      .map(({ id, amount }) => `${nick(id)}: ${amount || 'пас'}`)
      .join(' → ');
    const header = `<div class="spread"><b>${pair}</b>${timer}</div>${secret}`;
    const hint = g.hint
      ? `<div class="paper bidHint"><small>Підказка · ${nick(g.giver)}</small>${esc(g.hint)}</div>`
      : '';
    const accepted = (text) =>
      `<p class="accepted" role="status">✓ ${text}</p>`;
    if (g.phase === 'wordBids')
      return panel(
        header +
          `${bids ? `<p>${bids}</p>` : ''}${g.limit ? `<b>Зараз: ${limitLabel(g.limit)}</b>` : ''}` +
          auction(ctx),
      );
    const history = `<details id="duelHistory"><summary>Хід торгів</summary>${bids}</details>`;
    if (g.phase === 'result')
      return panel(header + hint + report(ctx) + history);
    const progress = `<small>Готові: <span data-live-count="ready">${g.progress.done}</span> з ${g.progress.total}</small>`;
    if (g.phase === 'wordHint') {
      const [win, loss] = g.stakes[g.limit];
      let body = `<p>${nick(g.giver)} пише підказку. ${nick(g.rival)} робить прогноз.</p>`;
      if (mine === g.giver)
        body = g.sent
          ? accepted(`Підказку прийнято: ${esc(g.myHint)}. Чекаємо на прогноз.`)
          : form(
              'hint',
              `<label>Твоя підказка<input name="text" required maxlength="${32 * g.limit}" data-limit="${g.limit}" autocomplete="off" placeholder="Ліміт: ${limitLabel(g.limit)}"></label><output aria-live="polite"></output>`,
              'Надіслати підказку',
            );
      if (mine === g.rival)
        body = g.sent
          ? accepted(
              `Прогноз: ${g.prediction === 'yes' ? 'Так' : 'Ні'}. Чекаємо на підказку.`,
            )
          : form(
              'predict',
              choice('choice', 'Відгадає більше половини?', 'Так', 'Ні'),
              'Підтвердити прогноз',
            );
      return panel(
        `${header}<h2>${nick(g.giver)} · ${limitLabel(g.limit)}</h2><small>За успіх +${win} · за провал ${loss}</small>${body}${progress}${history}`,
      );
    }
    if (g.phase === 'wordGuess') {
      const action =
        g.board || g.speakers.includes(mine)
          ? '<p>Чекаємо на відповіді. Не підказуйте!</p>'
          : g.sent
            ? accepted(`Твоя версія: ${esc(g.myAnswer)}. Чекаємо на інших.`)
            : form(
                'wordGuess',
                '<label>Що це за слово?<input name="text" required maxlength="60" autocomplete="off" placeholder="Твоя версія"></label>',
                'Надіслати відповідь',
              );
      return panel(header + hint + action + progress);
    }
    const items = g.variants
      .map((text, i) =>
        g.board || g.sent
          ? `<div class="line">${esc(text)}</div>`
          : choice('v' + i, esc(text), 'Зарахувати', 'Не зарахувати'),
      )
      .join('');
    return panel(
      (g.board
        ? header + hint
        : `<div class="compareWords"><small>Слово: <b>${esc(g.word)}</b></small><div>Підказка: ${esc(g.hint)}</div></div>`) +
        `<div class="spread">${g.board ? '<h2>Перевірка</h2>' : ''}${progress}</div><small>Вирішує більшість. Нічия — не зараховано.</small>` +
        (g.board
          ? items
          : g.sent
            ? accepted('Голос прийнято. Чекаємо на інших.') + items
            : form('wordVote', items, 'Підтвердити голоси')),
    );
  },
};
