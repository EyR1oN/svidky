const labels = ['Телефонує', 'Відповідає'];
const keys = ['caller', 'operator'];
const prompt = ['З якою проблемою телефонували?', 'Куди потрапив дзвінок?'];
const handset = `<path d="M30 16Q15 19 15 36C16 73 59 115 94 115Q111 115 115 99L113 85Q112 81 106 79L83 70Q78 69 74 73L65 82Q46 73 39 56L49 46Q52 42 50 37L40 17Z"/><path d="M71 18Q110 21 114 60M70 35Q94 36 97 60M69 51Q78 52 80 61" stroke="#122337" stroke-width="7" fill="none" stroke-linecap="round"/>`;
export const hotline = {
  name: 'Алло, ви куди?',
  tag: 'Імпровізація · кожен за себе',
  size: '3+',
  min: 3,
  color: '#ffadd4',
  art: handset,
  meta: '84 000 пар ситуацій',
  description:
    'Один телефонує з проблемою, інший відповідає зовсім не звідти. Зрозумій обох за хвилину.',
  rules: [
    'Потрібні щонайменше троє гравців і ведучий. Протягом кола кожен один раз телефонує й один раз відповідає. Решта слухає в Discord.',
    'Прочитайте свої картки мовчки. Коли ведучий запустить 60 секунд, почніть розмову з «Алло!». Спробуйте вирішити проблему, навіть якщо співрозмовник каже щось дивне.',
    'Не називайте прямо предмет звернення, професію чи установу. Не читайте картку вголос. Ведучий може поставити таймер на паузу, додати час або завершити дзвінок.',
    'Після дзвінка співрозмовники вгадують чужу картку (+2), а слухачі — обидві (+1 за кожну). Оберіть по одному варіанту із шести.',
    'Якщо твою роль упізнало понад половину слухачів, які відповіли, отримуєш ще +1. Без відповідей слухачів бонусу немає. За пряме розкриття завдання ведучий може зняти бонус. За нічиєї перемога спільна.',
  ],
  screen,
};

export function callLength(cycles, count) {
  const total = cycles * count;
  const unit =
    total % 10 === 1 && total % 100 !== 11
      ? 'дзвінок'
      : [2, 3, 4].includes(total % 10) && ![12, 13, 14].includes(total % 100)
        ? 'дзвінки'
        : 'дзвінків';
  return `${cycles === 1 ? '1 коло' : cycles + ' кола'} · ${total} ${unit}`;
}
function screen({
  g,
  host,
  mine,
  nick,
  esc,
  next,
  form,
  button,
  timer,
  players,
}) {
  const part = g.speakers.indexOf(mine);
  const listener = part === -1;
  const offline = g.speakers.some(
    (id) => !g.players.some((p) => p.number === id && p.online),
  );
  const intro = `<div class="spread"><span class="kicker">Дзвінок ${g.round} / ${g.rounds}</span><small>${host ? 'Табло ведучого' : nick(mine)}</small></div>`;
  const speakers = g.speakers.map(
    (id, i) =>
      `<div class="lineUser ${i ? 'answering' : ''}"><small>${labels[i]}</small><strong>${nick(id)}</strong></div>`,
  );
  if (g.phase === 'result') {
    const final = g.round === g.rounds;
    const board = (g.standings ?? players)
      .slice()
      .sort((p, q) => (g.points[q.number] || 0) - (g.points[p.number] || 0));
    return (
      intro +
      `<div class="spread"><h2>Хто кому додзвонився?</h2>${final ? (host ? button('lobby', 'До лобі', 'primary') : '') : next('Наступний дзвінок')}</div>
    <div class="grid">${keys
      .map((key, i) => {
        const card = g.reveal[key],
          hit = g.hits[i],
          guess = g.ownGuess?.[key];
        const votes = g.listenerVotes ?? players.length - 2;
        const eligible = hit * 2 > votes;
        const revoked = !!g.revoked?.[i];
        return `<section class="panel ${i ? 'b' : 'a'}">${speakers[i]}<h3>${esc(card.text)}</h3>
        ${card.task ? `<p>${esc(card.task)}</p>` : ''}
        <small>${votes ? `Упізнали серед тих, хто відповів: ${hit} з ${votes}` : 'Слухачі не відповіли'} ${eligible ? (revoked ? '· бонус знято ведучим' : '· бонус +1') : ''}</small>
        ${
          host && eligible
            ? `<details id="review-${i}" class="ruling"><summary>Скоригувати результат</summary>
          <p>${i ? 'Названо установу або професію?' : 'Названо предмет звернення?'} Зміниться лише бонус за цю роль.</p>
          ${button(`adjust:${i}::${revoked}`, revoked ? 'Повернути бонус +1' : 'Зняти бонус −1', 'quiet')}</details>`
            : ''
        }
        ${guess ? `<div class="line">Твій вибір: ${esc(guess)} ${guess === card.text ? '✓ +' + (listener ? 1 : 2) : '✕'}</div>` : ''}</section>`;
      })
      .join('')}</div>
    <section class="panel"><h2>${final ? 'Фінал' : 'Рахунок'}</h2>${board.map(({ number: id }) => `<div class="spread line"><b>${g.points[id] === g.points[board[0].number] ? '★ ' : ''}${nick(id)}</b><span><small>+${g.earned[id] ?? 0} за дзвінок</small>　<strong class="gold">${g.points[id]}</strong></span></div>`).join('')}</section>`
    );
  }
  const ring = g.phase === 'ring',
    voting = g.phase === 'identify';
  const wave = `<div class="callWave" aria-hidden="true">${[7, 15, 26, 12, 37, 24, 15, 28, 9].map((height, i) => `<i style="height:${height}px;animation-delay:-${i * 0.16}s"></i>`).join('')}</div>`;
  const header = `<section class="panel callPanel ${g.phase}"><div class="callPair">${speakers[0]}${wave}${speakers[1]}</div>${timer}</section>`;
  if (voting) {
    const votes = `<p role="status">Відповіли: <span data-live-count="total">${g.count}</span> з ${players.length}</p>`;
    if (host)
      return (
        intro +
        header +
        `<section class="panel"><h2>Час вгадувати</h2>${votes}<progress max="${players.length}" value="${g.count}"></progress><p>Співрозмовники обирають одну картку, слухачі — дві. Поки що не розкривайте свої ролі.</p>${next('Відкрити картки')}</section>`
      );
    if (g.sent)
      return (
        intro +
        header +
        `<section class="panel"><h2>✓ Вибір прийнято</h2>${votes}Збережи інтригу до розкриття карток.</section>`
      );
    const questions = keys
      .map((key, i) =>
        g.choices[key]
          ? `<fieldset class="picks"><legend>${prompt[i]}</legend>${g.choices[key].map((text, j) => `<label><input required type="radio" name="${key}" value="${j}"><span>${esc(text)}</span></label>`).join('')}</fieldset>`
          : '',
      )
      .join('');
    return (
      intro +
      header +
      `<section class="panel">${votes}${form('identify', questions, 'Зафіксувати вибір')}</section>`
    );
  }
  const warning = offline
    ? `<div class="notice">Хтось зі співрозмовників не в мережі. Дочекайтеся повернення.${host ? button('redial', 'Змінити пару', 'quiet', g.players.filter((p) => p.online).length < 3) : ''}</div>`
    : '';
  if (host)
    return (
      intro +
      header +
      warning +
      `<section class="panel"><h2>${ring ? 'На зв’язку двоє' : 'Розмова триває'}</h2>
    <p>${ring ? 'Дайте обом час прочитати картки. За сигналом починає той, хто телефонує.' : 'Не підказуйте! Коли розмова закінчиться, відкрийте вибір відповідей.'}</p>
    ${next(ring ? 'Почати розмову' : 'До відгадування')}</section>`
    );
  if (listener)
    return (
      intro +
      header +
      warning +
      `<section class="panel"><h2>Ти слухаєш</h2>
    <p>${ring ? 'Зараз почнеться дзвінок.' : 'Слухай обох, але не втручайся.'} Запам’ятай деталі, щоб потім відповісти:</p>
    <div class="line">① ${prompt[0]}</div><div class="line">② ${prompt[1]}</div></section>`
    );
  return (
    intro +
    header +
    warning +
    `<section class="paper phoneSecret"><small>ТІЛЬКИ ДЛЯ ТЕБЕ · ${part ? 'ТИ ВІДПОВІДАЄШ' : 'ТИ ТЕЛЕФОНУЄШ'}</small><h2>${esc(g.secret.text)}</h2>${part ? esc(g.secret.task) : 'Спробуй вирішити цю проблему, не називаючи предмет звернення прямо.'}</section>
    <p>${ring ? 'Прочитай мовчки й дочекайся старту.' : part ? 'Відповідай так, ніби це звичайний клієнт.' : 'Починай з «Алло!». Говори так, наче номер правильний.'} Не називай установу чи професію. Не читай картку вголос.</p>`
  );
}
