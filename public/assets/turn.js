// Shared navigation uses only public phase names. The private action below
// is derived from the recipient's view, never from another player's card.
const paths = {
  witness: ['study', 'talk', 'answers'],
  parasite: ['hunt', 'suspect', 'review'],
  butterfly: ['trap', 'cards', 'chain'],
  mind: ['compose', 'recognize'],
  auction: ['bid', 'market'],
  exchange: ['brief', 'trade'],
  hotline: ['ring', 'phone', 'identify'],
  chat: ['chatting', 'unmask'],
  twin: ['respond', 'discuss', 'suspect', 'bonus'],
  debate: ['pitch', 'discussion', 'rate'],
  wordtrap: ['planting', 'inspectTraps', 'explaining', 'trapVote'],
  wordbid: ['wordBids', 'wordHint', 'wordGuess', 'wordVote'],
  double: ['doubleChoose', 'doubleGuess', 'doubleJudge', 'doubleConfirm'],
  opinion: ['opinionWrite', 'opinionVote', 'opinionForecast'],
  echo: ['echoHint', 'echoReply', 'echoVote'],
};

const labels = {
  study: 'Пам’ять',
  talk: 'Допит',
  answers: 'Відповіді',
  hunt: 'Полювання',
  suspect: 'Підозри',
  review: 'Перевірка',
  trap: 'Пастка',
  cards: 'Обговорення',
  chain: 'Ланцюг',
  compose: 'Відповіді',
  recognize: 'Голосування',
  bid: 'Ставки',
  market: 'Обмін',
  brief: 'Переговори',
  trade: 'Торги',
  ring: 'Картки',
  phone: 'Дзвінок',
  identify: 'Мотив',
  chatting: 'Переписка',
  unmask: 'Голосування',
  respond: 'Відповіді',
  discuss: 'Пояснення',
  bonus: 'Бонус',
  pitch: 'Вибір теми',
  discussion: 'Дискусія',
  rate: 'Журі',
  planting: 'Пастки',
  inspectTraps: 'Перевірка',
  explaining: 'Пояснення',
  trapVote: 'Голосування',
  wordBids: 'Дуель',
  wordHint: 'Підказка',
  wordGuess: 'Відгадка',
  wordVote: 'Перевірка',
  doubleChoose: 'Вибір пари',
  doubleGuess: 'Пояснення',
  doubleJudge: 'Оцінки',
  doubleConfirm: 'Згода',
  opinionWrite: 'Дилеми',
  opinionVote: 'Вибір',
  opinionForecast: 'Прогноз',
  echoHint: 'Підказка',
  echoReply: 'Ілюстрації',
  echoVote: 'Вибір',
};

function steps(g) {
  // The writing phase only occurs before the first dilemma of each circle.
  const path = paths[g.mode] ?? [];
  return g.mode === 'opinion' && g.position > 1 ? path.slice(1) : path;
}

export function pathGuide(g) {
  const path = steps(g);
  if (!path.length || g.legacy) return '';
  return `<ol class="roundPath" aria-label="${g.mode === 'auction' ? 'Хід лота' : 'Хід раунду'}">${path
    .map(
      (phase) =>
        `<li ${phase === g.phase ? 'aria-current="step"' : ''}>${labels[phase]}</li>`,
    )
    .join('')}</ol>`;
}

export function turnBar(g, button) {
  const path = steps(g);
  const i = path.indexOf(g.phase);
  if (i < 0) return '';
  const admin = g.admin === g.me;
  const timed = (g.timer && !g.suggested) || g.phase === 'talk';
  const controls =
    admin || (g.handover && !g.paused)
      ? `${admin && timed ? button('control:extend', '+30 с', 'quiet') : ''}
     ${button(g.paused ? 'control:resume' : 'control:pause', g.paused ? '▶ Продовжити' : 'Ⅱ Пауза', g.paused ? 'primary' : 'quiet')}`
      : '';
  const title =
    g.mode === 'auction' && g.lot !== undefined
      ? `Лот ${g.lot + 1}/5`
      : `Етап ${i + 1}/${path.length}`;
  const answered =
    !g.skippedTurn &&
    !g.standby &&
    !g.paused &&
    ((g.sent && g.phase !== 'pitch') ||
      (g.phase === 'trade' && g.order) ||
      (g.phase === 'answers' && !g.options) ||
      (g.phase === 'review' &&
        Object.values(g.links).some((x) => x.target === g.me && x.decided)));
  const next =
    g.phase === 'market' && g.lot < 4
      ? 'новий лот або підсумки'
      : (labels[path[i + 1]] ?? 'Підсумки');
  const timer = g.timer
    ? `<div class="playerClock ${g.suggested ? 'suggested' : ''}"><span class="clock" id="clock" role="timer"></span><small id="timeNote"></small></div>`
    : '';
  return `<div class="turnBar">
    <div class="stepLabel">${answered ? `<span class="sentFlag">✓ Готово</span> Далі: ${next}` : `<span>${title}</span> ${labels[g.phase]}`}</div>
    ${timer}${controls}</div>`;
}

// Short, role-specific verbs rather than a second copy of the rules.
export function task(g, me) {
  const n = me.number;
  const side = g.speakers?.indexOf(n) ?? -1;
  if (g.paused) return 'Гра на паузі';
  if (g.skippedTurn) return 'Ти пропускаєш цей етап';
  if (g.standby) return 'Очікування раунду';
  if (g.motion) return 'Спільне рішення';
  if (g.phase === 'result') return g.final ? 'Фінал' : 'Результати раунду';
  if (g.phase === 'lobby') return 'Лобі';
  if (g.plan === 'lobby' || g.plan === 'restart') return 'Чекаємо на гравців';
  if (g.locked?.[me.team]) return 'Версію команди прийнято';
  switch (g.phase) {
    case 'study':
      return 'Запам’ятай підказки';
    case 'talk':
      return g.talk.active === me.team
        ? 'Ваша черга говорити'
        : 'Черга суперників';
    case 'answers':
      return 'Розгадай свою справу';
    case 'hunt':
      return 'Ти — мисливець';
    case 'suspect':
      return g.mode === 'parasite' ? 'Хто на тебе полював?' : 'Хто двійник?';
    case 'review':
      return 'Перевір місію мисливця';
    case 'trap':
      return 'Вибери пастку суперникам';
    case 'cards':
      return 'Звір картки з командою';
    case 'chain':
      return 'Склади ланцюг';
    case 'compose':
      return n === g.focus ? 'Відповідай від себе' : 'Зімітуй відповідь друга';
    case 'recognize':
      return n === g.focus
        ? 'Твою відповідь шукають'
        : 'Знайди справжню відповідь';
    case 'bid':
      return 'Зроби ставку за доказ';
    case 'market':
      return g.lot === 4 ? 'Останній шанс' : 'Відповісти чи зачекати?';
    case 'brief':
      return 'Зістав документи й чутки';
    case 'trade':
      return 'Подай одну заявку';
    case 'ring':
      return side === 0
        ? 'Ти звинувачуєш'
        : side === 1
          ? 'Ти виправдовуєшся'
          : 'Ти слухаєш';
    case 'phone':
      return side === 0
        ? 'Починай допит'
        : side === 1
          ? 'Виправдовуйся'
          : 'Слухай і шукай мотив';
    case 'identify':
      return side === 1 ? 'Твій мотив відгадують' : 'Який був мотив?';
    case 'chatting':
      return 'Пиши в образі';
    case 'unmask':
      return g.chatMode === 'roles' ? 'Хто яку роль грав?' : 'Хто є хто?';
    case 'respond':
      return 'Дай коротку відповідь';
    case 'discuss':
      return g.speaking === n
        ? 'Твоя черга пояснювати'
        : `Пояснює ${g.players.find((p) => p.number === g.speaking)?.nick ?? 'гравець'}`;
    case 'bonus':
      return n === g.odd ? 'Ти — двійник!' : 'Двійник відгадує запитання';
    case 'pitch':
      return g.topicVote == null ? 'Обери тезу' : 'Голос прийнято';
    case 'discussion':
      return side < 0
        ? 'Ти в журі'
        : g.sides?.[side] === 'За'
          ? 'Ти за · захищай тезу'
          : 'Ти проти · спростовуй тезу';
    case 'rate':
      return side < 0 ? 'Оціни обох ораторів' : 'Чекаємо на журі';
    case 'planting':
      return side < 0
        ? g.mine
          ? 'Підтвердь пастку'
          : 'Ти мінер · постав пастку'
        : side === 0
          ? 'Ти пояснюєш'
          : 'Ти відгадуєш';
    case 'inspectTraps':
      return side < 0 ? 'Перевір пастки' : 'Чекаємо на мінерів';
    case 'explaining':
      return side < 0
        ? 'Позначай почуті пастки'
        : side === 0
          ? 'Пояснюй уголос'
          : 'Відгадуй уголос';
    case 'trapVote':
      return 'Пара відгадала слово?';
    case 'wordBids':
      return n === g.bidder
        ? 'Твоя ставка'
        : side < 0
          ? 'Дочекайся підказки'
          : 'Хід суперника';
    case 'wordHint':
      return n === g.giver
        ? 'Твоя підказка'
        : n === g.rival
          ? 'Зроби прогноз'
          : 'Підказку готують';
    case 'wordGuess':
      return side < 0 ? 'Відгадай слово' : 'Чекаємо на версії';
    case 'wordVote':
      return 'Які відповіді зарахувати?';
    case 'doubleChoose':
      return n === g.narrator ? 'Обери два слова' : 'Оповідач обирає пару';
    case 'doubleGuess':
      return n === g.narrator ? 'Опиши обидва слова' : 'Відгадай два слова';
    case 'doubleJudge':
      return 'Оціни кожну відповідь';
    case 'doubleConfirm':
      return 'Звірте бали разом';
    case 'echoHint':
      return n === g.author ? 'Загадай картку' : 'Роздивись свої картки';
    case 'echoReply':
      return n === g.author ? 'Друзі підбирають картки' : 'Відповідай карткою';
    case 'echoVote':
      return n === g.author ? 'Знайди своє відлуння' : 'Знайди картку автора';
    case 'opinionWrite':
      return 'Придумай дилему';
    case 'opinionVote':
      return 'Що обираєш ти?';
    case 'opinionForecast':
      return g.mySide ? 'Що обрали інші?' : 'Чекаємо на прогнози';
  }
}
