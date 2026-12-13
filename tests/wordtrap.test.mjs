import test from 'node:test';
import assert from 'node:assert/strict';
import { create, action, view, disconnect } from '../worker/src/game.mjs';
import { words } from '../worker/src/party/wordtrap-words.mjs';

test('wordtrap: unique Ukrainian deck', () => {
  assert.equal(new Set(words).size, 2000);
  assert.equal(words.length, 2000);
  for (const word of words)
    assert.match(word, /^[а-щьюяіїєґ]+(?:[’\-][а-щьюяіїєґ]+)*$/u);
});

test('wordtrap: restart without a missing speaker replaces the secret and clears reports', () => {
  const {
    g,
    play,
    next,
    see,
    b,
    miners: [c],
  } = room(4);
  const previous = see(c).word;
  play(c, 'plant', { text: 'Тепленька асоціація' });
  next();
  next();
  const turn = g.turn;
  play(c, 'heard', { hit: true });
  disconnect(g, String(b), 100);
  assert.throws(() => play(c, 'redial'));
  play('host', 'redial');
  assert.equal(g.round, 1);
  assert.equal(g.rounds, 4);
  assert.equal(see('host').count, 0);
  assert.notEqual(g.session.word, previous);
  assert.throws(() => play(c, 'heard', { hit: true, turn }));
  play(b, 'resume');
  assert.ok(!see(b).word && see(b).standby);
});

function room(size = 5, cycles = 1) {
  const g = create({ mode: 'wordtrap', cycles, names: ['А', 'Б'] }, 'host', 0);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), 100)));
  const play = (id, type = 'next', data = {}) =>
    action(g, String(id), { type, turn: g.turn, ...data }, 100);
  const next = () => play('host');
  play('host', 'resume');
  for (let n = 1; n <= size; n++) play(n, 'join', { nick: `Гість ${n}` });
  next();
  const [a, b] = see('host').speakers;
  const miners = g.players
    .map((p) => p.number)
    .filter((n) => n !== a && n !== b);
  return { g, see, play, next, a, b, miners };
}

test('wordtrap: hidden word and traps survive edits, pause and reconnect without leaking on the shared screen', () => {
  const {
    g,
    see,
    play,
    next,
    a,
    b,
    miners: [c, d],
  } = room();
  const word = see(a).word;
  assert.equal(see(c).word, word);
  assert.ok(word && !see('host').word && !see(b).word && !see('guest').word);
  assert.throws(next);
  for (const id of [a, b, 'host', 'guest'])
    assert.throws(() => play(id, 'plant', { text: 'веселий табір' }));
  for (const text of [
    '  ',
    word.toUpperCase(),
    `Це ${word}!`,
    'і',
    '!!!',
    'дім'.repeat(21),
  ])
    assert.throws(() => play(c, 'plant', { text }));
  play(c, 'plant', { text: 'перший варіант' });
  play(c, 'plant', { text: '  таємна    підказочка ' });
  assert.equal(see('host').count, 1);
  assert.equal(see(c).mine, 'таємна підказочка');
  next();
  assert.equal(g.phase, 'inspectTraps');
  next();
  assert.equal(g.timer.end, 60100);
  assert.throws(() => play(c, 'plant', { text: 'нова пастка' }));
  assert.throws(() => play(d, 'heard', { hit: true }));
  play('host', 'pause');
  play('host', 'extend');
  play('host', 'pause');
  assert.equal(g.timer.end, 90100);
  play(c, 'heard', { hit: true });
  disconnect(g, String(c), 200);
  play(c, 'resume');
  assert.equal(see(c).hit, true);
  for (const id of [a, b, d, 'host', 'guest']) {
    assert.ok(!JSON.stringify(see(id)).includes('таємна підказочка'));
    assert.ok(!see(id).hit);
  }
  assert.ok(!see('host').word && !see(b).word);
  next();
  assert.equal(see('host').word, word);
  assert.throws(() => play(c, 'rule', { guessed: true }));
  play('host', 'mark', { number: c, hit: false });
  const turn = g.turn;
  play('host', 'rule', { guessed: true });
  assert.throws(() => play('host', 'rule', { turn, guessed: false }));
  assert.equal(g.points[a], 2);
  assert.equal(g.points[b], 2);
  assert.equal(g.points[c], 0);
});

test('wordtrap: stress cannot hide the answer, each author has an independent hit', () => {
  const {
    g,
    play,
    next,
    see,
    miners: [a, b],
  } = room(4);
  g.session.word = 'зірка';
  assert.throws(() => play(a, 'plant', { text: 'Це зі́рка!' }));
  play(a, 'plant', { text: 'Сузі́р’я' });
  play(b, 'plant', { text: "сузір'я" });
  next();
  assert.equal(see('host').count, 2);
  next();
  play(b, 'heard', { hit: true });
  next();
  assert.equal(see('host').groups.length, 2);
  assert.deepEqual(
    see('host').groups.map((x) => x.hit),
    [false, true],
  );
  play('host', 'mark', { number: a, hit: true });
  play('host', 'mark', { number: b, hit: false });
  assert.deepEqual(
    see(a).groups.map((x) => x.hit),
    [true, false],
  );
  play('host', 'rule', { guessed: false });
  assert.equal(g.points[a], 2);
  assert.equal(g.points[b], 1);
});
test('wordtrap: duplicate hits, skipped traps and unsuccessful guesses', () => {
  const {
    g,
    play,
    next,
    a,
    b,
    miners: [c, d, e, f],
  } = room(6);
  play(c, 'plant', { text: 'Три слова' });
  play(d, 'plant', { text: 'Три слова' });
  play(e, 'plant', { text: 'інший варіант' });
  next();
  next();
  play(c, 'heard', { hit: true });
  next();
  assert.throws(() => play('host', 'mark', { number: f, hit: true }));
  play('host', 'rule', { guessed: true });
  assert.deepEqual(g.points, {
    [a]: 0,
    [b]: 0,
    [c]: 2,
    [d]: 1,
    [e]: 1,
    [f]: 0,
  });
  next();
  const miner = g.players.find((p) => !g.session.speakers.includes(p.number));
  play(miner.id, 'plant', { text: 'ще один варіант' });
  next();
  next();
  next();
  play('host', 'rule', { guessed: false });
  assert.deepEqual(g.points, {
    [a]: 0,
    [b]: 0,
    [c]: 2,
    [d]: 1,
    [e]: 1,
    [f]: 0,
  });
});

test('wordtrap: complete circles with odd and even groups, final and replay', () => {
  assert.throws(() => room(2));
  assert.throws(() => room(3, 4));
  for (const size of [3, 4, 7]) {
    const { g, play, next } = room(size, 2);
    assert.equal(g.rounds, size * 2);
    const words = new Set();
    for (let round = 1; round <= g.rounds; round++) {
      const miner = g.players.find(
        (p) => !g.session.speakers.includes(p.number),
      );
      words.add(g.session.word);
      play(miner.id, 'plant', { text: 'моя пастка' });
      next();
      next();
      next();
      play('host', 'rule', { guessed: true });
      if (round < g.rounds) next();
    }
    assert.equal(words.size, size * 2);
    assert.ok(g.players.every((p) => g.points[p.number] === 8));
    assert.throws(next);
    play('host', 'lobby');
    next();
    assert.ok(!words.has(g.session.word));
    assert.deepEqual(g.points, {});
  }
});

test('miners can exclude and restore individual copies privately until the host starts', () => {
  const {
    g,
    see,
    play,
    next,
    a,
    b,
    miners: [c, d, e, f],
  } = room(6);
  for (const id of [c, d]) play(id, 'plant', { text: 'однаковісінька' });
  play(e, 'plant', { text: 'помилочка' });
  play(f, 'plant', { text: 'ще пасточка' });
  next();
  assert.equal(g.phase, 'inspectTraps');
  assert.equal(see(c).entries.length, 4);
  assert.equal(see('host').count, 4);
  for (const id of [a, b, 'host', 'guest']) {
    assert.ok(!JSON.stringify(see(id)).includes('однаковісінька'));
    assert.throws(() => play(id, 'exclude', { number: c, removed: true }));
  }
  assert.ok(!see(b).word && !see('host').word);
  assert.throws(() => play(c, 'heard', { hit: true }));
  assert.throws(() => play(c, 'plant', { text: 'нова' }));
  assert.throws(() => play(e, 'exclude', { number: a, removed: true }));
  assert.throws(() => play(e, 'exclude', { number: c, removed: 'false' }));
  const change = (actor, number, removed) =>
    play(actor, 'exclude', { number, removed });
  change(e, c, true);
  change(e, c, true);
  assert.equal(see('host').count, 3);
  assert.equal(see(d).entries.find((x) => x.number === c).removedBy, e);
  assert.ok(!see(d).entries.find((x) => x.number === d).removedBy);
  change(f, d, true);
  change(c, e, true);
  disconnect(g, String(d), 200);
  play(d, 'resume');
  assert.equal(see(d).count, 1);
  change(d, e, false);
  assert.equal(see('host').count, 2);
  const turn = g.turn;
  next();
  assert.throws(() => play(d, 'exclude', { number: c, removed: false, turn }));
  assert.throws(() => change(d, c, false));
  for (const id of [c, d]) {
    assert.ok(see(id).removed && !see(id).mine);
    assert.throws(() => play(id, 'heard', { hit: true }));
  }
  assert.equal(see(e).mine, 'помилочка');
  play(e, 'heard', { hit: true });
  next();
  assert.equal(see('host').groups.length, 2);
  assert.throws(() => play('host', 'mark', { number: c, hit: true }));
  play('host', 'rule', { guessed: true });
  assert.deepEqual(g.points, {
    [a]: 0,
    [b]: 0,
    [c]: 0,
    [d]: 0,
    [e]: 2,
    [f]: 1,
  });
});

test('removing every trap does not block the round or give miners points', () => {
  const {
    g,
    play,
    next,
    a,
    b,
    miners: [c],
  } = room(3);
  play(c, 'plant', { text: 'пропущеналітера' });
  next();
  play(c, 'exclude', { number: c, removed: true });
  next();
  next();
  assert.deepEqual(g.session.groups, []);
  play('host', 'rule', { guessed: true });
  assert.deepEqual(g.points, { [a]: 2, [b]: 2, [c]: 0 });
});
