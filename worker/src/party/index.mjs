import { parasite } from './parasite.mjs';
import { check, phase } from './common.mjs';

import { butterfly } from './butterfly.mjs';
import { mind } from './mind.mjs';
import { auction } from './auction.mjs';
import { exchange } from './exchange.mjs';
import { hotline } from './hotline.mjs';
import { chat } from './chat.mjs';
import { twin } from './twin.mjs';
import { debate } from './debate.mjs';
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
};
export const teamMode = (g) => modes[g.mode]?.teams || g.variant === 'teams';
export function partyAction(g, p, m, now) {
  const game = modes[g.mode];
  if (m.type === 'lobby' && !p) {
    g.round = 0;
    g.points = {};
    g.scores = [0, 0];
    g.session = null;
    delete g.stats;
    delete g.market;
    return phase(g, 'lobby', now);
  }
  if (g.phase === 'lobby' || g.phase === 'result') {
    check(!p && m.type === 'next' && g.round < g.rounds);
    const people = g.players
      .filter((x) => x.online)
      .map(({ nick, number, team }) => ({ nick, number, team }));
    check(
      people.length >= game.min && people.length <= (game.max || Infinity),
      'Перевір кількість гравців онлайн.',
    );
    if (teamMode(g))
      check(
        [0, 1].every((t) => people.filter((x) => x.team === t).length >= 2),
        'Потрібно двоє онлайн у кожній команді.',
      );
    g.session = { people };
    g.round++;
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
    } else
      g.timer = g.timer.end
        ? { end: now + left + 30000 }
        : { left: left + 30000 };
    return;
  }
  return game.act(g, g.session, p?.number, m, now);
}
export function partyView(g, p, state, now) {
  const r = g.session;
  if (!r) return state;
  return Object.assign(
    state,
    { people: r.people, points: g.points },
    modes[g.mode].view(g, r, p?.number, now),
  );
}
