import test from 'node:test';
import assert from 'node:assert/strict';
import {
  action,
  create,
  disconnect,
  expire,
  migrate,
  view,
} from '../worker/src/game.mjs';
import { GameRoom } from '../worker/src/index.js';

function lobby(mode, size = 4) {
  let g = create({ mode, rounds: 3, names: ['Сови', 'Лисиці'] }, 'host', 0);
  const play = (id, type = 'next', data = {}) =>
    action(g, String(id), { type, turn: g.turn, ...data }, 100);
  const next = () => {
    if (mode !== 'wordtrap') return play('host');
    if (g.phase === 'explaining') return expire(g, g.timer.end);
    if (g.phase === 'trapVote') {
      for (const n of see().waiting) play(n, 'voteWord', { guessed: true });
      return;
    }
    for (const n of see().required)
      play(n, 'ready', { value: true, plan: see(n).plan });
  };
  const see = (
    id = mode === 'wordtrap'
      ? g.players.find(
          (p) =>
            p.online &&
            (!g.session || g.session.people.some((x) => x.number === p.number)),
        ).id
      : 'host',
  ) => JSON.parse(JSON.stringify(view(g, String(id), 100)));
  if (mode !== 'wordtrap') play('host', 'resume');
  for (let i = 1; i <= size; i++)
    play(i, 'join', { nick: `Свідок ${i}`, team: i % 2 });
  return {
    g,
    play,
    next,
    see,
    reload() {
      g = migrate(structuredClone(g), 200);
    },
  };
}

test('witness: lost clues allow a fresh deal at the same score and round, even after replacing a player', () => {
  const { g, next, play, see } = lobby('witness');
  g.scores = [3, 5];
  next();
  const first = g.case.id;
  assert.throws(() => play('host', 'redial'));
  play(1, 'leave');
  assert.deepEqual(see().interrupted, ['Свідок 1']);
  assert.throws(() => play(2, 'redial'));
  play('host', 'redial');
  assert.equal(see().phase, 'lobby');
  play(5, 'join', { team: 1, nick: 'Заміна' });
  next();
  assert.notEqual(g.case.id, first);
  assert.equal(g.round, 1);
  assert.deepEqual(g.scores, [3, 5]);
  assert.equal(see(5).clues.length, 3);
  disconnect(g, '2', 100);
  play(2, 'resume');
  play('host', 'skip');
  play('host', 'redial');
  assert.equal(g.phase, 'study');
  assert.equal(g.round, 1);
  assert.equal(new Set(g.used).size, 3);
  assert.deepEqual(g.scores, [3, 5]);
});
for (const mode of ['hotline', 'debate', 'wordtrap'])
  test(`${mode}: replay and return keep pending roles`, () => {
    const { next, play, see, g } = lobby(mode, 5);
    next();
    const lost = see().speakers[0];
    disconnect(g, String(lost), 100);
    if (mode === 'wordtrap') next();
    else play('host', 'redial');
    play(lost, 'resume');
    const roles = [[], []];
    for (let i = 0; i < 5; i++) {
      const pair = see().speakers;
      pair.forEach((n, j) => roles[j].push(n));
      const listener = see().people.find(
        (p) => !pair.includes(p.number),
      ).number;
      if (mode === 'wordtrap')
        for (const p of see().people.filter((p) => !pair.includes(p.number)))
          play(p.number, 'plant', { text: `тестпастка${p.number}` });
      next();
      next();
      if (mode === 'wordtrap') next();
      if (mode === 'debate')
        play(listener, 'rate', {
          idea0: '5',
          idea1: '5',
          case0: '5',
          case1: '5',
        });
      next();
      if (i < 4) next();
    }
    for (const ids of roles) assert.deepEqual(ids.sort(), [1, 2, 3, 4, 5]);
  });
test('published scores survive leaving, timeout and reload; next round uses remaining players', () => {
  const { g, play, next, see, reload } = lobby('wordtrap', 5);
  next();
  const [a, b] = see().speakers;
  for (const p of g.players.filter((p) => p.number !== a && p.number !== b))
    play(p.number, 'plant', { text: `за рогом ${p.number}` });
  next();
  next();
  next();
  next();
  const board = see().standings;
  assert.equal(see().points[a], 2);
  play(a, 'leave');
  disconnect(g, String(b), 100);
  expire(g, 300101);
  reload();
  assert.deepEqual(see().standings, board);
  next();
  assert.equal(see().people.length, 3);
});

test('exchange: the final podium does not change if its winner exits first', () => {
  const { next, play, see, reload } = lobby('exchange');
  for (let i = 0; i < 3; i++) {
    next();
    next();
    next();
  }
  const ranking = see().ranking;
  play(ranking[0].id, 'leave');
  reload();
  assert.deepEqual(see().ranking, ranking);
  play('host', 'lobby');
  next();
  assert.equal(see().ranking.length, 3);
});

test('host moves are not reverted by an in-flight nickname edit', () => {
  const { play, see } = lobby('auction');
  play('host', 'move', { a: 1 });
  play(1, 'edit', { nick: 'Оновлений' });
  assert.equal(see().players[0].team, 0);
  assert.equal(see().players[0].nick, 'Оновлений');
});

test('witness: expiration on an incoming message publishes the result even when the command is stale', () => {
  const { g, play, next } = lobby('witness');
  next();
  play('host', 'skip');
  next();
  const picks = g.case.sides.map((x) => x.key);
  for (const id of [1, 2, 3]) play(id, 'submit', { picks });
  disconnect(g, '4', 0);
  g.expires = Date.now() + 100000;
  const room = Object.create(GameRoom.prototype);
  room.game = g;
  const updates = [];
  room.broadcast = () => updates.push(g.phase);
  const s = { deserializeAttachment: () => ({ id: 'host' }), send() {} };
  room.webSocketMessage(s, JSON.stringify({ type: 'next', turn: g.turn }));
  assert.equal(g.phase, 'result');
  assert.deepEqual(updates, ['result']);
});
