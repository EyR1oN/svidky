const transitions = {
  doubleConfirm: 'Продовжити',
  lobby: 'Готовий грати',
  study: 'Я запам’ятав',
  talk: 'Передати слово',
  discussion: 'Завершити дискусію',
  hunt: 'До підозр',
  cards: 'Ми звірили картки',
  ring: 'Готовий до дзвінка',
  phone: 'Завершити дзвінок',
  chatting: 'Завершити чат',
  market: 'Пропустити голос за версію',
  brief: 'Готовий до торгів',
  result: 'Наступний раунд',
};
// Each instruction answers the player's current decision, not the whole game.
function instruction(g, me) {
  const n = me.number;
  const speaker = g.speakers?.indexOf(n) ?? -1;
  const roleMode = g.chatMode === 'roles';
  if (g.phase === 'lobby')
    return {
      witness:
        'Запам’ятай свої підказки. Потім разом із командою віднови справу з пам’яті.',
      parasite:
        'Розмовляйте в Discord. Спровокуй друга на таємну дію й викрий того, хто полює на тебе.',
      butterfly:
        'Розійдіться у два голосові канали за командами. Треба відновити три події з п’яти.',
      mind: 'Один відповідає чесно, решта пишуть від його імені. Потім шукайте оригінал.',
      auction:
        'Знайдіть винуватця за п’ять лотів. Купуйте докази за спільні монети команди.',
      exchange:
        'Мета — найбільший капітал. Спершу обмінюйтеся інформацією, потім купуйте й продавайте.',
      hotline:
        'Двоє розігрують дзвінок у Discord. Решта слухає й шукає прихований мотив.',
      chat: roleMode
        ? 'Вимкніть мікрофони. Пишіть під своїми ніками так, щоб друзі вгадали роль, але не всі.'
        : 'Вимкніть мікрофони. Пишіть під псевдонімами й спробуйте впізнати друзів.',
      twin: 'В одного з вас інше запитання. Відповідайте мовчки, потім пояснюйте вголос, не читаючи питання.',
      debate:
        'Оберіть тезу. Двоє сперечаються в Discord, інші оцінюють їхні аргументи.',
      wordtrap:
        'Один пояснює, інший відгадує. Решта ставить пастки на слова, які може сказати пара.',
      wordbid:
        'Двоє торгуються, хто пояснить слово коротше. Решта відгадує. Потім усі голосують, які відповіді зарахувати.',
      double:
        'Оповідач описує два слова в Discord. Кожен факт має підходити до обох. Решта мовчки записує здогадки.',
      opinion:
        'Кожен створює дилему, голосує й прогнозує вибір друзів. Після прогнозів усі побачать імена під відповідями.',
    }[g.mode];
  if (g.phase === 'result') {
    if (g.adminAdvance) {
      if (g.motion) return '';
      if (!g.canStart)
        return 'Для наступного раунду потрібно щонайменше троє онлайн.';
      if (n === g.admin) return '';
      const owner = g.players.find((p) => p.number === g.admin);
      return g.final
        ? 'Партію завершено. Повернути всіх у лобі може адміністратор.'
        : `Наступний раунд почне ${owner?.nick ?? 'адміністратор'}.`;
    }
    if (g.mode === 'opinion') return '';
    if (!g.shared) return 'Звірте бали.';
    if (g.canStart === false && !g.final)
      return 'Щоб продовжити, дочекайтеся підключення гравців. Повернення в лобі обнулить рахунок.';
    if (g.plan === 'lobby' || g.final)
      return 'Після спільного підтвердження всі повернуться в лобі, а рахунок обнулиться.';
    return 'Звірте бали й підтвердьте готовність до наступного раунду.';
  }
  if (g.mode === 'wordtrap' && g.plan === 'lobby')
    return 'Залишилося менше трьох гравців онлайн. Дочекайтеся повернення друзів, щоб не втратити рахунок.';
  if (g.mode === 'wordtrap' && g.plan === 'restart')
    return 'Хтось із пари від’єднався. Дочекайтеся повернення або разом підтвердьте нову роздачу.';
  if (
    !g.shared &&
    [
      'study',
      'talk',
      'ring',
      'pitch',
      'discussion',
      'discuss',
      'market',
      'trade',
    ].includes(g.phase)
  )
    return '';
  if (g.phase === 'pitch' && g.sent && g.topicVote == null)
    return 'Тезу додано. Тепер натисни на одну з тез, щоб проголосувати.';
  if (
    g.phase === 'review' &&
    Object.values(g.links).some((x) => x.target === n && x.decided)
  )
    return '';
  if (
    (g.sent && g.phase !== 'pitch') ||
    (g.phase === 'trade' && g.order) ||
    g.agreed ||
    g.ready?.includes(n)
  )
    return '';
  if (g.locked?.[me.team])
    return 'Команда вже назвала підозрюваного. Чекайте на розкриття справи.';
  switch (g.phase) {
    case 'opinionWrite':
      return 'Придумай два варіанти, які розділять друзів навпіл. За рівний поділ +5. Твій голос на бонус не впливає.';
    case 'opinionVote':
      return 'Обери за себе. Не підказуй друзям: після прогнозів кожен побачить, хто що вибрав.';
    case 'opinionForecast':
      return g.mySide
        ? 'Як проголосували інші? Пересунь межу між кружечками. Один кружечок — одна людина. Точний прогноз +5.'
        : 'Ти пропустив голосування. Далі побачиш вибір друзів.';
    case 'doubleChoose':
      return n === g.narrator
        ? 'Обери два слова, для яких придумаєш спільні факти. Не показуй екран.'
        : 'Слухай уважно. Треба вгадати два поняття за спільними підказками.';
    case 'doubleGuess':
      return n === g.narrator
        ? 'Ти пояснюєш. Наводь скільки завгодно фактів, але кожен має підходити до обох слів одночасно.'
        : 'Запиши здогадки одним рядком. Після розкриття всі побачать твій нік і відповідь.';
    case 'doubleJudge':
      return 'Оціни кожну відповідь, зокрема свою, якщо ти відгадував. 0 — жодного, 1 — одне, 2 — обидва. Враховуй синоніми й описки.';
    case 'doubleConfirm':
      return 'Це попередній рахунок. Обговоріть розбіжності, за потреби зміни свою оцінку й натисни «Продовжити».';
    case 'wordBids':
      if (n === g.bidder)
        return g.limit
          ? 'Зменш ставку або пасуй. Після пасу пояснює суперник.'
          : 'За скільки слів поясниш? Вибери від 1 до 10. Ставка 1 одразу виграє торги.';
      return speaker < 0
        ? 'Ти відгадуєш після торгів. Дочекайся підказки й не озвучуй свою версію.'
        : 'Зараз хід суперника. Не озвучуй таємне слово.';
    case 'wordHint':
      return n === g.giver
        ? `Напиши підказку українською через пробіл. Ліміт: ${g.limit}. Без спільного кореня, перекладу й підказок літерами.`
        : n === g.rival
          ? 'Спрогнозуй, чи відгадає більше половини. Правильний прогноз дає +1.'
          : 'Підказка з’явиться після прогнозу й пояснення. Відгадуватимеш разом з іншими.';
    case 'wordGuess':
      return speaker < 0
        ? 'Введи одну версію за +2. Не кажи її вголос. Після всіх відповідей голосуватимете разом.'
        : 'Решта вводить відповіді. Не підказуй. Потім ти теж голосуватимеш.';
    case 'wordVote':
      return 'Порівняй кожну відповідь із загаданим словом. Можна пробачити описку або прийняти синонім. Підтвердь усі рішення внизу.';
    case 'study':
      return 'Запам’ятай деталі без записів. Вони зникнуть за таймером або коли всі готові.';
    case 'talk':
      return g.talk.active === me.team
        ? `Ваша черга. Щоб завершити раніше, кожен у команді натискає «${g.talk.active === g.talk.first ? 'Передати слово' : 'Перейти до відповідей'}».`
        : 'Говорять суперники. Ваш таймер зараз не йде.';
    case 'answers':
      return g.options
        ? 'Вибери всі три відповіді за свою команду. Перехоплення необов’язкове. Підтвердь вибір унизу.'
        : '';
    case 'hunt':
      return 'Говоріть на спільну тему. Не проси ціль прямо виконати завдання. Стеж, хто намагається спровокувати тебе.';
    case 'suspect':
      return g.mode === 'parasite'
        ? 'Вкажи, хто провокував тебе і на що. За кожну правильну здогадку +1.'
        : 'Чия відповідь пасує до іншого запитання? Вибери одну людину.';
    case 'review':
      return 'Згадай розмову. Чи саме мисливець спонукав тебе до дії? Випадковий збіг не рахується.';
    case 'trap':
      return 'Вибери правдоподібну вигадку для чужої історії. Одна з двох потрапить до суперників.';
    case 'cards':
      return 'Перейдіть у голосовий канал своєї команди. Не показуйте картки суперникам.';
    case 'chain':
      return 'Навіть якщо ви вже домовилися голосом, кожен має надіслати свій порядок подій.';
    case 'compose':
      return n === g.focus
        ? 'Відповідай чесно від себе. Не читай відповідь уголос.'
        : 'Імітуй стиль гравця в центрі уваги. Пиши від першої особи, без підпису.';
    case 'recognize':
      return n === g.focus
        ? 'Дочекайся голосів, не підказуючи. Ти не голосуєш.'
        : 'Знайди справжню відповідь. За свою імітацію голосувати не можна.';
    case 'bid':
      return 'Кожен робить ставку. Рахується середня за порядком, з двох — менша. Платить лише переможець. 0 — пас.';
    case 'market':
      return g.lot === 4
        ? 'Останній лот. Звір докази з досьє й проголосуй зараз або відмовся від відповіді.'
        : 'Порівняй докази з досьє. Голос за версію може завершити торги команди. Не впевнений — чекай наступного лота.';
    case 'brief':
      return 'Перевір «Роль і ціль», звір документи з друзями. Поради добровільні. Купівля й продаж — на наступному етапі.';
    case 'trade':
      return (
        'У «Заявці» обери кількість за допомогою + і −. Підтвердь унизу навіть для пасу.' +
        (g.variant === 'blitz' ? ' Після сигналу без заявки — пас.' : '')
      );
    case 'ring':
      return speaker < 0
        ? 'Слухач. Дзвінок почнеться, коли обидва учасники готові. Тобі натискати нічого не треба.'
        : 'Мовчки прочитай картку й підтвердь готовність. Говоріть лише після старту таймера.';
    case 'phone':
      return speaker < 0
        ? 'Слухай виправдання. Після сигналу вибереш мотив.'
        : speaker === 0
          ? 'Озвуч претензію. Слухай відповідь і став уточнювальні запитання.'
          : 'Пояснюй вчинок уголос. Натякай на мотив, але не називай його прямо.';
    case 'identify':
      return speaker === 1
        ? 'Тепер мовчи. Інші вгадують твій мотив.'
        : 'Обери справжню причину вчинку й підтвердь вибір.';
    case 'chatting':
      return roleMode
        ? 'Пиши в образі, не називай роль. Після сигналу вгадуватимеш ролі друзів.'
        : 'Пиши в образі, не видавай себе. Після сигналу вгадуватимеш авторів.';
    case 'unmask':
      return roleMode
        ? 'Розгорни кожен профіль і вибери роль. Після останнього підтвердь усі відповіді.'
        : 'Зістав кожен псевдонім з одним другом. Імена не повторюються. Потім підтвердь вибір.';
    case 'respond':
      return 'Відповідай на своє запитання. Не зачитуй його, навіть коли пояснюватимеш відповідь.';
    case 'discuss':
      return n === g.speaking
        ? 'Твоя черга. Поясни відповідь у Discord, потім натисни «Я закінчив».'
        : g.order.indexOf(n) > g.order.indexOf(g.speaking)
          ? 'Слухай пояснення й став запитання. Коли настане твоя черга, з’явиться кнопка.'
          : 'Слухай інших. Після останнього пояснення ви голосуватимете за двійника.';
    case 'bonus':
      return n === g.odd
        ? 'Вибери запитання більшості. Навіть після викриття можна отримати +1.'
        : 'Не підказуй. Лише двійник відповідає на бонусне запитання.';
    case 'pitch':
      return g.topicVote != null
        ? '✓ Голос прийнято. До останнього голосу можна змінити вибір.'
        : 'Натисни тезу, за яку голосуєш. Можеш спершу запропонувати свою — за неї теж треба проголосувати.';
    case 'discussion':
      return speaker < 0
        ? 'Слухай обох. Потім оціниш оригінальність і силу аргументів.'
        : 'Сперечайтеся у Discord без таймера. Коли обоє закінчите, кожен підтверджує завершення.';
    case 'rate':
      return speaker < 0
        ? 'Постав чотири оцінки: по дві кожному. 1 — слабко, 5 — чудово.'
        : 'Ви завершили дискусію. Зараз голосують лише слухачі.';
    case 'planting':
      return speaker < 0
        ? g.mine
          ? 'Пастку збережено. Підтвердь готовність до перевірки.'
          : 'Напиши одну асоціацію. Збережи пастку, потім підтвердь готовність.'
        : 'Підтвердь готовність. Поки що не говори — мінери готують пастки.';
    case 'inspectTraps':
      return speaker < 0
        ? 'Перевір список мовчки. Після кожної зміни знову підтвердь готовність.'
        : 'Підтвердь готовність. Починайте говорити лише після появи таймера.';
    case 'explaining':
      return speaker < 0
        ? 'Не переривай розмову. Позначки бачать лише мінери.'
        : 'Пастка спрацює, якщо хтось із вас скаже заміноване слово до відгадки.';
    case 'trapVote':
      return 'Чи прозвучала правильна відповідь до сигналу? Потрібно більше «Так», ніж «Ні».';
  }
}

export function stageGuide(g, me, esc) {
  if (!me || g.legacy || g.standby || g.paused || g.skippedTurn || g.motion)
    return '';
  const cue = instruction(g, me);
  if (!cue) return '';
  const jump =
    g.canAgree &&
    ['result', 'brief', 'cards', 'doubleConfirm'].includes(g.phase)
      ? '<a href="#readyStep">До готовності ↓</a>'
      : '';
  return `<div class="stageGuide" role="status">${esc(cue)} ${jump}</div>`;
}
export const boardLink = (code) => `${location.origin}/?board=${code}`;
export function showBoard(code) {
  return `<a class="boardLink" target="_blank" rel="noopener" href="${boardLink(code)}">Відкрити табло ↗</a>`;
}
export function adminMenu(g, room, button, esc) {
  const player = g.shared && g.me === g.admin;
  const admin = player || g.host;
  const active = !['result', 'lobby'].includes(g.phase);
  const ctrl = (key, text, style = 'quiet') =>
    button('control:' + key, text, style);
  const owner = g.players.find((p) => p.number === g.admin);
  const timer = (g.timer && !g.suggested) || g.phase === 'talk';
  const quick =
    (player || (g.handover && !g.paused)) && active
      ? ctrl(
          g.paused ? 'resume' : 'pause',
          g.paused ? '▶ Продовжити' : 'Ⅱ Пауза',
          g.paused ? 'primary' : 'quiet',
        )
      : '';
  const players = g.players.filter((p) => p.number !== g.admin);
  const canAdvance =
    player &&
    !g.adminAdvance &&
    !g.motion &&
    !g.final &&
    g.plan !== 'lobby' &&
    g.plan !== 'restart' &&
    (active ? g.phase !== 'doubleConfirm' : g.phase === 'result' && g.canStart);
  const skipLabel =
    {
      result: 'Наступний раунд',
      talk: 'Завершити час команди',
      wordBids: 'Зарахувати пас',
      discuss: 'Завершити всі пояснення',
      doubleChoose: 'Пропустити раунд без балів',
      wordVote: 'Завершити голосування',
      trapVote: 'Завершити голосування',
    }[g.phase] ?? 'Завершити етап';
  const maySkip = (n) =>
    g.pending?.includes(n) &&
    !g.paused &&
    !(
      g.mode === 'wordtrap' &&
      g.phase !== 'trapVote' &&
      g.speakers?.includes(n)
    );
  const peers = players
    .map((p) => {
      const name = esc(p.nick);
      return `<div class="line spread"><b>${name}${p.online ? '' : ' · офлайн'}${g.pending?.includes(p.number) ? ' · чекаємо' : ''}</b><div>
   ${
     admin
       ? `${p.online ? ctrl('transfer:' + p.number, 'Передати') : ''} ${maySkip(p.number) ? ctrl('skipPlayer:' + p.number, 'Пропустити') : ''} ${button('control:kick:' + p.number, 'Виключити', 'quiet danger')}`
       : p.online
         ? button(
             'elect:' + p.number,
             g.election === p.number ? '✓ Скасувати голос' : 'Обрати',
             'quiet',
           )
         : ''
   }</div></div>`;
    })
    .join('');
  return `<div class="controlStrip">${quick}${active && timer && player ? ctrl('extend', '+30 с') : ''}<details id="${g.host ? 'menu' : 'roomTools'}"><summary>${admin ? (player && active ? 'Керування' : 'Керування кімнатою') : `Адмін: ${esc(owner?.nick ?? '—')} · Змінити`}</summary>
    ${
      admin
        ? `<div class="roomActions">
      ${player && g.phase === 'lobby' && g.canStart ? ctrl('start', 'Почати без очікування') : ''}
      ${player && g.phase === 'discuss' && !g.paused ? ctrl('speaker', 'Пропустити промовця') : ''}
      ${player && g.phase === 'pitch' && !g.paused ? ctrl('reroll', 'Інша теза') : ''}
      ${player && g.motion ? ctrl('cancelVote', 'Скасувати голосування') : ''}
      ${canAdvance ? ctrl('skip', skipLabel) : ''}
      ${player && active && g.canRestart ? ctrl('restart', 'Переграти раунд') : ''}
      ${g.phase !== 'lobby' && !(g.adminAdvance && g.final && !g.motion) ? button('lobby', 'Повернути всіх у лобі', 'quiet') : ''}
    </div>${active && g.canRestart === false ? '<p>Для перегравання бракує гравців онлайн. Можна зачекати на паузі.</p>' : ''}<h3>Учасники</h3>${
      g.pending?.length
        ? `<small>Чекаємо: ${g.players
            .filter((x) => g.pending.includes(x.number))
            .map((x) => esc(x.nick))
            .join(', ')}</small>`
        : ''
    }`
        : `<p>Якщо адміністратор відійшов, оберіть іншого. Потрібно голосів: ${Math.floor(g.voters / 2) + 1} з ${g.voters}. За тебе: ${g.support}.</p>`
    }
    ${peers || '<p>Інших гравців ще немає.</p>'}
    <details id="boardTools"><summary>Табло для глядачів</summary>
    <p>Лише перегляд, без приватних карток. Гравцям достатньо власного екрана.</p>
    ${showBoard(room)} ${button('copyBoard', 'Копіювати посилання на табло', 'quiet full')}</details>
    ${g.host && g.replay ? button('lobby', 'Обнулити рахунок', 'quiet') : ''}
    ${admin ? button('close', 'Закрити кімнату для всіх', 'quiet full danger') : ''}
  </details></div>
  ${g.handover ? '<p class="notice">Адміністратор офлайн. Якщо за 20 секунд не повернеться, права отримає інший гравець.</p>' : ''}
  ${g.paused ? '<div role="status" class="notice">Гра на паузі. Час збережено.</div>' : ''}`;
}
export function groupControls(g, button, esc) {
  if (
    !g.shared ||
    g.board ||
    g.paused ||
    g.mode === 'wordtrap' ||
    g.skippedTurn
  )
    return '';
  if (g.motion) {
    const m = g.motion;
    return `<section class="panel"><h3>Спільне рішення</h3><p>${esc(m.title)}</p>
   <p>За: ${m.yes} · Проти: ${m.no} · Усього: ${m.total}</p>
   ${m.mine === undefined ? 'Голосують інші учасники.' : `<div class="row">${button('ruleVote:yes', 'За', m.mine === true ? 'primary' : 'quiet')}${button('ruleVote:no', 'Проти', m.mine === false ? 'primary' : 'quiet')}</div>`}</section>`;
  }
  if (!g.canAgree) return '';
  const { done, total } = g.progress;
  const label = g.final
    ? 'Знову в лобі'
    : g.phase === 'talk' && g.talk.active !== g.talk.first
      ? 'Перейти до відповідей'
      : g.phase === 'market' && g.lot === 4
        ? 'Без версії'
        : transitions[g.phase];
  let note = 'Коли всі готові, гра продовжиться.';
  if (g.canStart === false) {
    note =
      ['witness', 'auction', 'butterfly'].includes(g.mode) ||
      g.variant === 'teams'
        ? 'Потрібно по двоє онлайн у кожній команді.'
        : `Потрібно щонайменше ${['parasite', 'opinion'].includes(g.mode) ? 4 : 3} гравців онлайн.`;
  } else if (g.final) note = 'Після згоди всіх рахунок обнулиться.';
  else if (g.phase === 'doubleConfirm')
    note = 'Після згоди всіх зарахуємо бали. Зміна балів скине підтвердження.';
  else if (g.phase === 'market')
    note = 'Пропуск не блокує рішення команди. Рахуються лише подані голоси.';
  else if (g.phase === 'talk') note = 'Підтверджує лише команда, що говорить.';
  else if (g.phase === 'discussion' || g.phase === 'ring')
    note = 'Потрібне підтвердження обох учасників.';
  else if (g.timer && !g.suggested)
    note = 'Можна завершити раніше за згодою всіх.';
  return `<div class="consensus" id="readyStep"><small role="status">Готові: <span data-live-count="ready">${done}</span> з ${total} · ${note}</small>${button('agree', g.agreed ? '✓ Готовий · скасувати' : label, g.agreed ? 'quiet full' : 'primary full', g.canStart === false)}</div>`;
}
export function controlMessage(g, cmd, n) {
  if (cmd === 'skip' && g.adminAdvance && !g.final) return { command: 'skip' };
  const target = g.players.find((p) => p.number === +n)?.nick;
  const confirmText = {
    transfer: `Передати керування гравцю «${target}»? Ти втратиш права адміністратора.`,
    kick: `Виключити «${target}» з кімнати?`,
    skipPlayer:
      g.phase === 'doubleConfirm'
        ? `Не чекати на підтвердження від «${target}»? Зроби це, лише якщо гравець відійшов.`
        : `Пропустити відповідь «${target}» лише на цьому етапі? На наступному можна буде грати знову.`,
    start: 'Почати з гравцями онлайн, не чекаючи всіх підтверджень?',
    skip: g.final
      ? 'Обнулити рахунок і повернутися в лобі?'
      : g.phase === 'result'
        ? 'Почати наступний раунд без решти підтверджень?'
        : `${
            g.pending?.length
              ? 'Ще чекаємо: ' +
                g.players
                  .filter((p) => g.pending.includes(p.number))
                  .map((p) => p.nick)
                  .join(', ') +
                '.\n'
              : ''
          }Завершити зараз? Врахуємо лише вже подані відповіді.`,
    restart:
      g.mode === 'opinion'
        ? g.phase === 'opinionWrite'
          ? 'Почати збір дилем заново? Дилеми цього кола буде видалено.'
          : 'Заново проголосувати за цю дилему? Поточні голоси й прогнози буде скасовано. Решта дилем і бали збережуться.'
        : 'Переграти цей раунд? Нові картки замінять поточні. Рахунок попередніх раундів збережеться.',
    cancelVote: 'Закрити голосування без зміни балів?',
  };
  if (confirmText[cmd] && !confirm(confirmText[cmd])) return;
  return { command: cmd, number: +n, index: +n };
}
