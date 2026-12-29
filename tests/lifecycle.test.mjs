import test from 'node:test';
import assert from 'node:assert/strict';
import { action, create, migrate, view, expire } from '../worker/src/game.mjs';

// Recreate the saved room at every transition, like a Durable Object waking
// between phases. Use only fields a player or host actually receives.
const players = [1, 2, 3, 4, 5, 6];
function session(mode) {
  let g = create(
    { mode, rounds: 3, level: 'X', target: 12, names: ['Одна', 'Друга'] },
    'host',
    0,
  );
  const see = (id = mode === 'wordtrap' ? 1 : 'host') =>
    JSON.parse(JSON.stringify(view(g, String(id), 100)));
  const send = (id, type, data = {}) =>
    action(g, String(id), { type, turn: g.turn, ...data }, 100);
  const advance = (type = 'next') => {
    const turn = g.turn;
    if (mode === 'wordtrap') {
      if (g.phase === 'explaining') expire(g, g.timer.end);
      else if (g.phase === 'trapVote')
        for (const n of players) send(n, 'voteWord', { guessed: false });
      else
        for (const n of players)
          send(n, 'ready', { plan: see(n).plan, value: true });
    } else send('host', type);
    assert.notEqual(g.turn, turn);
    assert.throws(() => send('host', type, { turn }));
    const before = see();
    g = migrate(structuredClone(g), 100);
    assert.deepEqual(see(), before);
  };
  if (mode !== 'wordtrap') send('host', 'resume');
  for (const id of players)
    send(id, 'join', { nick: 'Друг ' + id, team: id % 2 });
  return {
    see,
    send,
    advance,
    solutions: () => g.case.sides.map((s) => s.key),
  };
}

const rounds = {
  wordtrap({ advance, send, see }) {
    for (const n of players)
      if (!see().speakers.includes(n))
        send(n, 'plant', { text: `Пасточка ${n}` });
    advance();
    advance();
    const id = players.find((n) => !see().speakers.includes(n));
    send(id, 'heard', { number: id, hit: true });
    advance();
    advance();
  },
  parasite({ advance, see, send }) {
    advance();
    for (const id of players)
      send(id, 'guess', {
        hunter: see(id).secret.target,
        mission: see(id).choices[0],
      });
    advance();
    send('host', 'credit', { number: 1 });
    advance();
  },
  butterfly({ advance, send }) {
    for (const id of players) send(id, 'trap', { pick: '0' });
    advance();
    advance();
    for (const id of players) send(id, 'chain', { a: '2', b: '1', c: '4' });
    advance();
  },
  mind({ advance, send, see }) {
    for (const id of players) send(id, 'imitate', { text: `Відповідь ${id}` });
    advance();
    for (const id of players)
      if (id !== see().focus)
        send(id, 'recognize', { pick: see(id).own === 0 ? '1' : '0' });
    advance();
  },
  auction({ advance, send }) {
    for (let i = 0; i < 5; i++) {
      for (const id of players) send(id, 'bid', { amount: String(id) });
      advance();
      if (i === 4) for (const id of players) send(id, 'solve', { pick: '0' });
      advance();
    }
  },
  exchange({ advance, send }) {
    advance();
    for (const id of players) send(id, 'order', { orders: { 0: 1 } });
    advance();
  },
  hotline({ advance, send, see }) {
    advance();
    advance();
    for (const id of players)
      if (id !== see().speakers[1]) send(id, 'identify', { pick: '1' });
    advance();
  },
  chat({ advance, send, see }) {
    for (const id of players) send(id, 'say', { text: 'Гарна погода!' });
    advance();
    for (const id of players) {
      const other = players.filter((n) => n !== id);
      const data = {};
      const v = see(id);
      v.profiles.forEach((_, i) => {
        if (i !== v.alias) data['p' + i] = String(other.shift());
      });
      send(id, 'unmask', data);
    }
    advance();
  },
  twin({ advance, send, see }) {
    for (const id of players) send(id, 'respond', { text: '10' });
    advance();
    advance();
    for (const id of players)
      send(id, 'suspect', { pick: id === 1 ? '2' : '1' });
    advance();
    send(see().odd, 'bonus', { pick: '1' });
    advance();
  },
  debate({ advance, send, see }) {
    advance();
    advance();
    for (const id of players)
      if (!see().speakers.includes(id))
        send(id, 'rate', { idea0: '3', idea1: '4', case0: '4', case1: '5' });
    advance();
  },
};

for (const [mode, round] of Object.entries(rounds)) {
  test(`${mode}: saved phases through final, no extra round, reset and play again`, () => {
    const room = session(mode);
    const { advance, see, send } = room;
    advance();
    const first = see();
    for (let i = 1; i <= first.rounds; i++) {
      assert.equal(see().round, i);
      assert.equal(see().phase, first.phase);
      round(room);
      assert.equal(see().phase, 'result');
      for (const id of players) assert.equal(see(id).phase, 'result');
      if (i < first.rounds) advance();
    }
    assert.throws(() => send('host', 'next'));
    assert.throws(() => send(1, 'lobby'));
    advance('lobby');
    assert.deepEqual(see().scores, [0, 0]);
    assert.equal(see().round, 0);
    advance();
    assert.deepEqual(see().points, {});
    assert.equal(see().phase, first.phase);
  });
}

test('witness: saved game through target, tie extension and restart', () => {
  const { advance, send, see, solutions } = session('witness');
  for (let i = 0; i < 3; i++) {
    advance();
    advance('skip');
    advance();
    // Two rounds of own cases reach 12:12. Only one rival guess breaks the tie.
    for (const id of players) {
      const picks = solutions().map((row) => [...row]);
      if (i < 2) picks[1 - (id % 2)] = [];
      else if (id % 2)
        picks[0][0] = see(id).options[0][0].find((x) => x !== picks[0][0]);
      send(id, 'submit', { picks });
    }
    assert.equal(see().phase, 'result');
    assert.deepEqual(
      see().scores,
      [
        [6, 6],
        [12, 12],
        [21, 20],
      ][i],
    );
    assert.equal(see().winner, i === 2 ? 0 : null);
  }
  assert.throws(() => send('host', 'next'));
  advance('lobby');
  advance();
  assert.deepEqual(see().scores, [0, 0]);
});
