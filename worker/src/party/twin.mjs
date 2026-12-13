import {
  check,
  phase,
  draw,
  shuffle,
  one,
  writing,
  award,
  result,
} from './common.mjs';
import { pairs } from './twin-cards.mjs';

export const twin = {
  min: 3,
  start(g, r, now) {
    const { questions, pool, numeric } = draw(g, 'questionPairs', pairs);
    r.numeric = numeric;
    const [main, other] = shuffle(questions);
    const ids = r.people.map((p) => p.number);
    // Excluding the last double would tell them their own role this round.
    const odd = one(ids);
    const options = shuffle([
      main,
      ...shuffle(pool.filter((x) => !questions.includes(x))).slice(0, 3),
    ]);
    Object.assign(r, { main, other, odd, options, texts: {}, votes: {} });
    phase(g, 'respond', now, 45);
  },
  act(g, r, id, m, now) {
    if (id) {
      if (g.phase === 'respond' && m.type === 'respond') {
        check(!r.texts[id]);
        const text = writing(m.text, 100);
        check(
          !r.numeric || /^\d{1,12}([,.]\d{1,2})?$/.test(text),
          'Введи лише число без пояснень.',
        );
        r.texts[id] = r.numeric
          ? String(Number(text.replace(',', '.'))).replace('.', ',')
          : text;
      } else if (g.phase === 'suspect' && m.type === 'suspect') {
        check(
          !r.votes[id] &&
            r.people.some(
              (p) => p.number !== id && String(p.number) === m.pick,
            ),
        );
        r.votes[id] = +m.pick;
      } else {
        check(
          g.phase === 'bonus' &&
            m.type === 'bonus' &&
            id === r.odd &&
            r.guess === undefined &&
            typeof m.pick === 'string' &&
            /^[0-3]$/.test(m.pick),
        );
        r.guess = r.options[m.pick];
      }
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'respond') return phase(g, 'discuss', now, 90);
    if (g.phase === 'discuss') return phase(g, 'suspect', now, 30);
    if (g.phase === 'suspect') {
      r.tally = r.people.map(
        (p) => Object.values(r.votes).filter((n) => n === p.number).length,
      );
      const high = Math.max(...r.tally);
      r.caught =
        high > 0 &&
        r.tally.indexOf(high) === r.tally.lastIndexOf(high) &&
        r.people[r.tally.indexOf(high)].number === r.odd;
      return phase(g, 'bonus', now, 30);
    }
    check(g.phase === 'bonus');
    r.earned = {};
    for (const { number: n } of r.people) {
      const points =
        n === r.odd
          ? (r.caught ||
            !r.texts[n] ||
            !r.people.some((p) => p.number !== n && r.votes[p.number])
              ? 0
              : 3) + Number(r.guess === r.main)
          : r.votes[n] === r.odd
            ? 2
            : 0;
      r.earned[n] = points;
      award(g, n, points);
    }
    result(g);
  },
  view(g, r, id) {
    const active = r.people.some((p) => p.number === id);
    const data = {};
    if (active) data.numeric = r.numeric;
    if (active && ['respond', 'discuss', 'suspect'].includes(g.phase))
      data.question = id === r.odd ? r.other : r.main;
    if (g.phase !== 'respond') data.texts = r.texts;
    if (g.phase === 'respond' || g.phase === 'suspect') {
      const entries = g.phase === 'respond' ? r.texts : r.votes;
      data.sent = !!entries[id];
      data.count = Object.keys(entries).length;
    }
    if (g.phase === 'bonus' || g.phase === 'result') {
      Object.assign(data, {
        odd: r.odd,
        caught: r.caught,
        tally: r.tally,
        sent: r.guess !== undefined,
      });
      if (id === r.odd) data.optionsList = r.options;
    }
    if (g.phase === 'result')
      Object.assign(data, {
        main: r.main,
        other: r.other,
        guess: r.guess,
        earned: r.earned,
      });
    return data;
  },
};
