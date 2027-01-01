import { check, one } from './party/common.mjs';
import { modes, partyAction, participants, ready } from './party/index.mjs';
import { witnessCorrection } from './witness-score.mjs';

const online = (g) => g.players.filter((p) => p.online);
const find = (g, n) => g.players.find((p) => p.number === n);
export const isAdmin = (g, id) =>
  !!g.shared &&
  g.players.some((p) => p.online && p.number === g.admin && p.id === id);
export const isFinal = (g) =>
  g.phase === 'result' &&
  (g.mode === 'witness' ? g.winner != null : g.round >= g.rounds);

// No private cards, message text or reporter identity are sent to the admin.
// A target of zero flags the content itself (including anonymous answers).
export function reportIssue(g, p, { number, reason }) {
  check(p.number !== g.admin && p.reportTurn !== g.turn, 'Скаргу вже надіслано.');
  const subject = find(g, number);
  check(number === 0 || (subject && subject !== p), 'Учасник уже вийшов.');
  const labels = {
    abuse: 'Образи або погрози',
    content: 'Неприйнятний контент',
    personal: 'Чужі особисті дані',
    spam: 'Спам',
  };
  check(typeof reason === 'string' && Object.hasOwn(labels, reason));
  p.reportTurn = g.turn;
  const report = {
    target: number,
    subject: subject?.nick ?? 'Контент у кімнаті',
    reason: labels[reason],
    round: g.round,
  };
  g.reports = [...(g.reports || []).slice(-19), report];
}

export function transfer(g, number) {
  check(
    find(g, number)?.online && number !== g.admin,
    'Обери іншого гравця онлайн.',
  );
  g.admin = number;
  g.election = {};
  delete g.handover;
}

export function presence(g, now) {
  if (!g.shared) return;
  const peers = online(g);
  if (!peers.length) {
    g.emptyUntil ??= now + 300000;
    delete g.handover;
    return;
  }
  delete g.emptyUntil;
  const owner = find(g, g.admin);
  if (owner?.online) delete g.handover;
  else if (!owner || g.handover <= now) transfer(g, peers[0].number);
  else g.handover ??= now + 20000;
}

export function elect(g, p, number) {
  check(p.number !== g.admin && find(g, number)?.online && number !== g.admin);
  const votes = (g.election ??= {});
  if (votes[p.number] === number) delete votes[p.number];
  else votes[p.number] = number;
  const others = online(g).filter((x) => x.number !== g.admin);
  if (
    others.filter((x) => votes[x.number] === number).length >
    others.length / 2
  )
    transfer(g, number);
}

// Only timed challenges can end without a response. The same policy drives
// the alarm, incoming messages and the clock label on every screen.
const challenges = new Set([
  'study',
  'hunt',
  'phone',
  'chatting',
  'explaining',
]);
function suggested(g) {
  return (
    !!g.timer &&
    !challenges.has(g.phase) &&
    !(g.mode === 'exchange' && g.variant === 'blitz')
  );
}
export function stageDeadline(g) {
  if (!g.shared || g.paused || suggested(g)) return Infinity;
  return (g.phase === 'talk' ? g.talk?.deadline : g.timer?.end) ?? Infinity;
}
export function roomDeadline(g) {
  return Math.min(g.handover ?? Infinity, stageDeadline(g));
}

export function pauseRoom(g, now) {
  check(!g.paused && !['lobby', 'result'].includes(g.phase));
  g.paused = true;
  if (g.timer?.end) g.timer = { left: Math.max(0, g.timer.end - now) };
  if (g.talk?.active != null) {
    g.pausedTeam = g.talk.active;
    g.talk.seconds[g.pausedTeam] = Math.max(0, g.talk.deadline - now) / 1000;
    g.talk.active = null;
    g.talk.deadline = null;
  }
}
export function resumeRoom(g, now) {
  check(g.paused);
  delete g.paused;
  if (g.timer?.left != null) g.timer = { end: now + g.timer.left };
  if (g.pausedTeam != null) {
    g.talk.active = g.pausedTeam;
    g.talk.deadline = now + g.talk.seconds[g.pausedTeam] * 1000;
    delete g.pausedTeam;
  }
}
export function extendRoom(g) {
  if (g.phase === 'talk') {
    const team = g.pausedTeam ?? g.talk.active;
    check(team != null);
    g.talk.seconds[team] += 30;
    if (!g.paused) g.talk.deadline += 30000;
    return;
  }
  check(g.timer && !suggested(g), 'Цей етап не має ліміту часу.');
  if (g.timer.end) g.timer.end += 30000;
  else g.timer.left += 30000;
}

// Readiness belongs to a specific turn. Ballot phases use server receipts
// instead of asking people to confirm an already submitted action.
function group(g) {
  const r = g.session;
  if (adminAdvance(g)) return [];
  if (g.phase === 'result' && g.mode === 'exchange') return participants(g);
  if (['lobby', 'result'].includes(g.phase)) return online(g);
  if (g.mode === 'witness')
    return g.players.filter(
      (p) =>
        p.clues?.length && (g.phase !== 'talk' || p.team === g.talk?.active),
    );
  return r.people.filter((p) => {
    if (!find(g, p.number)) return false;
    switch (g.phase) {
      case 'echoHint':
        return p.number === r.author;
      case 'echoReply':
        return p.number !== r.author;
      case 'opinionForecast':
        return !!r.sides[p.number];
      case 'doubleChoose':
        return p.number === r.narrator;
      case 'doubleGuess':
        return p.number !== r.narrator;
      case 'wordBids':
        return p.number === r.bidder;
      case 'wordHint':
        return r.speakers.includes(p.number);
      case 'wordGuess':
        return !r.speakers.includes(p.number);
      case 'discussion':
      case 'ring':
        return r.speakers.includes(p.number);
      case 'rate':
        return !r.speakers.includes(p.number);
      case 'identify':
        return p.number !== r.speakers[1];
      case 'recognize':
        return p.number !== r.focus;
      case 'bonus':
        return p.number === r.odd;
      case 'discuss':
        return p.number === r.order[r.cursor];
      case 'bid':
      case 'market':
        return r.locked[p.team] === null;
      default:
        return true;
    }
  });
}
const flags = (g) =>
  g.confirmations?.turn === g.turn ? g.confirmations.values : {};
function submitted(g, p) {
  const r = g.session,
    n = p.number;
  if (g.skips?.turn === g.turn && g.skips.numbers.includes(n)) return true;
  switch (g.phase) {
    case 'echoReply':
      return !!r.cards[n];
    case 'echoVote':
      return !!r.votes[n];
    case 'opinionWrite':
      return Object.hasOwn(r.drafts, n);
    case 'opinionVote':
      return !!r.sides[n];
    case 'opinionForecast':
      return !!r.forecasts[n];
    case 'doubleGuess':
      return Object.hasOwn(r.answers, n);
    case 'doubleJudge':
      return !!r.votes[n];
    case 'wordHint':
      return n === r.giver ? !!r.hint : !!r.prediction;
    case 'wordGuess':
      return !!r.answers[n];
    case 'wordVote':
      return !!r.votes[n];
    case 'answers':
      return p.voted;
    case 'compose':
    case 'respond':
      return !!r.texts[n];
    case 'recognize':
      return !!r.votes[n];
    case 'suspect':
      return g.mode === 'parasite' ? !!r.links[n].guess : !!r.votes[n];
    case 'review':
      return Object.values(r.links).some((x) => x.target === n && x.decided);
    case 'rate':
      return !!r.ratings[n];
    case 'identify':
    case 'unmask':
      return Object.hasOwn(r.answers, n);
    case 'trade':
      return !!r.orders[n];
    case 'bonus':
      return r.guess !== undefined;
    case 'bid':
      return Object.hasOwn(r.bids[p.team], n);
    case 'market':
      return Object.hasOwn(r.solves[p.team], n) || flags(g)[n];
    case 'trap':
      return Object.hasOwn(r.paths[1 - p.team].votes, n);
    case 'chain':
      return !!r.paths[p.team].chains[n];
    case 'pitch':
      return Object.hasOwn(r.topicVotes ?? {}, n);
    default:
      return !!flags(g)[n];
  }
}
const manual = new Set([
  'doubleConfirm',
  'lobby',
  'result',
  'study',
  'talk',
  'ring',
  'discussion',
  'hunt',
  'cards',
  'brief',
  'chatting',
  'market',
  'phone',
]);
export function canStart(g) {
  if (g.mode === 'witness')
    return [0, 1].every(
      (t) => online(g).filter((p) => p.team === t).length >= 2,
    );
  return ready(g, participants(g));
}
function adminAdvance(g) {
  return (
    g.shared && g.phase === 'result' && ['wordbid', 'hotline'].includes(g.mode)
  );
}
export function sharedState(g, p) {
  const state = {
    shared: true,
    suggested: suggested(g),
    admin: g.admin,
    paused: !!g.paused,
    handover: g.handover,
  };
  if (p) {
    if (p.number === g.admin) {
      const reports = g.reports
        ?.filter((r) => r.target !== g.admin)
        .map(({ subject, reason, round }) => ({ subject, reason, round }));
      if (reports?.length) state.reports = reports;
    } else state.canReport = p.reportTurn !== g.turn;
    if (['lobby', 'result'].includes(g.phase))
      state.canStart = isFinal(g) || canStart(g);
    else if (p.number === g.admin) state.canRestart = canStart(g);
    state.election = g.election?.[p.number];
    state.support = online(g).filter(
      (x) => x.number !== g.admin && g.election?.[x.number] === p.number,
    ).length;
    state.voters = online(g).filter((x) => x.number !== g.admin).length;
  }
  if (p && g.skips?.turn === g.turn && g.skips.numbers.includes(p.number))
    state.skippedTurn = true;
  if (g.mode === 'wordtrap') {
    if (p?.number === g.admin) state.pending = modes.wordtrap.pending(g);
    return { ...state, final: isFinal(g) };
  }
  if (g.motion?.turn === g.turn) {
    const { title, votes, eligible } = g.motion;
    state.motion = {
      title,
      total: eligible.length,
      yes: Object.values(votes).filter(Boolean).length,
      no: Object.values(votes).filter((x) => !x).length,
    };
    if (p && eligible.includes(p.number))
      state.motion.mine = votes[p.number] ?? null;
  }
  if (adminAdvance(g)) {
    // Already-open auction tabs read the vote counter before rendering results.
    if (g.mode === 'wordbid')
      state.progress = {
        done: Object.keys(g.session.votes).length,
        total: g.session.people.length,
      };
    return { ...state, adminAdvance: true, final: isFinal(g) };
  }
  const members = group(g);
  const waiting = members.filter((x) => !submitted(g, x));
  state.progress = {
    total: members.length,
    done: members.length - waiting.length,
  };
  if (
    p?.number === g.admin &&
    !['lobby', 'result', 'discuss'].includes(g.phase)
  )
    state.pending = waiting.map((x) => x.number);
  // Never reveal which participant is secretly the double, or who has voted
  // for whom. Review and voting counters contain no answers.
  if (p && members.some((x) => x.number === p.number) && manual.has(g.phase)) {
    state.canAgree =
      g.phase !== 'market' ||
      !Object.hasOwn(g.session.solves[p.team], p.number);
    state.agreed = !!flags(g)[p.number];
  }
  if (g.phase === 'lobby' || g.phase === 'result') {
    state.final = isFinal(g);
    state.ready = members.filter((x) => submitted(g, x)).map((x) => x.number);
  }
  if (g.phase === 'pitch') {
    state.proposals = g.session.proposals.map((x) => x.text);
    if (p) state.topicVote = g.session.topicVotes?.[p.number];
  }
  return state;
}

// Only public outcomes may be contested. Impartial voters decide personal
// penalties, and a team cannot approve extra points for itself.
export function ruleVote(g, p, m, apply) {
  check(g.phase === 'result' && !g.legacy);
  const r = g.session;
  check(!r || r.people.some((x) => x.number === p.number));
  if (m.type === 'proposeRule') {
    check(g.motion?.turn !== g.turn, 'Спочатку завершіть поточне голосування.');
    const { side, slot } = m;
    let value = m.value;
    let title, exclude, opponents;
    check([0, 1].includes(side));
    if (g.mode === 'witness') {
      check([0, 1, 2].includes(slot));
      const row = g.rows[side][slot];
      value = witnessCorrection(row, value);
      const change = row.points ^ value;
      check(change, 'Такий результат уже зараховано.');
      const recipient = change === 2 ? side : 1 - side;
      const adding = value > row.points;
      // A team must consent to losing points, but cannot approve its own gain.
      opponents = adding ? 1 - recipient : recipient;
      const amount = change === 2 ? '2 бали' : '1 бал';
      title = `Справа «${g.names[side]}» · ${['Хто', 'Де', 'Подія'][slot]}: ${adding ? `зарахувати ${amount} команді` : `зняти ${amount} з команди`} «${g.names[recipient]}»?`;
    } else if (g.mode === 'butterfly') {
      check(
        [0, 1, 2].includes(slot) &&
          typeof value === 'boolean' &&
          r.paths[side].picks[slot],
      );
      opponents = value ? 1 - side : side;
      title = `${g.names[side]} · ${value ? 'зарахувати' : 'не зараховувати'} ланку ${slot + 1}: ${r.paths[side].picks[slot]}?`;
    } else {
      check(typeof value === 'boolean');
      if (g.mode === 'chat') {
        const o = r.owners[slot];
        check(
          side === 0 &&
            Number.isInteger(slot) &&
            o?.active &&
            o.performance &&
            !!o.revoked === value,
        );
        exclude = o.number;
      } else {
        check(
          g.mode === 'hotline' &&
            side === 1 &&
            r.bonus &&
            !!r.revoked === value,
        );
        exclude = r.speakers[1];
      }
      title = `${value ? 'Повернути' : 'Зняти'} бонус: ${r.people.find((x) => x.number === exclude).nick}?`;
    }
    const eligible = online(g)
      .filter(
        (x) =>
          x.number !== exclude &&
          (opponents === undefined || x.team === opponents) &&
          (!r || r.people.some((y) => y.number === x.number)),
      )
      .map((x) => x.number);
    check(eligible.length, 'Немає учасників для голосування.');
    g.motion = {
      turn: g.turn,
      title,
      eligible,
      votes: {},
      ruling: { side, slot, value },
    };
    g.confirmations = null;
    return;
  }
  const motion = g.motion;
  check(
    motion?.turn === g.turn &&
      motion.eligible.includes(p.number) &&
      typeof m.value === 'boolean',
  );
  motion.votes[p.number] = m.value;
  const votes = Object.values(motion.votes);
  if (votes.filter(Boolean).length * 2 > motion.eligible.length) {
    apply(motion.ruling);
    delete g.motion;
  } else if (votes.filter((v) => !v).length * 2 >= motion.eligible.length)
    delete g.motion;
}
export function agree(g, p, m) {
  check(!adminAdvance(g), 'Далі гру продовжить адміністратор.');
  check(
    manual.has(g.phase) &&
      group(g).some((x) => x.number === p.number) &&
      typeof m.value === 'boolean',
  );
  if (['lobby', 'result'].includes(g.phase) && !isFinal(g))
    check(canStart(g), 'Бракує гравців онлайн.');
  if (g.phase === 'market')
    check(!Object.hasOwn(g.session.solves[p.team], p.number));
  if (g.phase === 'doubleConfirm')
    check(
      m.revision === g.session.revision,
      'Оцінки змінилися. Перевір бали ще раз.',
    );
  if (g.confirmations?.turn !== g.turn)
    g.confirmations = { turn: g.turn, values: {} };
  g.confirmations.values[p.number] = m.value;
}
export function complete(g) {
  if (g.paused || g.mode === 'wordtrap') return false;
  if (g.phase === 'discuss') return g.session.cursor >= g.session.order.length;
  if (['lobby', 'result'].includes(g.phase) && !isFinal(g) && !canStart(g))
    return false;
  const members = group(g);
  if (
    [
      'doubleChoose',
      'echoHint',
      'echoReply',
      'echoVote',
      'doubleGuess',
      'opinionForecast',
      'bonus',
      'rate',
    ].includes(g.phase) &&
    !members.length
  )
    return true;
  if (
    g.mode === 'wordbid' &&
    ['wordHint', 'wordGuess', 'wordBids'].includes(g.phase) &&
    (!members.length ||
      (g.phase === 'wordHint' &&
        !g.session.hint &&
        (!find(g, g.session.giver) ||
          (g.skips?.turn === g.turn &&
            g.skips.numbers.includes(g.session.giver)))))
  )
    return true;
  return members.length > 0 && members.every((p) => submitted(g, p));
}
export function skipPlayer(g, number) {
  check(
    !g.paused && !['lobby', 'result', 'discuss'].includes(g.phase),
    'Зараз можна пропустити лише весь етап.',
  );
  if (g.mode === 'wordtrap') {
    check(modes.wordtrap.pending(g).includes(number));
    check(
      g.phase === 'trapVote' || !g.session.speakers.includes(number),
      'Для заміни пари переграйте раунд.',
    );
  } else {
    const p = group(g).find((x) => x.number === number);
    check(p && !submitted(g, p), 'Учасник уже відповів або не бере участі.');
  }
  if (g.skips?.turn !== g.turn) g.skips = { turn: g.turn, numbers: [] };
  g.skips.numbers.push(number);
}
export function winningTopic(r) {
  const votes = Object.values(r.topicVotes ?? {});
  const count = [r.topic, ...r.proposals].map(
    (_, i) => votes.filter((x) => x === i).length,
  );
  const best = Math.max(...count);
  return best ? one(count.flatMap((v, i) => (v === best ? [i] : []))) : 0;
}
export function advanceParty(g, now) {
  if (g.phase === 'pitch') {
    const topic = winningTopic(g.session);
    if (topic)
      return partyAction(
        g,
        null,
        { type: 'choose', pick: String(topic - 1) },
        now,
      );
  }
  partyAction(g, null, { type: 'next', force: true }, now);
  // A role can disappear before its turn. Temporary disconnects retain the seat.
  if (['bonus', 'rate'].includes(g.phase) && !group(g).length)
    partyAction(g, null, { type: 'next', force: true }, now);
}
export function groupAction(g, p, m, now) {
  const r = g.session;
  const n = p.number;
  if (m.type === 'agree') return agree(g, p, m);
  check(r && r.people.some((x) => x.number === n));
  if (m.type === 'voteTopic') {
    if (m.proposalCount !== undefined)
      check(
        m.proposalCount === r.proposals?.length,
        'Додали нову тезу. Обери ще раз.',
      );
    check(
      g.phase === 'pitch' &&
        Number.isInteger(m.choice) &&
        m.choice >= 0 &&
        m.choice <= r.proposals.length,
    );
    (r.topicVotes ??= {})[n] = m.choice;
  } else if (m.type === 'doneSpeaking') {
    check(
      g.phase === 'discuss' && r.order[r.cursor] === n && m.index === r.cursor,
    );
    if (++r.cursor >= r.order.length) return advanceParty(g, now);
    g.turn++;
  } else if (m.type === 'confirmMission') {
    check(g.phase === 'review' && typeof m.value === 'boolean');
    const link = Object.values(r.links).find((x) => x.target === n);
    check(link && !link.decided);
    link.done = m.value;
    link.decided = true;
  } else check(false);
}
