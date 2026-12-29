import { butterfly } from './butterfly.js';
import { mind } from './mind.js';
import { auction } from './auction.js';
import { exchange } from './exchange.js';
import { hotline } from './hotline.js';
import { chat } from './chat.js';
import { twin } from './twin.js';
import { debate } from './debate.js';
import { wordtrap, trapReady } from './wordtrap.js';
import { wordbid } from './wordbid.js';
import { double } from './double.js';
import { opinion } from './opinion.js';
import { echo } from './echo.js';
export const games = {
  witness: {
    name: 'Свідки',
    color: '#ffc35c',
    tag: 'Пам’ять · 2 команди',
    size: '4+',
    description:
      'Розгадайте свою справу з уламків спогадів і заробіть додаткові бали за чужу.',
    meta: '6 000 раундів',
    teams: true,
    min: 4,
    art: '<path d="M12 65Q65 -5 118 65Q65 135 12 65Z"/><circle cx="65" cy="65" r="25" fill="var(--accent)"/><circle cx="65" cy="65" r="15"/><circle cx="72" cy="58" r="6" fill="white"/>',
  },
  parasite: {
    screen: parasite,
    name: 'Паразит',
    color: '#aff279',
    tag: 'Блеф · кожен за себе',
    size: '4–15',
    description:
      'Підштовхни друга до таємної дії. Вгадай, хто маніпулює тобою.',
    meta: '64 теми · 225 місій',
    min: 4,
    max: 15,
    art: '<path d="M28 53Q23 23 41 20L66 44L94 16Q107 30 99 50Q129 90 84 102L64 119L45 104Q3 94 28 53"/><g fill="var(--accent)"><path d="M30 60Q63 62 58 85Q31 87 30 60M100 60Q67 62 72 85Q99 87 100 60"/></g><circle cx="46" cy="73" r="6"/><circle cx="84" cy="73" r="6"/>',
    rules: [
      'На телефоні побачиш ціль і завдання. Під час спільної розмови підведи цю людину до потрібних слів або дії. Не показуй картку й не проси виконати завдання прямо.',
      'Усі утворюють одне кільце: твоя ціль не може полювати на тебе. Після розмови вкажи мисливця та його місію. За кожну правильну здогадку — 1 бал.',
      'За місію — від 1 до 3 балів залежно від складності, навіть якщо тебе викрили. Підтвердь дію, лише якщо тебе спровокував мисливець. Випадковий збіг не рахується.',
    ],
  },
  butterfly,
  mind,
  auction,
  exchange,
  hotline,
  chat,
  twin,
  debate,
  wordtrap,
  wordbid,
  double,
  opinion,
  echo,
};
export function poster(key) {
  if (games[key].poster) return games[key].poster;
  return `<svg class="poster" viewBox="0 0 130 130" aria-hidden="true"><circle cx="65" cy="65" r="57" fill="none" stroke="currentColor" opacity=".3" stroke-dasharray="3 6" stroke-width="3"/><g fill="#122337">${games[key].art}</g></svg>`;
}
export function gallery() {
  return `<div class="collection">${Object.entries(games)
    .map(
      ([
        key,
        item,
      ]) => `<article class="cover" data-min="${item.min}" data-max="${item.max || ''}" style="--accent:${item.color}">
    <div class="art">${poster(key)}<b>${item.size} гравців</b></div>
    <div class="coverText"><small>${item.tag}</small><h2>${item.name}</h2><p>${item.description}</p>
    <div class="spread"><small>${item.meta}</small><button type="button" class="primary" data-cmd="${key === 'witness' ? 'setup' : 'setup:' + key}" aria-label="Грати · ${item.name}">Грати →</button></div></div></article>`,
    )
    .join('')}</div>`;
}
export function rules(game) {
  return `<ol>${game.rules.map((text) => `<li>${text}</li>`).join('')}</ol>`;
}
export function partyScreen(g, me, button, esc) {
  const host = g.host,
    mine = me?.number,
    players = g.people;
  const standings = g.standings ?? players;
  const nick = (id) =>
    esc(
      (
        players.find((x) => x.number === id) ??
        standings.find((x) => x.number === id)
      )?.nick || '—',
    );
  const next = (text) =>
    !host
      ? ''
      : g.canContinue === false
        ? `<small>Бракує гравців онлайн. ${game.teams || g.variant === 'teams' ? 'Потрібно по двоє в кожній команді.' : `Мінімум: ${game.min}.`} Дочекайся повернення або відкрий лобі.</small>`
        : button('next', text + ' →', 'primary');
  const field = (title, key, choices) =>
    `<label>${title}<select name="${key}" required><option value="">Обери…</option>${choices.map(([id, text]) => `<option value="${esc(id)}">${esc(text)}</option>`).join('')}</select></label>`;
  const form = (cmd, body, text = 'Підтвердити') =>
    `<form data-action="${cmd}">${body}<div class="formEnd"><small class="formProgress"></small><button class="primary full">${text}</button></div></form>`;
  const waiting = `<p class="accepted" role="status">✓ Відповідь прийнято. ${g.shared ? 'Чекаємо на інших.' : 'Чекаємо на ведучого.'}</p>`;
  const timer =
    g.timer && (host || g.legacy)
      ? `<div class="spread"><span class="clock" id="clock"></span>${g.suggested ? '<small>Орієнтир · чекаємо на всіх</small>' : ''}${host ? `<div>${button('pause', g.timer.end ? 'Пауза' : 'Продовжити', 'quiet')} ${button('extend', '+30 с', 'quiet')}</div>` : ''}</div>`
      : '';
  const panel = (body) => `<section class="panel">${body}</section>`;
  const ctx = {
    g,
    host,
    mine,
    players,
    nick,
    next,
    field,
    form,
    waiting,
    timer,
    panel,
    esc,
    button,
  };
  const game = games[g.mode];
  const title = g.legacy
    ? `<div class="spread"><span class="kicker">Раунд ${g.round} / ${g.rounds}</span><small>${host ? 'Табло ведучого' : esc(me.nick)}</small></div>`
    : '';
  const standby = !host && !players.some((x) => x.number === mine);
  const final = g.round >= g.rounds;
  if (standby && (g.phase !== 'result' || g.mode === 'exchange'))
    return (
      title +
      panel(
        final || g.mode === 'exchange'
          ? 'Ти не брав участі в роздачі. Дочекайся повернення в лобі.'
          : 'Ти приєднаєшся з наступного раунду.',
      )
    );
  const warning =
    g.missing?.length && !(g.mode === 'hotline' && g.legacy)
      ? `<div class="notice">Поза мережею: ${g.missing.map(nick).join(', ')}. ${g.shared ? (g.phase === 'discuss' ? 'Адміністратор може пропустити промовця.' : g.canRedial ? 'Можна взяти паузу або переграти раунд.' : 'Можна взяти паузу й дочекатися повернення.') : 'Дочекайтеся повернення.'} ${host ? button('redial', 'Переграти раунд без них', 'quiet', !g.canRedial) : ''}</div>`
      : '';
  const body = standby ? '' : warning + game.screen(ctx);
  if (!standby && (g.mode === 'exchange' || (g.mode === 'hotline' && g.legacy)))
    return body;
  if (g.phase !== 'result') return title + body;
  const board = game.teams
    ? g.names.map((name, i) => [esc(name), g.scores[i], !host && me.team === i])
    : standings.map((x) => [
        nick(x.number),
        g.points[x.number] || 0,
        x.number === mine,
      ]);
  board.sort((a, b) => b[1] - a[1]);
  const leaders = board.filter((x) => x[1] === board[0][1]);
  const outcome =
    leaders.length === board.length
      ? 'Нічия'
      : (final ? 'Перемога: ' : 'Лідирує: ') +
        leaders.map((x) => x[0]).join(', ');
  const personal = board.find((x) => x[2]);
  const earned =
    g.earned?.[mine] ?? g.owners?.find((o) => o.number === mine)?.earned;
  const rows = board
    .map(
      ([name, value, self], index) =>
        `<div class="rankRow${self ? ' self' : ''}"><small>${index && board[index - 1][1] === value ? '=' : index + 1}</small><b>${name}${self ? ' · ' + (game.teams ? 'ви' : 'ти') : ''}</b><strong>${value}</strong></div>`,
    )
    .join('');
  let advance = '';
  if (g.adminAdvance) {
    if (mine === g.admin && !g.board && !g.motion)
      advance = final
        ? button('lobby', 'Повернути всіх у лобі', 'primary')
        : button('control:skip', 'Наступний раунд →', 'primary', !g.canStart);
  } else if (!final) advance = next('Наступний раунд');
  else if (host) advance = button('lobby', 'До лобі', 'primary');
  const scoreBar = `<section class="resultBar spread"><div><h2>${final ? 'Фінал' : 'Рахунок'}</h2>
    <b>${outcome}</b>${personal ? `<small>${game.teams ? 'Ваша команда' : 'Твій рахунок'}: ${personal[1]}</small>` : ''}</div>
    ${personal && earned !== undefined ? `<strong class="roundDelta">${earned < 0 ? '' : '+'}${earned} за раунд</strong>` : ''}${g.adminAdvance ? '' : advance}</section>`;
  const ranking = `<details id="ranking" ${final || standby ? 'open' : ''}><summary>Загальний рахунок · ${board.length}</summary>${rows}</details>`;
  if (g.mode === 'opinion' || g.mode === 'echo')
    return body + scoreBar + ranking;
  return (
    title +
    scoreBar +
    `<div class="resultGrid${final || standby ? ' finished' : ''}"><aside>${ranking}</aside><div>${body}</div></div>` +
    (g.adminAdvance && advance
      ? `<div class="roundProceed">${advance}</div>`
      : '') +
    (g.mode === 'wordtrap' && !host ? trapReady(g, button, esc) : '')
  );
}
function parasite({
  g,
  host,
  mine,
  players,
  nick,
  next,
  field,
  form,
  waiting,
  timer,
  panel,
  esc,
  button,
}) {
  const topic = panel(
    `<span class="kicker">Тема розмови в Discord</span><h2>${esc(g.topic)}</h2>${timer}`,
  );
  const secret = g.secret
    ? `<div class="paper"><small>Твоя місія · +${g.secret.reward ?? 2}</small><h2>Ціль: ${nick(g.secret.target)}</h2>Що має зробити ціль:<br><b>${esc(g.secret.mission)}</b></div>`
    : '';
  if (g.phase === 'hunt')
    return (
      topic +
      secret +
      (host
        ? panel(
            `<p>Розпочніть розмову. Дайте всім спробувати виконати місії.</p>${next('Перейти до підозр')}`,
          )
        : '')
    );
  if (g.phase === 'suspect')
    return (
      panel(
        `${host ? '<h2>Хто на кого полював?</h2>' : ''}<small class="liveCount">Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length}</small>` +
          (host
            ? next('Розкрити ланцюг')
            : g.sent
              ? waiting
              : form(
                  'guess',
                  field(
                    'Підозрюю',
                    'hunter',
                    players
                      .filter(
                        (p) =>
                          p.number !== mine &&
                          (!g.shared || p.number !== g.secret.target),
                      )
                      .map((p) => [p.number, p.nick]),
                  ) +
                    (g.shared
                      ? '<small>Твоєї цілі немає у списку: вона полює на іншу людину.</small>'
                      : '') +
                    `<fieldset class="picks"><legend>До чого тебе підштовхували?</legend>${g.choices.map((m) => `<label><input type="radio" required name="mission" value="${esc(m)}"><span>${esc(m)}</span></label>`).join('')}</fieldset>`,
                  'Надіслати підозру',
                )),
      ) +
      (secret
        ? `<details id="oldTarget"><summary>Згадати свою місію</summary>${secret}</details>`
        : '')
    );
  const review = g.phase === 'review';
  if (review && g.shared) {
    const hunter = players.find((p) => g.links[p.number].target === mine);
    const link = hunter && g.links[hunter.number];
    return panel(
      `${host ? '<h2>Перевірка місій</h2>' : ''}
      ${link ? `<div class="paper"><small>Твій мисливець — ${nick(hunter.number)}</small>${esc(link.mission)}</div>` + (link.decided ? `<p class="accepted" role="status">✓ Твоє рішення: ${link.done ? 'місію виконано' : 'місію не виконано'}. Чекаємо на решту.</p>` : `<div class="pairActions">${button('confirmMission:yes', 'Так · +' + (link.reward ?? 2) + ' мисливцю', 'primary')}${button('confirmMission:no', 'Ні · 0', 'quiet')}</div>`) : ''}
      <p>Перевірено: ${g.progress.done} з ${g.progress.total}</p>` +
        (g.board
          ? ''
          : '<details id="missionList"><summary>Усі місії раунду</summary>') +
        players
          .map(
            (p) =>
              `<div class="line">${nick(p.number)} → ${nick(g.links[p.number].target)} · ${esc(g.links[p.number].mission)}</div>`,
          )
          .join('') +
        (g.board ? '' : '</details>'),
    );
  }
  let summary = '';
  if (!host && !review) {
    const own = g.links[mine];
    const hunter = players.find((p) => g.links[p.number].target === mine);
    const incoming = g.links[hunter.number];
    summary = `<h2>Твій результат</h2>
      <p>Місія проти ${nick(own.target)}: <b>+${own.done ? (own.reward ?? 2) : 0}</b>${own.decided ? '' : ' · без підтвердження'}</p>
      <p>На тебе полював ${nick(hunter.number)}. За мисливця <b>+${Number(own.guess?.hunter === hunter.number)}</b>, за місію <b>+${Number(own.guess?.mission === incoming.mission)}</b>.</p>`;
  }
  return panel(
    summary +
      `<h2>Ланцюг місій</h2><p>${review ? 'Обговоріть, як мисливець спровокував дію.' : 'Мисливець → ціль · за місію +1–3, за кожну здогадку цілі +1'}</p>` +
      players
        .map((p) => {
          const x = g.links[p.number],
            guess = g.links[x.target].guess;
          return `<div class="line"><div class="spread"><b>${nick(p.number)} → ${nick(x.target)}</b>${host && review ? button('credit:' + p.number, x.done ? '✓ Виконано' : 'Зарахувати', x.done ? 'primary' : 'quiet') : x.done ? '✓ +' + (x.reward ?? 2) : '—'}</div><p>${esc(x.mission)} ${review ? '· +' + (x.reward ?? 2) : ''}</p><small>Підозра цілі: ${guess ? nick(guess.hunter) + ' · ' + esc(guess.mission) : '—'} ${review ? '' : ' · +' + x.caught}</small></div>`;
        })
        .join('') +
      (review ? next('Зарахувати бали') : ''),
  );
}
