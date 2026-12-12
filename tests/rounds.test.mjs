import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, draw, rules, semanticSimilarity } from '../worker/src/cases.mjs';
import {
  action,
  create,
  view,
  disconnect,
  expire,
} from '../worker/src/game.mjs';

test('1000 distinct pairs, solvable choices, no repeated individual case', () => {
  const unique = new Set();
  assert.equal(catalog.length, 1000);
  for (const pair of catalog) {
    const clues = new Set();
    for (const side of pair) {
      assert.equal(side.length, 3);
      unique.add(side.map((x) => x.label).join('|'));
      for (const item of side) {
        assert.equal(item.clues.length, 3);
        for (const clue of item.clues) {
          assert.ok(clue.length > 8 && !clues.has(clue), clue);
          clues.add(clue);
        }
      }
    }
  }
  assert.equal(unique.size, 2000);
  for (const level of Object.keys(rules)) {
    const last = draw(level, new Set(catalog.slice(0, -1).map((_, i) => i)));
    assert.equal(last.id, 999);
    for (const side of last.sides)
      side.options.forEach((opts, i) => {
        assert.equal(new Set(opts).size, rules[level].choices);
        assert.ok(opts.includes(side.key[i]));
      });
  }
  assert.equal(draw('M', new Set(catalog.keys())), null);
});

function fixture(level = 'X') {
  const g = create(
    { names: ['Сови', 'Лисиці'], capacity: 12, level, target: 12 },
    'host',
    0,
  );
  const act = (id, type, extra = {}, now = 0) =>
    action(g, id, { turn: g.turn, type, ...extra }, now);
  act('host', 'resume');
  for (let i = 0; i < 4; i++)
    act('p' + i, 'join', {
      team: i % 2,
      nick: 'user' + i,
      seen: i === 0 ? [43, 55] : [43, 57],
    });
  return { g, act };
}
test('role boundaries, private deals, timer, simultaneous scoring and no duplicate advance', () => {
  const { g, act } = fixture();
  assert.throws(() => act('p1', 'next'));
  act('host', 'swap', { a: 1, b: 2 });
  act('host', 'captain', { a: 3 });
  act('host', 'next');
  assert.throws(() => act('host', 'next'));
  assert.throws(() => act('host', 'swap', { a: 1, b: 2 }));
  assert.throws(() => act('other', 'join', { nick: 'Late', team: 1 }));
  const clues = g.players.flatMap((p) => view(g, p.id, 0).clues);
  assert.equal(new Set(clues).size, 12);
  for (const id of ['host', 'other', 'p1']) {
    const snapshot = view(g, id, 0);
    assert.ok(!snapshot.rows && !snapshot.options && !snapshot.case);
    assert.ok(snapshot.players.every((x) => !x.id && !x.seen));
  }
  act('host', 'pause', {}, 1000);
  assert.throws(() => act('host', 'next', {}, 30000));
  act('host', 'pause', {}, 30000);
  assert.equal(view(g, 'p0', 54000).clues, undefined);
  for (let i = 0; i < 3; i++) act('host', 'next', {}, 54000);
  assert.ok(!view(g, 'p1', 54000).options);
  const [a, b] = g.case.sides;
  const wrong = b.options[0].find((x) => x !== b.key[0]);
  const picks = [a.key, b.key];
  assert.throws(() => act('p1', 'submit', { picks }));
  act('p2', 'submit', { picks });
  assert.throws(() => act('p2', 'submit', { picks }));
  assert.deepEqual(view(g, 'host', 54000).submitted, [true, false]);
  assert.equal(view(g, 'host', 54000).rows, undefined);
  const turn = g.turn;
  act('p0', 'submit', { picks: [[], [wrong, ...b.key.slice(1)]] });
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.scores, [7, 4]);
  assert.throws(() => act('host', 'next', { turn }));
  assert.deepEqual(g.scores, [7, 4]);
  act('host', 'next');
  assert.equal(g.round, 2);
  assert.equal(new Set(g.used).size, 2);
  assert.ok(!view(g, 'p0', 0).rows);
});
test('history union across devices, last unseen case, expiry and captain failover', () => {
  const { g, act } = fixture('L');
  g.players[2].seen = [...catalog.keys()].filter(
    (i) => ![43, 55, 57, 711].includes(i),
  );
  disconnect(g, 'p0', 0);
  assert.ok(g.players[2].cap);
  act('p0', 'resume');
  act('host', 'next');
  assert.equal(g.case.id, 711);
  assert.equal(g.timer.end, 60000);
  for (let i = 0; i < 4; i++) act('host', 'next', {}, 61000);
  assert.throws(() => act('host', 'next'), /нових немає/);
  assert.equal(g.phase, 'result');
  disconnect(g, 'p0', 1);
  assert.equal(expire(g, 300002), false);
  assert.throws(() => act('p0', 'resume'));
  disconnect(g, 'host', 300003);
  assert.equal(expire(g, 600004), true);
});

test('lobby last seat, duplicate nick retry, full team and leave', () => {
  const { g, act } = fixture();
  for (let i = 4; i < 11; i++)
    act('p' + i, 'join', { team: i % 2, nick: 'user' + i });
  assert.throws(() => act('p11', 'join', { team: 1, nick: 'User0' }));
  assert.throws(() => act('p11', 'join', { team: 0, nick: 'user11' }));
  act('p11', 'join', { team: 1, nick: 'user11' });
  act('p11', 'leave');
  act('new', 'join', { team: 1, nick: 'user11' });
  act('host', 'next');
  assert.equal(g.players.length, 12);
  assert.ok(g.players.every((p) => p.clues.length === 1));
  assert.throws(() => act('new', 'edit', { team: 0, nick: 'other' }));
  for (let i = 0; i < 4; i++) act('host', 'next', {}, 26000);
  assert.deepEqual(g.scores, [0, 0]);
  assert.equal(g.phase, 'result');
});

test('decoys get semantically closer as level rises', () => {
  const byLabel = new Map();
  for (const pair of catalog) for (const side of pair) for (const item of side) {
    if (!byLabel.has(item.label)) byLabel.set(item.label, item);
  }
  assert.ok([...byLabel.values()].every((x) => x.group && !x.group.startsWith('self:')));
  const averages = {};
  for (const level of ['L', 'M', 'S', 'X']) {
    const scores = [];
    for (let n = 0; n < 150; n += 1) {
      const drawn = draw(level, new Set());
      drawn.sides.forEach((side, s) => {
        side.key.forEach((key, i) => {
          const item = byLabel.get(key);
          side.options[i]
            .filter((o) => o !== key)
            .forEach((o) => scores.push(semanticSimilarity(item, byLabel.get(o))));
        });
      });
    }
    averages[level] = scores.reduce((sum, v) => sum + v, 0) / scores.length;
  }
  assert.ok(averages.L < averages.M, `easy ${averages.L} < medium ${averages.M}`);
  assert.ok(averages.M < averages.S, `medium ${averages.M} < hard ${averages.S}`);
  assert.ok(averages.X >= averages.S - 0.05, `expert ${averages.X} not below hard ${averages.S}`);
  assert.ok(averages.X > averages.M);
});
