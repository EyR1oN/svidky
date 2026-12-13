import test from 'node:test';
import assert from 'node:assert/strict';
import { create, action, view, disconnect } from '../worker/src/game.mjs';

function room(mode, count = 4) {
  const g = create({ mode, names: ['Сови', 'Лисиці'], rounds: 3 }, 'host', 0);
  const play = (id, type = 'next', data = {}) =>
    action(g, String(id), { type, turn: g.turn, ...data }, 100);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), 100)));
  play('host', 'resume');
  for (let i = 1; i <= count; i++)
    play(i, 'join', { nick: `Гість ${i}`, team: (i - 1) % 2 });
  const next = () => play('host');
  next();
  return { g, play, see, next };
}
test('butterfly: private cards, rival trap, distinct picks and scoring', () => {
  const { g, see, next, play } = room('butterfly');
  assert.equal(see(1).traps.length, 2);
  assert.ok(!see('host').traps && !see(1).deck);
  const trap = see(1).traps[1];
  play(1, 'trap', { pick: '1' });
  assert.throws(() => play(1, 'trap', { pick: '0' }));
  next();
  assert.ok(!see('host').hand && !see(1).deck);
  assert.ok([...see(2).hand, ...see(4).hand].includes(trap));
  next();
  const [a, b] = g.session.paths;
  assert.ok(see(2).deck.includes(trap));
  assert.throws(() => play(2, 'chain', { a: '1', b: '1', c: '2' }));
  const vote = (id, items) =>
    play(
      id,
      'chain',
      Object.fromEntries(
        items.map((x, i) => ['abc'[i], String(see(id).deck.indexOf(x))]),
      ),
    );
  vote(1, a.truth);
  vote(2, [trap, ...b.truth.slice(1)]);
  next();
  assert.deepEqual(g.scores, [7, 4]);
  assert.equal(see('host').solutions[1].trap, trap);
});
test('parasite: single private ring, submissions, review and replay', () => {
  const { play, see, next, g } = room('parasite');
  const ids = [1, 2, 3, 4];
  const targets = ids.map((i) => see(i).secret.target);
  assert.equal(new Set(targets).size, 4);
  let n = 1;
  for (let i = 0; i < 3; i++) {
    n = targets[n - 1];
    assert.notEqual(n, 1);
  }
  assert.equal(targets[n - 1], 1);
  assert.ok(!see('host').secret && !see('stranger').topic);
  const topic = see(1).topic;
  assert.throws(() => play(1));
  next();
  const hunter = targets.indexOf(1) + 1;
  const mission = see(hunter).secret.mission;
  const guess = { hunter, mission };
  play(1, 'guess', guess);
  assert.throws(() => play(1, 'guess', guess));
  disconnect(g, '1', 101);
  play(1, 'resume');
  assert.ok(see(1).sent);
  next();
  assert.throws(() => play(1, 'credit', { number: hunter }));
  play('host', 'credit', { number: hunter });
  next();
  assert.equal(see(1).points[1], 2);
  assert.equal(see(1).points[hunter], 2);
  next();
  assert.notEqual(see(1).topic, topic);
  play('host', 'lobby');
  assert.equal(g.phase, 'lobby');
  assert.ok(!see(1).secret);
});
