export const twin = {
  name: 'Двійник',
  tag: 'Блеф · прихована відмінність',
  size: '3+',
  min: 3,
  color: '#f5ab69',
  meta: '500 абсурдних пар',
  description:
    'Чим садити квіти на Марсі? Напиши коротко, а потім поясни свій геніальний план. У когось зовсім інше питання.',
  art: `<path d="M13 37Q36 24 60 36V102Q22 98 13 67Z M117 37Q94 24 70 36V102Q108 98 117 67Z"/><g fill="var(--accent)"><circle cx="39" cy="55" r="8"/><circle cx="91" cy="55" r="8"/><path d="M28 69Q40 95 53 69ZM77 82Q90 56 102 82Z"/></g>`,
  rules: [
    'Кожен отримує питання на телефоні й пише коротку відповідь. В однієї людини запитання інше, але навіть вона цього не знає.',
    'Черга пояснень з’явиться на твоєму екрані. Поясни свій вибір уголос, не переказуючи запитання, і натисни «Я закінчив». Потім таємно вкажіть, хто двійник. За правильний голос — 2 бали.',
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
    button,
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
    const answer = (n) =>
      `<span class="twinText">${esc(g.texts[n] || 'Без відповіді')}</span>`;
    const responses = () => {
      const order = g.order ?? players.map((p) => p.number);
      const list = g.order
        ? [
            ...order,
            ...players.map((p) => p.number).filter((n) => !order.includes(n)),
          ]
        : order;
      return `<div class="twinGrid">${list
        .map((n, i) => {
          const active = g.speaking === n;
          return `<div class="twinRow${active ? ' speaking' : ''}">
        <div class="spread"><b>${g.order && i < g.order.length ? `${i + 1}. ` : ''}${nick(n)}${mine === n ? ' · ти' : ''}</b>
        ${active ? '<strong>Зараз пояснює</strong>' : g.odd === n ? '<strong>Двійник</strong>' : ''}</div>
        ${answer(n)}
        ${g.tally ? `<small>Голосів: ${g.tally[i]} ${g.earned ? '· +' + g.earned[n] + ' б.' : ''}</small>` : ''}</div>`;
        })
        .join('')}</div>`;
    };
    if (g.phase === 'respond')
      return panel(
        `<div class="stageHead"><h2>${host ? 'Усі пишуть' : 'Відповідай мовчки'}</h2>${timer}</div>${progress}` +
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
                      : '<label>Коротка відповідь<input name="text" maxlength="100" required autocomplete="off" placeholder="Поясниш потім уголос"></label>',
                    'Надіслати',
                  ))),
      );
    if (g.phase === 'discuss') {
      const index = g.order?.indexOf(g.speaking) ?? -1;
      const controls =
        g.shared && mine === g.speaking
          ? button('doneSpeaking:' + index, 'Я закінчив →', 'primary full')
          : host && index >= 0
            ? `<div class="spread">
        ${button(`speaker:${index - 1}`, '← Назад', 'quiet', index === 0)}
        ${index + 1 < g.order.length ? button(`speaker:${index + 1}`, 'Наступний гравець →', 'primary') : ''}
        ${button('next', 'Голосувати', index + 1 === g.order.length ? 'primary' : 'quiet')}</div>`
            : next('Голосувати');
      return (
        panel(
          `<div class="spread"><h2>${index < 0 ? 'Обговорення' : mine === g.speaking ? 'Твоя черга!' : 'Пояснює ' + nick(g.speaking)}</h2>${timer}</div>
          ${index >= 0 ? `<div class="twinFocus">${answer(g.speaking)}<small>${index + 1} з ${g.order.length}${index + 1 < g.order.length ? ' · Далі: ' + nick(g.order[index + 1]) : ''}</small></div>` : ''}
          ${controls}<p>${host && !g.board ? 'Перемикай чергу після кожного пояснення.' : mine === g.speaking ? 'Поясни свій вибір, не переказуючи запитання.' : 'Слухай і став уточнювальні запитання.'}</p>${question ? `<details id="yourQuestion"><summary>Згадати своє запитання</summary>${question}</details>` : ''}`,
        ) + responses()
      );
    }
    if (g.phase === 'suspect')
      return (
        panel(
          `<div class="stageHead"><h2>Хто двійник?</h2>${timer}</div>${progress}${question}` +
            (host
              ? next('Назвати двійника')
              : g.sent
                ? waiting
                : form(
                    'suspect',
                    `<fieldset class="picks twinBallot"><legend>Обери одну людину</legend>${players
                      .filter((p) => p.number !== mine)
                      .map(
                        ({ number: n }) =>
                          `<label><input required type="radio" name="pick" value="${n}"><span><b>${nick(n)}</b>${answer(n)}</span></label>`,
                      )
                      .join('')}</fieldset>`,
                    'Проголосувати',
                  )),
        ) + (host || g.sent ? responses() : '')
      );
    if (g.phase === 'bonus')
      return (
        panel(
          `<span class="kicker">${g.caught ? 'Викрито' : 'Не викрито'}</span><h2>${mine === g.odd ? 'Ти — двійник!' : 'Двійник · ' + nick(g.odd)}</h2>${timer}<p>${mine === g.odd ? 'Знайди запитання більшості за +1 бал.' : 'Не підказуйте! Двійник вгадує запитання більшості.'}</p>` +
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
        `<h2>Двійник · ${nick(g.odd)}</h2><div class="grid"><div class="paper"><small>БІЛЬШІСТЬ</small>${esc(g.main)}</div><div class="paper"><small>ДВІЙНИК</small>${esc(g.other)}</div></div><p>${g.caught ? 'Викрито' : 'Не викрито'} · Бонусна відповідь: ${esc(g.guess || '—')} ${g.guess === g.main ? '✓ +1' : ''}</p>`,
      ) + responses()
    );
  },
};
