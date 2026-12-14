import test from 'node:test';
import assert from 'node:assert/strict';
import {
  create,
  action,
  disconnect,
  migrate,
  view,
} from '../worker/src/game.mjs';

test('partial documents: a conflicting pair, a third witness and selective private disclosure', () => {
  const { g, act, see, next, reload } = setup();
  const [first, other] = see(1).tips;
  assert.equal(first.i, other.i);
  assert.ok(first.impact * other.impact < 0);
  assert.ok(!('accuracy' in first));
  const full = g.session.events[first.i];
  assert.equal(full.documents.length, 3);
  assert.equal(
    full.documents.reduce((s, d) => s + d.impact, 0),
    full.news,
  );
  const third = full.documents.find(
    (d) => d.id !== first.id && d.id !== other.id,
  );
  const witness = [2, 3, 4, 5].find((id) =>
    see(id).tips.some((t) => t.id === third.id),
  );
  assert.ok(witness);
  assert.throws(() => act(1, 'share', { document: third.id, to: 2 }));
  assert.throws(() => act(1, 'share', { document: first.id, to: 1 }));
  act(1, 'share', {
    document: first.id,
    to: 2,
    impact: 999,
    message: 'Вигадка',
  });
  reload();
  assert.deepEqual(see(2).inbox, [{ from: 1, document: first }]);
  assert.equal(see(3).inbox.length, 0);
  assert.ok(!see('host').inbox && !see('host').tips);
  assert.throws(() => act(1, 'share', { document: first.id, to: 2 }));
  assert.throws(() => act(2, 'share', { document: first.id, to: 4 }));
  next();
  assert.deepEqual(see(2).inbox[0].document, first);
  assert.throws(() => act(1, 'share', { document: other.id, to: 2 }));
  next();
  assert.deepEqual(see('host').changes[first.i].documents, full.documents);
  next();
  assert.deepEqual(see(2).inbox, []);
});

test('documents: the missing third report is held by another player even in oversubscribed markets', () => {
  for (const n of [3, 8, 9, 10, 11, 17, 20]) {
    const { g } = setup('blitz', 'plain', n);
    const hands = Object.values(g.session.tips);
    for (const hand of hands) {
      assert.notEqual(hand[0].i, hand[2].i);
      for (const d of g.session.events[hand[0].i].documents)
        assert.ok(hands.some((cards) => cards.includes(d)));
    }
  }
});
test('the fund guarantee locks only once, cannot be spent, and is capped on a large loss', () => {
  const { g, act, next, see } = setup('teams', 'plain', 4);
  const asset = 0;
  const cash = see(1).wallet.cash;
  Object.assign(g.market.assets[asset], { price: 70, base: 70 });
  g.session.events.forEach((e) => Object.assign(e, { news: 0, scarce: false }));
  g.session.events[asset].news = -40;
  g.session.shock = ['Тиша', 0];
  act(1, 'recommend', { side: 'buy', asset: '0', guarantee: 100 });
  assert.throws(() => act(3, 'guarantee', { amount: 20 }));
  next();
  const limit = see(1).limits.cash;
  assert.equal(limit + see(3).limits.cash, cash - 100);
  const price = see(1).assets[0].buy;
  assert.throws(() =>
    act(1, 'order', { orders: { 0: Math.floor(limit / price) + 1 } }),
  );
  act(2, 'order', { orders: { 0: 5 }, follow: true });
  next();
  assert.ok(see('host').report[0].loss > 100);
  assert.equal(see(2).wallet.receipt.compensation, 100);
  assert.equal(see(1).wallet.receipt.compensation, -100);
  assert.equal(see(3).wallet.reserved, 0);
});
test('an ignored offer never pays compensation, and history resets on lobby', () => {
  const { g, act, next, see } = setup();
  const to = see(1).advice.to;
  g.market.accounts[0].cash = 35;
  assert.throws(() =>
    act(1, 'recommend', { side: 'buy', asset: '0', guarantee: 50 }),
  );
  act(1, 'recommend', { side: 'buy', asset: '0', guarantee: 20 });
  next();
  act(to, 'order', { orders: { 0: 2 } });
  next();
  assert.equal(see(1).wallet.cash, 35);
  assert.equal(see('host').report[0].paid, 0);
  assert.equal(
    see('host').ranking.find((x) => x.id === 1).reputation.ignored,
    1,
  );
  act('host', 'lobby');
  next();
  assert.ok(see('host').ranking.every((x) => !x.reputation));
});

for (const side of ['buy', 'sell'])
  test(`guaranteed ${side}: reserve and transfer at most the real loss`, () => {
    const { g, act, see, next, reload } = setup(
      'classic',
      side === 'sell' ? 'gifts' : 'plain',
    );
    const to = see(1).advice.to;
    const initial = see(1).wallet.cash;
    Object.assign(g.market.assets[0], { base: 50, price: 50 });
    g.session.shock = ['Тиша', 0];
    for (const e of g.session.events)
      Object.assign(e, { news: 0, scarce: false });
    g.session.events[0].news = side === 'buy' ? -10 : 10;
    assert.throws(() =>
      act(1, 'recommend', { asset: '0', side, guarantee: 33 }),
    );
    act(1, 'recommend', { asset: '0', side, guarantee: 20 });
    act(1, 'guarantee', { amount: 100 });
    assert.throws(() => act(1, 'guarantee', { amount: 50 }));
    assert.equal(see(to).incoming.guarantee, 100);
    assert.equal(see(1).limits.cash, initial - 100);
    next();
    assert.throws(() => act(1, 'guarantee', { amount: 100 }));
    act(to, 'order', { orders: { 0: side === 'buy' ? 1 : -1 }, follow: true });
    next();
    const row = see('host').report.find((x) => x.from === 1);
    const change = see('host').changes[0];
    const loss =
      side === 'buy' ? change.buy - row.close : row.close - change.sell;
    assert.ok(loss > 0 && loss < 100);
    assert.equal(row.paid, loss);
    assert.equal(see(1).wallet.cash, initial + row.reward - loss);
    assert.equal(see(to).wallet.receipt.compensation, loss);
    assert.equal(see(1).wallet.receipt.compensation, -loss);
    assert.equal(see('host').ranking.find((x) => x.id === 1).reputation.bad, 1);
    reload();
    next();
    assert.equal(
      see(to).ranking.find((x) => x.id === 1).reputation.history[0].paid,
      loss,
    );
    assert.equal(see(1).limits.cash, see(1).wallet.cash);
  });

function setup(variant = 'classic', modifier = 'plain', size = 5) {
  let g = create(
    {
      mode: 'exchange',
      variant,
      modifier,
      rounds: 3,
      names: ['Сови', 'Лисиці'],
    },
    'host',
    0,
  );
  const act = (id, type = 'next', data = {}) =>
    action(g, String(id), { type, turn: g.turn, ...data }, 100);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), 100)));
  for (let id = 1; id <= size; id++)
    act(id, 'join', { team: id % 2, nick: `Друг ${id}` });
  act('host');
  return {
    get g() {
      return g;
    },
    act,
    see,
    next: () => act('host'),
    reload() {
      g = migrate(structuredClone(g), 200);
    },
  };
}

test('one private recommendation per account, stable through reconnect; no immediate repeat', () => {
  const room = setup(),
    { act, see, next } = room;
  const ids = [1, 2, 3, 4, 5];
  const targets = ids.map((n) => see(n).advice.to);
  const roles = ids.map((n) => see(n).wallet.role[0]);
  const visited = new Set();
  for (let n = 1; !visited.has(n); n = targets[n - 1]) visited.add(n);
  assert.equal(visited.size, 5);
  const target = targets[0];
  const advice = { asset: '0', side: 'buy' };
  assert.throws(() => act(1, 'recommend', { ...advice, side: 'sell' }));
  assert.throws(() => act(1, 'recommend', { ...advice, asset: '99' }));
  assert.throws(() => act('host', 'recommend', advice));
  act(1, 'recommend', advice);
  assert.throws(() => act(1, 'recommend', advice));
  assert.equal(see('host').recommended, 1);
  assert.ok(
    !see('host').advice && !see('host').incoming && !see('host').report,
  );
  assert.deepEqual(see(target).incoming, {
    from: 1,
    asset: 0,
    side: 'buy',
    guarantee: 0,
  });
  for (const id of ids.filter((n) => n !== target))
    assert.ok(!see(id).incoming);
  const before = see(1).advice;
  disconnect(room.g, '1', 110);
  room.reload();
  act(1, 'resume');
  assert.deepEqual(see(1).advice, before);
  next();
  assert.throws(() => act(2, 'recommend', advice));
  assert.throws(() => act(1, 'order', { orders: { 0: 1 }, follow: true }));
  for (const orders of [{}, { 0: 0 }, { 1: 1 }, { 0: 999999 }])
    assert.throws(() => act(target, 'order', { orders, follow: true }));
  assert.throws(() =>
    act(target, 'order', { orders: { 0: 1 }, guess: 'fraud' }),
  );
  assert.throws(() =>
    act(target, 'order', { orders: { 0: 1 }, follow: true, guess: 'both' }),
  );
  assert.equal(see('host').submittedCount, 0);
  act(target, 'order', { orders: { 0: 1 } });
  next();
  assert.equal(see(1).wallet.receipt.advice, 0);
  assert.equal(see(target).wallet.receipt.advice, 0);
  assert.equal(see('host').report[0].used, false);
  next();
  for (const n of ids) {
    assert.notEqual(see(n).advice.to, targets[n - 1]);
    assert.deepEqual(see(n).wallet.role[0], roles[n - 1]);
    assert.ok(!see(n).incoming && !see(n).report && !see(n).advice.sent);
  }
});

for (const intent of ['honest', 'fraud'])
  for (const side of ['buy', 'sell'])
    for (const move of [-1, 0, 1]) {
      test(`settlement: ${intent}, ${side}, movement ${move}`, () => {
        const { g, act, see, next } = setup(
          'classic',
          side === 'buy' ? 'plain' : 'gifts',
        );
        const outgoing = g.session.advice.find((x) => x.from === 1);
        outgoing.intent = intent;
        const target = outgoing.to;
        Object.assign(g.market.assets[0], { base: 50, price: 50 });
        g.session.shock = ['Тиша', 0];
        for (const e of g.session.events) {
          e.news = 0;
          e.scarce = false;
        }
        g.session.events[0].news = 20 * move;
        act(1, 'recommend', { asset: '0', side });
        next();
        const sign = side === 'buy' ? 1 : -1;
        act(target, 'order', {
          orders: { 0: sign },
          follow: true,
          guess: intent,
        });
        assert.ok(!see(1).advice.used && !see('host').report);
        const initial = see(1).wallet.cash;
        next();
        const expected = !move
          ? 0
          : sign * move > 0 === (intent === 'honest')
            ? 100
            : -30;
        assert.equal(see(1).wallet.receipt.advice, expected);
        assert.equal(see(1).wallet.cash, initial + expected);
        assert.equal(see(target).wallet.receipt.advice, 40);
        assert.equal(
          see('host').report.find((x) => x.from === 1).reward,
          expected,
        );
        assert.equal(
          see('host').ranking.find((x) => x.id === 1).value,
          see(1).wallet.value,
        );
      });
    }

test('funds share one intent, one decision and one reward; offsetting trades do not count', () => {
  const { g, act, see, next } = setup('teams', 'gifts');
  assert.deepEqual(see(1).advice, see(3).advice);
  act(1, 'recommend', { asset: '0', side: 'buy' });
  assert.throws(() => act(3, 'recommend', { asset: '1', side: 'sell' }));
  assert.deepEqual(see(2).incoming, see(4).incoming);
  next();
  const buyer = [2, 4].find((n) => !see(n).limits.stock[0]);
  const seller = buyer === 2 ? 4 : 2;
  act(buyer, 'order', { orders: { 0: 1 }, follow: true });
  assert.throws(() => act(seller, 'order', { orders: { 0: 1 }, follow: true }));
  act(seller, 'order', { orders: { 0: -1 } });
  next();
  assert.equal(see(2).wallet.receipt.advice, 0);
  assert.equal(see(1).wallet.receipt.advice, 0);
  assert.equal(g.session.advice.length, 2);
});

test('a loss on the final turn is applied once, including when the sender has no cash', () => {
  const { g, act, see, next, reload } = setup('classic', 'free', 4);
  for (let round = 1; round <= 2; round++) {
    next();
    next();
    next();
  }
  const adviser = g.market.accounts[0],
    link = g.session.advice.find((x) => x.from === 1);
  adviser.cash = 0;
  adviser.contract = 0;
  link.intent = 'honest';
  g.session.shock = ['Тиша', 0];
  g.session.events.forEach((e) =>
    Object.assign(e, { news: -20, scarce: false }),
  );
  Object.assign(g.market.assets[0], { price: 50, base: 50 });
  act(1, 'recommend', { asset: '0', side: 'buy' });
  next();
  act(link.to, 'order', { orders: { 0: 1 }, follow: true, guess: 'fraud' });
  next();
  assert.equal(adviser.cash, 0);
  assert.equal(adviser.debt, 30);
  assert.equal(adviser.line.at(-1), -30);
  assert.equal(see(link.to).wallet.receipt.advice, 10);
  const podium = see('host').ranking;
  reload();
  assert.throws(next);
  assert.deepEqual(see('host').ranking, podium);
  assert.equal(podium.find((row) => row.id === 1).value, -30);
});

test('a temporarily disconnected recipient can resume and execute; absent seats are skipped on the next draw', () => {
  const room = setup(),
    { act, next, see } = room;
  const target = see(1).advice.to;
  act(1, 'recommend', { asset: '0', side: 'buy' });
  disconnect(room.g, String(target), 100);
  next();
  act(target, 'resume');
  assert.equal(see(target).incoming.from, 1);
  act(target, 'order', { orders: { 0: 1 }, follow: true });
  room.reload();
  assert.equal(see(target).followed, target);
  next();
  assert.equal(see(target).wallet.receipt.advice, 10);
  disconnect(room.g, String(target), 150);
  next();
  assert.equal(see('host').advisers, 4);
  assert.ok(
    room.g.session.advice.every((x) => x.from !== target && x.to !== target),
  );
});
