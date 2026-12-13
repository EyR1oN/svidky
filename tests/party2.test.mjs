import test from 'node:test';
import assert from 'node:assert/strict';
import { create, action, view, expire, migrate } from '../worker/src/game.mjs';
import { performance } from '../worker/src/party/common.mjs';
import { hotline as classic } from '../worker/src/party/legacy-hotline.mjs';
function room(mode, config = {}) {
  const g = create({ names: ['А', 'Б'], mode, ...config }, 'h', 0);
  const play = (id, type = 'next', args = {}, ms = 0) =>
    action(g, String(id), { turn: g.turn, type, ...args }, ms);
  const see = (id = 'h') => view(g, String(id), 0);
  play('h', 'resume');
  for (let n = 1; n <= 4; n++) play(n, 'join', { nick: `Друг ${n}` });
  play('h');
  return { g, play, see };
}
test('imitations: duplicates remain distinct and authors stay hidden until reveal', () => {
  const { g, play, see } = room('mind');
  const f = see().focus,
    [a, b, c] = [1, 2, 3, 4].filter((n) => n !== f);
  for (const id of [a, b, c, f])
    play(id, 'imitate', { text: id === b ? 'Борщ' : 'Вареники' });
  assert.ok(!see().texts);
  play('h');
  assert.equal(see().ballot.length, 4);
  assert.equal(see().ballot.filter((t) => t === 'Вареники').length, 3);
  assert.ok(!see().authors);
  const pick = (id) => String(see(id).own);
  assert.throws(() => play(a, 'recognize', { pick: pick(a) }));
  assert.throws(() => play(f, 'recognize', { pick: pick(a) }));
  play(a, 'recognize', { pick: pick(f) });
  play(b, 'recognize', { pick: pick(a) });
  play(c, 'recognize', { pick: pick(b) });
  play('h');
  assert.deepEqual(g.points, { [a]: 3, [b]: 1, [c]: 0, [f]: 1 });
});
test('evidence opens only for accuser after unpaused time or manual release', () => {
  const { g, play, see } = room('hotline');
  const [a, b] = see().speakers;
  assert.ok(see(a).charge && !see(b).charge && !see().charge);
  assert.ok(see(b).motive && !see(a).motive && !see().motive);
  play('h');
  play('h', 'pause', {}, 10000);
  expire(g, 45000);
  assert.deepEqual(see(a).evidence, []);
  play('h', 'pause', {}, 50000);
  play('h', 'extend', {}, 52000);
  expire(g, 70000);
  assert.equal(see(a).evidence.length, 1);
  assert.ok(!see(b).evidence && !see().evidence);
  assert.throws(() => play(a, 'evidence', { index: 1 }, 71000));
  play('h', 'evidence', { index: 1 }, 72000);
  assert.equal(see(a).evidence.length, 2);
});
test('role chat: real names, hidden reactions, silent players cannot score', () => {
  const { g, play, see } = room('chat', { chatMode: 'roles', minutes: 7 });
  assert.equal(g.timer.end, 420000);
  assert.ok(see().profiles.every((x) => x.startsWith('Друг ')));
  for (let i = 0; i < 4; i++)
    play(1, 'say', { text: `Сир домашній, кому пів кіло? ${i}` }, i * 1000);
  assert.throws(() => play(1, 'react', { index: 0, on: true }));
  for (let i = 0; i < 3; i++) play(2, 'react', { index: i, on: true });
  assert.throws(() => play(2, 'react', { index: 3, on: true }));
  assert.ok(!see().likes && !see(1).likes.length);
  play(3, 'react', { index: 0, on: true });
  play('h');
  play(2, 'react', { index: 1, on: false });
  assert.deepEqual(see(2).likes, [0, 2]);
  for (let id = 1; id <= 4; id++) {
    const { alias, choices } = see(id);
    const data = {};
    choices.forEach((list, i) => {
      if (i === alias) return;
      const correct = list.indexOf(g.session.owners[i].persona);
      assert.ok(correct >= 0);
      data['p' + i] = String(id === 4 ? (correct + 1) % list.length : correct);
    });
    play(id, 'unmask', data);
  }
  play('h');
  assert.equal(g.points[1], 3 + 4 + 2 + 2);
  for (const id of [2, 3, 4]) assert.equal(g.points[id], 0);
});
test('a majority short of unanimity earns the performance bonus, including the two-judge exception', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((h) => performance(h, 5)),
    [0, 1, 1, 4, 4, 1],
  );
  assert.deepEqual(
    [0, 1, 2].map((h) => performance(h, 2)),
    [0, 4, 1],
  );
  assert.equal(performance(2, 4), 1);
  assert.equal(performance(0, 0), 0);
});
test('old calls survive a worker restart and the next match uses the new deck', () => {
  const { g, play, see } = room('hotline');
  const { people } = g.session;
  g.session = { people };
  classic.start(g, g.session, 10);
  delete g.edition;
  migrate(g, 20);
  assert.ok(see(see().speakers[0]).secret);
  play('h', 'lobby');
  play('h');
  assert.ok(see(see().speakers[0]).charge);
});
test('chat: a rolling history cannot retarget a reaction; ties give no highlight', () => {
  const { play, see } = room('chat');
  play(1, 'say', { text: 'Найстаріша репліка' }, 10);
  play(2, 'react', { index: 0, on: true });
  for (let n = 1; n <= 120; n++)
    play(1, 'say', { text: `Повідомлення ${n}` }, 1000 * n);
  assert.equal(see(2).messages.length, 120);
  assert.equal(see(2).older[0].text, 'Найстаріша репліка');
  assert.throws(() => play(3, 'react', { index: 0, on: true }));
  play(3, 'react', { index: 120, on: true });
  play('h');
  play('h');
  assert.equal(see().best, undefined);
  assert.equal(see().points[1], 2);
});
test('twin: the next discussion starts with a different speaker; the same order survives a reload', () => {
  const { g, play, see } = room('twin');
  let last;
  for (let i = 0; i < 3; i++) {
    if (i) play('h');
    for (let n = 1; n <= 4; n++) play(n, 'respond', { text: 'Капуста' });
    play('h');
    assert.notEqual(see().speaking, last);
    last = see().speaking;
    assert.deepEqual(
      view(migrate(structuredClone(g), 0), '1', 0).order,
      see().order,
    );
    play('h');
    play('h');
    play('h');
  }
});
