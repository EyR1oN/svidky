import test from 'node:test';
import assert from 'node:assert/strict';
import { create, action, view, disconnect } from '../worker/src/game.mjs';
import {
  categories,
  universe,
  leads,
  informants,
  shocks,
} from '../worker/src/party/exchange-news.mjs';
import {
  roles,
  contracts,
  modifiers,
  goal,
} from '../worker/src/party/exchange-rules.mjs';

function setup(variant = 'classic', count = 4, rounds = 5, modifier = 'plain') {
  const g = create(
    { mode: 'exchange', variant, rounds, modifier, names: ['Бики', 'Ведмеді'] },
    'h',
    0,
  );
  const act = (id, type = 'next', data = {}) =>
    action(g, String(id), { turn: g.turn, type, ...data }, 100);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), 100)));
  act('h', 'resume');
  for (let i = 1; i <= count; i++)
    act(i, 'join', { nick: `Брокер ${i}`, team: i % 2 });
  act('h');
  return { g, act, see };
}
test('exchange: private news, sealed orders, atomic validation, reconnect, settlement and reset', () => {
  const { g, act, see } = setup();
  const board = see('h');
  assert.equal(board.phase, 'brief');
  assert.ok(
    !board.wallet && !board.tips && !board.events && !see('guest').assets,
  );
  assert.ok(see(1).tips.length >= 2);
  assert.throws(() => act(1));
  assert.throws(() => act(1, 'order', { orders: { 0: 1 } }));
  act('h');
  const turn = g.turn,
    cash = see(1).wallet.cash;
  for (const orders of [
    { 0: -1 },
    { 0: 1.5 },
    { 0: 1, 1: 99999 },
    { '-1': 1 },
    { 0: '1' },
    { constructor: 1 },
    null,
  ]) {
    assert.throws(() => act(1, 'order', { orders }));
    assert.equal(see(1).wallet.cash, cash);
    assert.equal(see('h').submittedCount, 0);
  }
  act(1, 'order', { orders: { 0: 1 } });
  assert.throws(() => act(1, 'order', { orders: { 0: 2 } }));
  assert.ok(!see(2).order && !see('h').order);
  disconnect(g, '1', 150);
  act(1, 'resume');
  assert.equal(see(1).order[0], 1);
  act('h');
  assert.equal(g.phase, 'result');
  assert.equal(see(1).wallet.stock[0], 1);
  assert.equal(see(1).wallet.cash, cash - see('h').assets[0].buy);
  assert.throws(() => act('h', 'next', { turn }));
  act('h');
  assert.equal(see(1).wallet.stock[0], 1);
  act('h', 'lobby');
  assert.ok(!g.market);
});
test('exchange: five formats finish, including team quotas and loan liabilities', () => {
  for (const variant of ['classic', 'chaos', 'credit', 'blitz', 'teams']) {
    const { g, act, see } = setup(variant, 4);
    assert.equal(
      see('h').assets.length,
      variant === 'blitz' ? 8 : variant === 'chaos' ? 12 : 10,
    );
    if (variant === 'credit') {
      act(1, 'borrow');
      assert.throws(() => act(1, 'borrow'));
      assert.equal(see(1).wallet.debt, 300);
    }
    for (let i = 1; i <= 5; i++) {
      if (variant === 'teams') {
        assert.deepEqual(see(1).wallet.stock, see(3).wallet.stock);
        assert.equal(
          see(1).limits.cash + see(3).limits.cash,
          see(1).wallet.cash,
        );
      }
      act('h');
      for (let id = 1; id <= 4; id++) {
        const { limits, assets } = see(id);
        act(id, 'order', {
          orders: { 0: Math.floor(limits.cash / assets[0].buy) },
        });
      }
      act('h');
      const res = see('h');
      assert.equal(res.ranking.length, variant === 'teams' ? 2 : 4);
      assert.ok(res.assets.every((a) => a.history.length === i && a.price > 0));
      assert.ok(see(1).wallet.cash >= 0);
      if (i < 5) act('h');
    }
    assert.ok(
      see('h').ranking.every((x) => x.goal && Number.isFinite(x.value)),
    );
    assert.throws(() => act('h'));
  }
});
test('exchange: full-length session, unique feeds and abilities for every role', () => {
  const { g, act, see } = setup('classic', 20, 15, 'leaks');
  const users = g.market.accounts;
  assert.equal(new Set(users.map((a) => a.role)).size, 20);
  const messages = users.map(() => new Set());
  for (let round = 1; round <= 15; round++) {
    for (const [i, a] of users.entries()) {
      const id = a.ids[0];
      for (const tip of see(id).tips) {
        assert.ok(!messages[i].has(tip.message));
        messages[i].add(tip.message);
      }
      if (round !== 1 || a.role === 'analyst') continue;
      const choice = {
        asset: '0',
        direction: 'up',
        rival: String(id === 1 ? 2 : 1),
      };
      if (a.role !== 'rich') {
        act(id, 'power', choice);
        assert.ok(see(id).effect);
        assert.ok(!see('h').effect);
      }
      assert.throws(() => act(id, 'power', choice));
    }
    act('h');
    const analyst = users.find((a) => a.role === 'analyst').ids[0];
    if (round === 1) act(analyst, 'power');
    for (const a of users) {
      const id = a.ids[0],
        { limits, assets } = see(id);
      const quantity = limits.stock[0]
        ? -limits.stock[0]
        : Math.floor(limits.cash / assets[0].buy);
      act(id, 'order', { orders: { 0: quantity } });
    }
    if (round === 1) {
      assert.ok(see(analyst).flow[0] > 0);
      assert.ok(!see('h').flow);
    }
    act('h');
    assert.ok(
      users.every(
        (a) =>
          Number.isSafeInteger(a.cash) &&
          a.cash >= 0 &&
          a.stock.every((q) => q >= 0),
      ),
    );
    if (round < 15) act('h');
  }
  assert.ok(messages.every((s) => s.size === 60));
  assert.ok(
    see('h').ranking.every((x, i, list) => !i || x.value <= list[i - 1].value),
  );
});
test('exchange: borrowed cash cannot meet savings targets', () => {
  const a = { contract: 3, cash: 943, debt: 315, trades: 2 };
  assert.equal(goal(a, {}).met, false);
  assert.equal(goal({ ...a, cash: 1215 }, {}).met, true);
});
test('exchange: menus, news coverage, honesty and varied eligible contracts', () => {
  assert.equal(categories.length, 12);
  assert.equal(new Set(universe.map((x) => x.name)).size, 100);
  const headlines = universe.flatMap((x) => [x.up, x.down, x.shortage]);
  assert.ok(headlines.every(Boolean));
  assert.equal(new Set(headlines).size, 300);
  assert.equal(new Set(leads.flat()).size, 160);
  assert.ok(leads.every((pair) => pair.length === 2));
  assert.equal(new Set(informants).size, 40);
  assert.equal(shocks.length, 30);
  assert.equal(Object.keys(roles).length, 20);
  assert.equal(Object.keys(modifiers).length - 1, 15);
  const { g, see } = setup('blitz', 3, 15, 'honest');
  assert.equal(g.rounds, 5);
  for (const id of [1, 2, 3]) {
    const tips = see(id).tips;
    const dossier = tips.filter((t) => t.i === tips[0].i);
    assert.equal(dossier.length, 3);
    assert.equal(
      dossier.reduce((s, t) => s + t.impact, 0),
      g.session.events[tips[0].i].news,
    );
  }
  const tasks = contracts.map((contract) =>
    goal({ ...g.market.accounts[0], contract }, g.market),
  );
  assert.equal(new Set(tasks.map((x) => x.text)).size, 80);
  assert.ok(tasks.every((x) => typeof x.met === 'boolean'));
  assert.ok(tasks.every((x) => !x.met));
  assert.deepEqual(
    [...new Set(tasks.map((x) => x.bonus))].sort(),
    [100, 150, 200],
  );
  assert.throws(() => setup('classic', 2));
  assert.throws(() => setup('classic', 21));
  assert.throws(() => setup('teams', 3));
  assert.throws(() => setup('other'));
});
test('exchange: demand is priced before the news, no riskless round trip from self-impact', () => {
  const { g, act, see } = setup('classic', 3, 3, 'free');
  // At 20–24 coins a 2% move rounds to zero in both directions.
  Object.assign(g.market.assets[0], { price: 60, base: 60 });
  const a = g.market.accounts[0],
    initial = a.cash;
  for (const q of [5, -5]) {
    act('h');
    g.session.shock = ['Тиша', 0];
    for (const e of g.session.events) {
      e.news = 0;
      e.scarce = false;
    }
    act(1, 'order', { orders: { 0: q } });
    act('h');
    const report = see('h').changes[0];
    assert.equal(Math.sign(report.flow), Math.sign(q));
    if (q > 0) act('h');
  }
  assert.equal(a.stock[0], 0);
  assert.ok(a.cash < initial);
});
