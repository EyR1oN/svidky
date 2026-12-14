import {
  award,
  check,
  draw,
  phase,
  result,
  shuffle,
  writing,
} from './common.mjs';

// A circle still has a round if everyone passes on writing a question.
const spare = [
  [
    'Яку суперсилу обереш?',
    'Ставити час на паузу на 10 секунд',
    'Перемотувати час на хвилину назад раз на день',
  ],
  [
    'Що гірше на першому побаченні?',
    'Забути ім’я співрозмовника',
    'Зустріти за сусіднім столиком усю свою родину',
  ],
  [
    'Який подарунок обереш?',
    'Безкоштовна їжа в одному закладі назавжди',
    'Безкоштовні квитки на літак на рік',
  ],
  [
    'З ким легше жити?',
    'Сусід, що співає о шостій ранку',
    'Сусід, що вчиться грати на барабанах опівночі',
  ],
  [
    'Від чого легше відмовитися на рік?',
    'Від музики',
    'Від фільмів і серіалів',
  ],
  [
    'Куди вирушиш на один день?',
    'На сто років у минуле',
    'На сто років у майбутнє',
  ],
];

function balance(a, total) {
  const minority = Math.min(a, total - a);
  if (!minority) return 0;
  if (minority === Math.floor(total / 2)) return 5;
  return Math.max(1, Math.floor((10 * minority) / total));
}

function score(error, total) {
  if (!error) return 5;
  if (100 * error <= 15 * total) return 3;
  return error === 1 || 100 * error <= 30 * total ? 1 : 0;
}

function openPoll(g, r, now) {
  const s = g.stats;
  s.current ??= s.queue.shift();
  r.card = s.current;
  r.sides = {};
  r.forecasts = {};
  // Later circles may contain fewer dilemmas if someone passes.
  g.rounds = g.round + s.queue.length + (g.cycles - s.cycle) * r.people.length;
  phase(g, 'opinionVote', now);
}

function finish(g, r) {
  const s = g.stats;
  const total = Object.keys(r.sides).length;
  const countA = Object.values(r.sides).filter((v) => v === 'a').length;
  r.earned = Object.fromEntries(r.people.map((p) => [p.number, 0]));
  for (const [id, prediction] of Object.entries(r.forecasts)) {
    const actual = countA - Number(r.sides[id] === 'a');
    const error = Math.abs(actual - prediction.amount);
    const base = score(error, total - 1);
    const points = prediction.boost ? (base ? base * 2 : -3) : base;
    if (prediction.boost) s.used[id] = true;
    r.earned[id] = points;
    if (!error) s.exact[id] = (s.exact[id] ?? 0) + 1;
  }
  const { author } = r.card;
  if (author) {
    r.authorBonus = balance(
      countA - Number(r.sides[author] === 'a'),
      total - Number(Object.hasOwn(r.sides, author)),
    );
    r.earned[author] = r.authorBonus + (r.earned[author] ?? 0);
    s.split[author] = (s.split[author] ?? 0) + r.authorBonus;
  }
  for (const [id, points] of Object.entries(r.earned))
    award(g, Number(id), points);
  delete s.current;
  result(g);
}

export const opinion = {
  min: 4,
  max: 20,
  start(g, r, now) {
    const s = (g.stats ??= {
      cycle: 0,
      queue: [],
      exact: {},
      split: {},
      authors: {},
    });
    for (const p of r.people) s.authors[p.number] = p.nick;
    if (s.current || s.queue.length) return openPoll(g, r, now);
    if (!s.writing) {
      s.cycle++;
      s.writing = true;
      s.used = {};
    }
    r.drafts = {};
    g.rounds = g.round - 1 + (g.cycles - s.cycle + 1) * r.people.length;
    phase(g, 'opinionWrite', now);
  },
  act(g, r, id, m, now) {
    const s = g.stats;
    if (!id) {
      check(m.type === 'next');
      if (g.phase === 'opinionWrite') {
        s.queue = shuffle(Object.values(r.drafts).filter(Boolean));
        if (!s.queue.length) {
          const [question, a, b] = draw(g, 'opinionSpare', spare);
          s.queue.push({ question, a, b, author: null });
        }
        s.size = s.queue.length;
        s.writing = false;
        delete r.drafts;
        return openPoll(g, r, now);
      }
      if (g.phase === 'opinionVote') {
        r.others = Object.keys(r.sides).length - 1;
        if (r.others > 0 && g.players.some((p) => r.sides[p.number]))
          return phase(g, 'opinionForecast', now);
      } else check(g.phase === 'opinionForecast');
      return finish(g, r);
    }
    if (g.phase === 'opinionWrite') {
      check(!Object.hasOwn(r.drafts, id));
      if (m.type === 'passDilemma') {
        r.drafts[id] = null;
        return;
      }
      check(m.type === 'dilemma');
      const question = writing(m.question, 140),
        a = writing(m.a, 120),
        b = writing(m.b, 120);
      check(
        a.toLowerCase() !== b.toLowerCase(),
        'Варіанти А і Б мають відрізнятися.',
      );
      r.drafts[id] = { question, a, b, author: id };
      return;
    }
    if (g.phase === 'opinionVote') {
      check(
        m.type === 'pickSide' && ['a', 'b'].includes(m.side) && !r.sides[id],
      );
      r.sides[id] = m.side;
      return;
    }
    check(
      g.phase === 'opinionForecast' &&
        m.type === 'forecast' &&
        r.sides[id] &&
        !r.forecasts[id],
    );
    check(
      typeof m.amount === 'string' &&
        /^(0|[1-9]\d?)$/.test(m.amount) &&
        Number(m.amount) <= r.others,
      'Перевір кількість голосів.',
    );
    check(
      m.boost === undefined || (m.boost === 'yes' && !s.used[id]),
      'Подвоєння вже використано в цьому колі.',
    );
    r.forecasts[id] = { amount: Number(m.amount), boost: m.boost === 'yes' };
  },
  view(g, r, id) {
    const s = g.stats;
    const data = { cycle: s.cycle };
    if (g.phase === 'opinionWrite') {
      if (Object.hasOwn(r.drafts, id)) {
        data.sent = true;
        data.draft = r.drafts[id];
      }
      return data;
    }
    const { question, a, b, author } = r.card;
    Object.assign(data, {
      question,
      a,
      b,
      position: s.size - s.queue.length,
      size: s.size,
    });
    if (g.phase === 'result') {
      Object.assign(data, {
        author,
        authorBonus: r.authorBonus,
        sides: r.sides,
        forecasts: r.forecasts,
        earned: r.earned,
      });
      if (g.round === g.rounds)
        data.records = { exact: s.exact, split: s.split };
      // A question may outlive its author’s connection.
      if (author) data.authorName = s.authors[author];
      return data;
    }
    if (id) {
      data.mySide = r.sides[id];
      data.sent = g.phase === 'opinionVote' ? !!r.sides[id] : !!r.forecasts[id];
      if (g.phase === 'opinionForecast') {
        data.others = r.others;
        data.myForecast = r.forecasts[id];
        data.canBoost = !s.used[id];
      }
    }
    return data;
  },
};
