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

// Use the room alarm, not a client timer. Adding time extends the call
// without moving the evidence already due at 30 and 60 seconds.
export function evidenceAt(g) {
  const r = g.session;
  if (
    g.mode !== 'hotline' ||
    g.phase !== 'phone' ||
    !g.timer?.end ||
    !(r?.opened < 2)
  )
    return Infinity;
  return g.timer.end - r.duration + 30000 * (r.opened + 1);
}
export function releaseEvidence(g, now) {
  while (evidenceAt(g) <= now) g.session.opened++;
}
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
      proof: story.proof,
      motive,
      options,
      answers: {},
      opened: 0,
      duration: 90000,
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
      r.answers[id] = r.options[m.pick];
      return;
    }
    if (m.type === 'evidence') {
      check(
        g.phase === 'phone' && m.index === r.opened && r.opened < 2,
        'Доказ уже відкрито.',
      );
      r.opened++;
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'ring') return phase(g, 'phone', now, 90);
    if (g.phase === 'phone') return phase(g, 'identify', now, 45);
    check(g.phase === 'identify');
    const guesses = Object.values(r.answers);
    r.hits = guesses.filter((x) => x === r.motive).length;
    r.bonus = performance(r.hits, guesses.length);
    r.earned = {};
    for (const { number: n } of r.people) {
      const points =
        n === defender
          ? r.bonus
          : r.answers[n] === r.motive
            ? n === caller
              ? 2
              : 1
            : 0;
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
      opened: r.opened,
      count: Object.keys(r.answers).length,
    };
    if (g.phase === 'result')
      return {
        ...data,
        charge: r.charge,
        motive: r.motive,
        evidence: r.proof.slice(0, r.opened),
        hits: r.hits,
        bonus: r.bonus,
        revoked: r.revoked,
        earned: r.earned,
        guess: r.answers[id],
      };
    if (id === caller)
      Object.assign(data, {
        charge: r.charge,
        evidence: r.proof.slice(0, r.opened),
      });
    if (id === defender) data.motive = r.motive;
    if (g.phase === 'identify' && id && id !== defender) {
      data.sent = !!r.answers[id];
      if (!data.sent) data.choices = r.options;
    }
    return data;
  },
};
