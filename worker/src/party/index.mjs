import { parasite } from './parasite.mjs';
import { check, phase, standings } from './common.mjs';

import { butterfly } from './butterfly.mjs';
import { mind } from './mind.mjs';
import { auction } from './auction.mjs';
import { exchange } from './exchange.mjs';
import { hotline } from './hotline.mjs';
import { chat } from './chat.mjs';
import { twin } from './twin.mjs';
import { debate } from './debate.mjs';
import { wordtrap } from './wordtrap.mjs';
import { wordbid } from './wordbid.mjs';
import { double } from './double.mjs';
import { opinion } from './opinion.mjs';
import { mind as oldMind } from './legacy-mind.mjs';
import { hotline as oldHotline } from './legacy-hotline.mjs';
const legacy = { mind: oldMind, hotline: oldHotline };
export const modes = {
  parasite,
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
};
export const teamMode = (g) => modes[g.mode]?.teams || g.variant === 'teams';
function unavailable(g) {
  const r = g.session;
  if (!r) return [];
  let actors = [];
  if (g.phase === 'hunt') actors = r.people.map((p) => p.number);
  if (
    ['ring', 'phone', 'pitch', 'discussion', 'speech1', 'speech2'].includes(
      g.phase,
    )
  )
    actors = r.speakers;
  if (g.shared) {
    if (g.phase === 'discuss') actors = [r.order[r.cursor]];
    if (g.phase === 'bonus') actors = [r.odd];
    if (g.phase === 'wordBids') actors = [r.bidder];
    if (g.phase === 'wordHint' && !r.hint) actors = [r.giver];
    if (g.phase === 'doubleChoose' || (g.phase === 'doubleGuess' && !r.noMore))
      actors = [r.narrator];
    if (g.phase === 'compose' && !r.texts[r.focus]) actors = [r.focus];
  }
  return actors.filter(
    (id) => id && !g.players.some((p) => p.number === id && p.online),
  );
}
export function participants(g) {
  return g.players
    .filter(
      (x) =>
        x.online &&
        (!g.market || g.market.roster.some((p) => p.number === x.number)),
    )
    .map(({ nick, number, team }) => ({ nick, number, team }));
}
export function ready(g, people) {
  const game = modes[g.mode];
  return (
    people.length >= game.min &&
    people.length <= (game.max || Infinity) &&
    (!teamMode(g) ||
      [0, 1].every((t) => people.filter((p) => p.team === t).length >= 2))
  );
}
export function partyAction(g, p, m, now) {
  if (g.mode === 'wordtrap') return wordtrap.act(g, p, m, now);
  const game = g.legacy ? legacy[g.mode] : modes[g.mode];
  if (m.type === 'adjust') {
    check(
      !p &&
        g.phase === 'result' &&
        game.adjust &&
        [0, 1].includes(m.side) &&
        typeof m.value === 'boolean',
      'Змінити підсумок може лише ведучий після раунду.',
    );
    return game.adjust(g, g.session, m);
  }
  if (m.type === 'lobby' && !p) {
    g.round = 0;
    g.points = {};
    g.scores = [0, 0];
    g.session = null;
    delete g.stats;
    delete g.market;
    delete g.legacy;
    return phase(g, 'lobby', now);
  }
  const redial = m.type === 'redial';
  if (redial || g.phase === 'lobby' || g.phase === 'result') {
    check(
      !p &&
        (redial
          ? unavailable(g).length > 0 ||
            (g.shared && m.restart && !['lobby', 'result'].includes(g.phase))
          : m.type === 'next' && g.round < g.rounds),
    );
    const people = participants(g);
    check(
      ready(g, people),
      teamMode(g)
        ? 'Потрібно двоє онлайн у кожній команді.'
        : 'Перевір кількість гравців онлайн.',
    );
    if (redial && g.session?.speakers && g.stats?.queue && !g.stats.balancing)
      g.stats.queue.unshift(g.session.speakers);
    if (redial && g.mode === 'exchange' && g.session.opening) {
      const departed = g.market.accounts
        .filter((a) => a.departed)
        .map((a) => a.ids[0]);
      g.market.accounts = g.session.opening;
      for (const a of g.market.accounts)
        if (departed.includes(a.ids[0])) a.departed = true;
    }
    g.session = { people };
    if (!redial) g.round++;
    return game.start(g, g.session, now);
  }
  if (p)
    check(
      p.online && g.session.people.some((x) => x.number === p.number),
      'Дочекайся нового раунду.',
    );
  if (!p && g.timer && ['pause', 'extend'].includes(m.type)) {
    const left = g.timer.end ? Math.max(0, g.timer.end - now) : g.timer.left;
    if (m.type === 'pause') {
      check(left > 0);
      g.timer = g.timer.end ? { left } : { end: now + left };
    } else {
      if (g.mode === 'hotline' && g.phase === 'phone' && !g.legacy)
        g.session.duration += 30000;
      g.timer = g.timer.end
        ? { end: now + left + 30000 }
        : { left: left + 30000 };
    }
    return;
  }
  return game.act(g, g.session, p?.number, m, now);
}
export function partyView(g, p, state, now) {
  if (g.mode === 'wordtrap') return wordtrap.view(g, p, state);
  const r = g.session;
  if (!r) return state;
  if (g.phase === 'result') {
    state.drawn = r.drawn;
    state.canContinue = ready(g, participants(g));
    state.standings = r.standings ?? standings(g);
  }
  if (p && !r.people.some((x) => x.number === p.number)) {
    return { ...state, standby: true, people: r.people, points: g.points };
  }
  state.missing = unavailable(g);
  if (state.missing.length) state.canRedial = ready(g, participants(g));
  return Object.assign(
    state,
    { people: r.people, points: g.points },
    (g.legacy ? legacy[g.mode] : modes[g.mode]).view(g, r, p?.number, now),
  );
}
