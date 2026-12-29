import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { catalog, draw, rules, semanticSimilarity } from '../worker/src/cases.mjs';
import {
  action,
  create,
  view,
  disconnect,
  expire,
  migrate,
} from '../worker/src/game.mjs';

test('original package numbers remain stable and expanded cases are fresh', () => {
  const labels = catalog.map(pair => pair.map(side => side.map(x => x.label)));
  const signature = pairs => createHash('sha256').update(JSON.stringify(pairs)).digest('hex');
  const original = labels.slice(0, 1000);
  assert.equal(signature(original),
    'e61c540c25dfdbf8c220afae16bf496cfe7ba3e8ec8505ac6f7aa716960205d4');
  assert.equal(signature(labels.slice(1000, 3000)),
    'ec4b3c39eebf9ba873316785ad198befa3111bc62b4a1926d415771a7dd05055');
  assert.equal(signature(labels.slice(3000, 6000)),
    '60a986b09cf6b618e0bb151d1615843eccd4607774e706f4d03bf96736591f93');
  const old = new Set(original.flat(2));
  for (const side of catalog.slice(1000).flat())
    assert.ok(side.filter(x => !old.has(x.label)).length >= 2);
  for (const i of [0, 1, 2])
    assert.equal(new Set(catalog.flat().map(side => side[i].label)).size, 200);
  const items = [...new Set(catalog.flat(2))];
  assert.equal(new Set(items.map(item => item.label)).size, 600);
  assert.equal(new Set(items.flatMap(item => item.clues)).size, 3000);
  const themes = new Set(items.map(item => item.theme));
  assert.equal(themes.size, 10);
  for (const theme of themes)
    assert.equal(catalog.filter(pair => pair[0][0].theme === theme).length, 600);
});

test('new themes deal all 15 clues and close expert choices for both teams', () => {
  const excluded = new Set(catalog.keys());
  for (let id = 3000; id < 6000; id += 600) {
    excluded.delete(id);
    const drawn = draw('X', excluded, [15, 15]);
    excluded.add(id);
    const pair = catalog[id];
    for (const side of drawn.sides) {
      const scene = pair.find(items => items[0].label === side.key[0]);
      assert.deepEqual(new Set(side.clues), new Set(scene.flatMap(item => item.clues)));
      side.options.forEach((opts, i) => {
        const related = pair.pools[i].filter(item => item.group === scene[i].group);
        assert.equal(new Set(opts).size, 6);
        assert.ok(opts.includes(scene[i].label));
        assert.ok(opts.filter(label=>related.some(item=>item.label===label)).length>=Math.min(related.length,5));
        assert.ok(opts.every(label=>pair.pools[i].some(item=>item.label===label)));
      });
    }
  }
});

test('6000 distinct pairs, solvable choices, no repeated individual case', () => {
  const unique = new Set();
  assert.equal(catalog.length, 6000);
  for (const pair of catalog) {
    const clues = new Set();
    for (const i of [0, 1, 2]) {
      assert.notEqual(pair[0][i].label, pair[1][i].label);
      assert.equal(pair.pools[i].length, 20);
    }
    for (const side of pair) {
      assert.equal(side.length, 3);
      unique.add(side.map((x) => x.label).join('|'));
      for (const item of side) {
        assert.equal(item.clues.length, 5);
        for (const clue of item.clues) {
          assert.ok(clue.length > 8 && !clues.has(clue), clue);
          clues.add(clue);
        }
      }
    }
  }
  assert.equal(unique.size, 12000);
  for (const level of Object.keys(rules)) {
    const last = draw(level, new Set(catalog.slice(0, -1).map((_, i) => i)));
    assert.equal(last.id, 5999);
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
    { names: ['Сови', 'Лисиці'], level, target: 12 },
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
  assert.equal(g.players[0].team, 1);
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
  act('host', 'next', {}, 54000);
  act('host', 'talk', { team: 1 }, 54000);
  act('host', 'next', {}, 54000);
  for (const p of g.players) assert.ok(view(g, p.id, 54000).options);
  assert.ok(!view(g, 'host', 54000).options);
  const [a, b] = g.case.sides;
  const wrong = b.options[0].find((x) => x !== b.key[0]);
  const picks = [a.key, b.key];
  assert.throws(() => act('p1', 'submit', { picks: [[], b.key] }));
  act('p2', 'submit', { picks });
  assert.throws(() => act('p2', 'submit', { picks }));
  disconnect(g, 'p2', 54000);
  act('p2', 'resume');
  assert.ok(!view(g, 'p2', 54000).options);
  assert.deepEqual(view(g, 'host', 54000).submitted, [1, 0]);
  assert.equal(view(g, 'host', 54000).rows, undefined);
  const turn = g.turn;
  act('p0', 'submit', { picks: [[], [wrong, ...b.key.slice(1)]] });
  assert.equal(g.phase, 'answers');
  act('p1', 'submit', { picks: [a.key, []] });
  act('p3', 'submit', { picks });
  assert.equal(g.rows[1][0].ownTie, true);
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.scores, [9, 7]);
  assert.throws(() => act('host', 'next', { turn }));
  assert.deepEqual(g.scores, [9, 7]);
  act('host', 'next');
  assert.equal(g.round, 2);
  assert.equal(new Set(g.used).size, 2);
  assert.ok(!view(g, 'p0', 0).rows);
});
test('witness: each team scores independently on correct, wrong, tied or skipped answers', () => {
  const { g, act } = fixture();
  act('host', 'next');
  act('host', 'skip');
  act('host', 'next');
  const [a, b] = g.case.sides;
  const wrong = (s, i) => s.options[i].find((x) => x !== s.key[i]);
  const guess = [b.key[0], b.key[1], wrong(b, 2)];
  act('p0', 'submit', { picks: [a.key, guess] });
  act('p2', 'submit', { picks: [a.key, [wrong(b, 0), ...guess.slice(1)]] });
  for (const id of ['p1', 'p3'])
    act(id, 'submit', {
      picks: [[a.key[0], wrong(a, 1)], [b.key[0], wrong(b, 1), wrong(b, 2)]],
    });
  const result = view(g, 'p0', 0);
  assert.deepEqual(result.scores, [7, 3]);
  assert.equal(result.rows[1][0].stealTie, true);
  assert.deepEqual(result.rows[0].map((r) => r.points), [3, 2, 2]);
  assert.deepEqual(result.rows[1].map((r) => r.points), [2, 1, 0]);
  assert.throws(() => act('host', 'adjust', { side: 1, slot: 0, value: 3 }));
  assert.throws(() => act('host', 'adjust', { side: 0, slot: 2, value: 3 }));
});
test('only offline players may be missing at early finish', () => {
  const { g, act } = fixture();
  act('p4', 'join', { nick: 'user4', team: 0 });
  act('host', 'next');
  act('host', 'next', {}, 26000);
  act('host', 'talk', { team: 0 }, 26000);
  act('host', 'next', {}, 26000);
  const [a, b] = g.case.sides;
  const wrong = a.options.map((opts, i) => opts.find((x) => x !== a.key[i]));
  for (const [i, id] of ['p0', 'p2', 'p4'].entries()) {
    const own = a.key.map((answer, j) => (j === i ? wrong[j] : answer));
    act(id, 'submit', { picks: [own, i === 0 ? b.key : []] });
  }
  act('p4', 'leave');
  assert.throws(()=>act('host','next'));
  for(const id of ['p1','p3'])disconnect(g,id,0);
  act('host', 'next');
  assert.deepEqual(g.scores, [9, 0]);
  assert.deepEqual(g.rows[0].map((row) => row.own), a.key);
  for(const id of ['p1','p3'])act(id,'resume');
  act('host', 'next');
  assert.deepEqual(view(g, 'host', 0).submitted, [0, 0]);
});
test('history union across devices, last unseen case and expiry', () => {
  const { g, act } = fixture('L');
  act('host', 'resume', { seen: [...catalog.keys()].filter(
    (i) => ![43, 55, 57, 2711].includes(i),
  ) });
  disconnect(g, 'p0', 0);
  assert.throws(() => act('host', 'next'));
  act('p0', 'resume');
  act('host', 'next');
  assert.equal(g.case.id, 2711);
  assert.equal(g.timer.end, 60000);
  act('host', 'next', {}, 61000);
  act('host', 'talk', { team: 0 }, 61000);
  act('host', 'next', {}, 61000);
  for(const p of g.players)act(p.id,'submit',{picks:g.case.sides.map(s=>s.key)},61000);
  assert.throws(() => act('host', 'next'), /нових немає/);
  assert.equal(g.phase, 'result');
  disconnect(g, 'p0', 1);
  assert.equal(expire(g, 300002), false);
  assert.throws(() => act('p0', 'resume'));
  disconnect(g, 'host', 300003);
  assert.equal(expire(g, 600004), true);
});

test('deals balance the three questions and exhaust distinct clues before repeating', () => {
  const items = new Map(catalog.flat(2).map(item => [item.label, item]));
  for (const level of Object.keys(rules)) {
    for (const size of [2, 6, 7, 9, 10, 12, 13, 15, 16, 31]) {
      const { g, act } = fixture(level);
      for (let i = 2; i < size; i++)
        act('extra' + i, 'join', { team: 0, nick: 'extra' + i });
      act('host', 'next');
      for (const team of [0, 1]) {
        const players = g.players.filter(p => p.team === team);
        const dealt = players.flatMap(p => view(g, p.id, 0).clues);
        const distinct = new Set(dealt);
        assert.equal(dealt.length, Math.max(6, players.length, Math.min(15,size)));
        assert.equal(distinct.size, Math.min(15, dealt.length));
        const counts = g.case.sides[team].key.map(label => {
          const clues = items.get(label).clues;
          if (level==='L') assert.ok(distinct.has(clues[0]));
          if (size <= 12 && ['S', 'X'].includes(level))
            assert.ok(!distinct.has(clues[0]));
          return clues.filter(c => distinct.has(c)).length;
        });
        assert.equal(counts.reduce((a, b) => a + b), distinct.size);
        assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
      }
    }
  }
});

test('large lobby, duplicate nick retry, shuffle and private clues', () => {
  const { g, act } = fixture();
  for (let i = 4; i < 11; i++)
    act('p' + i, 'join', { team: i % 2, nick: 'user' + i });
  assert.throws(() => act('p11', 'join', { team: 1, nick: 'User0' }));
  act('p11', 'join', { team: 0, nick: 'user11' });
  act('p11', 'leave');
  act('new', 'join', { team: 1, nick: 'user11' });
  for (let i = 12; i < 17; i++)
    act('p' + i, 'join', { team: 0, nick: 'user' + i });
  assert.throws(() => act('new', 'shuffle'));
  act('host', 'shuffle');
  assert.ok([8, 9].includes(g.players.filter((p) => p.team === 0).length));
  const original = g.players.map((p) => p.team);
  act('host', 'shuffle');
  assert.ok(g.players.some((p, i) => p.team !== original[i]));
  assert.ok(g.players.some((p, i) => p.team === original[i]));
  act('host', 'next');
  assert.throws(() => act('host', 'shuffle'));
  assert.equal(g.players.length, 17);
  assert.equal(g.players.filter((p) => p.clues.length === 2).length,1);
  for (const p of g.players) assert.ok(g.case.sides[p.team].clues.includes(p.clues[0]));
  assert.equal(new Set(g.players.flatMap((p) => p.clues)).size, 18);
  assert.throws(() => act('new', 'edit', { team: 0, nick: 'other' }));
  act('host', 'next', {}, 26000);
  act('host', 'talk', { team: 0 }, 26000);
  act('host', 'next', {}, 26000);
  const wrong=g.case.sides.map(s=>s.options.map((opts,i)=>opts.find(x=>x!==s.key[i])));
  for(const p of g.players)act(p.id,'submit',{picks:wrong},26000);
  assert.deepEqual(g.scores, [0, 0]);
  assert.equal(g.phase, 'result');
});

test('host can skip study time and choose the first interrogated team', () => {
  const { g, act } = fixture('L');
  act('host', 'next');
  assert.equal(g.phase, 'study');
  assert.equal(g.timer.end, 60000);
  assert.throws(() => act('p0', 'skip'));
  act('host', 'skip');
  assert.equal(g.phase, 'talk');
  assert.deepEqual(g.talk.seconds, [105, 105]);
  assert.equal(g.talk.active, null);
  assert.throws(() => act('p0', 'talk', { team: 1 }));
  act('host', 'talk', { team: 1 }, 1000);
  assert.equal(g.talk.first, 1);
  assert.deepEqual(view(g, 'host', 11000).talk.left, [105, 95]);
  act('host', 'talk', { team: 0 }, 11000);
  assert.deepEqual(view(g, 'host', 31000).talk.left, [85, 95]);
  assert.equal(view(g, 'host', 31000).talk.active, 0);
  act('host', 'next', {}, 31000);
  assert.equal(g.phase, 'answers');
});

test('legacy two-stage talks migrate to one interrogation stage', () => {
  const { g, act } = fixture('L');
  act('host', 'next');
  g.phase = 'talkB';
  g.timer = { end: 91000 };
  g.sub = [[g.case.sides[0].key, []], null];
  delete g.votes;
  migrate(g, 61000);
  assert.equal(g.phase, 'talk');
  assert.equal(g.talk.active, 1);
  assert.deepEqual(g.talk.seconds, [0, 30]);
  assert.deepEqual(view(g, 'host', 61000).talk.left, [0, 30]);
  assert.equal(g.votes[0].length, 1);
  assert.deepEqual(g.votes[1], []);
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
