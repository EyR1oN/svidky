export const twin = {
  name: 'Двійник',
  tag: 'Блеф · прихована відмінність',
  size: '3+',
  min: 3,
  color: '#f5ab69',
  meta: '160 пар запитань',
  description:
    'Майже всі відповідають на одне запитання. Хто отримав інше? Може, саме ти.',
  art: `<path d="M13 37Q36 24 60 36V102Q22 98 13 67Z M117 37Q94 24 70 36V102Q108 98 117 67Z"/><g fill="var(--accent)"><circle cx="39" cy="55" r="8"/><circle cx="91" cy="55" r="8"/><path d="M28 69Q40 95 53 69ZM77 82Q90 56 102 82Z"/></g>`,
  rules: [
    'Кожен отримує питання на телефоні й пише коротку відповідь. В однієї людини запитання інше, але навіть вона цього не знає.',
    'Після відкриття відповідей поясніть їх у Discord. Не називайте запитання. Потім таємно вкажіть, хто двійник. За правильний голос — 2 бали.',
    'Двійника викрито, якщо він один набрав найбільше голосів. Інакше він отримує 3 бали, якщо надіслав відповідь і проголосував хоча б один інший гравець. Двійником можна стати й двічі поспіль.',
    'Не озвучуйте запитань навіть після викриття! Двійник може вгадати запитання більшості за додатковий бал. Перемагає найбільша сума.',
  ],
  screen({
    g,
    mine,
    host,
    esc,
    timer,
    panel,
    form,
    next,
    nick,
    players,
    waiting,
  }) {
    const choices = (cmd, legend, list) =>
      form(
        cmd,
        `<fieldset class="picks"><legend>${legend}</legend>${list.map(([value, label]) => `<label><input required type="radio" name="pick" value="${value}"><span>${esc(label)}</span></label>`).join('')}</fieldset>`,
      );
    const question = g.question
      ? `<div class="paper"><small>ЛИШЕ ДЛЯ ТЕБЕ</small>${esc(g.question)}</div>`
      : '';
    const progress = `<p>Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length}</p>`;
    const responses = () =>
      panel(
        players
          .map(
            ({ number: n }, i) =>
              `<div class="line"><div class="spread"><b>${nick(n)} ${g.odd === n ? '· Двійник' : ''}</b>${g.tally ? `<small>Голосів: ${g.tally[i]} ${g.earned ? '· +' + g.earned[n] + ' б.' : ''}</small>` : ''}</div>${esc(g.texts[n] || '—')}</div>`,
          )
          .join(''),
      );
    if (g.phase === 'respond')
      return panel(
        `<h2>Тихо, всі пишуть</h2>${timer}${progress}` +
          (host
            ? '<p>У кожного на телефоні запитання. Не читайте його вголос.</p>' +
              next('Відкрити відповіді')
            : question +
              (g.sent
                ? waiting
                : form(
                    'respond',
                    g.numeric
                      ? `<label>Лише число, без пояснення<input name="text" inputmode="decimal" pattern="[0-9]{1,12}([,.][0-9]{1,2})?" maxlength="15" required autocomplete="off"></label>`
                      : '<label>Коротка відповідь<input name="text" maxlength="100" required autocomplete="off"></label>',
                    'Надіслати',
                  ))),
      );
    if (g.phase === 'discuss')
      return (
        panel(
          `<h2>Поясніть свої відповіді</h2>${timer}<p>Говоріть по черзі. Не називайте самого запитання.</p>${question}${next('Голосувати')}`,
        ) + responses()
      );
    if (g.phase === 'suspect')
      return (
        panel(
          `<h2>Хто двійник?</h2>${timer}${progress}${question}` +
            (host
              ? next('Назвати двійника')
              : g.sent
                ? waiting
                : choices(
                    'suspect',
                    'Обери одну людину',
                    players
                      .filter((p) => p.number !== mine)
                      .map((p) => [p.number, p.nick]),
                  )),
        ) + responses()
      );
    if (g.phase === 'bonus')
      return (
        panel(
          `<span class="kicker">${g.caught ? 'Викрито' : 'Не викрито'}</span><h2>Двійник · ${nick(g.odd)}</h2>${timer}<p>Не підказуйте! Двійник вгадує запитання більшості.</p>` +
            (g.sent
              ? '<b>✓ Вибір зафіксовано</b>'
              : mine === g.odd
                ? choices(
                    'bonus',
                    'Яке питання отримали інші?',
                    g.optionsList.map((x, i) => [i, x]),
                  )
                : '') +
            next('Показати обидва питання'),
        ) + responses()
      );
    return (
      panel(
        `<h2>Двійник · ${nick(g.odd)}</h2><div class="paper"><small>БІЛЬШІСТЬ</small>${esc(g.main)}</div><div class="paper"><small>ДВІЙНИК</small>${esc(g.other)}</div><p>${g.caught ? 'Викрито' : 'Не викрито'} · Бонусна відповідь: ${esc(g.guess || '—')} ${g.guess === g.main ? '✓ +1' : ''}</p>`,
      ) + responses()
    );
  },
};
