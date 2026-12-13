const names = ['Пояснює', 'Відгадує'];
const outcomes = {
  pair: 'Слово відгадано без пасток',
  trap: 'Пастка спрацювала!',
  pass: 'Не відгадали · без балів',
};

export const wordtrap = {
  name: 'Словесна пастка',
  tag: 'Асоціації · кожен за себе',
  size: '3+',
  min: 3,
  color: '#e3e37d',
  meta: '2 000 слів',
  description:
    'Поясни слово, оминаючи невідомі пастки. Друзі вже вгадують, що ти скажеш.',
  art: `<path d="M14 26Q14 15 26 15H103Q116 15 116 28V81Q116 94 104 94H72L42 119V94H26Q14 94 14 82Z"/>
  <path fill="var(--accent)" d="M26 29L41 43 52 29 65 43 78 29 90 43 104 29V78L90 64 78 78 65 64 52 78 41 64 26 78Z"/>
  <circle cx="46" cy="53" r="5"/><circle cx="65" cy="53" r="5"/><circle cx="84" cy="53" r="5"/>`,
  rules: [
    'Пастка має стосуватися загаданого слова. Не мінуйте службові й універсальні слова на кшталт «це», «якщо», «дуже». Мінери вирішують спірні випадки вручну.',
    'Кожен грає за себе. За повне коло з незмінним складом кожен один раз пояснює й один раз відгадує. Інші ставлять пастки. Ведучий показує табло й слухає розмову в Discord.',
    'Усі, крім відгадувача й ведучого, бачать секретне слово. За 40 секунд кожен слухач таємно пише одну ймовірну асоціацію чи коротку фразу. Змінити текст можна до початку перевірки.',
    'Перед поясненням мінери звіряють пастки на телефонах. Якщо слова повторюються, натисніть «Вилучити» біля кожної копії. Так само вилучайте слова з помилками. Автоматичного вилучення немає. До початку пояснення будь-який мінер може натиснути «Повернути».',
    'Якщо однакові пастки залишилися в грі, кожна має окрему позначку. Спрацювання однієї не зараховується іншій автоматично.',
    'У пари 60 секунд. Пояснюйте без спільнокореневих слів, перекладу чи підказок по літерах. Пастка спрацьовує, якщо її вимовив будь-хто з пари до правильної відповіді. Відмінки й число зараховуйте, а не просто схожі слова.',
    'Почули своє слово? Натисніть «Почув пастку». Ведучий зупиняє розмову після правильної відповіді або коли вийде час. На перевірці разом уточніть, що прозвучало. Ведучий може виправити позначки. Гра не слухає мікрофон.',
    'Якщо пара відгадала слово й не потрапила в пастку, обидва отримують по 2 бали. Якщо пастка спрацювала, кожен мінер з активною пасткою отримує 1 бал, а автори влучних пасток — ще 1. За вилучену пастку балів немає.',
    'Немає ні правильної відповіді, ні влучних пасток — немає балів. Перемагає найбільша сума за всі кола. За нічиєї перемога спільна.',
  ],
  screen({ g, mine, host, nick, players, esc, timer, button, next, form }) {
    const role = g.speakers.indexOf(mine);
    const placing = g.phase === 'planting',
      inspecting = g.phase === 'inspectTraps',
      talk = g.phase === 'explaining',
      review = g.phase === 'checkWords';
    const pair = `<div class="trapPair">${g.speakers.map((n, i) => `<div class="${i ? 'b' : 'a'}"><small>${names[i]}</small><strong class="team">${nick(n)}${n === mine ? ' · ти' : ''}</strong></div>`).join('')}</div>`;
    const card = g.word
      ? `<div class="trapSecret"><small>${placing || inspecting || talk ? 'Секретне слово' : 'Загадане слово'}</small><strong>${esc(g.word)}</strong></div>`
      : '';
    const panel = (body) => `<section class="panel trapGame">${body}</section>`;
    if (inspecting) {
      const summary = `<p role="status">Активні: <b>${g.count}</b> · Вилучено: <b>${g.removedCount}</b></p>`;
      const top = `<div class="trapStage"><h2>Перевірка мінерів</h2>${timer}</div>`;
      if (host)
        return panel(
          top +
            pair +
            `<p>Мінери звіряють пастки на телефонах. Дочекайся їхнього підтвердження в Discord. Після старту список зафіксується.</p>` +
            summary +
            button(
              'next',
              g.count ? 'Почати пояснення →' : 'Почати без пасток →',
              'primary full',
              g.speakers.some((n) => g.missing?.includes(n)),
            ),
        );
      if (!g.entries)
        return panel(
          top +
            pair +
            card +
            `<p>Мінери перевіряють слова. Не починайте розмову до сигналу ведучого.</p>`,
        );
      const list = g.entries
        .map(
          ({ number, text, removedBy }) => `<div class="trapEntry line">
        <div><small>${nick(number)}${number === mine ? ' · ти' : ''}</small>
        <strong>${removedBy ? `<del>${esc(text)}</del>` : esc(text)}</strong>
        ${removedBy ? `<small>Вилучено · ${nick(removedBy)}</small>` : ''}</div>
        ${removedBy ? button('restoreTrap:' + number, 'Повернути', 'primary') : button('exclude:' + number, 'Вилучити', 'quiet danger')}</div>`,
        )
        .join('');
      return panel(
        top +
          card +
          `<p>Мовчки вилучіть усі копії повторів, помилки й універсальні слова («це», «дуже»). До старту їх можна повернути.</p>` +
          summary +
          list +
          `<small>Готово? Скажіть ведучому, не називаючи слів.</small>`,
      );
    }
    if (placing || talk) {
      const counter = `<p role="status">Пасток: <b data-live-count="total">${g.count}</b> з ${players.length - 2}</p>`;
      const top = `<div class="trapStage"><h2>${placing ? 'Ставимо пастки' : 'Пояснення'}</h2>${timer}</div>${pair}`;
      if (host)
        return panel(
          top +
            (placing
              ? `<p>Пара мовчить. Решта учасників вводять по одній пастці на телефоні. Для перевірки потрібна хоча б одна пастка.</p>${counter}${button('next', 'Перейти до перевірки →', 'primary full', !g.count || g.speakers.some((n) => g.missing?.includes(n)))}`
              : `<p>Слухай обох. Коли відгадали або час минув, зупини гру й перевір позначки.</p>
        <div class="trapNotice" role="status">Сигналів від слухачів: <b>${g.alerts}</b></div>${next('Зупинити й відкрити слово')}`),
        );
      if (role === 0)
        return panel(
          top +
            card +
            `<p class="taskCue">${placing ? 'Ти пояснюєш. Поки мовчи й обдумай підказки.' : 'Пояснюй уголос! Уникай спільнокореневих слів і очевидних асоціацій.'}</p>` +
            (placing ? counter : ''),
        );
      if (role === 1)
        return panel(
          top +
            `<h3>${placing ? 'Ти відгадуєш' : 'Називай варіанти вголос!'}</h3><p>${placing ? 'Зачекай на старт. Ні ти, ні напарник не бачите пасток.' : 'Думай, що кажеш: твоя версія теж може бути пасткою.'}</p>` +
            (placing ? counter : ''),
        );
      if (placing)
        return panel(
          top +
            card +
            `<p>Ти мінер. Яку асоціацію може назвати пара? Не мінуй «це», «якщо» чи «дуже».</p>` +
            (g.mine
              ? `<div class="trapNotice" role="status">✓ Збережено: <b>${esc(g.mine)}</b></div>`
              : '') +
            (g.mine
              ? '<details id="editTrap"><summary>Змінити пастку</summary>'
              : '') +
            form(
              'plant',
              `<label>Твоя пастка<input name="text" required maxlength="60" autocomplete="off" placeholder="Слово або коротка фраза" value="${esc(g.mine || '')}"></label>`,
              g.mine ? 'Замінити пастку' : 'Поставити пастку',
            ) +
            (g.mine ? '</details>' : '') +
            counter,
        );
      return panel(
        top +
          card +
          (g.mine
            ? `<div class="trapNotice activeTrap"><small>Познач, якщо почуєш</small><b>${esc(g.mine)}</b></div>
        <p>Слухай обох. Познач, якщо це прозвучало до відгадки.</p>${button('heard', g.hit ? '✓ Позначено · скасувати' : 'Почув пастку', g.hit ? 'quiet full' : 'primary full')}`
            : g.removed
              ? '<p>Твою пастку вилучили під час перевірки. Вона не спрацює й не дасть балів.</p>'
              : '<p>Ти пропустив роздачу пасток. Послухай пару до кінця раунду.</p>'),
      );
    }
    const hit = g.groups.some((x) => x.hit);
    const rows = g.groups
      .map(
        (
          group,
        ) => `<div class="line spread"><div><b>${esc(group.text)}</b><br><small>${group.authors.map(nick).join(', ')}</small></div>
      ${review && host ? button('mark:' + group.authors[0], group.hit ? '✓ Прозвучало' : 'Не звучало', group.hit ? 'primary' : 'quiet') : group.hit ? '✓ Прозвучало' : '—'}</div>`,
      )
      .join('');
    const decision = !host
      ? '<p>Ведучий перевіряє, які пастки прозвучали.</p>'
      : hit
        ? button('rule:no', 'Зарахувати пастки →', 'primary full')
        : `<div class="row">${button('rule:yes', 'Пара відгадала', 'primary')}${button('rule:no', 'Не відгадали', 'quiet')}</div>`;
    return panel(
      `<h2>${review ? 'Що прозвучало?' : outcomes[g.outcome]}</h2>${card}${pair}
      ${review && host && rows ? '<p>Звірте, що сказала пара до відгадки. Натискай позначки, щоб виправити їх.</p>' : ''}${rows || '<p>Усі пастки вилучили до пояснення.</p>'}` +
        (review
          ? decision
          : `<h3>Бали за раунд</h3>${players.map((p) => `<div class="line spread">${nick(p.number)}<strong>+${g.earned[p.number]}</strong></div>`).join('')}`),
    );
  },
};
