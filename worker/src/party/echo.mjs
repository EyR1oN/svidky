import { illustrations } from '../../../public/assets/echo-deck.js';
import {
  award,
  check,
  freshDeck,
  one,
  phase,
  record,
  result,
  shuffle,
  writing,
} from './common.mjs';

const deck = Object.keys(illustrations).map(Number);

function deal(g, ids, restart) {
  const { hands } = g.stats;
  const held = new Set(Object.values(hands).flat());
  // Don't record a private deal in session.drawn: results are public.
  const take = () => {
    if (!g.bags.echo?.length) {
      const pool = deck.filter((card) => !held.has(card));
      g.bags.echo = freshDeck(pool, g.recent?.echo, (i) => pool[i]).map(
        (i) => pool[i],
      );
    }
    const card = g.bags.echo.pop();
    held.add(card);
    return card;
  };
  const next = {};
  for (const id of ids) {
    const hand = restart ? [] : (hands[id] ?? []);
    while (hand.length < 5) hand.push(take());
    next[id] = hand;
  }
  g.stats.hands = next;
}

function start(g, r, now) {
  const ids = r.people.map((p) => p.number);
  if (!g.stats) {
    g.rounds = ids.length * g.cycles;
    g.stats = { hands: {}, turns: {} };
  }
  const stats = g.stats;
  const restart = !!stats.current;
  if (!ids.includes(stats.current)) {
    const count = (id) => stats.turns[id] ?? 0;
    const least = Math.min(...ids.map(count));
    const pool = ids.filter((id) => count(id) === least);
    stats.current = one(
      pool.length > 1 ? pool.filter((id) => id !== stats.last) : pool,
    );
  }
  r.author = stats.current;
  deal(g, ids, restart);
  r.cards = {};
  r.votes = {};
  phase(g, 'echoHint', now);
}

function finish(g, r) {
  const s = g.stats;
  const { author, votes } = r;
  const guests = r.people.map((p) => p.number).filter((id) => id !== author);
  const hits = guests.filter((id) => votes[id] === author).length;
  r.earned = {};
  r.bonuses = {};
  for (const { number: id } of r.people) {
    const match = votes[id] && votes[votes[id]] === id;
    const bonus = {
      echo: match ? 2 : 0,
      guessed: votes[id] === author ? 2 : 0,
      unique: id === author && hits === 1 ? 2 : 0,
      lure:
        id === author
          ? 0
          : Math.min(2, guests.filter((n) => votes[n] === id).length),
    };
    r.bonuses[id] = bonus;
    r.earned[id] = bonus.echo + bonus.guessed + bonus.unique + bonus.lure;
    award(g, id, r.earned[id]);
    s.hands[id] = s.hands[id].filter((card) => card !== r.cards[id]);
  }
  for (const card of r.table ?? []) record(g, 'echo', card);
  s.turns[author] = (s.turns[author] ?? 0) + 1;
  s.last = author;
  delete s.current;
  result(g);
}

function advance(g, r, now) {
  if (g.phase === 'echoHint') r.cancelled = 'Підказку пропущено';
  else if (g.phase === 'echoReply') {
    const cards = Object.values(r.cards);
    if (
      cards.length >= 3 &&
      g.players.some((p) => r.people.some((q) => p.number === q.number))
    ) {
      r.table = shuffle(cards);
      return phase(g, 'echoVote', now);
    }
    r.cancelled =
      'Для голосування потрібні авторська картка й хоча б дві відповіді';
  } else check(g.phase === 'echoVote');
  finish(g, r);
}

export const echo = {
  min: 3,
  max: 12,
  start,
  act(g, r, id, m, now) {
    if (!id) {
      check(m.type === 'next');
      return advance(g, r, now);
    }
    check(
      typeof m.card === 'string' && /^[1-9]\d{0,3}$/.test(m.card),
      'Обери картку.',
    );
    const card = Number(m.card);
    if (g.phase === 'echoVote') {
      check(m.type === 'echoVote' && !r.votes[id] && r.table.includes(card));
      const owner = r.people.find((p) => r.cards[p.number] === card).number;
      check(owner !== id, 'Обери чужу картку.');
      r.votes[id] = owner;
      return;
    }
    check(g.stats.hands[id].includes(card) && !r.cards[id]);
    if (g.phase === 'echoHint') {
      check(id === r.author && m.type === 'echoHint');
      r.hint = writing(m.text, 100);
      r.cards[id] = card;
      phase(g, 'echoReply', now);
      // A disconnected player retains their seat; a player who left cannot reply.
      const remaining = r.people.filter((p) =>
        g.players.some((q) => p.number === q.number),
      );
      if (remaining.length < 3) advance(g, r, now);
      return;
    }
    check(g.phase === 'echoReply' && m.type === 'echoReply' && id !== r.author);
    r.cards[id] = card;
  },
  view(g, r, id) {
    const state = { author: r.author, hint: r.hint };
    if (g.phase === 'result') {
      if (r.cancelled)
        return { ...state, cancelled: r.cancelled, earned: r.earned };
      return {
        ...state,
        table: r.table,
        cards: r.cards,
        votes: r.votes,
        earned: r.earned,
        bonuses: r.bonuses,
      };
    }
    if (g.phase === 'echoVote') state.table = r.table;
    if (!id) return state;
    if (r.cards[id]) state.myCard = r.cards[id];
    if (g.phase === 'echoVote') {
      state.sent = !!r.votes[id];
      if (state.sent) state.myVote = r.cards[r.votes[id]];
    } else if (r.cards[id]) state.sent = true;
    else state.hand = g.stats.hands[id];
    return state;
  },
};
