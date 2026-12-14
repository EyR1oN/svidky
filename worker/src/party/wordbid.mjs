import {
  award,
  check,
  draw,
  phase,
  pickSpeakers,
  result,
  shuffle,
  writing,
} from './common.mjs';
import { words } from './wordtrap-words.mjs';

// Indexed by the winning limit; the client also uses this table for previews.
const stakes = [
  null,
  [8, -4],
  [7, -2],
  [6, -2],
  [5, -1],
  [4, -1],
  [3, -1],
  [3, -1],
  [2, -1],
  [2, -1],
  [2, -1],
];
const key = (text) => text.toLowerCase().replace(/['’ʼ`\u0301-]/gu, '');
const present = (g, n) => g.players.some((p) => p.number === n);

function finish(g, r, outcome) {
  r.outcome = outcome;
  r.earned = Object.fromEntries(r.people.map((p) => [p.number, 0]));
  if (outcome === 'judged') {
    const votes = Object.values(r.votes);
    r.tally = r.variants.map((_, i) => {
      const yes = votes.filter((v) => v[i]).length;
      return { yes, no: votes.length - yes, accepted: yes * 2 > votes.length };
    });
    r.hits = 0;
    for (const [id, index] of Object.entries(r.selection)) {
      if (!r.tally[index].accepted) continue;
      r.hits++;
      r.earned[id] = 2;
    }
    const margin = 2 * r.hits - Object.keys(r.answers).length;
    const [win, loss] = stakes[r.limit];
    r.earned[r.giver] = margin > 0 ? win : margin < 0 ? loss : 0;
    if (r.prediction === (margin > 0 ? 'yes' : 'no')) r.earned[r.rival] = 1;
  }
  for (const p of r.people) award(g, p.number, r.earned[p.number]);
  result(g);
}

function bid(g, r, amount, now) {
  const id = r.bidder;
  const other = r.speakers.find((n) => n !== id);
  r.bids.push({ id, amount });
  if (amount) {
    r.giver = id;
    r.limit = amount;
  }
  const firstPass = r.bids.length === 1 && amount === 0;
  const canCounter = amount > 1 && r.bids[0].amount !== 0;
  if ((firstPass || canCounter) && present(g, other)) {
    r.bidder = other;
    return phase(g, 'wordBids', now, 30);
  }
  if (!r.giver) return finish(g, r, 'pass');
  if (!present(g, r.giver)) return finish(g, r, 'noHint');
  r.rival = r.speakers.find((n) => n !== r.giver);
  phase(g, 'wordHint', now, 45);
}

function advance(g, r, now) {
  switch (g.phase) {
    case 'wordBids':
      return bid(g, r, 0, now);
    case 'wordHint':
      if (!r.hint) return finish(g, r, 'noHint');
      if (
        !g.players.some(
          (p) =>
            !r.speakers.includes(p.number) &&
            r.people.some((x) => x.number === p.number),
        )
      )
        return finish(g, r, 'noAnswers');
      return phase(g, 'wordGuess', now, 45);
    case 'wordGuess': {
      if (!Object.keys(r.answers).length) return finish(g, r, 'noAnswers');
      // Group duplicates only, never compare an answer against the secret.
      const groups = new Map();
      for (const [n, text] of Object.entries(r.answers)) {
        const k = text.toLowerCase();
        if (!groups.has(k)) groups.set(k, { text, ids: [] });
        groups.get(k).ids.push(n);
      }
      r.selection = {};
      r.variants = shuffle([...groups.values()]).map(({ text, ids }, i) => {
        for (const n of ids) r.selection[n] = i;
        return text;
      });
      return phase(g, 'wordVote', now, Math.max(45, 10 * r.variants.length));
    }
    case 'wordVote':
      return finish(g, r, Object.keys(r.votes).length ? 'judged' : 'noVotes');
    default:
      check(false);
  }
}

export const wordbid = {
  min: 3,
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    r.speakers = pickSpeakers(g, r.people);
    r.bidder = r.speakers[0];
    r.word = draw(g, 'trapWords', words);
    r.bids = [];
    r.answers = {};
    r.votes = {};
    phase(g, 'wordBids', now, 30);
  },
  act(g, r, id, m, now) {
    if (!id) {
      check(m.type === 'next');
      return advance(g, r, now);
    }
    if (g.phase === 'wordBids') {
      check(m.type === 'wordBid' && r.bidder === id);
      check(
        typeof m.amount === 'string' &&
          /^(?:[0-9]|10)$/.test(m.amount) &&
          Number(m.amount) < (r.limit ?? 11),
        'Потрібна менша ставка або пас.',
      );
      return bid(g, r, Number(m.amount), now);
    }
    if (g.phase === 'wordHint') {
      if (id === r.rival) {
        check(
          !r.prediction &&
            m.type === 'predict' &&
            ['yes', 'no'].includes(m.choice),
        );
        r.prediction = m.choice;
        return;
      }
      check(m.type === 'hint' && id === r.giver && !r.hint);
      const text = writing(m.text, r.limit * 32);
      const parts = text.split(' ');
      check(parts.length <= r.limit, `Забагато слів. Твій ліміт: ${r.limit}.`);
      check(
        parts.every((x) => /^[а-щьюяіїєґ]+(?:['’ʼ`][а-щьюяіїєґ]+)*$/iu.test(x)),
        'Пиши українськими літерами через пробіл, без цифр і пунктуації.',
      );
      check(
        !parts.some((x) => key(x) === key(r.word)) &&
          key(parts.join('')) !== key(r.word),
        'Не називай загадане слово.',
      );
      r.hint = text;
      return;
    }
    if (g.phase === 'wordGuess') {
      check(
        m.type === 'wordGuess' && !r.speakers.includes(id) && !r.answers[id],
      );
      r.answers[id] = writing(m.text, 60);
      return;
    }
    check(g.phase === 'wordVote' && m.type === 'wordVote' && !r.votes[id]);
    r.votes[id] = r.variants.map((_, i) => {
      const value = m['v' + i];
      check(['yes', 'no'].includes(value), 'Оціни кожну відповідь.');
      return value === 'yes';
    });
  },
  view(g, r, id) {
    const done = g.phase === 'result';
    const data = {
      speakers: r.speakers,
      bids: r.bids,
      limit: r.limit,
      stakes,
      giver: r.giver,
      rival: r.rival,
    };
    if (r.speakers.includes(id) || g.phase === 'wordVote' || done)
      data.word = r.word;
    if (g.phase === 'wordBids') data.bidder = r.bidder;
    if (g.phase === 'wordHint') {
      if (id === r.giver && r.hint) {
        data.sent = true;
        data.myHint = r.hint;
      }
      if (id === r.rival && r.prediction) {
        data.sent = true;
        data.prediction = r.prediction;
      }
    } else if (g.phase !== 'wordBids') data.hint = r.hint;
    if (g.phase === 'wordGuess' && r.answers[id]) {
      data.sent = true;
      data.myAnswer = r.answers[id];
    }
    if (g.phase === 'wordVote') {
      data.variants = r.variants;
      data.sent = !!r.votes[id];
    }
    if (done)
      Object.assign(data, {
        outcome: r.outcome,
        earned: r.earned,
        prediction: r.prediction,
        hits: r.hits,
        answers: r.answers,
        selection: r.selection,
        tally: r.tally,
        variants: r.variants,
      });
    return data;
  },
};
