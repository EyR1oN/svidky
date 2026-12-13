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
  const next = () => play('host');
  const see = (id = 'host') =>
    JSON.parse(JSON.stringify(view(g, String(id), 100)));
  play('host', 'resume');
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

test('published scores survive leaving, timeout and reload; next round uses remaining players', () => {
  const { g, play, next, see, reload } = lobby('wordtrap', 5);
  next();
  const [a, b] = see().speakers;
  const miner = g.players.find((p) => p.number !== a && p.number !== b);
  play(miner.number, 'plant', { text: 'за рогом' });
  next();
  next();
  next();
  play('host', 'rule', { guessed: true });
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
