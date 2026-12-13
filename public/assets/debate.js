export const debate = {
  name: 'Адвокат диявола',
  tag: 'Гумор · вільна трибуна',
  size: '3+',
  min: 3,
  color: '#ff838d',
  meta: '200 тем + ваші ідеї',
  description:
    'Двоє ораторів, одне абсурдне питання. Можете навіть погоджуватися. Головне — як ви це доведете.',
  art: `<path d="M23 54L5 10L47 32Q65 22 83 32L125 10L107 54Q122 102 65 119Q8 102 23 54Z"/><path fill="var(--accent)" d="M33 51L56 63Q36 73 33 51M97 51L74 63Q94 73 97 51M42 80Q65 87 88 80Q65 113 42 80"/>`,
  rules: [
    'За кожним критерієм сума двох оцінок має бути не нижче 6. Меншу суму гра підніме до 6 порівну: 1 і 1 стануть 3 і 3, а 1 і 3 — 2 і 4. Обом можна поставити 5.',
    'Ведучий обирає тему з колоди або анонімне запитання від компанії. Усі можуть надіслати по одній темі за раунд.',
    'Двоє ораторів мають по 45 секунд у Discord. Кожен відповідає як хоче: можна погодитися з попередником, сперечатися або запропонувати третій варіант.',
    'Інші гравці приватно оцінюють обох за креативність і переконливість від 1 до 5. Голосувати за себе чи оцінювати іншого оратора під час власного раунду не можна.',
    'За виступ додаються дві середні оцінки з округленням до десятих. Максимум — 10 балів. За коло кожен виступить раз першим і раз другим. Виграє найбільша сума.',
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
    const topic = `<div class="paper"><small>ТЕМА РАУНДУ</small><h2>${esc(g.topic)}</h2></div>`;
    const speakers = `<div class="grid">${g.speakers
      .map(
        (
          n,
          i,
        ) => `<section class="panel ${i ? 'b' : 'a'}"><small>${i ? 'Другий' : 'Перший'} виступ</small><h3 class="team">${nick(n)}${mine === n ? ' · ти' : ''}</h3>
    ${g.averages ? `Креативність: <b>${g.averages[i][0]}</b> / 5<br>Переконливість: <b>${g.averages[i][1]}</b> / 5<div class="line gold">+${Number((g.averages[i][0] + g.averages[i][1]).toFixed(1))} за виступ</div>` : g.speaking === n ? '<b class="gold">● Говорить зараз</b>' : ''}</section>`,
      )
      .join('')}</div>`;
    if (g.phase === 'result')
      return (
        topic +
        speakers +
        `<p>Оцінок від слухачів: ${g.count} з ${players.length - 2}</p>`
      );
    if (g.phase === 'pitch')
      return (
        speakers +
        panel(
          timer +
            topic +
            (host
              ? `<div class="spread">${button('reroll', 'Інша тема', 'quiet')}${next('Обрати цю тему')}</div><h3 class="line">Від компанії · ${g.proposals.length}</h3>${g.proposals.map((text, i) => button('choose:' + i, esc(text) + ' →', 'full')).join('')}`
              : g.sent
                ? '<p>✓ Тема у ведучого. Чекай на вибір.</p>'
                : form(
                    'propose',
                    '<label>Запропонуй своє питання · за бажанням<input name="text" required maxlength="160" placeholder="Чому котам можна все?"></label>',
                    'Надіслати анонімно',
                  )),
        )
      );
    if (g.phase === 'rate') {
      const scale = (key, title) =>
        `<fieldset class="stars"><legend>${title}</legend>${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${key}" value="${n}" required><span>${n}</span></label>`).join('')}</fieldset>`;
      return (
        panel(
          timer +
            `<h2>Оцінювання</h2><p>Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length - 2}</p>` +
            (host
              ? next('Показати бали')
              : g.speakers.includes(mine)
                ? 'Ти виступав у цьому раунді. Оцінюють лише слухачі.'
                : g.sent
                  ? waiting
                  : form(
                      'rate',
                      '<p>Якщо за одним критерієм разом менше 6, гра порівну додасть обом до суми 6.</p>' +
                        g.speakers
                          .map(
                            (id, i) =>
                              `<div class="line"><h3>${nick(id)}</h3>${scale('idea' + i, 'Креативність')}${scale('case' + i, 'Переконливість')}</div>`,
                          )
                          .join(''),
                      'Надіслати оцінки',
                    )),
        ) + topic
      );
    }
    return (
      topic +
      speakers +
      panel(
        timer +
          `<p>${mine === g.speaking ? 'Твоя черга! Обери будь-яку позицію й переконай друзів.' : 'Слухайте виступ. Оратори можуть обрати однакову позицію.'}</p>` +
          next(g.phase === 'speech1' ? 'Наступний виступ' : 'До оцінювання'),
      )
    );
  },
};
