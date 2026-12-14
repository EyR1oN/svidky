export const butterfly = {
  name: 'Ефект метелика',
  tag: 'Логіка · 2 команди',
  size: '4+',
  min: 4,
  teams: true,
  color: '#87ddff',
  meta: '300 історій',
  description:
    'Відновіть три ланки між причиною та наслідком. Підкиньте суперникам свою пастку.',
  art: `<path d="M62 60C15 -15 -9 36 32 73C-1 101 45 126 62 84ZM68 60C115 -15 139 36 98 73C131 101 85 126 68 84Z"/><path d="M65 91V49L51 29M65 49L79 29" fill="none" stroke="#122337" stroke-width="5"/><g fill="var(--accent)"><circle cx="34" cy="49" r="10"/><circle cx="96" cy="49" r="10"/><circle cx="41" cy="89" r="6"/><circle cx="89" cy="89" r="6"/></g>`,
  rules: [
    'Спочатку бачиш початок і фінал історії суперників. Вибери для них фальшиву подію. Перемагає більшість голосів, за нічиєї пастку обирає жереб.',
    'Кожну з п’яти карток бачить лише її власник. Назвіть у командному каналі літеру й перекажіть подію. Домовтеся про три літери в правильному порядку. Під час голосування тексти власних карток залишаться на екрані.',
    'Кожен вказує порядок подій. Команда отримує +2 за кожну правильно визначену позицію за голосуванням. Нічия на позиції — 0. Якщо команда обрала пастку хоча б раз, суперники отримують +1.',
    'Якщо одна картка перемогла на двох позиціях, вона залишається там, де зібрала більше голосів. За рівної підтримки обидві позиції лишаються порожніми.',
    'У підсумках можна запропонувати інший логічний порядок. Якщо його підтримала більшість суперників, зарахована картка не спрацьовує як пастка.',
  ],
  screen({
    g,
    mine,
    host,
    esc,
    players,
    panel,
    timer,
    next,
    waiting,
    form,
    button,
  }) {
    const t = players.find((p) => p.number === mine)?.team;
    if (g.solutions)
      return `<div class="grid">${g.solutions
        .map((s, i) => {
          const coded = (text) =>
            text && s.deck
              ? `${s.codes[s.deck.indexOf(text)]} · ${esc(text)}`
              : esc(text || '—');
          const credited =
            s.credited ?? s.truth.map((x, k) => s.picks[k] === x);
          const changed = (k) => credited[k] !== (s.picks[k] === s.truth[k]);
          const edit =
            (host || g.shared) && s.picks.some(Boolean)
              ? `<details class="ruling" id="review-${i}"><summary>Скоригувати результат</summary>
          <p>${g.shared ? 'Запропонуй зміну. Її має підтримати більшість іншої команди.' : 'Зарахуй кожну логічну ланку окремо. Зміни одразу бачать усі.'}</p>
          ${s.picks
            .map((pick, k) =>
              pick
                ? `<div class="line">${k + 1}. ${coded(pick)}
          <div class="rulingActions">${button(`adjust:${i}:${k}:${!credited[k]}`, changed(k) ? 'Скасувати зміну' : credited[k] ? 'Зняти 2 бали' : 'Зарахувати +2', 'quiet')}</div></div>`
                : '',
            )
            .join('')}</details>`
              : '';
          return panel(`<h2>${esc(g.names[i])}</h2><b>${esc(s.start)}</b>
          <ol>${s.truth.map((x, k) => `<li>${coded(x)}<br><small>Вибір: ${coded(s.picks[k])} ${credited[k] ? '✓ +2' : '· 0'}</small>${changed(k) ? `<br><small class="gold">${g.shared ? 'Спільне рішення' : 'Рішення ведучого'}</small>` : ''}</li>`).join('')}</ol>
          <b>${esc(s.end)}</b><p>Пастка: ${coded(s.trap)} · ${(s.trapHit ?? s.picks.includes(s.trap)) ? '+1 суперникам' : 'не спрацювала'}</p>${edit}`);
        })
        .join('')}</div>`;
    const sabotage = g.phase === 'trap',
      cards = g.phase === 'cards';
    const stories = g.stories.map(
      (s, i) =>
        `<section class="panel ${i ? 'b' : 'a'}"><h3 class="team">${esc(g.names[i])}${i === t ? ' · ваша історія' : host ? '' : ' · суперники'}</h3><div class="storyEnds"><b>${esc(s.start)}</b><span aria-hidden="true">↓</span><b>${esc(s.end)}</b></div></section>`,
    );
    const heading = sabotage
      ? 'Підкинути пастку'
      : cards
        ? 'Звірити картки'
        : 'Зібрати ланцюг';
    const head = `<div class="stageHead"><h2>${heading}</h2>${timer}</div>`;
    if (host)
      return (
        head +
        `<div class="grid">${stories.join('')}</div>` +
        panel(
          `<p>${cards ? 'Перевірте, що команди звірили всі п’ять літер у своїх каналах. Кожен бачить лише власні картки.' : `Голосів: ${g.count} / ${players.length}`}</p>` +
            next(
              sabotage
                ? 'Роздати картки'
                : cards
                  ? 'До голосування'
                  : 'Показати ланцюги',
            ),
        )
      );
    const intro = head + stories[sabotage ? 1 - t : t];
    const hand = (g.hand ?? [])
      .map(
        ({ code, text }) =>
          `<div class="paper privateEvent"><small>Картка ${code}</small>${esc(text)}</div>`,
      )
      .join('');
    if (g.sent)
      return (
        intro +
        panel(
          waiting +
            (g.myCodes
              ? `<p>Твій ланцюг: <b>${g.myCodes.join(' → ')}</b></p>`
              : ''),
        ) +
        hand
      );
    if (cards)
      return (
        intro +
        (g.hand.length
          ? `<p class="taskCue">Назви літеру й перекажи подію команді. Твої картки залишаться під час голосування.</p>`
          : '<p>Усі п’ять карток у друзів. Запитай, що означає кожна літера, і допоможи команді скласти ланцюг.</p>') +
        hand +
        '<p>Звірте А, Б, В, Г, Д. Відкиньте дві хибні події й узгодьте порядок трьох інших.</p>'
      );
    if (sabotage)
      return (
        intro +
        panel(
          form(
            'trap',
            `<fieldset class="picks"><legend>Яку хибну подію підкинути суперникам?</legend>${g.traps.map((text, i) => `<label><input type="radio" name="pick" required value="${i}"><span>${esc(text)}</span></label>`).join('')}</fieldset>`,
            'Обрати пастку',
          ),
        )
      );
    return (
      intro +
      hand +
      panel(
        form(
          'chain',
          `<p>Обери три літери в порядку подій. Уточни чужі картки голосом. Повторний натиск скасує вибір.</p>
      ${['a', 'b', 'c'].map((k) => `<input type="hidden" name="${k}">`).join('')}
      <div class="letterRow">${g.codes.map((code, i) => `<button type="button" class="chainCard" data-cmd="chainPick:${i}"><span>${code}</span><b></b></button>`).join('')}</div><output class="chainPreview" aria-live="polite"></output>`,
          'Підтвердити порядок',
        ),
      )
    );
  },
};

export function selectChain(form, index) {
  const inputs = [...form.querySelectorAll('input')];
  const order = inputs.map((input) => input.value).filter(Boolean);
  if (index !== undefined) {
    const position = order.indexOf(index);
    if (position >= 0) order.splice(position, 1);
    else if (order.length < 3) order.push(index);
  }
  inputs.forEach((input, i) => (input.value = order[i] ?? ''));
  form.querySelectorAll('.chainCard').forEach((card, i) => {
    const position = order.indexOf(String(i));
    card.querySelector('b').textContent = position >= 0 ? position + 1 : '+';
    card.setAttribute('aria-pressed', String(position >= 0));
    card.setAttribute(
      'aria-label',
      `Картка ${card.querySelector('span').textContent}${position < 0 ? '' : ` · позиція ${position + 1}`}`,
    );
    card.disabled = position < 0 && order.length === 3;
  });
  form.querySelector('.formProgress').textContent =
    `Подій у ланцюгу: ${order.length}/3`;
  form.querySelector('.chainPreview').textContent = inputs
    .map((input) =>
      input.value
        ? form.querySelectorAll('.chainCard span')[+input.value].textContent
        : '—',
    )
    .join(' → ');
  form.querySelector('.primary').disabled = order.length !== 3;
}
