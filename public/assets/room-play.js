const transitions = {
  lobby: 'Готовий грати',
  study: 'Я запам’ятав',
  talk: 'Передати слово',
  discussion: 'Завершити дискусію',
  hunt: 'До підозр',
  cards: 'Ми звірили картки',
  ring: 'Готовий до дзвінка',
  phone: 'Завершити дзвінок',
  chatting: 'Завершити чат',
  market: 'Чекати наступного лота',
  brief: 'Готовий до торгів',
  result: 'Наступний раунд',
};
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
  const timer = g.timer || g.phase === 'talk';
  const quick =
    (player || (g.handover && !g.paused)) && active
      ? ctrl(
          g.paused ? 'resume' : 'pause',
          g.paused ? '▶ Продовжити' : 'Ⅱ Пауза',
          g.paused ? 'primary' : 'quiet',
        )
      : '';
  const players = g.players.filter((p) => p.number !== g.admin);
  const peers = players
    .map((p) => {
      const name = esc(p.nick);
      return `<div class="line spread"><b>${name}${p.online ? '' : ' · офлайн'}${g.pending?.includes(p.number) ? ' · чекаємо' : ''}</b><div>
   ${
     admin
       ? `${p.online ? ctrl('transfer:' + p.number, 'Передати') : ''} ${g.pending?.includes(p.number) && !g.paused ? ctrl('skipPlayer:' + p.number, 'Пропустити') : ''} ${button('control:kick:' + p.number, 'Виключити', 'quiet danger')}`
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
  return `<div class="controlStrip">${quick}<details id="${g.host ? 'menu' : 'roomTools'}"><summary>${admin ? 'Керування кімнатою' : `Адмін: ${esc(owner?.nick ?? '—')} · Змінити`}</summary>
    ${showBoard(room)} ${button('copyBoard', 'Копіювати посилання на табло', 'quiet full')}
    <p>Для Discord транслюй лише вкладку табло. Там немає приватних карток.</p>
    ${
      admin
        ? `<div class="roomActions">
      ${active && timer && player ? ctrl('extend', '+30 с') : ''}
      ${player && g.phase === 'lobby' ? ctrl('start', 'Почати без очікування') : ''}
      ${player && g.phase === 'discuss' ? ctrl('speaker', 'Пропустити промовця') : ''}
      ${player && g.phase === 'phone' && g.opened < 2 ? ctrl('evidence:' + g.opened, 'Відкрити доказ') : ''}
      ${player && g.phase === 'pitch' ? ctrl('reroll', 'Інша теза') : ''}
      ${player && g.motion ? ctrl('cancelVote', 'Скасувати голосування') : ''}
      ${player && g.phase !== 'lobby' ? ctrl('skip', g.phase === 'result' ? (g.final ? 'До лобі' : 'Наступний раунд') : g.phase === 'talk' ? 'Завершити час команди' : 'Завершити етап') : ''}
      ${player && active ? ctrl('restart', 'Переграти раунд') : ''}
      ${g.phase !== 'lobby' ? button('lobby', 'Повернути всіх у лобі', 'quiet') : ''}
    </div><h3>Передати права або виключити</h3>${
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
    : g.phase === 'market' && g.lot === 4
      ? 'Без версії'
      : transitions[g.phase];
  const note =
    g.canStart === false
      ? 'Чекаємо на достатню кількість гравців онлайн.'
      : g.phase === 'talk'
        ? 'Голосують учасники команди, що говорить.'
        : g.phase === 'discussion' || g.phase === 'ring'
          ? 'Потрібне підтвердження обох учасників.'
          : 'Коли всі готові, гра продовжиться.';
  return `<div class="consensus"><small role="status">Готові: ${done} з ${total} · ${note}</small>${button('agree', g.agreed ? '✓ Готовий · скасувати' : label, g.agreed ? 'quiet full' : 'primary full', g.canStart === false)}</div>`;
}
export function controlMessage(g, cmd, n) {
  const target = g.players.find((p) => p.number === +n)?.nick;
  const confirmText = {
    transfer: `Передати керування гравцю «${target}»? Ти втратиш права адміністратора.`,
    kick: `Виключити «${target}» з кімнати?`,
    skipPlayer: `Пропустити відповідь «${target}» лише на цьому етапі? На наступному можна буде грати знову.`,
    start: 'Почати з гравцями онлайн, не чекаючи всіх підтверджень?',
    skip: g.final
      ? 'Обнулити рахунок і повернутися в лобі?'
      : 'Завершити зараз? Врахуємо лише вже подані відповіді.',
    restart:
      'Переграти цей раунд? Нові картки замінять поточні. Рахунок попередніх раундів збережеться.',
    cancelVote: 'Закрити голосування без зміни балів?',
  };
  if (confirmText[cmd] && !confirm(confirmText[cmd])) return;
  return { command: cmd, number: +n, index: +n };
}
