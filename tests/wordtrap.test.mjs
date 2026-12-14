import test from 'node:test';
import assert from 'node:assert/strict';
import {
  create,
  action,
  view,
  disconnect,
  expire,
  migrate,
} from '../worker/src/game.mjs';
import { words } from '../worker/src/party/wordtrap-words.mjs';
import { GameRoom } from '../worker/src/index.js';

function room(size = 5, cycles = 1) {
  let g = create(
      { mode: 'wordtrap', cycles, names: ['А', 'Б'], nick: 'Друг 1' },
      '1',
      0,
    ),
    now = 10;
  const play = (id, type, args = {}) =>
    action(g, String(id), { turn: g.turn, type, ...args }, now);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), now)));
  play(1, 'resume');
  for (let i = 2; i <= size; i++) play(i, 'join', { nick: `Друг ${i}` });
  const all = (yes = true) => {
    const turn = g.turn;
    for (const p of g.players.filter((x) => x.online)) {
      if (g.phase === 'trapVote')
        play(p.id, 'voteWord', { guessed: yes, turn });
      else play(p.id, 'ready', { value: true, plan: see(p.id).plan, turn });
    }
  };
  const untilEnd = () => {
    now = g.timer.end;
    expire(g, now);
  };
  return {
    get g() {
      return g;
    },
    play,
    see,
    all,
    untilEnd,
    reload() {
      g = migrate(structuredClone(g), now);
    },
    miners: () =>
      g.session.people
        .map((x) => x.number)
        .filter((n) => !g.session.speakers.includes(n)),
  };
}
test('wordtrap: unique Ukrainian deck', () => {
  assert.equal(new Set(words).size, 2000);
  for (const word of words)
    assert.match(word, /^[а-щьюяіїєґ]+(?:[’\-][а-щьюяіїєґ]+)*$/u);
});
test('creator plays, cannot skip, everyone must be ready and may take readiness back', () => {
  const r = room(3),
    { play, see } = r;
  assert.equal(see(1).me, 1);
  assert.equal(see(1).host, false);
  assert.equal(r.g.players.length, 3);
  assert.throws(() => play(1, 'next'));
  assert.throws(() =>
    play('stranger', 'ready', { value: true, plan: 'start' }),
  );
  for (const i of [1, 2]) play(i, 'ready', { value: true, plan: 'start' });
  play(1, 'ready', { value: false, plan: 'start' });
  play(3, 'ready', { value: true, plan: 'start' });
  assert.equal(r.g.phase, 'lobby');
  play(1, 'ready', { value: true, plan: 'start' });
  assert.equal(r.g.phase, 'planting');
  assert.throws(() =>
    play(r.miners()[0], 'ready', { value: true, plan: see(1).plan }),
  );
  assert.throws(() => room(3, 4));
  assert.throws(() => room(2).all());
});
test('a creator can leave without closing the room; the last disconnect starts the grace period', () => {
  const { g, play, see, all } = room(4);
  play(1, 'leave');
  assert.equal(expire(g, 300100), false);
  all();
  assert.equal(see(2).phase, 'planting');
  for (const n of ['2', '3', '4']) disconnect(g, n, 300100);
  assert.equal(expire(g, 600099), false);
  assert.equal(expire(g, 600101), true);
});
test('shared marks are private from the pair, reversible by any miner and all three authors score once', () => {
  const r = room(),
    { all, play, see } = r;
  all();
  const [a, b] = r.g.session.speakers,
    [c, d, e] = r.miners();
  assert.ok(see(a).word && !see(b).word && !see('stranger').word);
  r.g.session.word = 'зірка';
  for (const text of ['', '!!!', 'зі́рка', 'місяць і зірка', 'дім'.repeat(21)])
    assert.throws(() => play(c, 'plant', { text }));
  for (const id of [c, d, e]) play(id, 'plant', { text: `асоціація ${id}` });
  assert.equal(see(d).entries, undefined);
  assert.throws(() => play(a, 'plant', { text: 'пастка' }));
  all();
  assert.equal(see(c).entries.length, 3);
  for (const id of [a, b, 'stranger']) {
    assert.ok(!see(id).entries);
    assert.throws(() => play(id, 'exclude', { number: c, removed: true }));
  }
  assert.throws(() => play(c, 'heard', { number: c, hit: true }));
  all();
  const before = see(a),
    end = r.g.timer.end;
  assert.throws(() => play(a, 'heard', { number: c, hit: true }));
  assert.throws(() => play(a, 'next'));
  assert.throws(() => play(c, 'pause'));
  play(d, 'heard', { number: c, hit: true });
  assert.equal(see(e).entries.find((x) => x.number === c).markedBy, d);
  play(e, 'heard', { number: c, hit: false });
  assert.equal(see(c).entries.find((x) => x.number === c).hit, false);
  for (const id of [c, d, e]) play(c, 'heard', { number: id, hit: true });
  play(e, 'heard', { number: d, hit: true });
  r.reload();
  assert.deepEqual(see(a), before);
  assert.equal(see(b).entries, undefined);
  assert.equal(see(e).entries.filter((x) => x.hit).length, 3);
  assert.deepEqual(r.g.points, {});
  expire(r.g, end - 1);
  assert.equal(r.g.phase, 'explaining');
  r.untilEnd();
  assert.equal(r.g.phase, 'trapVote');
  assert.throws(() => play(c, 'heard', { number: e, hit: false }));
  assert.ok(!see(a).entries && !see(a).groups);
  all();
  assert.deepEqual(r.g.points, { [a]: 0, [b]: 0, [c]: 2, [d]: 2, [e]: 2 });
  for (const p of r.g.players)
    assert.equal(see(p.id).groups.filter((x) => x.hit).length, 3);
});
test('all copies are manually removable and restorable; excluded miners can still mark others', () => {
  const r = room(),
    { all, play, see } = r;
  all();
  const [c, d, e] = r.miners();
  for (const n of [c, d, e])
    play(n, 'plant', { text: n === e ? 'тестпастка1' : 'тестпастка2' });
  all();
  for (const n of [c, d, e]) play(c, 'exclude', { number: n, removed: true });
  r.reload();
  assert.equal(see(e).count, 0);
  play(d, 'exclude', { number: e, removed: false });
  assert.equal(see(e).count, 1);
  all();
  assert.deepEqual(
    see(c).entries.map((x) => x.number),
    [e],
  );
  assert.throws(() => play(d, 'heard', { number: c, hit: true }));
  play(d, 'heard', { number: e, hit: true });
  r.untilEnd();
  all(false);
  assert.equal(r.g.points[e], 2);
  assert.equal(r.g.points[d], 0);
});
test('secret ballots: strict majority, ties, no traps and stale votes', () => {
  for (const yes of [0, 2, 3, 4]) {
    const r = room(4),
      { play, see, all } = r;
    all();
    const [a, b] = r.g.session.speakers;
    for (const id of r.miners()) play(id, 'plant', { text: 'пастка' });
    all();
    for (const id of r.miners())
      play(id, 'exclude', { number: id, removed: true });
    all();
    r.untilEnd();
    const turn = r.g.turn;
    for (let n = 1; n <= 3; n++) play(n, 'voteWord', { guessed: n <= yes });
    assert.equal(see(4).count, 3);
    assert.equal(see(4).yes, undefined);
    assert.equal(see(4).votes, undefined);
    assert.throws(() => play(1, 'voteWord', { guessed: false }));
    play(4, 'voteWord', { guessed: yes === 4 });
    assert.throws(() => play(4, 'voteWord', { guessed: true, turn }));
    assert.equal(see(a).yes, yes);
    assert.equal(see(b).no, 4 - yes);
    assert.equal(r.g.points[a], yes > 2 ? 2 : 0);
    assert.equal(r.g.points[b], yes > 2 ? 2 : 0);
    assert.deepEqual(see(a).groups, []);
  }
});
test('wordtrap: time expiry persists and publishes a vote, even on a late mark', () => {
  const r = room(3);
  r.all();
  const [id] = r.miners();
  r.play(id, 'plant', { text: 'тестпастка1' });
  r.all();
  r.all();
  const server = Object.create(GameRoom.prototype);
  server.game = r.g;
  let alarm;
  server.ctx = {
    storage: {
      put() {},
      setAlarm(t) {
        alarm = t;
      },
    },
  };
  server.persist();
  assert.equal(alarm, r.g.timer.end);
  r.g.timer.end = Date.now() - 1;
  r.g.expires = Date.now() + 300000;
  const published = [];
  server.broadcast = () => published.push(r.g.phase);
  server.webSocketMessage(
    { deserializeAttachment: () => ({ id: String(id) }), send() {} },
    JSON.stringify({ type: 'heard', number: id, hit: true, turn: r.g.turn }),
  );
  assert.deepEqual(published, ['trapVote']);
  assert.ok(!r.g.session.reports[id]);
});
test('all circles, reload, final and unanimous replay without a host', () => {
  for (const size of [3, 4, 7]) {
    const r = room(size, 2);
    r.all();
    const seen = new Set();
    for (let i = 0; i < size * 2; i++) {
      seen.add(r.g.session.word);
      for (const n of r.miners()) r.play(n, 'plant', { text: `слово ${n}` });
      r.all();
      r.reload();
      r.all();
      r.untilEnd();
      r.reload();
      r.all();
      assert.equal(r.g.phase, 'result');
      if (i < size * 2 - 1) r.all();
    }
    assert.equal(seen.size, size * 2);
    assert.ok(r.g.players.every((p) => r.g.points[p.number] === 8));
    r.all();
    assert.equal(r.g.phase, 'lobby');
    r.all();
    assert.ok(!seen.has(r.g.session.word));
    assert.deepEqual(r.g.points, {});
  }
});
