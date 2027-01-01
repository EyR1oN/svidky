import { task } from './turn.js';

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
      echo: 'Автор дає натяк до своєї картинки. Решта відповідає картками. Якщо в галереї ви виберете одне одного, отримаєте по +2.',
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
    return '';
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
    (g.agreed && g.phase === 'market')
  )
    return '';
  if (g.locked?.[me.team])
    return 'Команда вже назвала підозрюваного. Чекайте на розкриття справи.';
  switch (g.phase) {
    case 'echoHint':
      return n === g.author
        ? 'Обери картку й напиши натяк. Спробуй зробити так, щоб тебе впізнала рівно одна людина.'
        : `${g.people.find((p) => p.number === g.author).nick} готує натяк. Лупа збільшує картку.`;
    case 'echoReply':
      return 'Додай ілюстрацію до натяку. Чи вдасться тобі переконати друзів, що саме з неї все почалося?';
    case 'echoVote':
      return n === g.author
        ? 'Яка чужа картка найкраще передає твій задум? За взаємний вибір обом +2.'
        : 'За влучання +2. Якщо ви з кимось оберете одне одного, обом ще +2.';
    case 'opinionWrite':
      return 'За рівний поділ друзів отримаєш +5. Твій голос на бонус не впливає.';
    case 'opinionVote':
      return 'Голосуй мовчки. Імена відкриються після прогнозів.';
    case 'opinionForecast':
      return g.mySide
        ? 'Пересунь межу. Кружечок — один чужий голос. Точно вгадаєш — отримаєш +5.'
        : 'Ти пропустив голосування. Далі побачиш вибір друзів.';
    case 'doubleChoose':
      return n === g.narrator
        ? 'Знайди несподівану пару, яку можна описати тими самими фактами.'
        : 'Спробуй вгадати обидва поняття за спільними підказками.';
    case 'doubleGuess':
      return n === g.narrator
        ? 'Говори вголос. Кожен факт має підходити до обох слів одночасно.'
        : 'Запиши здогадки одним рядком. Після розкриття всі побачать твою відповідь.';
    case 'doubleJudge':
      return 'Скільки різних понять вгадано? Враховуй синоніми й описки.';
    case 'doubleConfirm':
      return 'Можеш змінити свою оцінку. Потім підтвердь спільний рахунок.';
    case 'wordBids':
      if (n === g.bidder)
        return g.limit
          ? 'Запропонуй менше слів або передай пояснення супернику.'
          : 'Вибери ліміт слів. Ставка 1 одразу виграє торги.';
      return speaker < 0
        ? 'Двоє торгуються за право пояснювати. Ти відгадуватимеш.'
        : 'Не озвучуй таємне слово.';
    case 'wordHint':
      return n === g.giver
        ? 'Пиши українською через пробіл. Без спільного кореня, перекладу чи підказок літерами.'
        : n === g.rival
          ? 'Спрогнозуй, чи відгадає більше половини. Правильний прогноз дає +1.'
          : 'Підказка з’явиться після прогнозу й пояснення. Відгадуватимеш разом з іншими.';
    case 'wordGuess':
      return speaker < 0
        ? 'Напиши одну версію, не кажи її вголос. За влучання +2.'
        : 'Решта вводить відповіді. Не підказуй. Потім ти теж голосуватимеш.';
    case 'wordVote':
      return 'Оціни кожну версію. Можна прийняти синонім чи пробачити описку.';
    case 'study':
      return 'Читай мовчки, без записів. Картки зникнуть за таймером або коли всі готові.';
    case 'talk':
      return g.talk.active === me.team
        ? 'Перекажіть підказки з пам’яті. Визначте, хто, де і що трапилося.'
        : 'Слухайте суперників. За кожну правильну відповідь у їхній справі — +1.';
    case 'answers':
      return g.options
        ? 'Дай три відповіді у своїй справі. За кожне влучання в чужій — ще +1.'
        : '';
    case 'hunt':
      return 'Підштовхни ціль до дії без прямого прохання. Помічай, хто полює на тебе.';
    case 'suspect':
      return g.mode === 'parasite'
        ? 'Вибери людину й місію. Кожна правильна здогадка дає +1.'
        : 'Чия відповідь пасує до іншого запитання? Вибери одну людину.';
    case 'review':
      return 'Чи саме мисливець спонукав тебе до дії? Випадковий збіг не рахується.';
    case 'trap':
      return 'Яка вигадана подія найкраще впишеться в їхню історію?';
    case 'cards':
      return 'У каналі своєї команди звірте п’ять літер і відкиньте дві хибні події.';
    case 'chain':
      return 'Вибери три літери в порядку подій. Кожен голосує окремо.';
    case 'compose':
      return n === g.focus
        ? 'Напиши чесно, але не читай уголос. Друзі імітують твій стиль.'
        : 'Пиши від першої особи, без підпису. Спробуй видати відповідь за оригінал.';
    case 'recognize':
      return n === g.focus
        ? 'Дочекайся голосів, не підказуючи. Ти не голосуєш.'
        : 'За правильний вибір +2. Свою імітацію обирати не можна.';
    case 'bid':
      return 'Команді зарахують середню за порядком ставку, з двох — меншу. Нуль означає пас.';
    case 'market':
      return g.lot === 4
        ? 'Звір докази з досьє. Після цього лота змінити версію вже не вийде.'
        : 'Звір докази з досьє. Якщо команда обере версію, її торги завершаться.';
    case 'brief':
      return 'Вивчи документи й виріши, чи дати пораду. Купівля й продаж — далі.';
    case 'trade':
      return (
        'Плюс купує, мінус продає. Щоб пасувати, підтвердь нулі.' +
        (g.variant === 'blitz' ? ' Після сигналу без заявки — пас.' : '')
      );
    case 'ring':
      return speaker < 0
        ? 'Пара читає картки. Після дзвінка ти вгадуватимеш мотив.'
        : 'Прочитай картку мовчки. Говори лише після старту таймера.';
    case 'phone':
      return speaker < 0
        ? 'Не втручайся до голосування. Звертай увагу на натяки.'
        : speaker === 0
          ? 'Озвуч претензію. Слухай відповідь і став уточнювальні запитання.'
          : 'Натякай на мотив, не називаючи його. Нехай вгадає більшість, але не всі.';
    case 'identify':
      return speaker === 1
        ? 'Тепер мовчи. Інші вгадують твій мотив.'
        : `Обери причину вчинку. За влучання +${speaker === 0 ? 2 : 1}.`;
    case 'chatting':
      return roleMode ? 'Не називай свою роль прямо.' : 'Приховуй своє ім’я.';
    case 'unmask':
      return roleMode
        ? 'Відкрий кожен профіль і вибери роль за репліками.'
        : 'Зістав псевдоніми з гравцями. Кожне ім’я можна вибрати лише раз.';
    case 'respond':
      return 'У когось інше запитання. Не читай своє вголос.';
    case 'discuss':
      return n === g.speaking
        ? 'Поясни відповідь уголос, не переказуючи запитання.'
        : g.order.indexOf(n) > g.order.indexOf(g.speaking)
          ? 'Слухай пояснення й став запитання. Коли настане твоя черга, з’явиться кнопка.'
          : 'Слухай інших. Після останнього пояснення ви голосуватимете за двійника.';
    case 'bonus':
      return n === g.odd
        ? 'Вибери запитання більшості. Навіть після викриття можна отримати +1.'
        : 'Не підказуй. Лише двійник відповідає на бонусне запитання.';
    case 'pitch':
      return g.topicVote != null
        ? 'Можеш змінити вибір, поки не проголосували всі.'
        : 'Натисни тезу або спершу додай свою. Виграє найпопулярніша.';
    case 'discussion':
      return speaker < 0
        ? 'Слухай обох. Потім оціниш оригінальність і силу аргументів.'
        : 'Дискутуйте вголос без таймера. Наприкінці обоє підтвердьте завершення.';
    case 'rate':
      return speaker < 0
        ? 'Постав чотири оцінки: по дві кожному. 1 — слабко, 5 — чудово.'
        : 'Ви завершили дискусію. Зараз голосують лише слухачі.';
    case 'planting':
      return speaker < 0
        ? g.mine
          ? 'Коли всі будуть готові, мінери разом перевірять список.'
          : 'Яку асоціацію скаже пара? Не бери універсальні слова на кшталт «це».'
        : 'Підтвердь готовність, але поки мовчи. Спершу мінери перевірять пастки.';
    case 'inspectTraps':
      return speaker < 0
        ? 'Вилучіть усі копії повторів і слова з помилками. Після змін знову підтвердьте готовність.'
        : 'Підтвердь готовність. Починайте говорити лише після появи таймера.';
    case 'explaining':
      return speaker < 0
        ? 'Слухай обох до відгадки. Позначку можна скасувати.'
        : speaker === 0
          ? 'Не називай слово, його частини чи переклад. Уникай пасток.'
          : 'Називай версії. Твої слова теж можуть активувати пастки.';
    case 'trapVote':
      return 'Чи прозвучала відгадка до сигналу? Пастки гра врахує окремо.';
  }
}

export function stageGuide(g, me, esc) {
  if (!me || g.legacy || g.standby || g.paused || g.skippedTurn || g.motion)
    return '';
  if (
    g.phase !== 'lobby' &&
    g.phase !== 'result' &&
    (g.ready?.includes(me.number) ||
      (g.agreed && ['ring', 'discussion', 'doubleConfirm'].includes(g.phase)))
  )
    return `<div class="stageGuide done"><h1>✓ Готовність підтверджено</h1><p>Чекаємо на інших. Ще можна скасувати.</p></div>`;
  const cue = instruction(g, me);
  if (!cue) return '';
  if (!g.shared || ['lobby', 'result'].includes(g.phase))
    return `<p class="stageGuide simple">${esc(cue)}</p>`;
  const jump =
    g.phase === 'brief' && g.canAgree
      ? ' <a href="#readyStep">До готовності ↓</a>'
      : '';
  return `<div class="stageGuide"><h1>${esc(task(g, me))}</h1>
    <p ${g.phase === 'talk' || g.phase === 'study' ? 'id="instruction"' : ''}>${esc(cue)}${jump}</p></div>`;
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
      echoHint: 'Пропустити раунд без балів',
      echoReply: 'Завершити збір карток',
      echoVote: 'Розкрити вибір',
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
  return `<details id="${g.host ? 'menu' : 'roomTools'}">
    <summary aria-label="Кімната · ${admin ? 'керування' : 'учасники та вибір адміністратора'}${g.reports ? ' · є скарги' : ''}">Кімната ${g.reports ? '!' : ''}<span aria-hidden="true">⌄</span></summary>
    <div class="roomSheet"><div class="spread"><h2>Кімната ${room}</h2>${button('dismissTools', 'Згорнути', 'quiet')}</div>
    <p>${admin ? 'Ти адміністратор' : `Адміністратор: ${esc(owner?.nick ?? '—')}`}</p>
    ${
      g.reports
        ? `<details id="reports"><summary>Скарги · ${g.reports.length}</summary>
          ${g.reports.map((r) => `<p>${r.round ? 'Раунд ' + r.round : 'Лобі'} · <b>${esc(r.subject)}</b>: ${esc(r.reason)}</p>`).join('')}
          <p>Перевір ситуацію. За потреби виключи учасника зі списку нижче.</p>
          ${ctrl('dismissReports', 'Позначити як розглянуті')}</details>`
        : ''
    }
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
    ${g.canReport !== undefined ? button('reportIssue', g.canReport ? 'Повідомити про порушення' : 'Скаргу надіслано', 'quiet full', !g.canReport) : ''}
    ${g.host && g.replay ? button('lobby', 'Обнулити рахунок', 'quiet') : ''}
    ${!g.host ? button('leave', 'Вийти з кімнати', 'quiet full') : ''}
    ${admin ? button('close', 'Закрити кімнату для всіх', 'quiet full danger') : ''}
    </div></details>`;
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
  let note =
    g.phase === 'lobby' ? 'Гра почнеться, коли всі будуть готові.' : '';
  if (g.canStart === false) {
    note =
      ['witness', 'auction', 'butterfly'].includes(g.mode) ||
      g.variant === 'teams'
        ? 'Потрібно по двоє онлайн у кожній команді.'
        : `Для старту потрібно щонайменше ${['parasite', 'opinion'].includes(g.mode) ? 4 : 3} онлайн.`;
  } else if (g.final) note = 'Після згоди всіх рахунок обнулиться.';
  else if (g.phase === 'doubleConfirm')
    note = 'Після згоди всіх зарахуємо бали. Зміна балів скине підтвердження.';
  else if (g.phase === 'market')
    note = 'Пропуск не блокує рішення команди. Рахуються лише подані голоси.';
  else if (g.phase === 'talk') note = 'Підтверджує лише команда, що говорить.';
  else if (g.phase === 'discussion' || g.phase === 'ring')
    note = 'Потрібне підтвердження обох учасників.';
  else if (g.phase === 'brief') note = 'Давати пораду необов’язково.';
  else if (g.timer && !g.suggested)
    note = 'Можна завершити раніше за згодою всіх.';
  const optional = ['phone', 'chatting', 'hunt', 'market'].includes(g.phase);
  const text = g.agreed ? '✓ Готовий · скасувати' : label;
  return `<div class="consensus${optional ? ' optional' : ''}${g.phase === 'brief' ? ' afterAdvice' : ''}" id="readyStep">
    <small role="status"><b>Готові: <span data-live-count="ready">${done}</span> з ${total}</b>${note ? ' · ' + note : ''}</small>
    ${button('agree', text, g.agreed || optional ? 'quiet full' : 'primary full', g.canStart === false)}</div>`;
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
