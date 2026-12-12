import { draw, rules } from './cases.mjs';

const teams = [0, 1];
const grace = 300000;
const clean = (x) =>
  typeof x === 'string'
    ? x.normalize().replace(/\s+/g, ' ').trim().slice(0, 24)
    : '';
const valid = (ok, error) => {
  if (!ok) throw Error(error);
};
const members = (g, t) => g.players.filter((p) => p.team === t);
const capacity = (g, t) => Math.floor((g.capacity + 1 - t) / 2);
const clampHistory = (list) => [
  ...new Set(
    Array.isArray(list)
      ? list.filter((v) => Number.isInteger(v) && v >= 0 && v < 1000)
      : [],
  ),
];

export function create(config, host, now) {
  const { level, target, capacity } = config;
  const names = [clean(config.names?.[0]), clean(config.names?.[1])];
  valid(
    Object.hasOwn(rules, level) &&
      [12, 18, 24, 0].includes(target) &&
      Number.isInteger(capacity) &&
      capacity >= 4 &&
      capacity <= 12,
    'Перевір налаштування кімнати.',
  );
  valid(
    names.every(Boolean) && names[0].toLowerCase() !== names[1].toLowerCase(),
    'Вкажи дві різні назви команд.',
  );
  return {
    level,
    target,
    capacity,
    names,
    host,
    hostAway: now + grace,
    players: [],
    serial: 0,
    used: [],
    phase: 'lobby',
    turn: 0,
    round: 0,
    scores: [0, 0],
    sub: [null, null],
    expires: now + 12 * 3600000,
  };
}
function captains(g) {
  for (const t of teams) {
    const group = members(g, t);
    const cap =
      group.find((p) => p.online && p.cap) ||
      group.find((p) => p.online) ||
      group[0];
    group.forEach((p) => (p.cap = p === cap));
  }
}
export function disconnect(g, id, now) {
  if (id === g.host) g.hostAway = now + grace;
  const p = g.players.find((x) => x.id === id);
  if (p) {
    p.online = false;
    p.until = now + grace;
  }
  captains(g);
}
export function expire(g, now) {
  g.players = g.players.filter((p) => p.online || p.until > now);
  captains(g);
  return g.expires <= now || (!!g.hostAway && g.hostAway <= now);
}
function begin(g, phase, seconds, now) {
  g.phase = phase;
  g.turn++;
  g.timer = seconds ? { end: now + seconds * 1000 } : null;
}
function deal(g, now) {
  valid(
    teams.every((t) => members(g, t).filter((p) => p.online).length >= 2),
    'Потрібно по двоє онлайн в кожній команді.',
  );
  const excluded = new Set(
    g.players.flatMap((p) => p.seen).concat(g.hostSeen || [], g.used),
  );
  const next = draw(g.level, excluded);
  valid(next, 'Ви пройшли всі доступні справи. Для цього складу нових немає.');
  g.case = next;
  g.used.push(next.id);
  g.round++;
  g.sub = [null, null];
  for (const p of g.players) p.clues = [];
  for (const team of teams) {
    const group = members(g, team).filter((p) => p.online);
    next.sides[team].clues.forEach((text, i) =>
      group[(i + g.round) % group.length].clues.push(text),
    );
  }
  begin(g, 'study', rules[g.level].study, now);
}
function finish(g, now) {
  g.rows = g.case.sides.map(({ key }, team) =>
    key.map((correct, i) => {
      const own = g.sub[team]?.[team][i] || '';
      const steal = g.sub[1 - team]?.[team][i] || '';
      const points = own === correct ? 2 : steal === correct ? 1 : 0;
      if (points) g.scores[points === 2 ? team : 1 - team] += points;
      return { correct, own, steal, points };
    }),
  );
  const [a, b] = g.scores;
  g.winner =
    g.target && Math.max(a, b) >= g.target && a !== b ? (a > b ? 0 : 1) : null;
  begin(g, 'result', 0, now);
}
export function action(g, id, m, now) {
  const host = id === g.host;
  const p = g.players.find((x) => x.id === id);
  if (m.type === 'resume') {
    valid(host || p, 'Сесію завершено. Увійди знову.');
    if (host) {
      g.hostAway = null;
      g.hostSeen = clampHistory(m.seen);
    } else {
      p.online = true;
      p.until = null;
      p.seen = clampHistory(p.seen.concat(clampHistory(m.seen)));
    }
    captains(g);
    return;
  }
  if (m.type === 'leave' && p) {
    g.players.splice(g.players.indexOf(p), 1);
    captains(g);
    return;
  }
  valid(m.turn === g.turn, 'Етап уже змінився.');
  if (g.phase === 'lobby') {
    if (['join', 'edit'].includes(m.type)) {
      valid(!host && (m.type === 'join' ? !p : p?.online), 'Перевір сесію.');
      const nick = clean(m.nick),
        team = m.team;
      valid(nick.length >= 2, 'Нік має містити щонайменше два символи.');
      valid(
        !g.players.some(
          (x) => x !== p && x.nick.toLowerCase() === nick.toLowerCase(),
        ),
        'Цей нік зайнятий. Обери інший.',
      );
      valid(
        teams.includes(team) &&
          (p?.team === team || members(g, team).length < capacity(g, team)),
        'У команді немає місць.',
      );
      if (p) {
        if (p.team !== team) p.cap = false;
        Object.assign(p, { nick, team });
      } else
        g.players.push({
          id,
          nick,
          team,
          online: true,
          cap: false,
          number: ++g.serial,
          seen: clampHistory(m.seen),
        });
      captains(g);
      return;
    }
    if (host && ['captain', 'swap', 'move'].includes(m.type)) {
      const a = g.players.find((x) => x.number === m.a);
      const b = g.players.find((x) => x.number === m.b);
      valid(a?.online, 'Гравець не в мережі.');
      if (m.type === 'captain')
        members(g, a.team).forEach((x) => (x.cap = x === a));
      if (m.type === 'move') {
        valid(
          members(g, 1 - a.team).length < capacity(g, 1 - a.team),
          'У команді немає місць.',
        );
        a.team = 1 - a.team;
        a.cap = false;
      }
      if (m.type === 'swap') {
        valid(b?.online && b.team !== a.team, 'Обери гравця з іншої команди.');
        [a.team, b.team] = [b.team, a.team];
        [a.cap, b.cap] = [b.cap, a.cap];
      }
      captains(g);
      return;
    }
  }
  if (m.type === 'submit') {
    valid(
      g.phase === 'answers' && p?.online && p.cap && !g.sub[p.team],
      'Відповіді вже прийнято або їх подає інший капітан.',
    );
    const picks = g.case.sides.map((side, t) =>
      side.options.map((opts, i) => {
        const v = m.picks?.[t]?.[i];
        if (t !== p.team && !v) return '';
        valid(opts.includes(v), 'Заповни всі три відповіді для своєї команди.');
        return v;
      }),
    );
    g.sub[p.team] = picks;
    if (g.sub.every(Boolean)) finish(g, now);
    return;
  }
  valid(host, 'Керує лише ведучий.');
  if (m.type === 'lobby' && g.phase !== 'lobby') {
    g.case = null;
    g.rows = null;
    g.winner = null;
    g.round = 0;
    g.scores = [0, 0];
    g.sub = [null, null];
    for (const x of g.players) x.clues = [];
    return begin(g, 'lobby', 0, now);
  }
  if (m.type === 'pause' || m.type === 'extend') {
    const clock = g.timer;
    valid(clock, 'Таймер недоступний.');
    const left = clock.end ? Math.max(0, clock.end - now) : clock.left;
    valid(g.phase !== 'study' || left > 0, 'Уламки вже приховано.');
    if (m.type === 'pause')
      g.timer = clock.end ? { left } : { end: now + left };
    else
      g.timer = clock.end
        ? { end: now + left + 30000 }
        : { left: left + 30000 };
    return;
  }
  valid(m.type === 'next', 'Недоступна дія.');
  switch (g.phase) {
    case 'lobby':
      return deal(g, now);
    case 'study':
      valid(
        g.timer.end && now >= g.timer.end,
        'Час на запам’ятовування ще не минув.',
      );
      return begin(g, 'talkA', rules[g.level].talk, now);
    case 'talkA':
      return begin(g, 'talkB', rules[g.level].talk, now);
    case 'talkB':
      return begin(g, 'answers', 0, now);
    case 'answers':
      return finish(g, now);
    case 'result':
      valid(g.winner === null, 'Партію завершено.');
      return deal(g, now);
  }
}
export function view(g, id, now) {
  const p = g.players.find((x) => x.id === id);
  const { names, capacity, level, target, phase, turn, round, scores, timer } =
    g;
  const state = {
    names,
    capacity,
    level,
    target,
    phase,
    turn,
    round,
    scores,
    timer,
    now,
    hostOnline: !g.hostAway,
    players: g.players.map(({ nick, number, team, cap, online }) => ({
      nick,
      number,
      team,
      cap,
      online,
    })),
    me: p?.number,
    host: id === g.host,
    submitted: g.sub.map(Boolean),
  };
  if (!p && !state.host) return state;
  if (g.case) {
    state.theme = g.case.theme;
    if (phase === 'study' && p && timer.end > now) state.clues = p.clues;
    if (phase === 'answers' && p?.cap && !g.sub[p.team])
      state.options = g.case.sides.map((s) => s.options);
    if (phase === 'result')
      Object.assign(state, {
        rows: g.rows,
        winner: g.winner,
        package: g.case.id,
      });
  }
  return state;
}
