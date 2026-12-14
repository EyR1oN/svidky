import { catalog, draw, rules, shuffle } from './cases.mjs';
import { modes, partyAction, partyView, teamMode } from './party/index.mjs';
import { settings } from './party/exchange-rules.mjs';
import { remember } from './party/common.mjs';
import { releaseEvidence } from './party/hotline.mjs';
import { expireTraps } from './party/wordtrap.mjs';
import {
  advanceParty,
  canStart,
  complete,
  elect,
  extendRoom,
  groupAction,
  isAdmin,
  isFinal,
  pauseRoom,
  presence,
  resumeRoom,
  sharedState,
  stageDeadline,
  transfer,
  ruleVote,
  skipPlayer,
} from './room-play.mjs';

const teams = [0, 1];
const grace = 300000;
const clean = (x) =>
  typeof x === 'string'
    ? x
        .normalize()
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 24)
        .toWellFormed()
        .trim()
    : '';
const valid = (ok, error) => {
  if (!ok) throw Error(error);
};
const members = (g, t) => g.players.filter((p) => p.team === t);
const clampHistory = (list) => [
  ...new Set(
    Array.isArray(list)
      ? list.filter((v) => Number.isInteger(v) && v >= 0 && v < catalog.length)
      : [],
  ),
];

export function create(config, host, now) {
  const { level = 'M', target = 0, mode = 'witness', rounds = 5 } = config;
  const party = mode !== 'witness';
  const cycles = config.cycles ?? 1;
  const byCycles = [
    'hotline',
    'debate',
    'wordtrap',
    'mind',
    'wordbid',
    'double',
    'opinion',
  ].includes(mode);
  if (mode === 'wordbid' || mode === 'double' || mode === 'opinion')
    valid(config.nick !== undefined, 'Введи нік, щоб грати разом.');
  if (byCycles)
    valid([1, 2, 3].includes(cycles), 'Обери від одного до трьох кіл.');
  valid(
    !party ||
      (typeof mode === 'string' &&
        Object.hasOwn(modes, mode) &&
        [3, 5, 10, 15].includes(rounds)),
    'Перевір режим і кількість раундів.',
  );
  const names = [clean(config.names?.[0]), clean(config.names?.[1])];
  valid(
    typeof level === 'string' &&
      Object.hasOwn(rules, level) &&
      [12, 18, 24, 0].includes(target),
    'Перевір налаштування кімнати.',
  );
  valid(
    names.every(Boolean) && names[0].toLowerCase() !== names[1].toLowerCase(),
    'Вкажи дві різні назви команд.',
  );
  const { chatMode = 'incognito', minutes = 3 } = config;
  if (mode === 'chat')
    valid(
      ['incognito', 'roles'].includes(chatMode) && [3, 5, 7].includes(minutes),
      'Перевір режим і тривалість чату.',
    );
  const game = {
    mode,
    edition: 2,
    ...(mode === 'chat' ? { chatMode, minutes } : {}),
    rounds,
    ...(byCycles ? { cycles } : {}),
    ...(mode === 'exchange' ? settings(config) : {}),
    points: {},
    bags: {},
    level,
    target,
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
    votes: [[], []],
    expires: now + 12 * 3600000,
  };
  if (mode === 'wordtrap' || config.nick !== undefined) {
    game.shared = true;
    game.host = null;
    game.hostAway = null;
    game.trapReady = {};
    game.emptyUntil = now + grace;
    if (config.nick !== undefined) {
      action(
        game,
        host,
        { type: 'join', nick: config.nick, team: 0, turn: 0 },
        now,
      );
      disconnect(game, host, now);
    }
  }
  return game;
}
function resetVotes(g) {
  g.votes = [[], []];
  for (const p of g.players) {
    p.voted = false;
    p.clues = [];
  }
}
function finishIfReady(g, now) {
  if (
    !g.paused &&
    g.phase === 'answers' &&
    g.players.every((p) => !p.clues?.length || p.voted)
  )
    finish(g, now);
}
function noteInterruption(g, p) {
  if (
    !modes[g.mode] &&
    p.clues?.length &&
    ['study', 'talk', 'answers'].includes(g.phase)
  ) {
    g.interrupted ??= [];
    if (!g.interrupted.includes(p.nick)) g.interrupted.push(p.nick);
  }
}
function advanceReadyRoom(g, now) {
  if (
    g.shared &&
    ['lobby', 'result'].includes(g.phase) &&
    g.motion?.turn !== g.turn &&
    complete(g)
  )
    advance(g, now);
}
export function disconnect(g, id, now) {
  if (id === g.host) g.hostAway = now + grace;
  const p = g.players.find((x) => x.id === id);
  if (p) {
    noteInterruption(g, p);
    p.online = false;
    p.until = now + grace;
    presence(g, now);
    expireTraps(g, now);
    advanceReadyRoom(g, now);
  }
}
export function expire(g, now) {
  releaseEvidence(g, now);
  const count = g.players.length;
  for (const p of g.players.filter((p) => !p.online && p.until <= now))
    removePlayer(g, p);
  presence(g, now);
  if (
    g.shared &&
    !g.paused &&
    g.mode !== 'wordtrap' &&
    (stageDeadline(g) <= now ||
      (count !== g.players.length &&
        g.phase !== 'lobby' &&
        g.phase !== 'result' &&
        complete(g)))
  )
    advance(g, now);
  finishIfReady(g, now);
  expireTraps(g, now);
  return (
    g.expires <= now ||
    (!!g.hostAway && g.hostAway <= now) ||
    !!(g.emptyUntil && g.emptyUntil <= now)
  );
}
function removePlayer(g, p) {
  if (g.election) delete g.election[p.number];
  noteInterruption(g, p);
  g.players.splice(g.players.indexOf(p), 1);
  if (g.shared && g.mode === 'twin' && g.phase === 'discuss') {
    const r = g.session;
    const index = r.order.indexOf(p.number);
    if (index >= r.cursor) {
      r.order.splice(index, 1);
      if (index === r.cursor) g.turn++;
    }
  }
  if (g.market && !teamMode(g)) {
    const trader = g.market.accounts.find((a) => a.ids.includes(p.number));
    if (trader) trader.departed = true;
  }
}
function begin(g, phase, seconds, now) {
  g.phase = phase;
  g.turn++;
  g.timer = seconds ? { end: now + seconds * 1000 } : null;
}
function startTalk(g, now) {
  g.talk = {
    first: null,
    active: null,
    seconds: [rules[g.level].talk, rules[g.level].talk],
    deadline: null,
  };
  begin(g, 'talk', 0, now);
}
function remaining(talk, team, now) {
  return talk.active === team && talk.deadline !== null
    ? Math.max(0, talk.deadline - now)
    : Math.round(talk.seconds[team] * 1000);
}
function switchTalk(g, team, now) {
  const talk = g.talk;
  const left = remaining(talk, team, now);
  valid(left > 0, 'Час цієї команди вийшов.');
  if (talk.active === team) return;
  if (talk.active !== null)
    talk.seconds[talk.active] = remaining(talk, talk.active, now) / 1000;
  if (talk.first === null) talk.first = team;
  talk.active = team;
  talk.deadline = now + left;
}
export function migrate(g, now) {
  if (!g) return g;
  if (!g.edition) {
    g.edition = 2;
    if (g.session && ['mind', 'hotline'].includes(g.mode)) g.legacy = true;
    if (g.mode === 'chat') {
      g.chatMode = 'incognito';
      g.minutes = 3;
      if (g.session) g.session.likes ??= {};
      if (g.phase === 'result') {
        for (const owner of g.session.owners) {
          const bonus = owner.hidden ? 2 : 0;
          Object.assign(owner, {
            active: true,
            laughs: 0,
            performance: bonus,
            earned: owner.correct + (owner.revoked ? 0 : bonus),
          });
        }
      }
    }
  }
  if (g.mode === 'wordtrap') {
    modes.wordtrap.migrate(g, now);
    g.shared = true;
    presence(g, now);
  }
  if (modes[g.mode]) {
    delete g.hostSeen;
    for (const p of g.players) delete p.seen;
  }
  // Preserve accepted answers in rooms created before individual voting.
  if (!g.votes) {
    g.votes = (g.sub || [null, null]).map((picks) => (picks ? [picks] : []));
    for (const p of g.players) p.voted = Boolean(p.cap && g.sub?.[p.team]);
    delete g.sub;
  }
  // Preserve the speaking team and its remaining time from the old stages.
  if (g.phase === 'talkA' || g.phase === 'talkB') {
    const active = g.phase === 'talkA' ? 0 : 1;
    const total = rules[g.level].talk;
    const leftMs = g.timer?.end
      ? Math.max(0, g.timer.end - now)
      : (g.timer?.left ?? total * 1000);
    g.talk = {
      first: 0,
      active: g.timer?.end ? active : null,
      seconds: [active === 1 ? 0 : total, total],
      deadline: g.timer?.end ? now + leftMs : null,
    };
    g.talk.seconds[active] = leftMs / 1000;
    g.timer = null;
    g.phase = 'talk';
  }
  return g;
}
function deal(g, now, replay = false) {
  const groups = teams.map((t) => members(g, t).filter((p) => p.online));
  valid(
    groups.every((group) => group.length >= 2),
    'Потрібно по двоє онлайн в кожній команді.',
  );
  const excluded = new Set(
    g.players.flatMap((p) => p.seen).concat(g.hostSeen || [], g.used),
  );
  const next = draw(
    g.level,
    excluded,
    groups.map((group) => group.length),
  );
  valid(next, 'Ви пройшли всі доступні справи. Для цього складу нових немає.');
  g.case = next;
  g.used.push(next.id);
  if (!replay) g.round++;
  delete g.replay;
  delete g.interrupted;
  resetVotes(g);
  g.talk = null;
  for (const team of teams) {
    const group = groups[team];
    const clues = next.sides[team].clues;
    for (let i = 0; i < Math.max(group.length, clues.length); i++)
      group[(i + g.round) % group.length].clues.push(clues[i % clues.length]);
  }
  begin(g, 'study', rules[g.level].study, now);
}
function tally(votes, side, slot) {
  const counts = new Map();
  for (const picks of votes) {
    const choice = picks[side][slot];
    if (choice) counts.set(choice, (counts.get(choice) || 0) + 1);
  }
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts.keys()].filter((x) => counts.get(x) === top);
  return [leaders.length === 1 ? leaders[0] : '', leaders.length > 1];
}
function verdict(row) {
  return row.own === row.correct ? 2 : row.steal === row.correct ? 1 : 0;
}
function updateWinner(g) {
  const [a, b] = g.scores;
  g.winner =
    g.target && Math.max(a, b) >= g.target && a !== b ? (a > b ? 0 : 1) : null;
}
function setPoints(g, team, row, points) {
  if (row.points) g.scores[row.points === 2 ? team : 1 - team] -= row.points;
  if (points) g.scores[points === 2 ? team : 1 - team] += points;
  row.points = points;
  row.adjusted = points !== verdict(row);
}
function finish(g, now) {
  g.rows = g.case.sides.map(({ key }, team) =>
    key.map((correct, i) => {
      const [own, ownTie] = tally(g.votes[team], team, i);
      const [steal, stealTie] = tally(g.votes[1 - team], team, i);
      const row = { correct, own, steal, ownTie, stealTie };
      setPoints(g, team, row, verdict(row));
      return row;
    }),
  );
  updateWinner(g);
  begin(g, 'result', 0, now);
}
function dispatch(g, id, m, now, system = false) {
  const host = system || (!!g.host && id === g.host);
  const p = g.players.find((x) => x.id === id);
  if (m.type === 'resume') {
    valid(host || p, 'Сесію завершено. Увійди знову.');
    if (modes[g.mode] && g.phase === 'lobby') remember(g, m.seen);
    if (host) {
      g.hostAway = null;
      if (!modes[g.mode])
        g.hostSeen = clampHistory([
          ...(g.hostSeen || []),
          ...clampHistory(m.seen),
        ]);
    } else {
      if (g.shared) delete g.emptyUntil;
      p.online = true;
      p.until = null;
      if (!modes[g.mode])
        p.seen = clampHistory((p.seen || []).concat(clampHistory(m.seen)));
    }
    return;
  }
  if (m.type === 'leave' && p) {
    removePlayer(g, p);
    presence(g, now);
    expireTraps(g, now);
    finishIfReady(g, now);
    return;
  }
  valid(m.turn === g.turn, 'Етап уже змінився.');
  if (g.phase === 'lobby') {
    if (['join', 'edit'].includes(m.type)) {
      valid(!host && (m.type === 'join' ? !p : p?.online), 'Перевір сесію.');
      const nick = clean(m.nick),
        team =
          modes[g.mode] && !teamMode(g)
            ? 0
            : m.type === 'edit' && m.team === undefined
              ? p.team
              : m.team;
      if (!p && modes[g.mode]?.max)
        valid(
          g.players.length < modes[g.mode].max,
          `У кімнаті вже ${modes[g.mode].max} гравців.`,
        );
      valid(nick.length >= 2, 'Нік має містити щонайменше два символи.');
      valid(
        !g.players.some(
          (x) => x !== p && x.nick.toLowerCase() === nick.toLowerCase(),
        ),
        'Цей нік зайнятий. Обери інший.',
      );
      valid(teams.includes(team), 'Обери команду.');
      if (p) {
        Object.assign(p, { nick, team });
      } else
        g.players.push({
          id,
          nick,
          team,
          online: true,
          number: ++g.serial,
          ...(!modes[g.mode] ? { seen: clampHistory(m.seen) } : {}),
        });
      if (!p && modes[g.mode]) remember(g, m.seen);
      if (g.shared) delete g.emptyUntil;
      return;
    }
    if (modes[g.mode] && !teamMode(g))
      valid(
        m.type === 'next' || (g.mode === 'wordtrap' && m.type === 'ready'),
        'У цій грі немає команд.',
      );
    if (host && m.type === 'shuffle') {
      const online = shuffle(g.players.filter((x) => x.online));
      valid(online.length >= 2, 'Потрібно двоє гравців онлайн.');
      const first = shuffle(teams)[0];
      // Avoid returning the same groups, even with the team names reversed.
      if (
        online.length >= 3 &&
        online[0].team !== online[1].team &&
        online.every((x, i) => x.team === online[i % 2].team)
      )
        [online[0], online[1]] = [online[1], online[0]];
      online.forEach((x, i) => (x.team = (first + i) % 2));
      return;
    }
    if (host && ['swap', 'move'].includes(m.type)) {
      const a = g.players.find((x) => x.number === m.a);
      const b = g.players.find((x) => x.number === m.b);
      valid(a?.online, 'Гравець не в мережі.');
      if (m.type === 'move') a.team = 1 - a.team;
      if (m.type === 'swap') {
        valid(b?.online && b.team !== a.team, 'Обери гравця з іншої команди.');
        [a.team, b.team] = [b.team, a.team];
      }
      return;
    }
  }
  if (modes[g.mode]) {
    valid(host || p, 'Спершу приєднайся до гри.');
    return partyAction(g, p, m, now);
  }
  if (m.type === 'submit') {
    valid(
      g.phase === 'answers' && p?.online && p.clues?.length && !p.voted,
      'Відповіді вже прийнято або етап завершено.',
    );
    const picks = g.case.sides.map((side, t) =>
      side.options.map((opts, i) => {
        const v = m.picks?.[t]?.[i];
        if (t !== p.team && !v) return '';
        valid(opts.includes(v), 'Заповни всі три відповіді для своєї команди.');
        return v;
      }),
    );
    g.votes[p.team].push(picks);
    p.voted = true;
    finishIfReady(g, now);
    return;
  }
  valid(host, 'Керує лише ведучий.');
  if (m.type === 'redial') {
    valid(
      g.interrupted?.length && ['study', 'talk', 'answers'].includes(g.phase),
      'Немає перерваної роздачі.',
    );
    if (teams.every((t) => members(g, t).filter((p) => p.online).length >= 2))
      return deal(g, now, true);
    // Allow the host to replace a departed witness without resetting the match.
    g.replay = true;
    g.case = null;
    g.talk = null;
    delete g.interrupted;
    resetVotes(g);
    return begin(g, 'lobby', 0, now);
  }
  if (m.type === 'adjust') {
    const { side, slot, value } = m;
    valid(
      g.phase === 'result' &&
        teams.includes(side) &&
        [0, 1, 2].includes(slot) &&
        [null, 0, 1, 2].includes(value),
      'Перевір пункт і результат.',
    );
    const row = g.rows[side][slot];
    valid(value !== 2 || row.own, 'Команда не обрала відповідь.');
    valid(value !== 1 || row.steal, 'Немає відповіді для перехоплення.');
    setPoints(g, side, row, value ?? verdict(row));
    updateWinner(g);
    return;
  }
  if (m.type === 'lobby' && (g.phase !== 'lobby' || g.replay)) {
    delete g.replay;
    delete g.interrupted;
    g.case = null;
    g.rows = null;
    g.winner = null;
    g.round = 0;
    g.scores = [0, 0];
    g.talk = null;
    resetVotes(g);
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
  if (m.type === 'skip') {
    valid(
      g.phase === 'study',
      'Пропустити час можна лише під час запам’ятовування.',
    );
    return startTalk(g, now);
  }
  if (m.type === 'talk') {
    valid(
      g.phase === 'talk' && teams.includes(m.team),
      'Обери команду для допиту.',
    );
    g.talk ??= {
      first: null,
      active: null,
      seconds: [rules[g.level].talk, rules[g.level].talk],
      deadline: null,
    };
    switchTalk(g, m.team, now);
    return;
  }
  valid(m.type === 'next', 'Недоступна дія.');
  switch (g.phase) {
    case 'lobby':
      return deal(g, now, g.replay);
    case 'study':
      valid(
        g.timer.end && now >= g.timer.end,
        'Час на запам’ятовування ще не минув.',
      );
      return startTalk(g, now);
    case 'talk':
      return begin(g, 'answers', 0, now);
    case 'answers':
      valid(!pendingOnline(g), 'Дочекайся відповідей усіх гравців онлайн.');
      return finish(g, now);
    case 'result':
      valid(g.winner === null, 'Партію завершено.');
      return deal(g, now);
  }
}
function pendingOnline(g) {
  return g.players.some((p) => p.online && p.clues?.length && !p.voted);
}
export function view(g, id, now, board = false) {
  const p = g.players.find((x) => x.id === id);
  const { names, level, target, phase, turn, round, scores, timer } = g;
  const state = {
    mode: g.mode || 'witness',
    legacy: g.legacy,
    chatMode: g.chatMode,
    minutes: g.minutes,
    variant: g.variant,
    modifier: g.modifier,
    rounds: g.rounds,
    cycles: g.cycles,
    names,
    level,
    target,
    phase,
    turn,
    round,
    scores,
    timer,
    now,
    hostOnline: !g.hostAway,
    players: g.players.map(({ nick, number, team, online, voted }) => ({
      nick,
      number,
      team,
      voted,
      online,
    })),
    me: p?.number,
    host: !!g.host && id === g.host,
    board,
    submitted: g.votes.map((votes) => votes.length),
  };
  if (!p && !state.host && !board) return state;
  if (g.shared) Object.assign(state, sharedState(g, p));
  if (modes[g.mode]) return partyView(g, p, state, now);
  if (g.replay) state.replay = true;
  if (state.host && phase === 'answers') state.pendingOnline = pendingOnline(g);
  if (state.host && ['study', 'talk', 'answers'].includes(phase))
    state.interrupted = g.interrupted;
  if (g.case) {
    state.theme = g.case.theme;
    if (phase === 'study' && p && timer.end > now) state.clues = p.clues;
    if (p && !p.clues?.length && phase !== 'result') state.standby = true;
    if (phase === 'answers')
      state.expected = teams.map(
        (t) =>
          state.submitted[t] +
          members(g, t).filter((x) => x.clues?.length && !x.voted).length,
      );
    if (phase === 'answers' && p?.clues?.length && !p.voted)
      state.options = g.case.sides.map((s) => s.options);
    if (phase === 'result')
      Object.assign(state, {
        rows: g.rows,
        winner: g.winner,
        package: g.case.id,
      });
  }
  if (phase === 'talk' && g.talk) {
    const left = teams.map((t) => Math.ceil(remaining(g.talk, t, now) / 1000));
    const active = left[g.talk.active] > 0 ? g.talk.active : null;
    state.talk = {
      active,
      first: g.talk.first,
      left,
      deadline: active === null ? null : g.talk.deadline,
    };
  }
  return state;
}
export function boardView(g, now) {
  return view(g, undefined, now, true);
}

// The system may run a stage transition, never a player's private action.
function drive(g, type, now, extra = {}) {
  return dispatch(g, undefined, { ...extra, type, turn: g.turn }, now, true);
}
function advance(g, now) {
  if (g.mode === 'wordtrap') return modes.wordtrap.control(g, 'skip', now);
  if (isFinal(g)) return drive(g, 'lobby', now);
  if (g.mode !== 'witness') return advanceParty(g, now);
  if (g.phase === 'study') {
    startTalk(g, now);
    return switchTalk(g, Math.floor(Math.random() * 2), now);
  }
  if (g.phase === 'talk') {
    if (g.talk.active === g.talk.first) {
      const second = 1 - g.talk.first;
      g.talk.seconds[g.talk.first] = 0;
      g.talk.active = null;
      g.turn++;
      return switchTalk(g, second, now);
    }
    g.talk = null;
    return begin(g, 'answers', 0, now);
  }
  if (g.phase === 'answers') return finish(g, now);
  return drive(g, 'next', now);
}
function kick(g, number, now) {
  const target = g.players.find((x) => x.number === number);
  valid(target && target.number !== g.admin, 'Обери іншого гравця.');
  (g.excluded ??= []).push(target.id);
  removePlayer(g, target);
  if (g.shared && g.motion?.turn !== g.turn && complete(g)) advance(g, now);
  finishIfReady(g, now);
  expireTraps(g, now);
}
function control(g, p, m, now) {
  const { command, number } = m;
  if (command === 'pause' && g.handover) return pauseRoom(g, now);
  valid(isAdmin(g, p.id), 'Керування доступне лише адміністратору.');
  if (command === 'transfer') return transfer(g, number);
  if (command === 'skipPlayer') {
    valid(p.number !== number, 'Не можна пропустити власну відповідь.');
    skipPlayer(g, number);
    if (g.mode === 'wordtrap') return expireTraps(g, now);
    if (complete(g)) advance(g, now);
    return;
  }
  if (command === 'cancelVote') {
    valid(g.motion?.turn === g.turn, 'Немає голосування.');
    delete g.motion;
    return;
  }
  if (command === 'kick') return kick(g, number, now);
  if (command === 'pause') return pauseRoom(g, now);
  if (command === 'resume') {
    resumeRoom(g, now);
    if (complete(g)) advance(g, now);
    expireTraps(g, now);
    return;
  }
  if (command === 'extend') return extendRoom(g);
  if (command === 'lobby') {
    valid(g.phase !== 'lobby', 'Ви вже в лобі.');
    delete g.paused;
    delete g.pausedTeam;
    if (g.mode === 'wordtrap') return modes.wordtrap.control(g, 'lobby', now);
    return drive(g, 'lobby', now);
  }
  if (command === 'start') {
    valid(g.phase === 'lobby' && canStart(g), 'Перевір склад гравців.');
    return advance(g, now);
  }
  if (command === 'restart') {
    valid(
      !['lobby', 'result'].includes(g.phase) && canStart(g),
      'Для перегравання потрібен повний склад онлайн.',
    );
    if (g.mode === 'wordtrap') modes.wordtrap.control(g, 'restart', now);
    else if (g.mode === 'witness') deal(g, now, true);
    else drive(g, 'redial', now, { restart: true });
    delete g.paused;
    delete g.pausedTeam;
    return;
  }
  if (command === 'skip') {
    valid(g.phase !== 'lobby', 'Гру ще не почали.');
    valid(
      g.motion?.turn !== g.turn,
      'Спочатку завершіть або скасуйте голосування за зміну балів.',
    );
    valid(
      g.phase !== 'doubleConfirm',
      'Потрібна згода всіх. Пропусти лише відсутніх учасників.',
    );
    if (g.paused) resumeRoom(g, now);
    return advance(g, now);
  }
  if (command === 'speaker') {
    valid(
      g.mode === 'twin' && g.phase === 'discuss' && !g.paused,
      'Не час для пояснень.',
    );
    if (g.session.cursor + 1 >= g.session.order.length) return advance(g, now);
    drive(g, 'speaker', now, { index: g.session.cursor + 1 });
    g.turn++;
    return;
  }
  if (command === 'reroll') {
    valid(
      g.mode === 'debate' && g.phase === 'pitch' && !g.paused,
      'Вибір теми завершено.',
    );
    drive(g, 'reroll', now);
    g.session.topicVotes = {};
    g.turn++;
    return;
  }
  if (command === 'evidence') {
    valid(
      g.mode === 'hotline' && g.phase === 'phone' && !g.paused,
      'Дзвінок не активний.',
    );
    return drive(g, 'evidence', now, { index: m.index });
  }
  valid(false, 'Невідома команда.');
}
export function action(g, id, m, now) {
  if (g.excluded?.includes(id)) throw Error('Тебе виключено з кімнати.');
  if (!g.shared) {
    if (g.host === id && m.type === 'control') {
      valid(m.turn === g.turn && !g.legacy, 'Онови сторінку.');
      if (m.command === 'kick') return kick(g, m.number, now);
      valid(m.command === 'transfer', 'Невідома команда.');
      transfer(g, m.number);
      g.shared = true;
      g.host = null;
      g.hostAway = null;
      if (g.phase === 'talk' && g.talk?.active == null) {
        const team = g.talk?.seconds.findIndex((n) => n > 0) ?? -1;
        if (team < 0) begin(g, 'answers', 0, now);
        else switchTalk(g, team, now);
      }
      if (g.timer?.left !== undefined) g.paused = true;
      return;
    }
    return dispatch(g, id, m, now);
  }
  if (['join', 'resume', 'leave', 'edit'].includes(m.type)) {
    dispatch(g, id, m, now);
    if (m.type === 'edit' && m.team !== undefined) g.confirmations = null;
    presence(g, now);
    if (m.type === 'leave' && g.motion?.turn !== g.turn && complete(g))
      advance(g, now);
    return;
  }
  const p = g.players.find((x) => x.id === id);
  valid(
    p?.online && m.turn === g.turn,
    'Перевір підключення або зачекай на оновлення етапу.',
  );
  if (m.type === 'elect') return elect(g, p, m.number);
  if (m.type === 'control') return control(g, p, m, now);
  valid(!g.paused, 'Гра на паузі.');
  valid(
    g.skips?.turn !== g.turn || !g.skips.numbers.includes(p.number),
    'Ти пропускаєш цей етап.',
  );
  if (['proposeRule', 'ruleVote'].includes(m.type))
    return ruleVote(g, p, m, (ruling) => drive(g, 'adjust', now, ruling));
  valid(g.motion?.turn !== g.turn, 'Спочатку завершіть голосування.');
  if (['move', 'swap', 'shuffle'].includes(m.type)) {
    valid(
      g.phase === 'lobby' && isAdmin(g, id) && (!modes[g.mode] || teamMode(g)),
      'Лише адміністратор формує команди.',
    );
    drive(g, m.type, now, { a: m.a, b: m.b });
    g.confirmations = null;
    return;
  }
  const turn = g.turn;
  if (
    g.mode !== 'wordtrap' &&
    ['agree', 'doneSpeaking', 'voteTopic', 'confirmMission'].includes(m.type)
  )
    groupAction(g, p, m, now);
  else dispatch(g, id, m, now);
  if (g.turn === turn && complete(g)) advance(g, now);
}
