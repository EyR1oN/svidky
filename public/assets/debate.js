export const debate = {
  name: 'Адвокат диявола',
  tag: 'Дебати · за і проти',
  size: '3+',
  min: 3,
  color: '#ff838d',
  meta: '200 тем + ваші ідеї',
  description:
    'Жереб вирішує, хто захищає абсурдну тезу, а хто її спростовує. Переконай друзів, навіть якщо сам думаєш інакше.',
  art: `<path d="M23 54L5 10L47 32Q65 22 83 32L125 10L107 54Q122 102 65 119Q8 102 23 54Z"/><path fill="var(--accent)" d="M33 51L56 63Q36 73 33 51M97 51L74 63Q94 73 97 51M42 80Q65 87 88 80Q65 113 42 80"/>`,
  rules: [
    'Оберіть тезу голосуванням. Кожен може анонімно запропонувати одне твердження чи питання. Коли до списку додають нову тезу, всі голосують заново.',
    'Жереб визначає позиції. «За» захищає тезу, «Проти» спростовує. Одразу дискутуйте в Discord. Коли обидва оратори завершать дискусію, слухачі зможуть поставити оцінки.',
    'Інші гравці приватно оцінюють обох за креативність і переконливість від 1 до 5. Голосувати за себе чи оцінювати іншого оратора під час власного раунду не можна.',
    'За кожним критерієм вища середня оцінка дає 2 очки, нижча — 0. Нічия — по 1. Обом можна поставити 5. Перемога в обох категоріях дає 4 очки за виступ.',
    'За коло кожен двічі бере участь у дискусії. Виграє найбільша сума очок.',
  ],
  screen({
    g,
    host,
    mine,
    players,
    nick,
    timer,
    form,
    button,
    next,
    panel,
    esc,
    waiting,
  }) {
    const position = (i) => g.sides?.[i];
    const task =
      position(g.speakers.indexOf(mine)) === 'За'
        ? 'Захищай тезу.'
        : 'Спростовуй тезу.';
    const topic = `<div class="paper"><small>ТЕЗА РАУНДУ</small><h2>${esc(g.topic)}</h2></div>`;
    const result = (i) => {
      const marks = g.averages[i],
        points = g.criteria?.[i] ?? marks;
      if (!g.count) return '<p>Без оцінок · 0 очок</p>';
      return (
        ['Креативність', 'Переконливість']
          .map((label, k) => `${label}: <b>${marks[k]}</b> / 5 · +${points[k]}`)
          .join('<br>') +
        `<div class="line gold">+${Number((points[0] + points[1]).toFixed(1))} за виступ</div>`
      );
    };
    const speakers = `<div class="grid speakers">${g.speakers
      .map(
        (
          n,
          i,
        ) => `<section class="panel ${position(i) === 'Проти' ? 'b' : 'a'}"><h3 class="team">${position(i)?.toUpperCase() ?? 'Учасник'}</h3><b>${nick(n)}${mine === n ? ' · ти' : ''}</b>
    ${g.averages ? result(i) : ''}</section>`,
      )
      .join('')}</div>`;
    if (g.phase === 'result')
      return (
        topic +
        speakers +
        `<p>Оцінок від слухачів: ${g.count} з ${players.length - 2}</p>`
      );
    if (g.phase === 'pitch' && g.shared) {
      return (
        (host
          ? speakers
          : `<p class="duelNames">Дискутують: ${g.speakers.map((n) => nick(n) + (mine === n ? ' (ти)' : '')).join(' і ')}</p>`) +
        panel(
          `${host ? '<h2>Оберіть тезу</h2>' : ''}` +
            [g.topic, ...g.proposals]
              .map((text, i) =>
                g.board
                  ? `<div class="line">${esc(text)}</div>`
                  : button(
                      `voteTopic:${i}`,
                      (g.topicVote === i
                        ? '✓ '
                        : !g.proposals.length
                          ? 'Голосую за: '
                          : '') + esc(text),
                      `full ${g.topicVote === i || (!g.proposals.length && g.topicVote == null) ? 'primary' : 'quiet'}`,
                    ),
              )
              .join('') +
            `<small class="liveCount">Голосів: <span data-live-count="ready">${g.progress.done}</span> / ${g.progress.total}. ${g.proposals.length ? 'За нічиєї — жереб.' : 'Після всіх голосів почнеться дискусія.'}</small>` +
            (g.board || g.sent
              ? ''
              : `<details id="proposal"><summary>Запропонувати свою тезу</summary>${form('propose', '<label>Теза для дискусії<input name="text" required maxlength="160" placeholder="Котам слід платити зарплату"></label>', 'Надіслати анонімно')}</details>`),
        )
      );
    }
    if (g.phase === 'pitch')
      return (
        speakers +
        panel(
          timer +
            topic +
            (host
              ? `<div class="spread">${button('reroll', 'Інша тема', 'quiet')}${next('Обрати цю тему')}</div><h3 class="line">Від компанії · ${g.proposals.length}</h3>${g.proposals.map((text, i) => button('choose:' + i, esc(text) + ' →', 'full')).join('')}`
              : g.sent
                ? '<p role="status" class="accepted">✓ Тема у ведучого. Чекай на вибір.</p>'
                : `<p>${g.speakers.includes(mine) ? 'Ти в парі. Жереб визначить сторону, щойно ведучий обере тезу.' : 'Ти в журі. Тему затверджує ведучий.'}</p><details id="proposal"><summary>Запропонувати свою тему</summary>` +
                  form(
                    'propose',
                    '<label>Теза, яку можна підтримати або заперечити<input name="text" required maxlength="160" placeholder="Котам слід платити зарплату"></label>',
                    'Надіслати анонімно',
                  ) +
                  '</details>'),
        )
      );
    if (g.phase === 'rate') {
      const scale = (key, title) =>
        `<fieldset class="stars"><legend>${title}</legend>${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${key}" value="${n}" required><span>${n}</span></label>`).join('')}</fieldset>`;
      return (
        panel(
          `<div class="stageHead"><h2>Оцінювання</h2>${timer}</div><p>Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length - 2}</p>` +
            (host
              ? next('Показати бали')
              : g.speakers.includes(mine)
                ? 'Ти брав участь у дискусії. Оцінюють лише слухачі.'
                : g.sent
                  ? waiting
                  : form(
                      'rate',
                      '<small>Можна ставити однакові оцінки.</small>' +
                        g.speakers
                          .map(
                            (id, i) =>
                              `<div class="line"><h3>${i + 1}. ${nick(id)} ${position(i) ? '· ' + position(i) : ''}</h3>${scale('idea' + i, 'Креативність')}${scale('case' + i, 'Переконливість')}</div>`,
                          )
                          .join(''),
                      'Надіслати оцінки',
                    )),
        ) + topic
      );
    }
    if (g.shared && !host) return topic + speakers;
    return (
      (!host && g.speakers.includes(mine) && g.sides
        ? `<div class="taskCue">${task} Відповідай опоненту в Discord.</div>`
        : '') +
      topic +
      speakers +
      panel(
        timer +
          `<p>${g.board ? 'Дискусія триває. Коли обидва оратори завершать її, слухачі отримають форму оцінювання.' : host ? 'Дискусія триває. Коли обидва висловилися, відкрий оцінювання.' : g.speakers.includes(mine) ? 'Став запитання, заперечуй, імпровізуй!' : 'Ти в журі. Оціниш креативність і переконливість обох.'}</p>` +
          next('До оцінювання'),
      )
    );
  },
};
