export function trapReady(g, button, esc) {
  if (!g.required?.includes(g.me)) return '';
  const ready = g.ready.includes(g.me);
  const remaining = g.players.filter(
    (p) => g.required.includes(p.number) && !g.ready.includes(p.number),
  );
  const disabled =
    (g.plan === 'start' && g.required.length < 3) ||
    (g.plan === 'inspect' && !g.speakers.includes(g.me) && !g.mine);
  const labels = {
    start: 'Готовий грати',
    inspect: 'Готовий до перевірки',
    explain: 'Готовий до пояснення',
    again: 'Готовий до нового раунду',
    restart: 'Переграти без відсутніх',
    lobby: 'Повернутися в лобі',
  };
  const status = disabled
    ? g.plan === 'start'
      ? 'Потрібно щонайменше троє онлайн.'
      : 'Спочатку збережи пастку.'
    : g.plan === 'restart'
      ? 'Бракує учасника. За згодою всіх отримаєте нове слово без втрати балів.'
      : g.plan === 'lobby'
        ? 'Коли всі погодяться, рахунок обнулиться.'
        : ready
          ? `Чекаємо: ${remaining.map((p) => esc(p.nick)).join(', ') || 'усі готові'}`
          : 'Далі — коли всі онлайн готові.';
  return `<div class="trapReady"><small role="status">Готові: ${g.ready.length} з ${g.required.length} · ${status}</small>
  ${button('ready', ready ? '✓ Готовий · скасувати' : labels[g.plan], ready ? 'quiet full' : 'primary full', disabled)}</div>`;
}
export const wordtrap = {
  name: 'Словесна пастка',
  tag: 'Асоціації · пастки',
  size: '3+',
  min: 3,
  color: '#e3e37d',
  meta: '2 000 слів',
  description:
    'Усі грають із телефонів. Поясни слово, не вимовивши жодної з таємних пасток друзів.',
  art: `<path d="M14 26Q14 15 26 15H103Q116 15 116 28V81Q116 94 104 94H72L42 119V94H26Q14 94 14 82Z"/><path fill="var(--accent)" d="M26 29L41 43 52 29 65 43 78 29 90 43 104 29V78L90 64 78 78 65 64 52 78 41 64 26 78Z"/><circle cx="46" cy="53" r="5"/><circle cx="65" cy="53" r="5"/><circle cx="84" cy="53" r="5"/>`,
  rules: [
    'За коло кожен один раз пояснює й один раз відгадує. Інші — мінери. Не показуй свою картку.',
    'Кожен мінер пише одну пастку — слово або фразу до 60 символів. Не використовуй саму відповідь чи універсальні слова («це», «дуже»). Пара не бачить пасток.',
    'Усі мінери мовчки перевіряють спільний список. Вилучіть кожну копію повтору й некоректні слова вручну. Будь-який мінер може повернути вилучену пастку. Після зміни списку мінери знову підтверджують готовність.',
    'Коли всі натиснуть «Готовий», пара має 60 секунд. Не пояснюйте через спільнокореневі слова, переклад чи літери. Після відгадки не ставте нових позначок.',
    'Якщо хтось із пари назвав пастку до відгадки, будь-який мінер може позначити її або скасувати помилку. Позначки бачать тільки мінери. Вони не зупиняють час.',
    'Після сигналу таймера кожен голосує, чи відгадала пара. Треба більше «Так», ніж «Ні». За нічиєї відгадка не зараховується.',
    'Кожен автор позначеної пастки отримує +2 один раз, решта — 0. Без спрацювань за відгадку обом у парі по +2. Якщо не відгадали й пастки не спрацювали — усім 0.',
  ],
  screen({ g, mine, nick, esc, button, panel, form, timer }) {
    const role = g.speakers.indexOf(mine);
    const pair = `<div class="trapPair">${g.speakers.map((n, i) => `<div class="${i ? 'b' : 'a'}"><small>${i ? 'Відгадує' : 'Пояснює'}</small><strong class="team">${nick(n)}${n === mine ? ' · ти' : ''}</strong></div>`).join('')}</div>`;
    const card = g.word
      ? `<div class="trapSecret"><small>${['trapVote', 'result'].includes(g.phase) ? 'Слово раунду' : 'Секретне слово'}</small><strong>${esc(g.word)}</strong></div>`
      : '';
    const title = (text) => `<h2>${text}</h2>${pair}${card}`;
    const ready = trapReady(g, button, esc);
    if (
      !g.board &&
      g.phase !== 'result' &&
      ['restart', 'lobby'].includes(g.plan)
    )
      return panel(`<h2>Чекаємо на гравців</h2>${pair}${ready}`);
    if (g.board && g.phase !== 'result') {
      const heading = {
        planting: 'Ставимо пастки',
        inspectTraps: 'Перевірка мінерів',
        explaining: 'Пояснення',
        trapVote: 'Голосування',
      }[g.phase];
      return panel(
        `<h2>${heading}</h2>${pair}${timer}${g.ready ? `Готові: ${g.ready.length} з ${g.required.length}` : g.phase === 'trapVote' ? `Голосів: ${g.count}` : 'Слухайте пару. Пастки приховано.'}`,
      );
    }
    const entry = ({ number, text, removedBy, hit, markedBy }) => {
      const inspect = g.phase === 'inspectTraps';
      const controls = inspect
        ? button(
            (removedBy ? 'restoreTrap:' : 'exclude:') + number,
            removedBy ? 'Повернути' : 'Вилучити',
            removedBy ? 'quiet' : 'quiet danger',
          )
        : button(
            'heard:' + number,
            hit ? '✓ Скасувати' : 'Спрацювала',
            hit ? 'primary' : 'quiet',
          );
      return `<div class="trapEntry line${hit ? ' hit' : ''}"><div><small>${nick(number)}${mine === number ? ' · ти' : ''}</small>
        <strong>${removedBy ? `<del>${esc(text)}</del>` : esc(text)}</strong>
        ${removedBy ? `<small>Вилучено · ${nick(removedBy)}</small>` : hit ? `<small>Позначено · ${nick(markedBy)}</small>` : ''}</div>${controls}</div>`;
    };
    if (g.phase === 'planting') {
      const edit =
        role === -1
          ? form(
              'plant',
              `<label>Твоя пастка<input required name="text" maxlength="60" autocomplete="off" value="${esc(g.mine)}" placeholder="Слово або фраза"></label>`,
              g.mine ? 'Замінити пастку' : 'Поставити пастку',
            )
          : '';
      return panel(
        title('Ставимо пастки') +
          (role === -1
            ? g.mine
              ? `<p class="accepted">✓ Збережено: ${esc(g.mine)}</p><details id="editTrap"><summary>Змінити пастку</summary>${edit}</details>`
              : '<p>Яку асоціацію назве пара? Не мінуй «це», «якщо» чи «дуже».</p>' +
                edit
            : `<p>Ти ${role === 0 ? 'пояснюєш' : 'відгадуєш'}. Поки мовчи. Пояснення почнеться після перевірки.</p>`) +
          ready,
      );
    }
    if (g.phase === 'inspectTraps')
      return panel(
        title('Перевірка мінерів') +
          (role === -1
            ? `<p>Мовчки вилучіть усі копії повторів і слова з помилками. До старту їх можна повернути.</p>
      <p>Активні: ${g.count} · Вилучено: ${g.removedCount}</p>${g.entries.map(entry).join('')}${!g.count ? '<p>Усі пастки вилучено. Пара гратиме без пасток.</p>' : ''}`
            : '<p>Мінери звіряють список. Натисни «Готовий» і дочекайся таймера.</p>') +
          ready,
      );
    if (g.phase === 'explaining')
      return panel(
        title('Пояснення') +
          (role === 0
            ? '<p class="taskCue">Пояснюй уголос! Не називай слово, його частини чи переклад.</p>'
            : role === 1
              ? '<p class="taskCue">Відгадуй уголос! Твої відповіді теж можуть бути пастками.</p>'
              : `<p>Позначайте будь-які пастки, які почули від пари до відгадки. Помилку можна скасувати до кінця часу.</p>${g.entries.map(entry).join('') || '<p>Немає активних пасток.</p>'}`) +
          '<small>Коли закінчиться час, відкриється голосування.</small>',
      );
    if (g.phase === 'trapVote')
      return panel(
        title('Пара відгадала слово?') +
          (g.sent
            ? `<p class="accepted" role="status">Твій голос: ${g.choice ? 'Так' : 'Ні'}</p>`
            : `<p>Голосуй лише за відгадку. Спрацювання гра врахує окремо.</p><div class="row">${button('voteWord:yes', 'Так', 'primary')}${button('voteWord:no', 'Ні', 'quiet')}</div>`) +
          `<p>Проголосували: ${g.count} з ${g.count + g.waiting.length}</p><small>Чекаємо: ${g.waiting.map(nick).join(', ')}</small>`,
      );
    const hits = g.groups.filter((x) => x.hit).length;
    return (
      panel(
        title(
          hits
            ? `Спрацювало пасток: ${hits}`
            : g.outcome === 'pair'
              ? 'Слово відгадано без пасток'
              : 'Відгадку не зараховано',
        ) +
          (g.yes === undefined
            ? ''
            : `<p>Так: ${g.yes} · Ні: ${g.no}${g.yes === g.no ? ' · нічия' : ''}</p>`) +
          (g.groups
            .map(
              (x) =>
                `<div class="line spread"><div><b>${esc(x.text)}</b><br><small>${nick(x.number)}</small></div><strong>${x.hit ? '✓ +2' : '0'}</strong></div>`,
            )
            .join('') || '<p>Усі пастки вилучено.</p>') +
          `<p>Кожному в парі: +${g.earned[g.speakers[0]]}</p>`,
      ) + ready
    );
  },
};
