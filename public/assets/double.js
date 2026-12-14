export function pickCard(form, index) {
  const inputs = [form.elements.first, form.elements.second];
  const chosen = inputs.map((x) => x.value).filter(Boolean);
  if (index !== undefined) {
    const at = chosen.indexOf(index);
    if (at >= 0) chosen.splice(at, 1);
    else if (chosen.length < 2) chosen.push(index);
  }
  inputs.forEach((x, i) => (x.value = chosen[i] ?? ''));
  const cards = [...form.querySelectorAll('.pairCard')];
  cards.forEach((card, i) => {
    const selected = chosen.includes(String(i));
    card.setAttribute('aria-pressed', String(selected));
    card.disabled = !selected && chosen.length === 2;
  });
  const refresh = form.querySelector('[data-cmd=refreshPair]');
  if (refresh) {
    refresh.disabled = chosen.length === 2;
    refresh.hidden = chosen.length === 2;
    refresh.textContent =
      chosen.length === 1
        ? `Залишити «${cards[chosen[0]].textContent}» й оновити решту`
        : 'Оновити всі слова · 1 раз';
  }
  const submit = form.querySelector('button.primary');
  submit.disabled = chosen.length !== 2;
  submit.textContent =
    chosen.length === 2 ? 'Почати пояснення →' : `Вибрано ${chosen.length} з 2`;
}

function choose({ g, mine, nick, esc, form, panel, button }) {
  if (mine !== g.narrator)
    return panel(`<h2>${nick(g.narrator)} обирає пару</h2>
    <p>Наприклад, «там є розклад, і всі чекають, коли їх відпустять» підходить і до школи, і до в’язниці.</p>
    <p>Дочекайся пояснення в Discord. Не називай здогадки вголос.</p>`);
  return panel(
    form(
      'pickPair',
      `<input type="hidden" name="first" value="${g.kept ? '0' : ''}"><input type="hidden" name="second">
    <div class="pairGrid">${g.choices.map((word, i) => button('pairCard:' + i, esc(word), 'pairCard quiet')).join('')}</div>
    <small>Повторний натиск скасує вибір. ${g.refreshed ? 'Набір уже оновлено.' : 'Можна залишити одне вибране слово й замінити інші.'}</small>
    ${g.refreshed ? '' : button('refreshPair', 'Оновити всі слова · 1 раз', 'quiet full')}`,
      'Почати пояснення',
    ),
  );
}

function guess({ g, mine, nick, esc, button, form, panel, timer }, pair) {
  const progress = `<p>Відповіли: <span data-live-count="ready">${g.progress.done}</span> з ${g.progress.total}</p>`;
  const end = g.noMore
    ? '<p class="notice" role="status">Підказки закінчилися. Чекаємо на остаточні відповіді.</p>'
    : '';
  if (mine === g.narrator)
    return panel(
      `${pair}${progress}${
        end ||
        `<p>Говори в Discord. Не називай слова, їхні частини чи переклади. Не пояснюй їх по черзі.</p>
    ${button('noMore', 'Більше немає підказок', 'quiet full')}<small>Це лише сигнал. Інші ще зможуть дописати відповідь.</small>`
      }`,
    );
  const title = `<div class="spread"><h2>Пояснює ${nick(g.narrator)}</h2>${timer}</div>`;
  if (g.board)
    return panel(
      title +
        end +
        '<p>Кожен факт стосується обох слів. Запишіть здогадки на своїх екранах.</p>',
    );
  const answer = g.sent
    ? `<p class="accepted" role="status">✓ ${g.myAnswer ? 'Твоя відповідь: ' + esc(g.myAnswer) : 'Ти пропускаєш відповідь'}</p>`
    : form(
        'pairGuess',
        `<label>Твоя версія<input name="text" required maxlength="160" autocomplete="off" placeholder="Наприклад: школа / в’язниця"></label>
    <small>Будь-який роздільник або просто пробіл. Можна вказати одне поняття. Після підтвердження змінити не можна.</small>`,
        'Підтвердити відповідь',
      ) + button('pairPass', 'Не знаю · пропустити', 'quiet full');
  return panel(title + end + answer + progress);
}

function review({ g, players, mine, nick, esc, form, panel, button }, pair) {
  if (g.cancelled)
    return panel('<h2>Вибір пари пропущено</h2>Раунд без балів.');
  const judging = g.phase === 'doubleJudge';
  const confirm = g.phase === 'doubleConfirm';
  const rows = players
    .filter((p) => p.number !== g.narrator)
    .map(({ number: n }) => {
      const text = g.answers[n];
      const who = `${nick(n)}${n === mine ? ' · ти' : ''}`;
      const answer = text
        ? esc(text)
        : text === ''
          ? 'Пропуск'
          : 'Без відповіді';
      const value = judging ? '' : `<strong>+${g.preview[n] ?? 0}</strong>`;
      let controls = '';
      if (text && judging && !g.board && !g.sent) {
        controls = `<fieldset class="pairMarks"><legend>Скільки понять вгадано?</legend>${[0, 1, 2].map((k) => `<label><input type="radio" name="p${n}" value="${k}" required><span>${k}</span></label>`).join('')}</fieldset>`;
      }
      if (text && !judging) {
        const counts = g.tally[n];
        controls = `<small>Голоси: обидва — ${counts[2]}, одне — ${counts[1]}, жодного — ${counts[0]}</small>`;
        if (confirm && !g.board)
          controls += `<div class="pairEdit" role="group" aria-label="Твоя оцінка: ${who}"><small>Твоя оцінка</small>${[0, 1, 2].map((k) => `<button type="button" class="quiet" aria-pressed="${g.myRatings?.[n] === k}" data-cmd="changeRating:${n}:${k}">${k}</button>`).join('')}</div>`;
      }
      return `<div class="pairAnswer line"><div class="spread"><b>${who}</b>${value}</div><p>${answer}</p>${controls}</div>`;
    })
    .join('');
  if (judging) {
    const status = `<p>Оцінили: <span data-live-count="ready">${g.progress.done}</span> з ${g.progress.total}</p>`;
    return panel(
      pair +
        status +
        (g.board
          ? rows
          : g.sent
            ? '<p class="accepted">✓ Оцінки прийнято. Далі разом звірите бали.</p>' +
              rows
            : form('pairRatings', rows, 'Надіслати оцінки')),
    );
  }
  const report =
    confirm && !g.board && mine !== g.narrator
      ? `<details id="pairReport" ${g.reports ? 'open' : ''}><summary>Оскаржити пояснення</summary>
    <p>Були окремі підказки лише до одного слова? За підтримки більшості слухачів оповідач отримає 0. Ваші бали збережуться.</p>
    ${button('reportPair', g.reported ? 'Скасувати скаргу' : 'Підтримати скаргу', 'quiet full')}</details>`
      : '';
  return panel(`${pair}<h2>${confirm ? 'Перевірте бали' : 'Бали за раунд'}</h2>
    <div class="spread"><b>${nick(g.narrator)} · оповідач</b><strong>+${g.preview[g.narrator]}</strong></div>
    <small>Вгадали обидва: ${g.full} з ${Object.keys(g.answers).length}</small>
    ${g.reports ? `<p class="notice">За порушення: ${g.reports} · потрібно ${g.required}.${g.denied ? ' Бонус оповідача знято.' : ''}</p>` : ''}
    ${report}${rows}`);
}

export const double = {
  name: 'Подвійне дно',
  tag: 'Асоціації · голосом',
  size: '3+',
  min: 3,
  color: '#d6b3ff',
  meta: '2 000 слів · 66 пар на вибір',
  description:
    'Що спільного в готелю й лікарні? Опиши два слова так, щоб кожна підказка підходила до обох.',
  art: '<circle cx="44" cy="65" r="39" fill="none" stroke="currentColor" stroke-width="9"/><circle cx="86" cy="65" r="39" fill="none" stroke="currentColor" stroke-width="9"/><path d="M65 35Q95 65 65 95Q35 65 65 35Z"/>',
  rules: [
    'Оповідач обирає два слова з 12. Один раз можна замінити набір, залишивши за бажанням одне слово.',
    'Говори в Discord скільки хочеш. Кожен факт має одночасно описувати обидва поняття. Без підказок до окремого слова, спільних коренів і перекладів.',
    'Слухачі мовчки пишуть в одному полі одну або дві здогадки в довільному форматі. 90 секунд — лише орієнтир. Сигнал про завершення підказок не закриває форму.',
    'Коли всі відповіли, бачите пару, імена й відповіді. Кожен оцінює всі версії: 0, 1 або 2 різні поняття. За одне +1, за обидва +3. Два синоніми одного поняття рахуються як одне.',
    'Зараховуємо два, якщо більшість поставила 2. Інакше зараховуємо одне, якщо більшість поставила 1 або 2. Можна обговорити й змінити оцінку. Бали нараховуються після спільного підтвердження.',
    'Оповідачу за частку слухачів, які вгадали обидва: ніхто — 0, менше чверті — +1, від чверті — +2, від половини — +3, від трьох чвертей — +4, усі — +5. Добровільний пропуск рахується як 0, відсутніх без відповіді не враховуємо.',
    'Якщо більшість слухачів оскаржить пояснення, оповідач не отримає бонус. За коло кожен по разу пояснює.',
  ],
  screen(ctx) {
    const { g, esc } = ctx;
    const pair = g.pair
      ? `<div class="doublePair">${g.pair.map((w) => `<b>${esc(w)}</b>`).join('<span>+</span>')}</div>`
      : '';
    if (g.phase === 'doubleChoose') return choose(ctx);
    if (g.phase === 'doubleGuess') return guess(ctx, pair);
    return review(ctx, pair);
  },
};
