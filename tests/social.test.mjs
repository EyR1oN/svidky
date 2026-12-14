import test from 'node:test';
import assert from 'node:assert/strict';
import { create, action, view, disconnect } from '../worker/src/game.mjs';
import { modes } from '../worker/src/party/index.mjs';
import { personas, rooms } from '../worker/src/party/chat-cards.mjs';
import { pairs } from '../worker/src/party/twin-cards.mjs';

function room(mode, size = 4, config = {}) {
  const g = create(
    { mode, names: ['A', 'B'], rounds: 5, ...config },
    'host',
    0,
  );
  const play = (id, type = 'next', data = {}, now = 100) =>
    action(g, String(id), { type, turn: g.turn, ...data }, now);
  const see = (id) => JSON.parse(JSON.stringify(view(g, String(id), 100)));
  const next = () => play('host');
  play('host', 'resume');
  for (let n = 1; n <= size; n++) play(n, 'join', { nick: `Друг ${n}` });
  next();
  return { g, play, see, next };
}

test('social decks: no reused openings, question pairs or topics before exhaustion', () => {
  const people = Array.from({ length: 16 }, (_, i) => ({ number: i + 1 }));
  const collect = (mode, n, read) => {
    const g = { bags: {}, round: 1, cycles: 1 };
    return Array.from({ length: n }, () => {
      const r = { people };
      modes[mode].start(g, r, 0);
      return read(r);
    });
  };
  assert.equal(new Set(personas).size, 300);
  assert.equal(rooms.length, 50);
  const chats = collect('chat', 500, (r) => {
    assert.equal(new Set(r.owners.map((o) => o.persona)).size, 16);
    assert.equal(new Set(r.profiles).size, 16);
    return r.topic;
  });
  assert.equal(new Set(chats).size, 500);
  assert.equal(new Set(pairs.flatMap((p) => p.questions)).size, 1000);
  const twins = collect('twin', 500, (r) => {
    assert.equal(new Set(r.options).size, 4);
    assert.ok(r.options.includes(r.main) && !r.options.includes(r.other));
    const { pool } = pairs.find((pair) => pair.questions.includes(r.main));
    assert.ok(pool.length >= 4 && pool.length <= 5);
    assert.equal(
      pool.filter((pair) => pair.some((q) => r.options.includes(q))).length,
      3,
    );
    return [r.main, r.other].sort().join('|');
  });
  assert.equal(new Set(twins).size, 500);
  assert.equal(new Set(collect('debate', 200, (r) => r.topic)).size, 200);
});

test('twin: majority catches the odd player; bonus stays private until host confirms', () => {
  const { g, see, play, next } = room('twin', 3);
  const odd = g.session.odd;
  for (const n of [1, 2, 3]) play(n, 'respond', { text: '10' });
  next();
  next();
  for (const n of [1, 2, 3].filter((n) => n !== odd))
    play(n, 'suspect', { pick: String(odd) });
  next();
  assert.equal(see('host').caught, true);
  const pick = String(see(odd).optionsList.indexOf(g.session.main));
  play(odd, 'bonus', { pick });
  assert.throws(() => play(odd, 'bonus', { pick }));
  assert.ok(!see('host').guess && !see('host').main);
  next();
  assert.equal(g.points[odd], 1);
});

test('debate: equal turns, custom topic, two independent audience scores only', () => {
  const { g, play, see, next } = room('debate');
  const first = new Set(),
    last = new Set();
  assert.equal(g.rounds, 4);
  for (let i = 0; i < 4; i++) {
    const [a, b] = see('host').speakers;
    assert.equal(see(a).sides, undefined);
    first.add(a);
    last.add(b);
    const [c, d] = [1, 2, 3, 4].filter((n) => n !== a && n !== b);
    if (!i) {
      play(c, 'propose', { text: 'Столи мають право на вихідний.' });
      assert.throws(() => play(c, 'propose', { text: 'Заміна' }));
      assert.ok(!see(b).proposals);
      play('host', 'choose', { pick: '0' });
      assert.equal(see(a).topic, 'Столи мають право на вихідний.');
    } else next();
    assert.equal(see(c).phase, 'discussion');
    const sides = see('host').sides;
    assert.deepEqual([...sides].sort(), ['За', 'Проти']);
    assert.deepEqual(see(a).sides, sides);
    assert.equal(see(c).timer, null);
    assert.equal(see(c).speaking, undefined);
    assert.deepEqual(see(c).sides, sides);
    next();
    assert.equal(see(d).phase, 'rate');
    assert.deepEqual(see(d).sides, sides);
    const marks = { idea0: '5', case0: '4', idea1: '5', case1: '4' };
    assert.throws(() => play(a, 'rate', marks));
    assert.throws(() => play(c, 'rate', { ...marks, idea0: '6' }));
    play(c, 'rate', marks);
    assert.throws(() => play(c, 'rate', marks));
    assert.ok(!see('host').ratings && !see(a).averages);
    play(d, 'rate', { ...marks, idea0: '3', case1: '2' });
    next();
    assert.deepEqual(see('host').averages, [
      [4, 4],
      [5, 3],
    ]);
    if (i < 3) next();
  }
  assert.equal(first.size, 4);
  assert.equal(last.size, 4);
  assert.deepEqual(g.points, { 1: 4, 2: 4, 3: 4, 4: 4 });
});
test('twin: blind questions, delayed reveal, vote tie and bonus', () => {
  const { play, see, next, g } = room('twin');
  const ids = [1, 2, 3, 4],
    main = ids
      .map(see)
      .map((v) => v.question)
      .find((q) => ids.filter((i) => see(i).question === q).length === 3);
  const odd = ids.find((i) => see(i).question !== main);
  const [a, b, c] = ids.filter((i) => i !== odd);
  assert.ok(main && odd && !see('host').question && !see(odd).odd);
  assert.throws(() => play(odd, 'respond', { text: '  ' }));
  if (see(odd).numeric)
    assert.throws(() => play(odd, 'respond', { text: '15 хв' }));
  for (const n of ids)
    play(n, 'respond', { text: see(n).numeric ? String(n) : `слово ${n}` });
  assert.ok(!see('host').texts);
  next();
  const order = see('host').order;
  assert.deepEqual([...order].sort(), ids);
  assert.deepEqual(see(a).order, order);
  assert.throws(() => play(a, 'speaker', { index: 1 }));
  play('host', 'speaker', { index: 1 });
  assert.equal(see(b).speaking, order[1]);
  assert.throws(() => play('host', 'speaker', { index: 4 }));
  assert.equal(see(odd).texts[a], see(a).numeric ? String(a) : `слово ${a}`);
  assert.ok(!JSON.stringify(see(odd)).includes(main));
  next();
  assert.throws(() => play(a, 'suspect', { pick: String(a) }));
  for (const [n, v] of [
    [a, odd],
    [b, odd],
    [c, a],
    [odd, a],
  ])
    play(n, 'suspect', { pick: String(v) });
  assert.ok(!see(a).votes);
  next();
  assert.equal(see('host').odd, odd);
  assert.ok(!see(a).optionsList && !see('host').optionsList);
  assert.throws(() => play(a, 'bonus', { pick: '1' }));
  play(odd, 'bonus', { pick: String(see(odd).optionsList.indexOf(main)) });
  next();
  assert.equal(see(a).caught, false);
  assert.deepEqual(g.points, { [odd]: 4, [a]: 2, [b]: 2, [c]: 0 });
});
test('debate: low marks preserve relative preference without suppressing both speakers', () => {
  const { play, next, see } = room('debate', 3);
  const juror = [1, 2, 3].find((n) => !see('host').speakers.includes(n));
  next();
  next();
  play(juror, 'rate', { idea0: '1', idea1: '1', case0: '1', case1: '3' });
  next();
  assert.deepEqual(see('host').averages, [
    [1, 1],
    [1, 3],
  ]);
  assert.deepEqual(see('host').criteria, [
    [1, 0],
    [1, 2],
  ]);
});
test('chat: anonymous profiles survive reconnect, messages are bounded and scoring excludes self', () => {
  const { play, see, next, g } = room('chat');
  const peers = [1, 2, 3, 4];
  const map = peers.map((id) => see(id).alias);
  assert.equal(new Set(map).size, 4);
  assert.equal(new Set(peers.map((id) => see(id).persona)).size, 4);
  assert.ok(!see('host').persona && !see('guest').profiles && !see(1).owners);
  assert.throws(() => play('host', 'say', { text: 'test' }));
  assert.throws(() => play(1, 'say', { text: '  ' }));
  assert.throws(() => play(1, 'say', { text: 'x'.repeat(241) }));
  play(1, 'say', { text: '  <b>Привіт</b>  ', alias: map[1] });
  assert.deepEqual(see('host').messages, [
    { alias: map[0], text: '<b>Привіт</b>' },
  ]);
  assert.throws(() => play(1, 'say', { text: 'spam' }));
  assert.throws(() => play(1, 'slow', { enabled: true }));
  assert.throws(() => play('host', 'slow', { enabled: true }));
  disconnect(g, '1', 200);
  play(1, 'resume');
  assert.equal(see(1).alias, map[0]);
  play('host', 'pause', {}, 1000);
  assert.throws(() => play(2, 'say', { text: 'hi' }, 2000));
  play('host', 'pause', {}, 3000);
  play(1, 'say', { text: 'Пропоную влаштувати вечірку.' }, 4000);
  play(1, 'say', { text: 'Хто принесе домашній сир?' }, 5000);
  play(3, 'say', { text: 'ок' }, 5000);
  assert.throws(() => play(2, 'say', { text: 'late' }, 190000));
  next();
  assert.throws(() => play(1, 'say', { text: 'late' }));
  const matches = Object.fromEntries(
    peers.slice(1).map((n) => ['p' + map[n - 1], String(n)]),
  );
  assert.throws(() => play(1, 'unmask', { ...matches, ['p' + map[1]]: '1' }));
  assert.throws(() => play(1, 'unmask', { ...matches, ['p' + map[1]]: '3' }));
  play(1, 'unmask', matches);
  assert.throws(() => play(1, 'unmask', matches));
  play(2, 'unmask', {
    ['p' + map[0]]: '3',
    ['p' + map[2]]: '4',
    ['p' + map[3]]: '1',
  });
  assert.ok(!see('host').owners);
  next();
  assert.deepEqual(g.points, { 1: 5, 2: 0, 3: 0, 4: 0 });
  const revoke = { side: 0, slot: map[0], value: false };
  assert.throws(() => play(2, 'adjust', revoke));
  assert.throws(() => play('host', 'adjust', { ...revoke, slot: map[2] }));
  play('host', 'adjust', revoke);
  play('host', 'adjust', revoke);
  assert.equal(see(1).points[1], 3);
  play('host', 'adjust', { ...revoke, value: true });
  assert.equal(see(1).points[1], 5);
  assert.equal(see(1).owners[map[0]].number, 1);
  const topic = see(1).topic;
  next();
  assert.notEqual(see(1).topic, topic);
  assert.deepEqual(see(1).messages, []);
});
