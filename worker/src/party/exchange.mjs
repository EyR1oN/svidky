import { check, shuffle, one, phase, result, draw, record } from './common.mjs';
import {
  makeEvents,
  dealDocuments,
  papersFor,
  shareDocument,
} from './exchange-documents.mjs';
import {
  assignAdvice,
  recommend,
  acceptAdvice,
  settleAdvice,
  adviceView,
  raiseGuarantee,
  reserved,
} from './exchange-advice.mjs';
import { universe, categories, leads, shocks } from './exchange-news.mjs';
import {
  variants,
  modifiers,
  roles,
  tradeGrants,
  goal,
  contracts,
  leader,
  chooseModifier,
} from './exchange-rules.mjs';

const cap = (v, min, max) => Math.min(max, Math.max(min, v));
const quote = (price, pct) =>
  Math.max(1, Math.round((price * (100 + pct)) / 100));
const signed = (n) => `${n > 0 ? '+' : ''}${n}%`;
const zeros = (m) => m.assets.map(() => 0);
const account = (m, id) => m.accounts.find((a) => a.ids.includes(id));
const value = (a, m) =>
  a.cash - a.debt + a.stock.reduce((s, q, i) => s + q * m.assets[i].price, 0);
const index = (x, size) =>
  typeof x === 'string' && /^(0|[1-9]\d?)$/.test(x) && +x < size;
const pressure = (m) => (m.modifier === 'loud' ? 16 : 8);
const fee = (m) => (m.modifier === 'free' ? 0 : m.modifier === 'fees' ? 5 : 1);
const offer = (price, m) => Math.ceil((price * (100 + fee(m))) / 100);
const bid = (price, m) => Math.floor((price * (100 - fee(m))) / 100);
const online = (g, id) => g.players.some((p) => p.number === id && p.online);

function open(g, r) {
  const team = g.variant === 'teams';
  const m = (g.market = {
    modifier: chooseModifier(g.modifier),
    assets: [],
    accounts: [],
    roster: r.people,
    printed: [],
    feeds: {},
  });
  const pairs = g.variant === 'blitz' ? 4 : g.variant === 'chaos' ? 6 : 5;
  const old = new Set(g.recent?.assets);
  const sectors = shuffle(categories).map((category) => {
    const keys = shuffle(
      universe.flatMap((x, i) => (x.category === category ? [i] : [])),
    )
      .sort((a, b) => Number(old.has(a)) - Number(old.has(b)))
      .slice(0, 2);
    return { category, keys, repeats: keys.filter((k) => old.has(k)).length };
  });
  for (const { category, keys } of sectors
    .sort((a, b) => a.repeats - b.repeats)
    .slice(0, pairs)) {
    for (const key of keys) {
      record(g, 'assets', key);
      const price = 20 + Math.floor(Math.random() * 71);
      m.assets.push({
        key,
        category,
        name: universe[key].name,
        price,
        base: price,
        history: [],
      });
    }
  }
  const seats = team
    ? [0, 1].map((t) => ({
        name: g.names[t],
        ids: r.people.filter((p) => p.team === t).map((p) => p.number),
      }))
    : r.people.map((p) => ({ name: p.nick, ids: [p.number] }));
  const deck = shuffle(Object.keys(roles)),
    tasks = shuffle(contracts);
  for (const seat of seats) {
    const role = deck.pop();
    const cash =
      m.modifier === 'small' ? 650 : m.modifier === 'rich' ? 1500 : 1000;
    const a = {
      ...seat,
      role,
      uses: roles[role][3] ?? 1,
      contract: tasks.pop(),
      cash: cash + (role === 'rich' ? 50 : 0),
      debt: 0,
      stock: zeros(m).fill(m.modifier === 'gifts' ? 1 : 0),
      line: [],
      trades: 0,
      bought: 0,
      sold: 0,
      volume: 0,
      best: 0,
    };
    a.value = value(a, m);
    a.line.push(a.value);
    m.accounts.push(a);
  }
}

function start(g, r, now) {
  if (!g.market) open(g, r);
  const m = g.market;
  m.accounts = m.accounts.filter((a) => !a.departed);
  for (const a of m.accounts)
    a.ids = a.ids.filter((id) => g.players.some((p) => p.number === id));
  r.people = m.roster.filter((p) =>
    g.players.some((x) => x.number === p.number),
  );
  r.orders = {};
  r.opening = structuredClone(m.accounts);
  r.tips = {};
  r.posts = [];
  r.effects = {};
  r.limits = {};
  const chaos = g.variant === 'chaos';
  r.shock =
    m.modifier === 'storm' || chaos || Math.random() < 0.35
      ? draw(g, 'shocks', shocks)
      : ['Світовий ринок без потрясінь', 0];
  r.events = makeEvents(g, r);
  dealDocuments(g, r, (id) => online(g, id));
  assignAdvice(m, r, (id) => online(g, id));
  phase(g, 'brief', now, g.variant === 'blitz' ? 40 : 90);
}
// Freeze each trader's budget at the start of the closed session. No teammate
// can spend someone else's allocation or race them to sell the same share.
function limits(g, a, id) {
  const cash = a.cash - reserved(g.session, a);
  if (a.ids.length === 1) return { cash, stock: [...a.stock] };
  const ids = a.ids.filter((n) => online(g, n));
  const pos = ids.indexOf(id);
  const portion = (total, offset) =>
    pos < 0
      ? 0
      : Math.floor(total / ids.length) +
        Number((pos + offset + g.round) % ids.length < total % ids.length);
  return { cash: portion(cash, 0), stock: a.stock.map(portion) };
}
function trade(g, r, now) {
  for (const a of g.market.accounts)
    for (const id of a.ids) r.limits[id] = limits(g, a, id);
  phase(g, 'trade', now, g.variant === 'blitz' ? 30 : 75);
}
function available(g, target, side) {
  const m = g.market;
  const a = m.accounts.find((x) => x.ids[0] === target && !x.departed);
  if (!a) return [];
  const shares = a.ids.filter((n) => online(g, n)).map((n) => limits(g, a, n));
  return m.assets.flatMap((x, i) => {
    const cost = offer(quote(x.price, pressure(m)), m);
    return shares.some((limit) =>
      side === 'sell' ? limit.stock[i] > 0 : limit.cash >= cost,
    )
      ? [i]
      : [];
  });
}
function order(g, r, id, msg) {
  const { orders } = msg;
  const m = g.market,
    limit = r.limits[id];
  check(
    !r.orders[id] &&
      orders &&
      typeof orders === 'object' &&
      !Array.isArray(orders),
    'Заявку вже подано або вона некоректна.',
  );
  let cost = 0;
  const quantities = zeros(m);
  for (const [key, q] of Object.entries(orders)) {
    check(
      index(key, m.assets.length) &&
        Number.isSafeInteger(q) &&
        Math.abs(q) <= 1000000,
      'Вкажи цілу кількість.',
    );
    check(-q <= limit.stock[key], 'У тебе недостатньо одиниць для продажу.');
    quantities[key] = q;
    cost += Math.max(0, q) * offer(quote(m.assets[key].price, pressure(m)), m);
  }
  check(cost <= limit.cash, 'Недостатньо монет з урахуванням резерву.');
  acceptAdvice(r, account(m, id), id, quantities, msg);
  r.orders[id] = quantities;
}
function flows(m, r) {
  const total = zeros(m);
  for (const order of Object.values(r.orders))
    order.forEach((q, i) => (total[i] += q));
  return total;
}
function power(g, r, id, msg) {
  const m = g.market,
    a = account(m, id),
    role = a.role;
  const type = roles[role][2];
  check(
    a.uses > 0 &&
      !r.effects[a.ids[0]] &&
      g.phase === (type === 'flow' ? 'trade' : 'brief'),
    'Здібність зараз недоступна.',
  );
  if (type === 'asset' || type === 'bluff')
    check(index(msg.asset, m.assets.length), 'Обери актив.');
  const i = type === 'asset' || type === 'bluff' ? +msg.asset : null,
    other = m.accounts.find(
      (b) => b !== a && !b.departed && String(b.ids[0]) === msg.rival,
    );
  if (type === 'rival') check(other, 'Обери суперника.');
  const event = (k) =>
    `${m.assets[k].name}: сума новин ${signed(r.events[k].news)}`;
  const effect = { note: 'Здібність діє до закриття торгів.' };
  if (Number.isInteger(i)) effect.i = i;
  switch (role) {
    case 'press':
      effect.note = event(i);
      break;
    case 'scout':
      effect.note = [event(i), event(i ^ 1)].join(' · ');
      break;
    case 'economist':
      effect.note = `${r.shock[0]} · ${signed(r.shock[1])}`;
      break;
    case 'oracle':
    case 'skeptic': {
      const rates = r.events.map((x) => x.news);
      effect.note = event(
        rates.indexOf((role === 'oracle' ? Math.max : Math.min)(...rates)),
      );
      break;
    }
    case 'spy':
      effect.note =
        `${other.name}: ${other.cash} ◉ · ` +
        other.stock
          .flatMap((q, k) => (q ? [`${m.assets[k].name} × ${q}`] : []))
          .join(', ');
      break;
    case 'mirror':
      effect.extra = r.tips[other.ids[0]];
      break;
    case 'insider':
      effect.extra = shuffle(
        r.events
          .flatMap((x) => x.documents ?? [])
          .filter((doc) => !r.tips[id].some((t) => t.id === doc.id)),
      ).slice(0, 2);
      break;
    case 'bluff':
      check(['up', 'down'].includes(msg.direction));
      r.posts.push(
        `${m.assets[i].name} · ${one(leads)[msg.direction === 'up' ? 0 : 1]}`,
      );
      effect.note = 'Повідомлення опубліковане анонімно.';
      break;
    case 'sponsor':
      a.cash += 50;
      effect.note = 'Зараховано 50 ◉.';
      break;
    case 'banker':
      a.cash += 400;
      a.debt += 400;
      effect.note = 'Отримано 400 ◉. Позику враховано в боргу.';
      break;
    case 'collector': {
      const prices = m.assets.map((x) => x.price),
        k = prices.indexOf(Math.min(...prices));
      a.stock[k]++;
      effect.note = `Додано: ${m.assets[k].name} × 1`;
      break;
    }
  }
  a.uses--;
  r.effects[a.ids[0]] = effect;
}
function settle(g, r) {
  const m = g.market,
    total = flows(m, r);
  const trades = m.accounts.map((a) =>
    zeros(m).map((_, i) =>
      a.ids.reduce((n, id) => n + (r.orders[id]?.[i] || 0), 0),
    ),
  );
  const changes = m.assets.map((x, i) => {
    const open = x.price;
    const flow = Math.round(
      pressure(m) * Math.tanh((total[i] * open) / (160 * m.accounts.length)),
    );
    const clearing = quote(open, flow);
    const { news, scarce, headline } = r.events[i];
    const pair = Math.round(
      r.events[i ^ 1].news * (m.modifier === 'reverse' ? -0.3 : 0.3),
    );
    const trend = cap(
      Math.round(
        (x.history.at(-1)?.change || 0) * (m.modifier === 'wave' ? 0.35 : 0.12),
      ),
      -9,
      9,
    );
    const held = m.accounts.reduce(
      (s, a, j) => s + a.stock[i] + trades[j][i],
      0,
    );
    const scarcity =
      ((scarce ? 6 : 0) +
        Math.min(4, Math.floor((held * open) / (300 * m.accounts.length)))) *
      (m.modifier === 'rare' ? 2 : 1);
    const global = r.shock[1];
    const anchor = cap(Math.round((8 * (x.base - open)) / x.base), -12, 10);
    const move = cap(news + pair + trend + scarcity + global + anchor, -65, 75);
    const mid = quote(clearing, news);
    const close = cap(quote(clearing, move), 5, 9999);
    const change = Math.round((100 * (close - open)) / open);
    const candle = {
      open,
      close,
      change,
      high: Math.max(open, mid, clearing, close),
      low: Math.min(open, mid, clearing, close),
    };
    x.history.push(candle);
    x.price = close;
    return {
      headline,
      documents: r.events[i].documents,
      flow,
      news,
      pair,
      trend,
      scarcity,
      global,
      anchor,
      change,
      clearing,
      buy: offer(clearing, m),
      sell: bid(clearing, m),
    };
  });
  r.changes = changes;
  // Clear all orders at the post-demand quote, before the news. Buying a
  // price rise cannot generate an immediate gain from one's own order.
  m.accounts.forEach((a, j) => {
    a.receipt = { spent: 0, received: 0, bonus: 0, advice: 0, compensation: 0 };
    for (const id of a.ids) {
      r.orders[id]?.forEach((q, i) => {
        if (!q) return;
        const sum = Math.abs(q) * (q > 0 ? changes[i].buy : changes[i].sell);
        a.volume += sum;
        a.trades++;
        if (q > 0) {
          a.bought += q;
          a.receipt.spent += sum;
        } else {
          a.sold -= q;
          a.receipt.received += sum;
        }
      });
    }
    a.cash += a.receipt.received - a.receipt.spent;
    a.stock = a.stock.map((q, i) => q + trades[j][i]);
  });
  settleAdvice(g, r, trades);
  m.accounts.forEach((a) => {
    const e = r.effects[a.ids[0]],
      b = a.receipt;
    if (e) {
      const i = e.i;
      if (a.role === 'broker')
        b.bonus = Math.min(70, Math.round((b.spent + b.received) * 0.05));
      if (a.role === 'shield') {
        const alreadyPaid = b.covered?.asset === i ? b.covered.paid : 0;
        b.bonus = cap(
          (m.assets[i].history.at(-1).open - m.assets[i].price) * a.stock[i] -
            alreadyPaid,
          0,
          180,
        );
      }
      if (a.role === 'monopoly' && leader(m, a, i)) b.bonus = 120;
      if (a.role === 'dividend')
        b.bonus = Math.min(90, a.stock.filter(Boolean).length * 15);
      if (
        (a.role === 'bear' && changes[i].change < 0) ||
        (a.role === 'bull' && changes[i].change > 0)
      )
        b.bonus = 50;
      if (b.spent || b.received) b.bonus += tradeGrants[a.role] ?? 0;
    }
    a.cash += b.bonus + b.advice + b.compensation;
    if (a.cash < 0) {
      a.debt -= a.cash;
      a.cash = 0;
    }
    if (a.loan) a.debt += 15;
    a.value = value(a, m);
    a.best = Math.max(a.best, a.value - a.line.at(-1));
    a.line.push(a.value);
  });
  if (g.round === g.rounds)
    for (const a of m.accounts) {
      const objective = goal(a, m);
      a.finalGoal = objective;
      if (objective.met) a.value += objective.bonus;
      a.line[a.line.length - 1] = a.value;
    }
  result(g);
}

export const exchange = {
  min: 3,
  max: 20,
  start,
  act(g, r, id, msg, now) {
    if (!id) {
      check(msg.type === 'next');
      if (g.phase === 'brief') return trade(g, r, now);
      check(g.phase === 'trade');
      return settle(g, r);
    }
    const a = account(g.market, id);
    if (msg.type === 'share') return shareDocument(g, r, a, id, msg);
    if (msg.type === 'guarantee') return raiseGuarantee(g, r, a, msg.amount);
    if (msg.type === 'recommend')
      return recommend(g, r, a, msg, (target, side) =>
        available(g, target, side),
      );
    if (msg.type === 'power') return power(g, r, id, msg);
    if (msg.type === 'borrow') {
      check(g.variant === 'credit' && g.phase === 'brief' && !a.loan);
      a.loan = true;
      a.cash += 300;
      a.debt += 300;
      return;
    }
    check(g.phase === 'trade' && msg.type === 'order');
    order(g, r, id, msg);
  },
  view(g, r, id) {
    const m = g.market,
      a = account(m, id),
      closed = g.phase === 'result';
    const data = {
      ...adviceView(g, r, a, id, (target, side) => available(g, target, side)),
      format: variants[g.variant],
      rule: modifiers[m.modifier],
      posts: r.posts,
      fee: fee(m),
      online: r.people.filter((p) => online(g, p.number)).length,
      assets: m.assets.map(({ key, ...x }, i) => ({
        ...x,
        buy: closed ? r.changes[i].buy : offer(quote(x.price, pressure(m)), m),
        sell: closed ? r.changes[i].sell : bid(quote(x.price, -pressure(m)), m),
      })),
      submittedCount: Object.keys(r.orders).length,
      ranking: m.accounts
        .filter((b) =>
          closed && r.standings && g.variant !== 'teams'
            ? r.standings.some((p) => p.number === b.ids[0])
            : !b.departed,
        )
        .map((b) => ({
          name: b.name,
          id: b.ids[0],
          value: b.value,
          line: b.line,
          reputation: b.reputation,
          goal: b.finalGoal,
          role: b.finalGoal ? roles[b.role][0] : undefined,
        }))
        .sort((x, y) => y.value - x.value),
    };
    if (closed) Object.assign(data, { changes: r.changes, shock: r.shock });
    if (a) {
      const effect = r.effects[a.ids[0]];
      data.wallet = {
        cash: a.cash,
        reserved: closed ? 0 : reserved(r, a),
        stock: a.stock,
        debt: a.debt,
        loan: a.loan,
        role: roles[a.role],
        uses: a.uses,
        objective: a.finalGoal || goal(a, m),
        line: a.line,
        value: closed ? a.value : value(a, m),
        receipt: closed ? a.receipt : null,
      };
      data.order = r.orders[id];
      data.limits = r.limits[id] || limits(g, a, id);
      data.tips = r.shared
        ? papersFor(r, a, id)
        : [...r.tips[id], ...(effect?.extra || [])];
      data.inbox = (r.shared ?? [])
        .filter((x) => x.to === a.ids[0])
        .map(({ from, document }) => ({ from, document }));
      data.shown = (r.shared ?? [])
        .filter((x) => x.from === a.ids[0])
        .map(({ to, document }) => ({ to, id: document.id }));
      data.effect = effect;
      data.accountId = a.ids[0];
      if (effect && a.role === 'analyst') data.flow = flows(m, r);
    }
    return data;
  },
};
