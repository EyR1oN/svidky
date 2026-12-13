export const mind = {
  name: 'Чужа голова',
  color: '#c5acff',
  tag: 'Психологія · кожен за себе',
  size: '3+',
  min: 3,
  meta: '120 запитань · 400 ситуаційних комбінацій',
  description:
    'Вгадай вибір друга. А коли черга дійде до тебе — передбач, що про тебе думають інші.',
  art: `<path d="M30 114V90C-24 9 94 -17 97 56L115 79H94V98H69V114Z"/><path fill="var(--accent)" d="M18 31Q51 6 84 31L57 73 30 62Z"/><path d="M51 48C-2 25 36 4 51 25C68 -4 104 27 51 48"/><circle cx="80" cy="61" r="5" fill="white"/>`,
  rules: [
    'За незмінного складу в кожному колі всі по черзі стають головним гравцем. Ведучий обирає від одного до трьох кіл.',
    'Головний гравець таємно прогнозує найпопулярнішу відповідь друзів і обирає власну. Інші вгадують його справжній вибір. До розкриття не підказуйте.',
    'Вгадали вибір друга — отримали 2 бали. Головний гравець отримує 2 бали за прогноз одноосібного лідера або 1 бал, якщо вгадав одного з лідерів за нічиєї. Його власний голос у прогнозі не рахується.',
    'Ведучий відкриває результати. Без голосів друзів бали не нараховуються. Якщо головний гравець від’єднався без відповіді, ведучий може завершити раунд без балів. Наприкінці порівняйте статистику.',
  ],
  screen({
    g,
    host,
    mine,
    players,
    nick,
    next,
    esc,
    panel,
    form,
    waiting,
    timer,
  }) {
    const focus = mine === g.focus;
    const question = `<span class="kicker">У центрі уваги · ${nick(g.focus)}</span><h2>${esc(g.question)}</h2>`;
    const choices = (key, title) =>
      `<fieldset class="picks"><legend>${title}</legend>${g.optionsList.map((x, i) => `<label><input type="radio" name="${key}" value="${i}" required><span>${esc(x)}</span></label>`).join('')}</fieldset>`;
    if (!g.answers)
      return panel(
        question +
          timer +
          (host
            ? `<div class="grid">${g.optionsList.map((x) => `<div class="line">${esc(x)}</div>`).join('')}</div><p>Відповіли: ${g.count} / ${players.length}</p>` +
              next('Розкрити вибір')
            : g.sent
              ? waiting
              : form(
                  'predict',
                  focus
                    ? choices('forecast', 'Що про тебе подумають друзі?') +
                        choices('pick', 'А що справді обереш ти?')
                    : choices('pick', `Що обере ${nick(g.focus)}?`),
                )),
      );
    const actual = g.answers[g.focus];
    const stats = players.map((p) => {
      const info = g.stats[p.number],
        readers = Object.entries(info.readers);
      const hits = readers.reduce((n, [, v]) => n + v.hits, 0),
        total = readers.reduce((n, [, v]) => n + v.total, 0);
      return {
        id: p.number,
        hits,
        total,
        misses: info.misses,
        readers: readers.sort(
          ([, a], [, b]) => b.hits - a.hits || a.total - b.total,
        ),
      };
    });
    const eligible = stats.filter((x) => x.total);
    const surprise = Math.min(...eligible.map((x) => x.hits / x.total));
    const misses = Math.max(...eligible.map((x) => x.misses));
    const labels = (xs) => xs.map((x) => nick(x.id)).join(', ');
    const summary = eligible.length
      ? panel(`<h2>Як добре ви знаєте друзів?</h2>
    <p>Найменше вгадували: <b>${labels(eligible.filter((x) => x.hits / x.total === surprise))}</b>.</p>
    ${misses > 0 ? `<p>Найбільше промахів у прогнозі думки друзів: ${labels(eligible.filter((x) => x.misses === misses))} · ${misses}</p>` : ''}
    ${eligible.map((x) => `<details id="reader${x.id}"><summary>${nick(x.id)} · вгадали ${x.hits} з ${x.total}</summary>${x.readers.map(([id, v]) => `<div class="line spread">${v.nick ? esc(v.nick) : nick(+id)} <b>${v.hits} / ${v.total}</b></div>`).join('')}</details>`).join('')}`)
      : '';
    if (!actual)
      return (
        panel(question + '<p>Немає відповіді — раунд без балів.</p>') + summary
      );
    return (
      panel(
        question +
          `<div class="paper"><small>СПРАВЖНЯ ВІДПОВІДЬ</small>${esc(g.optionsList[actual.pick])}</div>
    <p>Прогноз щодо друзів: ${esc(g.optionsList[actual.forecast])} ${g.predicted ? (g.forecastPoints === 1 ? '✓ +1 · нічия' : '✓ +2') : ''}</p>` +
          g.optionsList
            .map(
              (x, i) =>
                `<div class="line"><div class="spread"><b>${esc(x)}</b><strong>${g.counts[i]}</strong></div><meter min="0" max="${players.length - 1}" value="${g.counts[i]}"></meter><small>${labels(stats.filter((p) => p.id !== g.focus && g.answers[p.id]?.pick === i))}${g.counts[i] && i === actual.pick ? ' · +2' : ''}</small></div>`,
            )
            .join(''),
      ) + summary
    );
  },
};
