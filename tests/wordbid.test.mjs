import test from 'node:test';
import assert from 'node:assert/strict';
import {
  action,
  create,
  view,
  boardView,
  expire,
  migrate,
} from '../worker/src/game.mjs';

function room(size = 5) {
  let g = create(
    { mode: 'wordbid', nick: 'Друг 1', names: ['АА', 'ББ'] },
    'p1',
    0,
  );
  const ids = Array.from({ length: size }, (_, i) => i + 1);
  const play = (n, type, data = {}) =>
    action(g, `p${n}`, { turn: g.turn, type, ...data }, 100);
  const see = (n = 1) => JSON.parse(JSON.stringify(view(g, `p${n}`, 100)));
  const board = () => JSON.parse(JSON.stringify(boardView(g, 100)));
  const control = (command, data = {}) =>
    play(1, 'control', { command, ...data });
  const all = () => ids.forEach((n) => play(n, 'agree', { value: true }));
  const bid = (n, amount) => play(n, 'wordBid', { amount: String(amount) });
  const vote = (n, fn) =>
    play(
      n,
      'wordVote',
      Object.fromEntries(
        see(n).variants.map((s, i) => ['v' + i, fn(s) ? 'yes' : 'no']),
      ),
    );
  play(1, 'resume');
  for (const n of ids.slice(1)) play(n, 'join', { nick: `Друг ${n}` });
  all();
  const [a, b] = see().speakers;
  return {
    play,
    see,
    board,
    control,
    all,
    bid,
    vote,
    ids,
    a,
    b,
    others: ids.filter((n) => n !== a && n !== b),
    get g() {
      return g;
    },
    reload() {
      g = migrate(structuredClone(g), 200);
    },
  };
}

test('duel: alternating lower bids, secret prediction and one hidden answer per spectator', () => {
  const r = room(),
    { play, see, board, bid, a, b, others, vote } = r;
  assert.equal(see().bidder, a);
  assert.ok(see(a).word && see(a).word === see(b).word);
  assert.equal(board().word, undefined);
  assert.equal(see(others[0]).word, undefined);
  assert.throws(() => bid(b, 5));
  assert.throws(() => bid(others[0], 1));
  assert.throws(() => bid(a, 11));
  const turn = r.g.turn;
  bid(a, 7);
  assert.throws(() => play(b, 'wordBid', { amount: '5', turn }));
  assert.throws(() => bid(b, 7));
  bid(b, 5);
  bid(a, 4);
  bid(b, 3);
  bid(a, 0);
  assert.equal(board().giver, b);
  assert.equal(board().limit, 3);
  assert.throws(() => play(a, 'hint', { text: 'чужа підказка' }));
  assert.throws(() => play(b, 'hint', { text: see(b).word.toUpperCase() }));
  assert.throws(() => play(b, 'hint', { text: 'один два три чотири' }));
  play(b, 'hint', { text: 'один два три' });
  assert.equal(see(a).hint, undefined);
  assert.equal(board().hint, undefined);
  assert.throws(() => play(b, 'predict', { choice: 'yes' }));
  play(a, 'predict', { choice: 'yes' });
  assert.equal(board().hint, 'один два три');
  assert.equal(see(b).prediction, undefined);
  assert.throws(() => play(a, 'wordGuess', { text: 'чужа відповідь' }));
  const word = see(b).word;
  play(others[0], 'wordGuess', { text: word });
  assert.throws(() => play(others[0], 'wordGuess', { text: 'друга' }));
  assert.equal(board().word, undefined);
  assert.equal(see(b).answers, undefined);
  play(others[1], 'wordGuess', { text: 'опечтка' });
  play(others[2], 'wordGuess', { text: 'Опечтка' });
  assert.equal(board().phase, 'wordVote');
  assert.equal(board().word, word);
  assert.equal(board().variants.length, 2);
  assert.equal(board().answers, undefined);
  assert.throws(() => play(a, 'wordVote', { v0: 'yes' }));
  for (const n of [a, b]) vote(n, (s) => s === word);
  assert.throws(() => vote(b, () => true));
  r.reload();
  assert.equal(see(others[0]).votes, undefined);
  assert.equal(board().prediction, undefined);
  for (const n of others) vote(n, (s) => s !== word);
  const result = board();
  assert.equal(result.phase, 'result');
  assert.equal(result.hits, 2);
  assert.equal(result.points[b], 6);
  assert.equal(result.points[a], 1);
  assert.equal(result.points[others[0]], 0);
  assert.equal(result.points[others[1]], 2);
  assert.equal(result.points[others[2]], 2);
  assert.equal(result.prediction, 'yes');
});

test('one-word bid ends immediately; ties reject a variant, half the guesses pays zero', () => {
  const { play, see, bid, vote, a, b, others } = room(4);
  bid(a, 1);
  assert.equal(see().phase, 'wordHint');
  play(b, 'predict', { choice: 'no' });
  assert.throws(() => play(a, 'hint', { text: 'два-слова' }));
  play(a, 'hint', { text: 'тестпідказка' });
  for (const n of others) play(n, 'wordGuess', { text: `версія ${n}` });
  vote(a, () => true);
  vote(b, () => true);
  for (const n of others) vote(n, (s) => s === `версія ${others[0]}`);
  assert.equal(see().hits, 1);
  assert.equal(see().points[a], 0);
  assert.equal(see().points[b], 1);
  assert.equal(see().points[others[1]], 0);
});

test('three players: no automatic credit even for an exact match, forecast stays private', () => {
  const { play, see, bid, vote, a, b, others, ids } = room(3);
  bid(a, 0);
  bid(b, 2);
  play(a, 'predict', { choice: 'no' });
  play(b, 'hint', { text: 'нова асоціація' });
  play(others[0], 'wordGuess', { text: see(b).word });
  for (const n of ids) vote(n, () => false);
  assert.equal(see().points[b], -2);
  assert.equal(see().points[a], 1);
  assert.equal(see().points[others[0]], 0);
});

test('large table: a full circle gives each player both positions, passes never score', () => {
  const { g, see, bid, control, ids } = room(16);
  const turns = [new Set(), new Set()],
    words = new Set();
  for (const n of ids) {
    const [a, b] = see().speakers;
    turns[0].add(a);
    turns[1].add(b);
    words.add(see(a).word);
    expire(g, 200000);
    bid(a, 0);
    bid(b, 0);
    assert.equal(g.phase, 'result');
    assert.ok(Object.values(g.points).every((v) => v === 0));
    control(see().final ? 'lobby' : 'skip');
  }
  assert.deepEqual(
    turns.map((s) => s.size),
    [16, 16],
  );
  assert.equal(words.size, 16);
  assert.equal(g.phase, 'lobby');
});

test('AFK skips: only submitted ballots count, no guessing or voting means no scores', () => {
  for (const stop of ['wordGuess', 'wordVote', 'partial']) {
    const { control, play, see, bid, vote, a, b, others } = room(4);
    bid(a, 10);
    bid(b, 0);
    play(a, 'hint', { text: 'тестпідказка' });
    control('skip');
    assert.equal(see().phase, 'wordGuess');
    if (stop !== 'wordGuess')
      play(others[0], 'wordGuess', { text: 'близьке слово' });
    control('skip');
    if (stop !== 'wordGuess') {
      assert.equal(see().phase, 'wordVote');
      if (stop === 'partial')
        for (const n of [a, b, others[0]]) vote(n, () => true);
      control('skip');
    }
    assert.equal(see().phase, 'result');
    assert.equal(see().points[a], stop === 'partial' ? 2 : 0);
    assert.equal(see().points[b], 0);
    assert.equal(see().points[others[1]], 0);
  }
});

test('a pause and role change preserve the sealed ballot; restarting cancels the vote without awarding points', () => {
  const r = room(3);
  const { a, b, bid, others, play, control, see, vote } = r;
  bid(a, 4);
  bid(b, 0);
  play(b, 'predict', { choice: 'no' });
  play(a, 'hint', { text: 'тестпідказка' });
  play(others[0], 'wordGuess', { text: 'варіант' });
  vote(b, () => true);
  const turn = r.g.turn;
  control('pause');
  control('transfer', { number: 2 });
  r.reload();
  assert.throws(() => vote(a, () => true));
  assert.equal(see(b).sent, true);
  assert.equal(see(2).votes, undefined);
  play(2, 'control', { command: 'restart' });
  assert.equal(r.g.phase, 'wordBids');
  assert.equal(r.g.round, 1);
  assert.deepEqual(r.g.points, {});
  assert.throws(() => play(a, 'wordVote', { turn, v0: 'yes' }));
});
