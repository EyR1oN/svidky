import test from 'node:test';
import assert from 'node:assert/strict';
import {
  create,
  action,
  view,
  disconnect,
  expire,
} from '../worker/src/game.mjs';

test('five auction lots, no bids, ties, final result and fresh lobby', () => {
  const { g, play, next, see } = room('auction');
  const stories = new Set();
  for (let round = 1; round <= 3; round++) {
    stories.add(g.session.story);
    for (let lot = 0; lot < 5; lot++) {
      const key = g.session.culprit;
      assert.equal(g.session.lot, lot);
      assert.ok(g.session.suspects.every((s) => s.traits.length === 5));
      next();
      assert.equal(see('host').sales[lot].winner, null);
      if (lot === 4) {
        for (let i = 1; i <= 4; i++) play(i, 'solve', { pick: String(key) });
      }
      next();
    }
    assert.equal(g.phase, 'result');
    assert.deepEqual(g.scores, [round, round]);
    if (round < 3) next();
  }
  assert.throws(next);
  assert.equal(stories.size, 3);
  play('host', 'lobby');
  assert.deepEqual(g.scores, [0, 0]);
  next();
  assert.equal(g.round, 1);
});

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

test('mind: eight people each take the lead exactly once per circle', () => {
  const { g, see, play, next } = room('mind', 8);
  const focus = new Set();
  assert.equal(g.rounds, 8);
  for (let i = 0; i < 8; i++) {
    const id = see('host').focus;
    focus.add(id);
    for (let n = 1; n <= 8; n++) play(n, 'imitate', { text: 'Приклад ' + n });
    next();
    next();
    if (i < 7) next();
  }
  assert.equal(focus.size, 8);
  assert.throws(next);
});
test('butterfly: two pluralities for the same card cannot form an impossible chain', () => {
  const { g, next, play, see } = room('butterfly', 10);
  next();
  next();
  const [a] = g.session.paths[0].deck;
  // Each ballot is legal; the first card leads twice with two votes apiece.
  ['012', '023', '104', '203', '341'].forEach(([a, b, c], i) =>
    play(2 * i + 1, 'chain', { a, b, c }),
  );
  next();
  const picks = see('host').solutions[0].picks;
  assert.deepEqual(picks.slice(0, 2), [null, null]);
  assert.ok(!picks.includes(a));
  assert.equal(picks[2], g.session.paths[0].deck[3]);
});
test('history: players combine deck indices without revealing the deal early', () => {
  const g = create({ mode: 'wordtrap', names: ['AA', 'BB'] }, 'host', 0);
  const play = (id, type, data = {}) =>
    action(g, id, { type, turn: g.turn, ...data }, 100);
  const ids = Array.from({ length: 1999 }, (_, i) => i);
  const advance = () => {
    for (const p of g.players)
      play(p.id, 'ready', { value: true, plan: view(g, p.id, 100).plan });
  };
  for (const id of ['aa', 'bb', 'cc'])
    play(id, 'join', {
      nick: id,
      seen:
        id === 'bb'
          ? { trapWords: ids.slice(1000) }
          : { trapWords: ids.slice(0, 1000) },
    });
  advance();
  for (const id of ['host', 'aa', 'bb', 'cc'])
    assert.equal(view(g, id, 100).drawn, undefined);
  const miner = g.players.find((p) => !g.session.speakers.includes(p.number));
  play(miner.id, 'plant', { text: 'довга перевірочна фраза' });
  advance();
  advance();
  expire(g, g.timer.end);
  for (const p of g.players) play(p.id, 'voteWord', { guessed: false });
  assert.deepEqual(view(g, 'aa', 100).drawn.trapWords, [1999]);
  assert.deepEqual(view(g, 'bb', 100).drawn.trapWords, [1999]);
  assert.equal(view(g, 'outsider', 100).drawn, undefined);
});
test('auction: hidden bids, paid bluff, verification, early lock and balance tiebreak', () => {
  const { g, play, see, next } = room('auction');
  const key = g.session.culprit;
  assert.ok(!see(1).culprit && !see('host').lots);
  assert.throws(() => play(1, 'bid', { amount: '110' }));
  play(1, 'bid', { amount: '20' });
  assert.throws(() => play(1, 'bid', { amount: '50' }));
  assert.ok(!see(2).bids);
  next();
  assert.deepEqual(see(1).cash, [80, 100]);
  assert.equal(see(1).intel.length, 1);
  assert.deepEqual(see(2).intel, []);
  assert.ok(!see('host').intel);
  assert.throws(() => play(2, 'offer', { claim: '1', price: '5' }));
  const lie = String(
    see(1).claims.findIndex((x) => x !== see(1).intel[0].text),
  );
  play(1, 'offer', { claim: lie, price: '5' });
  assert.ok(!see(2).offer.claim);
  play(2, 'buy');
  assert.throws(() => play(4, 'buy'));
  assert.notEqual(see(2).intel[0].text, see(1).intel[0].text);
  play(4, 'verify', { lot: 0 });
  assert.throws(() => play(2, 'verify', { lot: 0 }));
  assert.equal(see(2).intel[0].text, see(1).intel[0].text);
  assert.deepEqual(see(1).cash, [85, 85]);
  play(1, 'solve', { pick: String(key) });
  next();
  assert.equal(g.phase, 'bid');
  assert.throws(() => play(1, 'bid', { amount: '10' }));
  assert.throws(() => play(2, 'bid', { amount: '14' }));
  play(2, 'bid', { amount: '15' });
  next();
  play(2, 'solve', { pick: String(key) });
  next();
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.scores, [1, 0]);
  assert.equal(see(1).culprit, key);
  next();
  assert.deepEqual(see(1).cash, [100, 100]);
});
test('mind: hidden authors, rotating focus and mutual stats', () => {
  const { g, see, play, next } = room('mind', 3);
  const focus = see(1).focus;
  const [a, b] = [1, 2, 3].filter((n) => n !== focus);
  assert.throws(() => play(focus, 'predict', { pick: '0' }));
  play(focus, 'imitate', { text: 'оригінал' });
  assert.ok(!see('host').answers && !see(a).stats);
  play(a, 'imitate', { text: 'копія А' });
  play(b, 'imitate', { text: 'копія Б' });
  assert.throws(() => play(a, 'imitate', { text: 'заміна' }));
  const first = see(1).question;
  next();
  play(a, 'recognize', { pick: String(see(focus).own) });
  play(b, 'recognize', { pick: String(see(a).own) });
  next();
  assert.equal(g.points[focus], 1);
  assert.equal(g.points[a], 3);
  assert.equal(see(a).stats[focus].readers[a].hits, 1);
  assert.equal(see(b).stats[focus].readers[b].hits, 0);
  next();
  assert.notEqual(see(b).focus, focus);
  assert.notEqual(see(b).question, first);
  assert.throws(next);
});
test('butterfly: private cards, rival trap, distinct picks and scoring', () => {
  const { g, see, next, play } = room('butterfly');
  assert.equal(see(1).traps.length, 2);
  assert.ok(!see('host').traps && !see(1).deck);
  const trap = see(1).traps[1];
  play(1, 'trap', { pick: '1' });
  assert.throws(() => play(1, 'trap', { pick: '0' }));
  next();
  assert.ok(!see('host').hand && !see(1).deck);
  const hand = [...see(2).hand, ...see(4).hand];
  assert.ok(hand.some((c) => c.text === trap));
  assert.equal(new Set(hand.map((c) => c.code)).size, 5);
  for (const card of see(2).hand)
    assert.ok(!JSON.stringify(see(4)).includes(card.text));
  next();
  const [a, b] = g.session.paths;
  assert.deepEqual(see(2).codes, ['А', 'Б', 'В', 'Г', 'Д']);
  assert.deepEqual(see(2).codes, see(4).codes);
  for (const { code, text } of hand) {
    assert.equal(b.deck[see(2).codes.indexOf(code)], text);
    const owners = [2, 4].filter((id) =>
      see(id).hand.some((c) => c.text === text && c.code === code),
    );
    assert.equal(owners.length, 1);
    for (const id of [1, 2, 3, 4, 'host'].filter((id) => !owners.includes(id)))
      assert.ok(!JSON.stringify(see(id)).includes(text));
  }
  assert.throws(() => play(2, 'chain', { a: '1', b: '1', c: '2' }));
  const vote = (id, items) =>
    play(
      id,
      'chain',
      Object.fromEntries(
        items.map((x, i) => [
          'abc'[i],
          String((id === 1 ? a : b).deck.indexOf(x)),
        ]),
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
  assert.equal(see(1).points[hunter], g.session.links[hunter].reward);
  next();
  assert.notEqual(see(1).topic, topic);
  play('host', 'lobby');
  assert.equal(g.phase, 'lobby');
  assert.ok(!see(1).secret);
});
