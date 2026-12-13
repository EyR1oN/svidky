export const butterfly = {
  name: 'Ефект метелика',
  tag: 'Логіка · 2 команди',
  size: '4+',
  min: 4,
  teams: true,
  color: '#87ddff',
  meta: '80 історій',
  description:
    'Відновіть три ланки між причиною та наслідком. Підкиньте суперникам свою пастку.',
  art: `<path d="M62 60C15 -15 -9 36 32 73C-1 101 45 126 62 84ZM68 60C115 -15 139 36 98 73C131 101 85 126 68 84Z"/><path d="M65 91V49L51 29M65 49L79 29" fill="none" stroke="#122337" stroke-width="5"/><g fill="var(--accent)"><circle cx="34" cy="49" r="10"/><circle cx="96" cy="49" r="10"/><circle cx="41" cy="89" r="6"/><circle cx="89" cy="89" r="6"/></g>`,
  rules: [
    'Якщо одна картка перемогла на двох позиціях, вона залишається там, де зібрала більше голосів. За рівної підтримки обидві позиції лишаються порожніми.',
    'На табло — початок і фінал двох історій. Вибери фальшиву подію для суперників. Перемагає більшість голосів, за нічиєї пастку обирає жереб.',
    'Порівняйте картки голосом у своєму каналі. З п’яти подій лише три пов’язують початок і фінал. Одна зайва, ще одна — пастка.',
    'Кожен вказує порядок подій. Команда отримує +2 за кожну правильно визначену позицію за голосуванням. Нічия на позиції — 0. Якщо команда обрала пастку хоча б раз, суперники отримують +1.',
    'У підсумках ведучий може зарахувати інший логічний порядок. Якщо картку зарахували, вона не спрацьовує як пастка.',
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
    field,
    button,
  }) {
    const t = players.find((p) => p.number === mine)?.team;
    if (g.solutions)
      return `<div class="grid">${g.solutions
        .map((s, i) => {
          const credited =
            s.credited ?? s.truth.map((x, k) => s.picks[k] === x);
          const changed = (k) => credited[k] !== (s.picks[k] === s.truth[k]);
          const edit =
            host && s.picks.some(Boolean)
              ? `<details class="ruling" id="review-${i}"><summary>Скоригувати результат</summary>
          <p>Зарахуй кожну логічну ланку окремо. Зміни одразу бачать усі.</p>
          ${s.picks
            .map((pick, k) =>
              pick
                ? `<div class="line">${k + 1}. ${esc(pick)}
          <div class="rulingActions">${button(`adjust:${i}:${k}:${!credited[k]}`, changed(k) ? 'Скасувати зміну' : credited[k] ? 'Зняти 2 бали' : 'Зарахувати +2', 'quiet')}</div></div>`
                : '',
            )
            .join('')}</details>`
              : '';
          return panel(`<h2>${esc(g.names[i])}</h2><b>${esc(s.start)}</b>
          <ol>${s.truth.map((x, k) => `<li>${esc(x)}<br><small>Вибір: ${esc(s.picks[k] || '—')} ${credited[k] ? '✓ +2' : '· 0'}</small>${changed(k) ? '<br><small class="gold">Рішення ведучого</small>' : ''}</li>`).join('')}</ol>
          <b>${esc(s.end)}</b><p>Пастка: ${esc(s.trap)} · ${(s.trapHit ?? s.picks.includes(s.trap)) ? '+1 суперникам' : 'не спрацювала'}</p>${edit}`);
        })
        .join('')}</div>`;
    const sabotage = g.phase === 'trap',
      cards = g.phase === 'cards';
    const stories = g.stories.map(
      (s, i) =>
        `<section class="panel ${i ? 'b' : 'a'}"><h3 class="team">${esc(g.names[i])}${i === t ? ' · ви' : ''}</h3><b>${esc(s.start)}</b><p class="gold">↓ 1 · 2 · 3 ↓</p><b>${esc(s.end)}</b></section>`,
    );
    const heading = sabotage
      ? 'Підкинути пастку'
      : cards
        ? 'Звірити картки'
        : 'Зібрати ланцюг';
    const head = `<h2>${heading}</h2>${timer}`;
    if (host)
      return (
        head +
        `<div class="grid">${stories.join('')}</div>` +
        panel(
          `<p>${cards ? 'Команди діляться картками у своїх каналах.' : `Голосів: ${g.count} / ${players.length}`}</p>` +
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
    if (g.sent) return intro + panel(waiting);
    if (cards)
      return (
        intro +
        (g.hand.length
          ? `<p>Поділись у своєму каналі. Серед п’яти карток команди дві хибні.</p>`
          : '<p>Поки ти був офлайн, картки роздали команді. Долучайся до обговорення й голосування.</p>') +
        g.hand.map((x) => `<div class="paper">${esc(x)}</div>`).join('')
      );
    const list = (xs) =>
      `<ol>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
    if (sabotage)
      return (
        intro +
        panel(
          '<p>Яку хибну подію отримає інша команда?</p>' +
            list(g.traps) +
            form(
              'trap',
              field(
                'Пастка для суперників',
                'pick',
                g.traps.map((x, i) => [i, `${i + 1}. ${x}`]),
              ),
            ),
        )
      );
    return (
      intro +
      panel(
        list(g.deck) +
          form(
            'chain',
            '<p>Обери три різні картки за порядком подій.</p>' +
              ['a', 'b', 'c']
                .map((key, i) =>
                  field(
                    ['Спочатку', 'Потім', 'Перед фіналом'][i],
                    key,
                    g.deck.map((x, j) => [j, `${j + 1}. ${x}`]),
                  ),
                )
                .join(''),
          ),
      )
    );
  },
};
