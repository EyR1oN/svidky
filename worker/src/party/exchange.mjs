import { check, shuffle, one, phase, result, draw, record } from './common.mjs';
import {
  universe,
  categories,
  leads,
  informants,
  shocks,
} from './exchange-news.mjs';
import {
  variants,
  modifiers,
  roles,
  researchRoles,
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

function signal(g, r, i, id) {
  const accuracy =
    g.market.modifier === 'honest'
      ? 100
      : one([55, 60, 65, 70, 75, 80, 85, 90, 95]);
  const up = r.events[i].news > 0 === Math.random() * 100 < accuracy;
  // Separate bags per trader and sign keep wording fresh even for 20 players.
  const feed = (g.market.feeds[id] ??= { bags: {} });
  const message = draw(feed, up ? 'up' : 'down', leads)[up ? 0 : 1];
  return {
    i,
    accuracy,
    up,
    message,
    source: draw(feed, 'informants', informants),
  };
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
  r.tips = {};
  r.posts = [];
  r.effects = {};
  r.limits = {};
  const chaos = g.variant === 'chaos';
  r.shock =
    m.modifier === 'storm' || chaos || Math.random() < 0.35
      ? draw(g, 'shocks', shocks)
      : ['Світовий ринок без потрясінь', 0];
  const direction = shuffle(m.assets.map((_, i) => i % 2 === 0));
  r.events = m.assets.map(({ key }, i) => {
    const up = direction[i],
      item = universe[key];
    const scarce = up && Math.random() < 0.25;
    const strength =
      one([6, 8, 11, 14, 17, 20]) *
      (chaos ? 2 : 1) *
      (m.modifier === 'quiet' ? 0.5 : 1);
    const news = (up ? 1 : -1) * Math.round(strength);
    const dynamic = draw(g, 'headlines', leads)[up ? 0 : 1];
    const story = scarce ? item.shortage : up ? item.up : item.down;
    const headline =
      !m.printed.includes(story) && (scarce || Math.random() < 0.65)
        ? story
        : dynamic;
    if (headline === story) m.printed.push(story);
    if (Math.random() < 0.1)
      r.posts.push(`${item.name} · ${one(leads)[one([0, 1])]}`);
    return { news, scarce, headline };
  });
  for (const p of r.people) {
    const count = m.modifier === 'blind' ? 1 : m.modifier === 'leaks' ? 4 : 2;
    r.tips[p.number] = shuffle([...m.assets.keys()])
      .slice(0, count)
      .map((i) => signal(g, r, i, p.number));
  }
  phase(g, 'brief', now, g.variant === 'blitz' ? 25 : 75);
}
// Freeze each trader's budget at the start of the closed session. No teammate
// can spend someone else's allocation or race them to sell the same share.
function limits(g, a, id) {
  if (a.ids.length === 1) return { cash: a.cash, stock: [...a.stock] };
  const ids = a.ids.filter((n) => online(g, n));
  const pos = ids.indexOf(id);
  const portion = (total, offset) =>
    pos < 0
      ? 0
      : Math.floor(total / ids.length) +
        Number((pos + offset + g.round) % ids.length < total % ids.length);
  return { cash: portion(a.cash, 0), stock: a.stock.map(portion) };
}
function trade(g, r, now) {
  for (const a of g.market.accounts)
    for (const id of a.ids) r.limits[id] = limits(g, a, id);
  phase(g, 'trade', now, g.variant === 'blitz' ? 30 : 75);
}
function order(g, r, id, orders) {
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
    `${m.assets[k].name}: новина ${signed(r.events[k].news)}`;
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
        [...m.assets.keys()].filter((k) => !r.tips[id].some((t) => t.i === k)),
      )
        .slice(0, 2)
        .map((k) => signal(g, r, k, id));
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
      flow,
      news,
      pair,
      trend,
      scarcity,
      global,
      anchor,
      change,
      buy: offer(clearing, m),
      sell: bid(clearing, m),
    };
  });
  r.changes = changes;
  // Clear all orders at the post-demand quote, before the news. Buying a
  // price rise cannot generate an immediate gain from one's own order.
  m.accounts.forEach((a, j) => {
    a.receipt = { spent: 0, received: 0, bonus: 0 };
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
  m.accounts.forEach((a) => {
    const e = r.effects[a.ids[0]],
      b = a.receipt;
    if (e) {
      const i = e.i;
      if (a.role === 'broker')
        b.bonus = Math.min(70, Math.round((b.spent + b.received) * 0.05));
      if (a.role === 'shield')
        b.bonus = cap(
          (m.assets[i].history.at(-1).open - m.assets[i].price) * a.stock[i],
          0,
          180,
        );
      if (a.role === 'monopoly' && leader(m, a, i)) b.bonus = 120;
      if (a.role === 'dividend')
        b.bonus = Math.min(90, a.stock.filter(Boolean).length * 15);
      if (
        (a.role === 'bear' && changes[i].change < 0) ||
        (a.role === 'bull' && changes[i].change > 0)
      )
        b.bonus = 50;
      if (researchRoles.has(a.role) && (b.spent || b.received)) b.bonus = 15;
    }
    a.cash += b.bonus;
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
    if (msg.type === 'power') return power(g, r, id, msg);
    if (msg.type === 'borrow') {
      check(g.variant === 'credit' && g.phase === 'brief' && !a.loan);
      a.loan = true;
      a.cash += 300;
      a.debt += 300;
      return;
    }
    check(g.phase === 'trade' && msg.type === 'order');
    order(g, r, id, msg.orders);
  },
  view(g, r, id) {
    const m = g.market,
      a = account(m, id),
      closed = g.phase === 'result';
    const data = {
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
      data.tips = [...r.tips[id], ...(effect?.extra || [])];
      data.effect = effect;
      data.accountId = a.ids[0];
      if (effect && a.role === 'analyst') data.flow = flows(m, r);
    }
    return data;
  },
};
