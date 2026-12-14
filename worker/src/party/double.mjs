import {
  award,
  check,
  draw,
  one,
  phase,
  result,
  shuffle,
  writing,
} from './common.mjs';
import { words } from './wordtrap-words.mjs';

// Neighbouring entries in the dictionary are mostly related. Spread each
// hand across 12 different sections instead of drawing a cluster of synonyms.
const sections = Array.from({ length: 20 }, (_, i) =>
  words.slice(i * 100, i * 100 + 100),
);
function hand(g, previous = [], keep = null) {
  const held = keep === null ? [] : [previous[keep]];
  const pool = shuffle(
    sections.map((_, i) => i).filter((i) => !sections[i].includes(held[0])),
  );
  for (const i of pool.slice(0, 12 - held.length)) {
    let word = draw(g, `double${i}`, sections[i]);
    if (previous.includes(word)) word = draw(g, `double${i}`, sections[i]);
    held.push(word);
  }
  return held;
}

function bonus(hits, total) {
  if (!hits) return 0;
  if (hits === total) return 5;
  return 1 + Math.floor((4 * hits) / total);
}

function proposal(r) {
  const preview = {},
    tally = {};
  let full = 0;
  for (const [n, text] of Object.entries(r.answers)) {
    const counts = [0, 0, 0];
    if (text)
      for (const ballot of Object.values(r.votes)) {
        if (Object.hasOwn(ballot, n)) counts[ballot[n]]++;
      }
    // Require a majority separately for the first and second concept.
    const hits =
      counts[2] > counts[0] + counts[1]
        ? 2
        : counts[1] + counts[2] > counts[0]
          ? 1
          : 0;
    tally[n] = counts;
    preview[n] = [0, 1, 3][hits];
    if (hits === 2) full++;
  }
  const reports = Object.values(r.reports).filter(Boolean).length;
  const required = Math.floor((r.people.length - 1) / 2) + 1;
  const denied = reports >= required;
  preview[r.narrator] = denied ? 0 : bonus(full, Object.keys(r.answers).length);
  return { preview, tally, full, reports, required, denied };
}

function update(g, r) {
  const before = r.proposal;
  r.proposal = proposal(r);
  if (
    before &&
    (before.denied !== r.proposal.denied ||
      Object.keys(r.proposal.preview).some(
        (n) => before.preview[n] !== r.proposal.preview[n],
      ))
  ) {
    r.revision++;
    g.confirmations = null;
  }
}

function finish(g, r) {
  r.earned = {};
  for (const { number: n } of r.people) {
    r.earned[n] = r.proposal?.preview[n] ?? 0;
    award(g, n, r.earned[n]);
  }
  g.stats[r.narrator] = (g.stats[r.narrator] ?? 0) + 1;
  g.lastNarrator = r.narrator;
  result(g);
}

function advance(g, r, now) {
  switch (g.phase) {
    case 'doubleChoose':
      r.cancelled = true;
      return finish(g, r);
    case 'doubleGuess':
      if (Object.values(r.answers).some(Boolean))
        return phase(g, 'doubleJudge', now);
      return confirmStage(g, r, now);
    case 'doubleJudge':
      return confirmStage(g, r, now);
    case 'doubleConfirm':
      return finish(g, r);
    default:
      check(false);
  }
}
function confirmStage(g, r, now) {
  r.revision = 1;
  update(g, r);
  phase(g, 'doubleConfirm', now);
}

export const double = {
  min: 3,
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    g.stats ??= {};
    const ids = r.people.map((p) => p.number);
    const least = Math.min(...ids.map((n) => g.stats[n] ?? 0));
    const pool = ids.filter((n) => (g.stats[n] ?? 0) === least);
    r.narrator = one(
      pool.length > 1 ? pool.filter((n) => n !== g.lastNarrator) : pool,
    );
    r.choices = hand(g);
    r.answers = {};
    r.votes = {};
    r.reports = {};
    phase(g, 'doubleChoose', now);
  },
  act(g, r, id, m, now) {
    if (!id) {
      check(m.type === 'next');
      return advance(g, r, now);
    }
    if (g.phase === 'doubleChoose') {
      check(id === r.narrator);
      if (m.type === 'refreshPair') {
        check(
          !r.refreshed &&
            (m.keep === null ||
              (Number.isInteger(m.keep) && r.choices[m.keep])),
        );
        r.choices = hand(g, r.choices, m.keep);
        r.refreshed = true;
        r.kept = m.keep !== null;
        return phase(g, 'doubleChoose', now);
      }
      check(
        m.type === 'pickPair' &&
          [m.first, m.second].every(
            (x) => typeof x === 'string' && /^(?:[0-9]|1[01])$/.test(x),
          ) &&
          m.first !== m.second,
        'Обери два різні слова.',
      );
      r.pair = [r.choices[m.first], r.choices[m.second]];
      delete r.choices;
      return phase(g, 'doubleGuess', now, 90);
    }
    if (g.phase === 'doubleGuess') {
      if (id === r.narrator) {
        check(m.type === 'noMore' && !r.noMore);
        r.noMore = true;
        return;
      }
      check(
        ['pairGuess', 'pairPass'].includes(m.type) &&
          !Object.hasOwn(r.answers, id),
      );
      r.answers[id] = m.type === 'pairPass' ? '' : writing(m.text, 160);
      return;
    }
    if (g.phase === 'doubleJudge') {
      check(m.type === 'pairRatings' && !r.votes[id]);
      const ballot = {};
      for (const [n, text] of Object.entries(r.answers)) {
        if (!text) continue;
        const mark = m['p' + n];
        check(['0', '1', '2'].includes(mark), 'Оціни кожну відповідь.');
        ballot[n] = Number(mark);
      }
      r.votes[id] = ballot;
      return;
    }
    check(g.phase === 'doubleConfirm');
    if (m.type === 'changeRating') {
      check(
        Number.isInteger(m.number) &&
          r.answers[m.number] &&
          [0, 1, 2].includes(m.value),
      );
      (r.votes[id] ??= {})[m.number] = m.value;
    } else {
      check(
        m.type === 'reportPair' &&
          id !== r.narrator &&
          typeof m.value === 'boolean',
      );
      r.reports[id] = m.value;
    }
    update(g, r);
  },
  view(g, r, id) {
    const state = { narrator: r.narrator };
    const mine = id === r.narrator;
    if (g.phase === 'doubleChoose') {
      if (mine)
        Object.assign(state, {
          choices: r.choices,
          refreshed: r.refreshed,
          kept: r.kept,
        });
      return state;
    }
    if (g.phase === 'doubleGuess') {
      if (mine) state.pair = r.pair;
      if (Object.hasOwn(r.answers, id))
        Object.assign(state, { sent: true, myAnswer: r.answers[id] });
      state.noMore = !!r.noMore;
      return state;
    }
    Object.assign(state, { pair: r.pair, answers: r.answers });
    if (g.phase === 'doubleJudge') state.sent = !!r.votes[id];
    if (g.phase === 'doubleConfirm')
      Object.assign(state, {
        myRatings: r.votes[id],
        reported: !!r.reports[id],
        revision: r.revision,
      });
    if (r.proposal) Object.assign(state, r.proposal);
    if (g.phase === 'result')
      Object.assign(state, { earned: r.earned, cancelled: r.cancelled });
    return state;
  },
};
