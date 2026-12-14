import test from 'node:test';
import assert from 'node:assert/strict';
import {
  create,
  action,
  view,
  disconnect,
  migrate,
  expire,
} from '../worker/src/game.mjs';
import { goal } from '../worker/src/party/exchange-rules.mjs';
import { GameRoom } from '../worker/src/index.js';

function lobby(mode, size = 4, extra = {}) {
  const g = create(
    { mode, rounds: 3, level: 'X', names: ['Чай', 'Кава'], ...extra },
    'host',
    0,
  );
  const play = (id, type = 'next', data = {}, now = 0) =>
    action(g, String(id), { turn: g.turn, type, ...data }, now);
  const next = (now = 0) => play('host', 'next', {}, now);
  const see = (n, now = 0) =>
    JSON.parse(JSON.stringify(view(g, String(n), now)));
  play('host', 'resume');
  for (let i = 1; i <= size; i++)
    play(i, 'join', { nick: `Друг ${i}`, team: i % 2 });
  return { g, play, next, see };
}

test('witness: repeat click and rapid switches never restore time, even after reconnect', () => {
  const { g, play, next, see } = lobby('witness');
  next();
  play('host', 'skip');
  const talk = (team, t) => play('host', 'talk', { team }, t);
  talk(0, 1000);
  talk(0, 6100);
  assert.equal(see(1, 7000).talk.left[0], 54);
  talk(1, 7150);
  talk(0, 7470);
  assert.equal(see(2, 61320).talk.left[0], 0);
  assert.equal(see('host', 61320).talk.active, null);
  assert.throws(() => talk(0, 62000));
  talk(1, 63000);
  assert.equal(see(3, 122680).talk.left[1], 0);
  assert.equal(g.phase, 'talk');
  next(123000);
  assert.equal(g.phase, 'answers');
});

test('witness: paused legacy talk stays paused and the first team cannot speak for a full second time', () => {
  const { g, next, see, play } = lobby('witness');
  next();
  g.phase = 'talkB';
  g.timer = { left: 12345 };
  migrate(g, 50000);
  assert.deepEqual(see(1, 100000).talk.left, [0, 13]);
  assert.equal(see(1).talk.active, null);
  play('host', 'talk', { team: 1 }, 100000);
  assert.equal(see(1, 112345).talk.left[1], 0);
});

test('witness: only dealt players vote and count toward automatic completion', () => {
  const { g, play, next, see } = lobby('witness', 5);
  disconnect(g, '5', 0);
  next();
  play(5, 'resume');
  play('host', 'skip');
  next();
  assert.ok(!see(5).options);
  const picks = g.case.sides.map((s) => s.key);
  assert.throws(() => play(5, 'submit', { picks }));
  for (let i = 1; i <= 4; i++) play(i, 'submit', { picks });
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.scores, [6, 6]);
  next();
  assert.ok(see(5).clues.length);
});

test('parasite: player 16 cannot make an otherwise playable room unstartable', () => {
  const { play, next } = lobby('parasite', 15);
  assert.throws(() => play(16, 'join', { nick: 'Гість' }));
  next();
});

test('exchange: a departed trader cannot win or prevent an active trader from leading', () => {
  const { g, next, see, play } = lobby('exchange');
  next();
  g.market.accounts[0].stock[0] = 100;
  g.market.accounts[1].stock[0] = 2;
  g.market.accounts[1].contract = 76;
  g.market.accounts[1].trades = 2;
  play(1, 'leave');
  next();
  next();
  assert.deepEqual(
    see('host')
      .ranking.map((a) => a.id)
      .sort(),
    [2, 3, 4],
  );
  assert.equal(see(2).wallet.objective.met, true);
  next();
  assert.equal(see('host').people.length, 3);
});

test('exchange: equal prices qualify equally for highest and lowest price contracts', () => {
  const { g, next } = lobby('exchange');
  next();
  const a = g.market.accounts[0];
  g.market.assets.forEach((x) => (x.price = 50));
  a.stock[6] = 1;
  a.trades = 2;
  for (const contract of [48, 52]) {
    a.contract = contract;
    assert.equal(goal(a, g.market).met, true);
  }
});

test('exchange: lobby standby cannot be counted as a trader after reconnecting', () => {
  const { g, next, see, play } = lobby('exchange');
  disconnect(g, '4', 0);
  next();
  play(4, 'resume');
  next();
  next();
  play(1, 'leave');
  assert.throws(() => next());
  assert.equal(see('host').phase, 'result');
});

test('room transport: malformed disconnect drops presence immediately, even for the host', () => {
  const { g } = lobby('witness');
  const room = Object.create(GameRoom.prototype);
  const socket = {
    a: { id: 'host' },
    deserializeAttachment() {
      return this.a;
    },
    serializeAttachment(a) {
      this.a = a;
    },
    close() {},
  };
  g.expires = Date.now() + 999999;
  room.game = g;
  let updates = 0;
  room.broadcast = () => updates++;
  room.webSocketMessage(socket, '{');
  room.webSocketClose(socket);
  assert.ok(g.hostAway);
  assert.equal(updates, 1);
  assert.equal(expire(g, g.hostAway), true);
});

test('standby is not admitted to private rounds on resume; scored players stay on the final board', () => {
  const { g, see, next, play } = lobby('chat');
  disconnect(g, '4', 0);
  next();
  play(4, 'resume');
  play(1, 'say', { text: 'Повідомлення з кімнати' });
  assert.ok(!see(4).messages);
  assert.throws(() => play(4, 'say', { text: 'Привіт' }));
  next();
  next();
  next();
  next();
  next();
  g.points[4] = 15;
  disconnect(g, '4', 50);
  next();
  next();
  next();
  assert.ok(see('host').standings.some((p) => p.number === 4));
  play(4, 'resume');
  assert.ok(see(4).standings.some((p) => p.number === 4));
});

test('debate, hotline and parasite can replace unavailable actors before scoring', () => {
  for (const mode of ['debate', 'hotline', 'parasite']) {
    const { g, play, see, next } = lobby(mode, 5);
    next();
    const missing = see('host').speakers?.[0] || 1;
    const turn = g.turn;
    assert.throws(() => play('host', 'redial'));
    disconnect(g, String(missing), 0);
    assert.throws(() => play(2, 'redial'));
    play('host', 'redial');
    assert.equal(g.round, 1);
    assert.ok(!g.session.people.some((p) => p.number === missing));
    assert.ok(g.turn > turn);
    assert.deepEqual(g.points, {});
  }
});

test('mind: historical reader names survive leaving and the focus rotates across bag boundaries', () => {
  const { g, play, next, see } = lobby('mind', 5);
  next();
  const focus = see('host').focus;
  const reader = focus === 1 ? 2 : 1;
  for (const p of g.players) play(p.id, 'imitate', { text: p.nick });
  next();
  play(reader, 'recognize', { pick: String(see(focus).own) });
  next();
  play(reader, 'leave');
  next();
  const second = see('host').focus;
  for (const p of g.players) play(p.id, 'imitate', { text: p.nick });
  next();
  next();
  assert.equal(see('host').stats[focus].readers[reader].nick, `Друг ${reader}`);
  for (const [n, s] of Object.entries(g.stats)) if (s.readers) s.turns = 1;
  next();
  assert.notEqual(see('host').focus, second);
});

test('twin: the odd player cannot earn stealth by casting the only vote', () => {
  const { g, play, next } = lobby('twin');
  next();
  const odd = g.session.odd;
  play(odd, 'respond', { text: '5' });
  next();
  next();
  play(odd, 'suspect', { pick: odd === 1 ? '2' : '1' });
  next();
  next();
  assert.equal(g.points[odd], 0);
});

test('butterfly: an offline hand is redistributed before players begin comparing clues', () => {
  const { g, next, see } = lobby('butterfly', 6);
  next();
  disconnect(g, '1', 50);
  next();
  const cards = [...see(3).hand, ...see(5).hand];
  assert.deepEqual(
    new Set(cards.map((c) => c.text)),
    new Set(g.session.paths[1].deck),
  );
});

test('butterfly: each letter has a single live owner during voting, including a disconnect and return', () => {
  const { g, next, see, play } = lobby('butterfly', 12);
  next();
  next();
  next();
  const ids = [1, 3, 5, 7, 9, 11];
  const hands = () =>
    ids
      .filter((id) => g.players.find((p) => p.number === id).online)
      .flatMap((id) => see(id).hand);
  const owner = ids.find((id) => see(id).hand.length);
  const original = see(owner).hand;
  assert.equal(hands().length, 5);
  disconnect(g, String(owner), 100);
  assert.deepEqual(
    hands()
      .map((c) => c.code)
      .sort(),
    ['А', 'Б', 'В', 'Г', 'Д'],
  );
  play(owner, 'resume');
  assert.deepEqual(see(owner).hand, original);
  assert.equal(hands().length, 5);
});

test('auction: two binary clues never waste a lot by splitting the exact same groups', (t) => {
  const { g, next, play } = lobby('auction');
  t.mock.method(Math, 'random', () => 0.5);
  for (let i = 0; i < 2; i++) {
    next();
    const { suspects } = g.session;
    const left = suspects.filter((p) => p.traits[3] === suspects[0].traits[3]);
    assert.equal(new Set(left.map((p) => p.traits[4])).size, 2);
    play('host', 'lobby');
  }
});

test('twin: last round’s double has no publicly predictable immunity', (t) => {
  const { g, next } = lobby('twin');
  g.stats = { previous: 1 };
  t.mock.method(Math, 'random', () => 0);
  next();
  assert.equal(g.session.odd, 1);
});
test('parasite: retrying the same credit command does not undo a reviewed mission', () => {
  const { g, next, play } = lobby('parasite');
  next();
  next();
  next();
  for (let i = 0; i < 2; i++) play('host', 'credit', { number: 1, done: true });
  next();
  assert.equal(g.points[1], g.session.links[1].reward);
});
test('room: reject invisible nicknames and store game history only for Witness', () => {
  const { g, play } = lobby('mind');
  assert.throws(() => play(5, 'join', { nick: '\u200B\u200B' }));
  play(5, 'join', { nick: 'Новачок', seen: [35, 42] });
  play(5, 'resume', { seen: [88] });
  assert.ok(!g.players[4].seen?.length);
});
