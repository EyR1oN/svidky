import test from 'node:test';
import assert from 'node:assert/strict';
import { create, action, view, migrate } from '../worker/src/game.mjs';

function setup(mode) {
  let g = create(
    { mode, rounds: 3, target: 12, names: ['Сови', 'Лисиці'] },
    'host',
    0,
  );
  const send = (id, type = 'next', args = {}) =>
    action(g, String(id), { turn: g.turn, type, ...args }, 100);
  const next = () => send('host');
  const adjust = (side, slot, value) =>
    send('host', 'adjust', { side, slot, value });
  const see = (id = 'host') =>
    JSON.parse(JSON.stringify(view(g, String(id), 100)));
  for (let i = 1; i <= 4; i++)
    send(i, 'join', { nick: `Гравець ${i}`, team: (i - 1) % 2 });
  next();
  assert.throws(() => adjust(0, 0, 0));
  return {
    g,
    send,
    next,
    adjust,
    see,
    reload() {
      g = migrate(structuredClone(g), 200);
    },
  };
}

test('Witness: crediting both teams creates a tie and separate corrections recalculate the winner', () => {
  const { g, send, next, adjust, see, reload } = setup('witness');
  g.scores = [10, 11];
  send('host', 'skip');
  next();
  const wrong = g.case.sides.map((s) =>
    s.options.map((opts, i) => opts.find((x) => x !== s.key[i])),
  );
  send(1, 'submit', { picks: [wrong[0], []] });
  send(2, 'submit', { picks: [[g.case.sides[0].key[0]], wrong[1]] });
  send(3, 'submit', { picks: [wrong[0], []] });
  send(4, 'submit', { picks: [[], wrong[1]] });
  assert.deepEqual(see().scores, [10, 12]);
  assert.equal(see().winner, 1);
  assert.throws(() => send(1, 'adjust', { side: 0, slot: 0, value: 2 }));
  assert.throws(() => adjust(1, 1, 1));
  assert.throws(() => adjust(0, 0, 99));
  assert.throws(() => adjust(0, 4, 2));
  assert.throws(() => adjust(0, 0, 2));
  adjust(0, 0, 3);
  assert.deepEqual(see().scores, [12, 12]);
  assert.equal(see().winner, null);
  adjust(0, 0, 2);
  adjust(0, 0, 2);
  assert.deepEqual(see(2).scores, [12, 11]);
  assert.equal(see(2).winner, 0);
  assert.equal(see(2).rows[0][0].own, wrong[0][0]);
  reload();
  adjust(0, 0, 3);
  adjust(0, 0, null);
  assert.deepEqual(see().scores, [10, 12]);
  assert.equal(see().winner, 1);
  assert.equal(see().rows[0][0].adjusted, false);
  adjust(0, 0, 0);
  assert.equal(see().winner, null);
  assert.deepEqual(see().scores, [10, 11]);
  next();
  assert.throws(() => adjust(0, 0, 2));
});

test('Butterfly: accepting an alternative chain removes the trap point and can be undone', () => {
  const { g, send, next, adjust, see, reload } = setup('butterfly');
  next();
  next();
  const p = g.session.paths[0];
  const picks = [p.trap, p.truth[2], p.truth[1]];
  send(
    1,
    'chain',
    Object.fromEntries(
      picks.map((x, i) => ['abc'[i], String(p.deck.indexOf(x))]),
    ),
  );
  next();
  assert.deepEqual(see().scores, [0, 1]);
  assert.throws(() => send(1, 'adjust', { side: 0, slot: 0, value: true }));
  assert.throws(() => adjust(1, 0, true));
  assert.throws(() => adjust(0, 3, true));
  for (const i of [0, 1, 2]) adjust(0, i, true);
  adjust(0, 1, true);
  reload();
  assert.deepEqual(see(1).scores, [6, 0]);
  assert.equal(see(2).solutions[0].trapHit, false);
  assert.deepEqual(see().solutions[0].picks, picks);
  for (const i of [0, 1, 2]) adjust(0, i, false);
  assert.deepEqual(see().scores, [0, 1]);
  next();
  assert.throws(() => adjust(0, 0, true));
});

test('Hotline: penalties remove only the role bonus, never guessing or audience points', () => {
  const { g, send, next, adjust, see, reload } = setup('hotline');
  next();
  next();
  const [a, b] = see().speakers;
  const listeners = [1, 2, 3, 4].filter((n) => n !== a && n !== b);
  const right = see(a).choices.indexOf(g.session.motive);
  assert.throws(() => send(b, 'identify', { pick: String(right) }));
  for (const id of [a, ...listeners])
    send(id, 'identify', {
      pick: String(id === listeners[1] ? (right + 1) % 6 : right),
    });
  next();
  assert.equal(see().points[a], 2);
  assert.throws(() => send(a, 'adjust', { side: 0, value: false }));
  assert.throws(() => adjust(2, null, false));
  assert.throws(() => adjust(0, null, false));
  assert.equal(see().points[b], 4);
  adjust(1, null, false);
  adjust(1, null, false);
  reload();
  assert.equal(see(a).earned[a], 2);
  assert.equal(see().points[b], 0);
  assert.deepEqual(
    listeners.map((n) => see().points[n]),
    [1, 0],
  );
  adjust(1, null, true);
  assert.equal(see().points[a], 2);
  assert.equal(see().points[b], 4);
  next();
  assert.throws(() => adjust(1, null, true));
});
