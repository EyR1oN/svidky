import {
  award,
  check,
  draw,
  performance,
  phase,
  pickSpeakers,
  result,
  shuffle,
} from './common.mjs';
import { cases, motives } from './explain-cards.mjs';

export const hotline = {
  min: 3,
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    r.speakers = pickSpeakers(g, r.people);
    const story = draw(
      g,
      'accusations',
      cases,
      (s) => !g.lastScenes?.includes(s.scene),
    );
    g.lastScenes = [...(g.lastScenes || []), story.scene].slice(-12);
    const motive = draw(g, 'motives', motives);
    const options = shuffle([
      motive,
      ...shuffle(motives.filter((x) => x !== motive)).slice(0, 5),
    ]);
    Object.assign(r, {
      charge: story.charge,
      motive,
      options,
      answers: {},
      praise: {},
    });
    phase(g, 'ring', now);
  },
  act(g, r, id, m, now) {
    const [caller, defender] = r.speakers;
    if (id) {
      check(
        g.phase === 'identify' &&
          m.type === 'identify' &&
          id !== defender &&
          !Object.hasOwn(r.answers, id),
      );
      check(
        typeof m.pick === 'string' && /^[0-5]$/.test(m.pick),
        'Обери мотив.',
      );
      check(
        m.praise === undefined || (id !== caller && m.praise === 'yes'),
        'Допит оцінюють лише слухачі.',
      );
      if (m.praise === 'yes') (r.praise ??= {})[id] = true;
      r.answers[id] = r.options[m.pick];
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'ring') return phase(g, 'phone', now, 90);
    if (g.phase === 'phone') return phase(g, 'identify', now, 45);
    check(g.phase === 'identify');
    const guesses = Object.values(r.answers);
    r.hits = guesses.filter((x) => x === r.motive).length;
    r.bonus = performance(r.hits, guesses.length);
    r.listeners = guesses.length - Number(Object.hasOwn(r.answers, caller));
    r.approvals = Object.keys(r.praise ?? {}).length;
    r.callerBonus = r.approvals * 2 > r.listeners ? 2 : 0;
    r.earned = {};
    for (const { number: n } of r.people) {
      const points =
        n === defender
          ? r.bonus
          : n === caller
            ? r.callerBonus + (r.answers[n] === r.motive ? 2 : 0)
            : Number(r.answers[n] === r.motive);
      r.earned[n] = points;
      award(g, n, points);
    }
    result(g);
  },
  adjust(g, r, { side, value }) {
    check(side === 1 && r.bonus, 'Немає бонусу за виправдання.');
    if (!!r.revoked === !value) return;
    r.revoked = !value;
    const id = r.speakers[1];
    r.earned[id] = value ? r.bonus : 0;
    award(g, id, value ? r.bonus : -r.bonus);
  },
  view(g, r, id) {
    const [caller, defender] = r.speakers;
    const data = {
      speakers: r.speakers,
      count: Object.keys(r.answers).length,
    };
    if (g.phase === 'result')
      return {
        ...data,
        charge: r.charge,
        motive: r.motive,
        breakdown: r.options.map((text) => ({
          text,
          voters: r.people.filter((p) => r.answers[p.number] === text).map((p) => p.number),
        })),
        callerBonus: r.callerBonus ?? 0,
        approvals: r.approvals,
        listeners: r.listeners,
        hits: r.hits,
        bonus: r.bonus,
        revoked: r.revoked,
        earned: r.earned,
        guess: r.answers[id],
      };
    if (id === caller) data.charge = r.charge;
    if (id === defender) data.motive = r.motive;
    if (g.phase === 'identify' && id && id !== defender) {
      data.sent = !!r.answers[id];
      if (!data.sent) data.choices = r.options;
    }
    return data;
  },
};
