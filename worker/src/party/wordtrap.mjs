import {
  award,
  check,
  draw,
  phase,
  pickSpeakers,
  result,
  writing,
  standings,
} from './common.mjs';
import { words } from './wordtrap-words.mjs';

const key = (text) =>
  text
    .toLowerCase()
    .replace(/['’ʼ`\u0300\u0301]/gu, '')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();
const inRound = (r, n) => r.people.some((p) => p.number === n);
const online = (g) => g.players.filter((p) => p.online);
const participants = (g, includeSkipped = false) =>
  online(g).filter(
    (p) =>
      (!g.session || g.phase === 'result' || inRound(g.session, p.number)) &&
      (includeSkipped ||
        !(g.skips?.turn === g.turn && g.skips.numbers.includes(p.number))),
  );

function plan(g) {
  if (g.phase === 'lobby') return 'start';
  if (g.phase === 'result')
    return g.round >= g.rounds || online(g).length < 3 ? 'lobby' : 'again';
  if (!['planting', 'inspectTraps'].includes(g.phase)) return null;
  const players = participants(g, true);
  if (players.length < 3) return online(g).length >= 3 ? 'restart' : 'lobby';
  if (g.session.speakers.some((n) => !players.some((p) => p.number === n)))
    return 'restart';
  return g.phase === 'planting' ? 'inspect' : 'explain';
}
function begin(g, now, replay) {
  const people = online(g).map(({ number, nick, team }) => ({
    number,
    nick,
    team,
  }));
  check(people.length >= 3, 'Для гри потрібні троє онлайн.');
  if (!g.stats) g.rounds = people.length * g.cycles;
  if (replay) {
    if (g.stats?.queue && !g.stats.balancing)
      g.stats.queue.unshift(g.session.speakers);
  } else g.round++;
  g.session = {
    people,
    speakers: pickSpeakers(g, people),
    traps: {},
    removals: {},
    reports: {},
    votes: {},
  };
  g.session.word = draw(g, 'trapWords', words);
  phase(g, 'planting', now);
}
function agree(g, p, m, now) {
  const step = plan(g),
    players = participants(g);
  check(
    step &&
      m.plan === step &&
      typeof m.value === 'boolean' &&
      players.includes(p),
  );
  check(
    step !== 'start' || players.length >= 3,
    'Для старту потрібно троє онлайн.',
  );
  const r = g.session;
  if (m.value && step === 'inspect' && !r.speakers.includes(p.number))
    check(r.traps[p.number], 'Спочатку постав свою пастку.');
  const ready = (g.trapReady ??= {});
  if (m.value) ready[p.number] = step;
  else delete ready[p.number];
  if (!players.every((x) => ready[x.number] === step)) return;
  advance(g, now, step);
}
function advance(g, now, step) {
  const r = g.session;
  g.trapReady = {};
  switch (step) {
    case 'start':
    case 'again':
    case 'restart':
      return begin(g, now, step === 'restart');
    case 'inspect':
      return phase(g, 'inspectTraps', now);
    case 'explain':
      for (const n of Object.keys(r.removals)) delete r.traps[n];
      return phase(g, 'explaining', now, 60);
    case 'lobby':
      g.round = 0;
      g.points = {};
      g.session = null;
      delete g.stats;
      return phase(g, 'lobby', now);
  }
}
function finishVote(g, force = false) {
  const r = g.session;
  const votes = Object.values(r.votes);
  if (
    !force &&
    (!votes.length ||
      participants(g).some((p) => !Object.hasOwn(r.votes, p.number)))
  )
    return;
  r.yes = votes.filter(Boolean).length;
  r.no = votes.length - r.yes;
  r.groups = Object.entries(r.traps).map(([n, text]) => ({
    number: +n,
    text,
    hit: !!r.reports[n],
    markedBy: r.reports[n],
  }));
  const hit = r.groups.some((x) => x.hit);
  r.outcome = hit ? 'trap' : r.yes > r.no ? 'pair' : 'pass';
  r.earned = {};
  for (const { number } of r.people) {
    const scored = hit
      ? r.traps[number] && r.reports[number]
      : r.outcome === 'pair' && r.speakers.includes(number);
    r.earned[number] = scored ? 2 : 0;
    award(g, number, r.earned[number]);
  }
  result(g);
}
export function trapDeadline(g) {
  return g.mode === 'wordtrap' && g.phase === 'explaining'
    ? (g.timer.end ?? Infinity)
    : Infinity;
}
export function expireTraps(g, now) {
  if (g.mode !== 'wordtrap' || g.paused) return;
  if (now >= trapDeadline(g)) phase(g, 'trapVote', now);
  if (g.phase === 'trapVote') finishVote(g);
  else if (g.phase !== 'explaining') {
    const step = plan(g),
      players = participants(g);
    // A missing last confirmation must not strand the rest of the group.
    if (
      players.length &&
      players.every((p) => g.trapReady[p.number] === step) &&
      (step !== 'start' || players.length >= 3)
    )
      agree(g, players[0], { value: true, plan: step }, now);
  }
}
export const wordtrap = {
  min: 3,
  pending(g) {
    if (!['planting', 'inspectTraps', 'trapVote'].includes(g.phase)) return [];
    return participants(g)
      .filter((p) =>
        g.phase === 'trapVote'
          ? !Object.hasOwn(g.session.votes, p.number)
          : g.trapReady[p.number] !== plan(g),
      )
      .map((p) => p.number);
  },
  control(g, command, now) {
    if (command === 'lobby') return advance(g, now, 'lobby');
    if (command === 'restart') return advance(g, now, 'restart');
    if (g.phase === 'explaining') return phase(g, 'trapVote', now);
    if (g.phase === 'trapVote') return finishVote(g, true);
    const step = plan(g);
    check(
      step !== 'lobby' || (g.phase === 'result' && g.round >= g.rounds),
      'Потрібно троє онлайн або поверніться у лобі.',
    );
    return advance(g, now, step);
  },
  migrate(g, now) {
    if (g.host === null) return;
    g.host = null;
    g.hostAway = null;
    g.trapReady = {};
    const r = g.session;
    if (!r) return;
    r.removals ??= {};
    r.votes ??= {};
    for (const n of Object.keys(r.reports))
      if (r.reports[n]) r.reports[n] = +n;
      else delete r.reports[n];
    if (g.phase === 'checkWords') phase(g, 'trapVote', now);
    if (g.phase === 'explaining' && !g.timer.end)
      g.timer = { end: now + g.timer.left };
    if (g.phase === 'result')
      r.groups = r.groups.map((x) => ({ ...x, number: x.authors[0] }));
  },
  act(g, p, m, now) {
    check(p?.online, 'Приєднайся до гри.');
    if (m.type === 'ready') return agree(g, p, m, now);
    const r = g.session,
      id = p.number;
    check(r && inRound(r, id));
    if (g.phase === 'trapVote') {
      check(
        m.type === 'voteWord' &&
          typeof m.guessed === 'boolean' &&
          !Object.hasOwn(r.votes, id),
      );
      r.votes[id] = m.guessed;
      return finishVote(g);
    }
    check(!r.speakers.includes(id), 'Лише мінери можуть змінювати пастки.');
    if (g.phase === 'planting' && m.type === 'plant') {
      const text = writing(m.text, 60),
        normalized = key(text);
      check(
        /\p{L}/u.test(normalized) && normalized.replaceAll(' ', '').length >= 2,
        'Введи слово або коротку фразу.',
      );
      check(
        !` ${normalized} `.includes(` ${key(r.word)} `),
        'Не можна використовувати саму відповідь.',
      );
      r.traps[id] = text;
      delete g.trapReady[id];
      return;
    }
    check(
      Number.isInteger(m.number) && Object.hasOwn(r.traps, m.number),
      'Немає такої пастки.',
    );
    if (g.phase === 'inspectTraps' && m.type === 'exclude') {
      check(typeof m.removed === 'boolean');
      if (!!r.removals[m.number] === m.removed) return;
      if (m.removed) r.removals[m.number] = id;
      else delete r.removals[m.number];
      // Miners agree to a specific list. The pair never sees its contents.
      for (const n of Object.keys(g.trapReady))
        if (!r.speakers.includes(+n)) delete g.trapReady[n];
      return;
    }
    check(
      g.phase === 'explaining' &&
        now < g.timer.end &&
        m.type === 'heard' &&
        typeof m.hit === 'boolean',
    );
    if (m.hit) r.reports[m.number] ??= id;
    else delete r.reports[m.number];
  },
  view(g, p, state) {
    const r = g.session,
      id = p?.number;
    const step = plan(g);
    if (step) {
      const active = participants(g);
      state.plan = step;
      state.ready = active
        .filter((x) => g.trapReady[x.number] === step)
        .map((x) => x.number);
      state.required = active.map((x) => x.number);
    }
    if (!r) return state;
    Object.assign(state, { people: r.people, points: g.points });
    if (g.phase === 'result') {
      state.standings = r.standings ?? standings(g);
      state.drawn = r.drawn;
    }
    if (!p) {
      state.speakers = r.speakers;
      if (g.phase === 'trapVote') state.count = Object.keys(r.votes).length;
      if (g.phase === 'result')
        Object.assign(state, {
          word: r.word,
          groups: r.groups,
          outcome: r.outcome,
          earned: r.earned,
          yes: r.yes,
          no: r.no,
        });
      return state;
    }
    if (!inRound(r, id)) return { ...state, standby: true };
    state.speakers = r.speakers;
    if (g.phase === 'result')
      return {
        ...state,
        word: r.word,
        groups: r.groups,
        outcome: r.outcome,
        earned: r.earned,
        yes: r.yes,
        no: r.no,
      };
    if (g.phase === 'trapVote')
      return {
        ...state,
        word: r.word,
        sent: Object.hasOwn(r.votes, id),
        choice: r.votes[id],
        count: Object.keys(r.votes).length,
        waiting: participants(g)
          .filter((x) => !Object.hasOwn(r.votes, x.number))
          .map((x) => x.number),
      };
    if (id !== r.speakers[1]) state.word = r.word;
    if (r.speakers.includes(id)) return state;
    if (g.phase === 'planting') return { ...state, mine: r.traps[id] };
    state.entries = Object.entries(r.traps).map(([n, text]) => ({
      number: +n,
      text,
      removedBy: r.removals[n],
      hit: !!r.reports[n],
      markedBy: r.reports[n],
    }));
    state.count = state.entries.filter((x) => !x.removedBy).length;
    state.removedCount = state.entries.length - state.count;
    return state;
  },
};
