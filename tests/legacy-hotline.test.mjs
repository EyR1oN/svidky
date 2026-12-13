import test from 'node:test';
import assert from 'node:assert/strict';
import { action, create, view, disconnect } from '../worker/src/game.mjs';
import { themes } from '../worker/src/party/hotline-cards.mjs';
import { hotline } from '../worker/src/party/legacy-hotline.mjs';

test('hotline: a fresh room deals unseen cards first on both ends', () => {
  const old = themes.flatMap((group, k) =>
    group.slice(1).map((_, i) => k * group.length + i + 1),
  );
  const g = {
    recent: { caller: old, operator: old },
    bags: {},
    cycles: 1,
    turn: 0,
  };
  const people = [1, 2, 3].map((number) => ({ number }));
  for (let i = 0; i < themes.length; i++) {
    g.session = { people };
    hotline.start(g, g.session, 0);
    for (const side of ['caller', 'operator'])
      assert.ok(
        themes.some(
          (group) => group[0][side].text === g.session.cards[side].text,
        ),
      );
  }
});

function room(size = 4, cycles = 1) {
  const g = create({ mode: 'hotline', names: ['А', 'Б'], cycles }, 'host', 0);
  g.legacy = true;
  const play = (id, type = 'next', extra = {}, now = 0) =>
    action(g, String(id), { type, turn: g.turn, ...extra }, now);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), 0)));
  play('host', 'resume');
  for (let n = 1; n <= size; n++) play(n, 'join', { nick: `Гість ${n}` });
  play('host');
  return { g, play, see, next: () => play('host') };
}

test('hotline: actors, listeners and shared screen see only their side until reveal', () => {
  const { g, play, see, next } = room();
  const [a, b] = see('host').speakers;
  const [c, d] = g.players
    .map((p) => p.number)
    .filter((n) => n !== a && n !== b);
  const first = see(a).secret;
  const second = see(b).secret;
  assert.notEqual(a, b);
  assert.ok(first.text && second.text && second.task);
  assert.throws(() => play(a));
  assert.throws(() => play(c, 'identify', { caller: '0', operator: '1' }));
  next();
  assert.equal(see(a).timer.end, 60000);
  for (const id of ['host', 'guest', c, d]) {
    assert.ok(!see(id).secret && !see(id).choices);
    assert.ok(!JSON.stringify(see(id)).includes(first.text));
  }
  assert.ok(!JSON.stringify(see(a)).includes(second.text));
  assert.ok(!JSON.stringify(see(b)).includes(first.text));
  play('host', 'pause', {}, 10000);
  assert.equal(see(c).timer.left, 50000);
  play('host', 'extend');
  assert.equal(see(a).timer.left, 80000);
  disconnect(g, String(a), 10000);
  play(a, 'resume');
  assert.deepEqual(see(a).secret, first);
  next();
  assert.ok(
    !see('host').choices && !see(a).choices.caller && !see(b).choices.operator,
  );
  const { caller, operator } = see(c).choices;
  const x = caller.indexOf(first.text),
    y = operator.indexOf(second.text);
  assert.ok(x >= 0 && y >= 0);
  assert.throws(() => play('host', 'identify', { caller: '0', operator: '1' }));
  assert.throws(() =>
    play(a, 'identify', { caller: String(x), operator: String(y) }),
  );
  assert.throws(() => play(c, 'identify', { caller: '6', operator: '1' }));
  assert.throws(() => play(c, 'identify', { caller: String(x) }));
  play(a, 'identify', { operator: String(y) });
  play(b, 'identify', { caller: String(x) });
  play(c, 'identify', { caller: String(x), operator: String(y) });
  play(d, 'identify', { caller: String(x), operator: String((y + 1) % 6) });
  assert.equal(see('host').count, 4);
  assert.ok(!see('host').reveal && !see('host').answers);
  assert.throws(() => play(c, 'identify', { caller: '0', operator: '0' }));
  const turn = g.turn;
  next();
  assert.throws(() => play('host', 'next', { turn }));
  assert.equal(see('host').reveal.operator.text, second.text);
  assert.deepEqual(g.points, { [a]: 3, [b]: 2, [c]: 2, [d]: 1 });
});

test('hotline: a missing ballot does not cancel a majority or prevent correction', () => {
  const { g, play, see, next } = room(4);
  const [a, b] = see('host').speakers;
  const [c, d] = [1, 2, 3, 4].filter((n) => n !== a && n !== b);
  next();
  next();
  disconnect(g, String(d), 100);
  play(
    c,
    'identify',
    Object.fromEntries(
      Object.entries(see(c).choices).map(([key, list]) => [
        key,
        String(list.indexOf(g.session.cards[key].text)),
      ]),
    ),
  );
  next();
  assert.equal(see('host').listenerVotes, 1);
  assert.equal(g.points[a], 1);
  play('host', 'adjust', { side: 0, value: false });
  assert.equal(g.points[a], 0);
  assert.equal(g.points[b], 1);
});
test('hotline: a dropped speaker can be replaced without consuming a round', () => {
  const { g, play, see, next } = room(4);
  const [a, b] = see('host').speakers;
  next();
  assert.throws(() => play('host', 'redial'));
  const previous = g.turn,
    card = see(a).secret.text;
  disconnect(g, String(a), 500);
  assert.throws(() => play(b, 'redial'));
  play('host', 'redial');
  assert.equal(g.round, 1);
  assert.equal(g.rounds, 4);
  assert.equal(g.phase, 'ring');
  assert.ok(!see('host').speakers.includes(a));
  assert.notEqual(see(g.session.speakers[0]).secret.text, card);
  assert.throws(() => play('host', 'next', { turn: previous }));
  play(a, 'resume');
  next();
  next();
  assert.ok(!see(a).choices);
  assert.throws(() => play(a, 'identify', { caller: '1', operator: '1' }));
});

test('hotline: fair turns, full decks, distinct decoys, no repeats across replays', () => {
  const categories = new Map();
  for (const [i, group] of themes.entries()) {
    assert.equal(group.length, 20);
    for (const card of group) {
      for (const text of [
        card.caller.text,
        card.operator.text,
        card.operator.task,
      ]) {
        assert.ok(text && text.trim() === text && !categories.has(text));
        categories.set(text, i);
      }
    }
  }
  assert.equal(themes.length, 15);
  const { g, play, see, next } = room(5, 2);
  const callers = new Set(),
    operators = new Set();
  for (let game = 0; game < 30; game++) {
    const met = new Set();
    assert.equal(g.rounds, 10);
    for (let cycle = 0; cycle < 2; cycle++) {
      const a = new Set(),
        b = new Set(),
        pairs = new Set();
      for (let i = 0; i < 5; i++) {
        const [caller, operator] = see('host').speakers;
        a.add(caller);
        b.add(operator);
        pairs.add([caller, operator].sort().join(':'));
        met.add([caller, operator].sort().join(':'));
        callers.add(see(caller).secret.text);
        operators.add(see(operator).secret.text);
        assert.notEqual(
          categories.get(see(caller).secret.text),
          categories.get(see(operator).secret.text),
        );
        next();
        next();
        const listener = g.players.find(
          (p) => p.number !== caller && p.number !== operator,
        );
        for (const list of Object.values(see(listener.number).choices)) {
          assert.equal(new Set(list).size, 6);
          assert.equal(new Set(list.map((x) => categories.get(x))).size, 1);
          assert.ok(list.every(Boolean));
        }
        next();
        assert.equal(g.phase, 'result');
        if (g.round < g.rounds) next();
      }
      for (const set of [a, b, pairs]) assert.equal(set.size, 5);
    }
    assert.equal(met.size, 10);
    assert.throws(next);
    play('host', 'lobby');
    g.legacy = true;
    next();
  }
  assert.equal(callers.size, 300);
  assert.equal(operators.size, 300);
  assert.throws(() => room(2));
  assert.throws(() => room(4, 99));
});
