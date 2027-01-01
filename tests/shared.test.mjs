import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { illustrations } from '../public/assets/echo-deck.js';
import {
  create,
  action,
  view,
  boardView,
  disconnect,
  expire,
  migrate,
} from '../worker/src/game.mjs';
import { GameRoom } from '../worker/src/index.js';
import { roomDeadline } from '../worker/src/room-play.mjs';

function room(mode, size = 4, options = {}) {
  let g = create(
    { mode, nick: 'Гравець 1', names: ['Кіт', 'Пес'], rounds: 3, ...options },
    'private-1',
    0,
  );
  const play = (n, type, data = {}, now = 100) =>
    action(g, `private-${n}`, { type, turn: g.turn, ...data }, now);
  const see = (n = 1) =>
    JSON.parse(JSON.stringify(view(g, `private-${n}`, 100)));
  const board = () => JSON.parse(JSON.stringify(boardView(g, 100)));
  const control = (n, command, data = {}, now) =>
    play(n, 'control', { command, ...data }, now);
  const all = (
    ids = g.players.filter((p) => p.online).map((p) => p.number),
  ) => {
    const turn = g.turn;
    for (const n of ids) play(n, 'agree', { value: true, turn });
  };
  play(1, 'resume');
  for (let n = 2; n <= size; n++)
    play(n, 'join', { nick: `Гравець ${n}`, team: (n - 1) % 2 });
  return {
    get g() {
      return g;
    },
    play,
    control,
    all,
    see,
    board,
    reload() {
      g = migrate(structuredClone(g), 1000);
    },
  };
}

test('reports stay with the room admin and never expose private cards, text or reporter IDs', () => {
  const { all, play, see, board, control, reload } = room('witness');
  all();
  const report = { number: 3, reason: 'abuse', text: 'private' };
  const send = (data) => play(2, 'reportIssue', data);
  assert.throws(() => send({ ...report, reason: 'private' }));
  assert.throws(() => send({ ...report, number: 2 }));
  assert.throws(() => send({ ...report, number: 99 }));
  send(report);
  assert.throws(() => send(report));
  assert.equal(see(2).canReport, false);
  assert.equal(see(3).reports, undefined);
  assert.equal(board().reports, undefined);
  assert.throws(() => control(2, 'dismissReports'));
  reload();
  assert.deepEqual(see().reports, [
    { subject: 'Гравець 3', reason: 'Образи або погрози', round: 1 },
  ]);
  control(1, 'transfer', { number: 4 });
  assert.equal(see().reports, undefined);
  assert.equal(see(4).reports.length, 1);
  control(4, 'dismissReports');
  assert.equal(see(4).reports, undefined);
  control(4, 'skip');
  send({ number: 0, reason: 'content' });
  assert.equal(see(4).reports[0].subject, 'Контент у кімнаті');
});

test('an admin cannot read or dismiss reports against themselves', () => {
  const { play, see, control, reload } = room('witness');
  play(2, 'reportIssue', { number: 1, reason: 'abuse' });
  assert.equal(see().reports, undefined);
  play(3, 'reportIssue', { number: 0, reason: 'spam' });
  assert.equal(see().reports.length, 1);
  control(1, 'dismissReports');
  reload();
  control(1, 'transfer', { number: 4 });
  assert.deepEqual(see(4).reports, [
    { subject: 'Гравець 1', reason: 'Образи або погрози', round: 0 },
  ]);
});

test('new room requests require a player nickname even when made outside the setup form', async () => {
  const room = Object.create(GameRoom.prototype);
  room.persist = () => {};
  const createRoom = (body) =>
    room.fetch(
      new Request('https://internal/ABCDEF', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'witness',
          names: ['Сови', 'Лисиці'],
          ...body,
        }),
      }),
    );
  assert.equal((await createRoom({})).status, 400);
  assert.equal((await createRoom({ nick: '  ' })).status, 400);
  const result = await createRoom({ nick: 'Марія' });
  assert.equal(result.status, 200);
  const { token } = await result.json();
  const creator = view(room.game, token, Date.now());
  assert.equal(creator.me, creator.admin);
  assert.equal(creator.host, false);
  assert.equal(creator.players.length, 1);
});

test('echo: each playable illustration has a thumbnail and a large version', () => {
  for (const card of Object.keys(illustrations))
    for (const size of ['small/', '']) {
      const file = new URL(
        `../public/assets/echo/${size}${card}.webp`,
        import.meta.url,
      );
      assert.ok(existsSync(file), file.pathname);
    }
});

test('echo: private hands, anonymous gallery, two reciprocal pairs and scoring after a reload', () => {
  const r = room('echo');
  const { play, all, board, see } = r;
  all();
  const author = board().author;
  const [a, b, c] = [1, 2, 3, 4].filter((id) => id !== author);
  const ids = [author, a, b, c];
  const hands = ids.map((id) => see(id).hand);
  assert.equal(new Set(hands.flat()).size, 20);
  const [first, second, third, fourth] = hands.map((hand) => String(hand[0]));
  for (const data of [board(), see()]) {
    assert.ok(!data.hands && !data.cards && !data.drawn);
  }
  assert.ok(!board().hand);
  const turn = board().turn;
  assert.throws(() => play(a, 'echoHint', { card: second, text: 'ні' }));
  assert.throws(() => play(author, 'echoHint', { card: second, text: 'ні' }));
  assert.throws(() => play(author, 'echoHint', { card: first, text: '  ' }));
  play(author, 'echoHint', { card: first, text: '  Тихо   тут  ' });
  assert.equal(board().hint, 'Тихо тут');
  assert.equal(board().phase, 'echoReply');
  assert.ok(!board().table && !see(a).myCard);
  assert.throws(() => play(a, 'echoReply', { card: second, turn }));
  assert.throws(() => play(a, 'echoReply', { card: first }));
  play(a, 'echoReply', { card: second });
  assert.throws(() => play(a, 'echoReply', { card: second }));
  assert.equal(see(a).myCard, +second);
  assert.equal(see(author).myCard, +first);
  assert.ok(!see(b).cards && !board().myCard);
  play(b, 'echoReply', { card: third });
  play(c, 'echoReply', { card: fourth });
  assert.equal(board().phase, 'echoVote');
  assert.deepEqual(new Set(board().table), new Set(hands.map((h) => h[0])));
  assert.throws(() => play(author, 'echoVote', { card: first }));
  assert.throws(() => play(a, 'echoVote', { card: String(hands[0][1]) }));
  play(author, 'echoVote', { card: second });
  play(b, 'echoVote', { card: fourth });
  r.reload();
  assert.equal(see(b).myVote, +fourth);
  assert.deepEqual(see(a).table, board().table);
  for (const state of [see(), see(a), board()]) {
    assert.ok(!state.votes && !state.cards && !state.drawn && !state.hand);
  }
  assert.ok(!board().myCard && !board().myVote && !see(a).myVote);
  assert.throws(() => play(b, 'echoVote', { card: first }));
  play(c, 'echoVote', { card: third });
  play(a, 'echoVote', { card: first });
  assert.equal(board().phase, 'result');
  assert.deepEqual(board().earned, { [author]: 4, [a]: 4, [b]: 3, [c]: 3 });
  assert.deepEqual(board().votes, { [author]: a, [a]: author, [b]: c, [c]: b });
  assert.deepEqual(board().drawn.echo, board().table);
  const scores = board().points;
  all();
  assert.notEqual(board().author, author);
  for (const [i, id] of ids.entries()) {
    const next = see(id).hand;
    assert.deepEqual(next.slice(0, 4), hands[i].slice(1));
    assert.ok(!hands.flat().includes(next[4]));
  }
  const before = ids.flatMap((id) => see(id).hand);
  r.control(1, 'restart');
  assert.ok(
    ids.flatMap((id) => see(id).hand).every((id) => !before.includes(id)),
  );
  assert.deepEqual(board().points, scores);
  assert.equal(board().round, 2);
});

test('echo: author exits, too few replies, skipped guests and forced reveal', () => {
  const { all, play, board, see, control } = room('echo', 5);
  all();
  play(board().author, 'leave');
  assert.equal(board().phase, 'result');
  assert.ok(board().cancelled && !board().cards);
  all();
  const giveHint = () => {
    const id = board().author;
    play(id, 'echoHint', { text: 'Агов', card: String(see(id).hand[0]) });
    return id;
  };
  giveHint();
  control(board().admin, 'skip');
  assert.ok(board().cancelled && !board().drawn);
  all();
  const author = giveHint();
  const [afk, a, b] = board()
    .people.map((p) => p.number)
    .filter((id) => id !== author)
    .sort((x, y) => y - x);
  control(board().admin, 'skipPlayer', { number: afk });
  assert.throws(() =>
    play(afk, 'echoReply', { card: String(see(afk).hand[0]) }),
  );
  for (const n of [a, b])
    play(n, 'echoReply', { card: String(see(n).hand[0]) });
  assert.equal(board().table.length, 3);
  for (const n of [a, b, afk])
    play(n, 'echoVote', { card: String(see(author).myCard) });
  control(board().admin, 'skip');
  assert.equal(board().earned[afk], 2);
  assert.equal(board().earned[author], 0);
  assert.ok(!board().cards[afk]);
});

test('echo: three circles with a full room, including reshuffles, never deal a card twice in a hand or across players', () => {
  const { all, play, see, board } = room('echo', 12, { cycles: 3 });
  assert.throws(() => play(13, 'join', { nick: 'Зайвий' }));
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  const played = new Set();
  const authors = new Set();
  for (let i = 0; i < 36; i++) {
    all();
    const { author } = board();
    if (i % 12 === 0) authors.clear();
    assert.ok(!authors.has(author));
    authors.add(author);
    const cards = ids.flatMap((n) => see(n).hand);
    assert.equal(cards.length, 60);
    assert.equal(new Set(cards).size, 60);
    if (i < 10) assert.ok(cards.every((id) => !played.has(id)));
    play(author, 'echoHint', {
      card: String(see(author).hand[0]),
      text: 'Ранок',
    });
    for (const id of ids.filter((n) => n !== author))
      play(id, 'echoReply', { card: String(see(id).hand[0]) });
    for (const card of board().table) played.add(card);
    const lure = ids.find((n) => n !== author);
    for (const n of ids)
      play(n, 'echoVote', {
        card: String(see(n === lure ? author : lure).myCard),
      });
    assert.equal(board().bonuses[lure].lure, 2);
    assert.equal(board().earned[lure], 6);
    assert.equal(board().final, i === 35);
  }
  // Four unplayed cards per player can still be held at the final reveal.
  assert.ok(
    played.size >= Math.min(36 * 12, Object.keys(illustrations).length - 48),
  );
  all();
  assert.equal(board().phase, 'lobby');
});

test('opinion: eight phones, private votes and a seven-person forecast, named reveal and author bonus', () => {
  const { g, all, see, board, play, reload } = room('opinion', 8);
  all();
  assert.equal(g.phase, 'opinionWrite');
  const card = { question: 'Від чого відмовишся?', a: 'Суші', b: 'Піца' };
  assert.throws(() => play(1, 'dilemma', { ...card, b: ' суші ' }));
  play(1, 'dilemma', card);
  assert.throws(() => play(1, 'dilemma', card));
  assert.ok(!JSON.stringify(see(2)).includes('Суші'));
  assert.ok(!JSON.stringify(board()).includes('Піца'));
  for (let n = 2; n <= 8; n++) play(n, 'passDilemma');
  assert.equal(g.phase, 'opinionVote');
  assert.equal(see(2).question, card.question);
  assert.equal(board().author, undefined);
  play(1, 'pickSide', { side: 'a' });
  assert.throws(() => play(1, 'pickSide', { side: 'b' }));
  assert.equal(see(2).mySide, undefined);
  for (let n = 2; n <= 8; n++)
    play(n, 'pickSide', { side: n <= 4 ? 'a' : 'b' });
  assert.equal(g.phase, 'opinionForecast');
  assert.equal(see(1).others, 7);
  assert.equal(see(1).mySide, 'a');
  assert.equal(see(8).mySide, 'b');
  assert.equal(board().sides, undefined);
  assert.equal(see(1).sides, undefined);
  assert.throws(() => play(1, 'forecast', { amount: '8' }));
  play(1, 'forecast', { amount: '3' });
  play(2, 'forecast', { amount: '4' });
  play(3, 'forecast', { amount: '1' });
  play(4, 'forecast', { amount: '7', boost: 'yes' });
  assert.equal(see(5).forecasts, undefined);
  assert.throws(() => play(1, 'forecast', { amount: '4' }));
  reload();
  assert.equal(see(1).myForecast.amount, 3);
  for (const n of [5, 6, 7, 8])
    play(n, 'forecast', { amount: '4', boost: 'yes' });
  assert.equal(board().phase, 'result');
  assert.equal(board().author, 1);
  assert.equal(board().authorBonus, 5);
  assert.deepEqual(Object.values(board().sides), [
    'a',
    'a',
    'a',
    'a',
    'b',
    'b',
    'b',
    'b',
  ]);
  assert.deepEqual(
    Object.values(see(1).earned),
    [10, 3, 1, -3, 10, 10, 10, 10],
  );
  assert.ok(see(1).final);
  all();
  assert.equal(see().phase, 'lobby');
});

test('opinion: preserve the current and queued dilemmas on restart and renew the boost only next circle', () => {
  const { all, play, control, see, reload } = room('opinion', 4, { cycles: 2 });
  const submitQuestions = () => {
    for (const n of [1, 2])
      play(n, 'dilemma', { question: `Питання ${n}`, a: 'Так', b: 'Ні' });
    for (const n of [3, 4]) play(n, 'passDilemma');
  };
  const vote = () => {
    for (const n of [1, 2, 3, 4]) play(n, 'pickSide', { side: 'a' });
  };
  all();
  submitQuestions();
  const first = see().question;
  vote();
  play(1, 'forecast', { amount: '3', boost: 'yes' });
  control(1, 'restart');
  assert.equal(see().question, first);
  assert.equal(see().position, 1);
  assert.deepEqual(see().points, {});
  vote();
  play(1, 'forecast', { amount: '3', boost: 'yes' });
  for (const n of [2, 3, 4]) play(n, 'forecast', { amount: '2' });
  assert.equal(see().authorBonus, 0);
  assert.equal(see().points[1], 10);
  assert.equal(see().points[2], 1);
  all();
  reload();
  assert.notEqual(see().question, first);
  assert.equal(see().position, 2);
  vote();
  assert.equal(see().canBoost, false);
  assert.throws(() => play(1, 'forecast', { amount: '3', boost: 'yes' }));
  for (const n of [1, 2, 3, 4]) play(n, 'forecast', { amount: '3' });
  assert.equal(see().points[1], 15);
  all();
  assert.equal(see().cycle, 2);
  assert.equal(see().phase, 'opinionWrite');
  for (const n of [1, 2, 3, 4]) play(n, 'passDilemma');
  assert.equal(see().size, 1);
  vote();
  assert.equal(see().canBoost, true);
  for (const n of [1, 2, 3, 4])
    play(n, 'forecast', { amount: '0', boost: 'yes' });
  assert.equal(see().author, null);
  assert.equal(see().points[1], 12);
  assert.equal(see().final, true);
  assert.equal(see().records.exact[1], 2);
});

test('opinion: the slider counts locked votes only, even after a voter leaves', () => {
  const { all, play, control, see, board } = room('opinion', 5);
  all();
  play(1, 'dilemma', { question: 'Хто?', a: 'Кіт', b: 'Пес' });
  control(1, 'skip');
  play(1, 'pickSide', { side: 'a' });
  play(2, 'pickSide', { side: 'b' });
  play(3, 'pickSide', { side: 'b' });
  play(4, 'pickSide', { side: 'a' });
  control(1, 'skipPlayer', { number: 5 });
  assert.equal(see().others, 3);
  assert.throws(() => play(5, 'forecast', { amount: '1' }));
  assert.equal(see().progress.total, 4);
  play(4, 'leave');
  assert.equal(see().others, 3);
  for (const n of [1, 2, 3])
    play(n, 'forecast', { amount: n === 1 ? '1' : '2' });
  assert.equal(see().phase, 'result');
  assert.equal(board().sides[4], 'a');
  assert.equal(board().sides[5], undefined);
  assert.equal(see().authorBonus, 5);
  assert.equal(see().earned[2], 5);
});

test('double: private pair, one free-form answer, named review, unanimous confirmation of the latest scores', () => {
  const r = room('double');
  const { all, play, see, board, control } = r;
  all();
  const narrator = see().narrator;
  const [a, b, c] = [1, 2, 3, 4].filter((n) => n !== narrator);
  const cards = see(narrator).choices;
  assert.equal(new Set(cards).size, 12);
  assert.ok(!board().choices && !see(a).choices);
  assert.throws(() => play(a, 'refreshPair', { keep: 0 }));
  play(narrator, 'refreshPair', { keep: 2 });
  const next = see(narrator).choices;
  assert.deepEqual(
    next.filter((w) => cards.includes(w)),
    [cards[2]],
  );
  assert.throws(() => play(narrator, 'refreshPair', { keep: 0 }));
  assert.throws(() => play(narrator, 'pickPair', { first: '1', second: '1' }));
  play(narrator, 'pickPair', { first: '0', second: '3' });
  assert.deepEqual(see(narrator).pair, [next[0], next[3]]);
  assert.ok(!see(a).pair && !board().pair);
  assert.throws(() => play(narrator, 'pairGuess', { text: 'відповідь' }));
  assert.throws(() => play(a, 'noMore'));
  play(a, 'pairGuess', { text: 'кіт / начальник — точно!' });
  assert.equal(see(a).myAnswer, 'кіт / начальник — точно!');
  assert.throws(() => play(a, 'pairGuess', { text: 'інша' }));
  assert.ok(!see(narrator).answers && !board().answers);
  play(narrator, 'noMore');
  expire(r.g, 120000);
  assert.equal(see(b).phase, 'doubleGuess');
  assert.ok(see(b).noMore);
  play(b, 'pairGuess', { text: 'одне слово' });
  play(c, 'pairPass');
  assert.equal(board().phase, 'doubleJudge');
  assert.equal(board().answers[a], 'кіт / начальник — точно!');
  assert.equal(board().answers[c], '');
  assert.throws(() => play(a, 'pairRatings', { ['p' + a]: '2' }));
  for (const n of [1, 2, 3, 4])
    play(n, 'pairRatings', {
      ['p' + a]: n === a ? '0' : '2',
      ['p' + b]: n === b ? '0' : '1',
    });
  assert.equal(board().phase, 'doubleConfirm');
  assert.deepEqual(board().preview, { [a]: 3, [b]: 1, [c]: 0, [narrator]: 2 });
  assert.ok(!board().myRatings && !board().votes);
  assert.deepEqual(r.g.points, {});
  assert.throws(() => control(1, 'skip'));
  const revision = see().revision;
  play(a, 'agree', { value: true, revision });
  play(b, 'changeRating', { number: a, value: 1 });
  assert.equal(see(a).agreed, false);
  assert.throws(() => play(c, 'agree', { value: true, revision }));
  r.reload();
  assert.equal(see(a).preview[a], 1);
  const turn = see().turn;
  for (const n of [a, b, c])
    play(n, 'agree', { value: true, revision: see(n).revision });
  assert.deepEqual(r.g.points, {});
  play(narrator, 'agree', { value: true, revision: see().revision });
  assert.equal(board().phase, 'result');
  assert.deepEqual(r.g.points, { [a]: 1, [b]: 1, [c]: 0, [narrator]: 0 });
  assert.throws(() => play(narrator, 'agree', { value: true, revision, turn }));
});

test('double: listeners can challenge a clue, including after one approval, without losing their own points', () => {
  const { g, all, play, see, control } = room('double');
  all();
  const narrator = see().narrator;
  const ids = [1, 2, 3, 4];
  const [a, b, c] = ids.filter((n) => n !== narrator);
  play(narrator, 'pickPair', { first: '1', second: '11' });
  for (const n of [a, b, c]) play(n, 'pairGuess', { text: 'готель — лікарня' });
  const ratings = Object.fromEntries([a, b, c].map((n) => ['p' + n, '2']));
  for (const n of ids) play(n, 'pairRatings', ratings);
  assert.equal(see().preview[narrator], 5);
  assert.throws(() => play(narrator, 'reportPair', { value: true }));
  play(narrator, 'agree', { value: true, revision: 1 });
  play(a, 'reportPair', { value: true });
  assert.equal(see(narrator).agreed, true);
  play(b, 'reportPair', { value: true });
  assert.equal(see().preview[narrator], 0);
  assert.equal(see(narrator).agreed, false);
  control(1, 'pause');
  assert.throws(() => play(a, 'reportPair', { value: false }));
  control(1, 'resume');
  const away = ids.find((n) => n !== 1 && n !== narrator);
  control(1, 'skipPlayer', { number: away });
  for (const n of ids.filter((n) => n !== away))
    play(n, 'agree', { value: true, revision: 2 });
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.points, { [narrator]: 0, [a]: 3, [b]: 3, [c]: 3 });
});

test('double: full rotation, all pass, skip and replay preserve previous rounds', () => {
  const { g, all, play, see, control } = room('double', 3);
  const narrators = new Set();
  const ids = [1, 2, 3];
  for (const round of ids) {
    all();
    if (round === 2) control(1, 'restart');
    assert.equal(g.round, round);
    const n = see().narrator;
    narrators.add(n);
    if (round === 3) control(1, 'skip');
    else {
      play(n, 'pickPair', { first: '0', second: '1' });
      for (const i of ids.filter((i) => i !== n)) play(i, 'pairPass');
      assert.equal(g.phase, 'doubleConfirm');
      for (const i of ids) play(i, 'agree', { value: true, revision: 1 });
    }
    assert.equal(g.phase, 'result');
    assert.deepEqual(Object.values(g.points), [0, 0, 0]);
  }
  assert.equal(narrators.size, 3);
  all();
  assert.equal(g.phase, 'lobby');
});

test('a slow writer can finish after the suggested time, even across pause and reconnect', () => {
  const { g, play, all, control, see, board } = room('mind');
  all();
  for (const n of [1, 2, 3]) play(n, 'imitate', { text: `Відповідь ${n}` });
  const late = g.timer.end + 70000;
  expire(g, late);
  assert.equal(g.phase, 'compose');
  assert.equal(roomDeadline(g), Infinity);
  assert.ok(see(4).suggested && board().suggested);
  control(1, 'pause', {}, late);
  disconnect(g, 'private-4', late);
  play(4, 'resume', {}, late + 1);
  control(1, 'resume', {}, late + 2);
  expire(g, late + 3);
  play(4, 'imitate', { text: 'Я встиг' }, late + 4);
  assert.equal(g.phase, 'recognize');
  assert.ok(see().ballot.includes('Я встиг'));
});

test('large groups can read every profile and still submit after the suggested time', () => {
  for (const chatMode of ['roles', 'incognito']) {
    const { g, all, play, see, control } = room('chat', 16, { chatMode });
    all();
    assert.equal(see().suggested, false);
    const end = g.timer.end;
    expire(g, end);
    assert.equal(g.timer.end - end, 300000);
    const late = g.timer.end + 10000;
    expire(g, late);
    assert.equal(g.phase, 'unmask');
    const vote = {};
    let target = 2;
    for (let i = 0; i < 16; i++)
      if (i !== see().alias)
        vote['p' + i] = chatMode === 'roles' ? '0' : String(target++);
    play(1, 'unmask', vote, late);
    assert.equal(see().sent, true);
    control(1, 'skip', {}, late + 1);
    assert.equal(g.phase, 'result');
  }
});
test('large hunts allow time per player and still end automatically', () => {
  const { g, all, control } = room('parasite', 15);
  all();
  assert.equal(g.timer.end, 300100);
  control(1, 'extend');
  expire(g, 300100);
  assert.equal(g.phase, 'hunt');
  expire(g, 330100);
  assert.equal(g.phase, 'suspect');
});
test('only blitz forces an unsubmitted trade to pass', () => {
  for (const variant of ['classic', 'blitz']) {
    const { g, all, play } = room('exchange', 4, { variant });
    all();
    all();
    const late = g.timer.end + 1;
    expire(g, late);
    if (variant === 'classic') {
      assert.equal(g.phase, 'trade');
      for (const n of [1, 2, 3, 4]) play(n, 'order', { orders: {} }, late);
    }
    assert.equal(g.phase, 'result');
  }
});

test('player administrator, transfer, stale controls and read-only independent board', () => {
  const r = room('mind');
  const { play, control, see, board } = r;
  assert.equal(see().admin, 1);
  assert.equal(see().me, 1);
  assert.equal(see().host, false);
  assert.throws(() => control(2, 'start'));
  assert.throws(() => control(1, 'transfer', { number: 99 }));
  control(1, 'transfer', { number: 2 });
  assert.throws(() => control(1, 'start'));
  r.reload();
  assert.equal(see().admin, 2);
  control(2, 'start');
  play(1, 'imitate', { text: 'Мій секрет' });
  assert.ok(!JSON.stringify(board()).includes('Мій секрет'));
  assert.ok(!JSON.stringify(see(2)).includes('Мій секрет'));
  assert.ok(!JSON.stringify(board()).includes('private-'));
  const server = Object.create(GameRoom.prototype);
  server.game = r.g;
  server.game.expires = Date.now() + 900000;
  server.game.timer.end = Date.now() + 60000;
  server.broadcast = () => {};
  let a, data;
  const socket = {
    deserializeAttachment: () => a,
    serializeAttachment: (x) => (a = x),
    send: (s) => (data = JSON.parse(s)),
    close() {},
  };
  server.webSocketMessage(
    socket,
    JSON.stringify({ type: 'auth', board: true }),
  );
  assert.equal(data.board, true);
  server.webSocketMessage(
    socket,
    JSON.stringify({ type: 'control', command: 'skip', turn: r.g.turn }),
  );
  assert.equal(r.g.phase, 'compose');
  assert.equal(r.g.players.length, 4);
});
test('removing the last unready player during pause advances only on resume', () => {
  const { all, control, g } = room('parasite');
  all();
  all([1, 2, 3]);
  control(1, 'pause');
  control(1, 'kick', { number: 4 });
  assert.equal(g.phase, 'hunt');
  control(1, 'resume');
  assert.equal(g.phase, 'suspect');
});
test('a separate host can remove a guest and hand off to a player', () => {
  const { control, see, play } = room('chat', 5, { nick: undefined });
  assert.throws(() => control(2, 'kick', { number: 4 }));
  control(1, 'kick', { number: 4 });
  assert.throws(() => play(5, 'resume'));
  control(1, 'transfer', { number: 2 });
  assert.equal(see(3).admin, 2);
  assert.throws(() => control(1, 'start'));
  control(3, 'start');
  assert.equal(see(3).phase, 'chatting');
});
test('handoff on disconnect, reconnect and majority replacement of an idle admin', () => {
  const r = room('chat');
  const { control, see, play } = r;
  disconnect(r.g, 'private-1', 500);
  expire(r.g, 1500);
  assert.equal(see(2).admin, 1);
  play(1, 'resume', {}, 1800);
  expire(r.g, 30000);
  assert.equal(see(2).admin, 1);
  disconnect(r.g, 'private-1', 31000);
  expire(r.g, 52000);
  assert.equal(see(2).admin, 2);
  play(1, 'resume', {}, 53000);
  control(2, 'start');
  control(2, 'pause');
  play(3, 'elect', { number: 3 });
  assert.equal(see().admin, 2);
  play(4, 'elect', { number: 3 });
  assert.equal(see().admin, 3);
  assert.throws(() => control(2, 'resume'));
  control(3, 'resume');
  play(3, 'leave');
  assert.notEqual(see().admin, 3);
});
test('timed call: a single question, pause, extend and skip to results', () => {
  const { g, play, control, see, board, all } = room('hotline');
  all();
  all(see().speakers);
  assert.equal(g.phase, 'phone');
  assert.ok(!board().charge && !board().motive && !board().evidence);
  control(1, 'pause', {}, 10100);
  expire(g, 200000);
  assert.equal(g.phase, 'phone');
  assert.throws(() => control(1, 'evidence', { index: 0 }));
  assert.throws(() => control(2, 'resume'));
  control(1, 'extend', {}, 200001);
  control(1, 'resume', {}, 200100);
  assert.equal(g.timer.end, 310100);
  expire(g, 220100);
  assert.equal(see(see().speakers[0]).evidence, undefined);
  expire(g, 310100);
  assert.equal(g.phase, 'identify');
  control(1, 'pause', {}, 311100);
  assert.throws(() =>
    play(see().speakers[0], 'identify', { pick: '1' }, 311110),
  );
  control(1, 'resume', {}, 311200);
  control(1, 'skip', {}, 311300);
  assert.equal(g.phase, 'result');
});
test('wordtrap: pause and extend prevent expiry, skip AFK ready/vote, no private board data', () => {
  const { g, play, control, see, board } = room('wordtrap');
  control(1, 'start');
  const miner = [1, 2, 3, 4].find((n) => !see().speakers.includes(n));
  play(miner, 'plant', { text: 'Моя міна' });
  control(1, 'skip');
  control(1, 'skip');
  assert.ok(!board().word && !board().entries);
  control(1, 'pause', {}, 1000);
  expire(g, 65000);
  assert.equal(g.phase, 'explaining');
  assert.throws(() =>
    play(miner, 'heard', { number: miner, hit: true }, 65001),
  );
  control(1, 'extend', {}, 65002);
  control(1, 'resume', {}, 65003);
  assert.equal(g.timer.end, 154103);
  control(1, 'skip', {}, 66000);
  play(1, 'voteWord', { guessed: true }, 67000);
  control(1, 'skip', {}, 68000);
  assert.equal(board().outcome, 'pair');
});
test('a skipped miner returns at inspection, even in a three-player room', () => {
  const { control, see, play } = room('wordtrap', 3);
  control(1, 'start');
  const [a, b] = see().speakers;
  const miner = 6 - a - b;
  if (a !== 1) control(1, 'transfer', { number: a });
  play(a, 'ready', { value: true, plan: 'inspect' });
  play(b, 'ready', { value: true, plan: 'inspect' });
  control(a, 'skipPlayer', { number: miner });
  assert.equal(see().phase, 'inspectTraps');
  assert.ok(see(miner).required.includes(miner));
});
test('readiness is retained when a new guest joins; only the new guest needs to confirm', () => {
  const { all, see, play, g } = room('mind');
  all([1, 2, 3]);
  play(5, 'join', { nick: 'Олена' });
  assert.deepEqual(see().ready, [1, 2, 3]);
  all([4, 5]);
  assert.equal(g.phase, 'compose');
});
test('a missing player prevents a restart, not finishing the current discussion', () => {
  const { control, g, see, all } = room('debate', 3);
  all();
  control(1, 'skip');
  const pair = see().speakers;
  if (pair[0] !== 1) control(1, 'transfer', { number: pair[0] });
  disconnect(g, `private-${6 - pair[0] - pair[1]}`, 300);
  assert.equal(see(pair[0]).canRestart, false);
  assert.notEqual(see(pair[0]).canStart, false);
  all(pair);
  assert.equal(g.phase, 'rate');
});
test('a spectator who missed the first exchange deal cannot block later rounds', () => {
  const { control, play, g, see, all } = room('exchange');
  disconnect(g, 'private-4', 200);
  control(1, 'start');
  play(4, 'resume');
  assert.ok(see(4).standby);
  all([1, 2, 3]);
  for (const n of [1, 2, 3]) play(n, 'order', { orders: {} });
  assert.equal(g.phase, 'result');
  assert.ok(!see(4).canAgree);
  all([1, 2, 3]);
  assert.equal(g.round, 2);
});
test('last unready guest disconnects: start only when enough players remain', () => {
  for (const size of [3, 4]) {
    const { g, all } = room('mind', size);
    all(g.players.slice(1).map((p) => p.number));
    disconnect(g, 'private-1', 500);
    assert.equal(g.phase, size === 4 ? 'compose' : 'lobby');
    if (size === 4)
      assert.deepEqual(
        g.session.people.map((p) => p.number),
        [2, 3, 4],
      );
  }
});

const modes = [
  'echo',
  'opinion',
  'witness',
  'parasite',
  'mind',
  'wordtrap',
  'wordbid',
  'chat',
  'twin',
  'debate',
  'hotline',
  'butterfly',
  'auction',
  'exchange',
];
for (const mode of modes)
  test(`${mode}: administrator can recover a paused round, skip AFK phases, advance and return to lobby`, () => {
    // A skipped writing phase supplies just one fallback dilemma per circle.
    const r = mode === 'opinion' ? room(mode, 4, { cycles: 2 }) : room(mode);
    const { control, board, play, see } = r;
    control(1, 'start');
    const first = see().phase;
    assert.ok(
      !board().me &&
        !board().clues &&
        !board().wallet &&
        !board().tips &&
        !board().secret &&
        !board().word &&
        !board().hand,
    );
    const epoch = see().turn;
    control(1, 'pause');
    assert.throws(() => play(2, 'agree', { value: true }));
    control(1, 'transfer', { number: 2 });
    r.reload();
    assert.ok(see(2).paused);
    control(2, 'restart');
    assert.equal(see().phase, first);
    assert.equal(see().round, 1);
    assert.ok(see().turn > epoch && !see().paused);
    for (let i = 0; i < 15 && see().phase !== 'result'; i++) {
      const turn = see().turn;
      control(2, 'skip');
      assert.ok(see().turn > turn, mode);
      board();
    }
    assert.equal(see().phase, 'result');
    control(2, 'skip');
    assert.equal(see().round, 2);
    control(2, 'lobby');
    assert.equal(see().phase, 'lobby');
    assert.equal(see().admin, 2);
  });
test('automatic witness interrogation, active team consent and independent pause', () => {
  const { g, all, play, see, board, control } = room('witness');
  all();
  assert.equal(g.phase, 'study');
  assert.ok(see().clues && !board().clues);
  expire(g, g.timer.end);
  const first = g.talk.first;
  const team = g.players.filter((p) => p.team === first).map((p) => p.number);
  assert.throws(() => play(first ? 1 : 2, 'agree', { value: true }));
  all(team);
  assert.equal(g.talk.active, 1 - first);
  const end = g.talk.deadline;
  control(1, 'pause', {}, end - 12000);
  expire(g, end + 1);
  assert.equal(g.phase, 'talk');
  control(1, 'extend', {}, end + 2);
  control(1, 'resume', {}, end + 5);
  assert.equal(g.talk.deadline, end + 42005);
  expire(g, g.talk.deadline);
  assert.equal(g.phase, 'answers');
  for (let i = 1; i <= 4; i++)
    play(i, 'submit', { picks: g.case.sides.map((s) => s.key) });
  assert.equal(board().phase, 'result');
  assert.deepEqual(board().scores, [9, 9]);
  assert.deepEqual(board().rows, see(2).rows);
});
function solvedWitness() {
  const r = room('witness');
  r.all();
  for (let i = 0; i < 3; i++) r.control(1, 'skip');
  const picks = r.g.case.sides.map((s) => s.key);
  for (let i = 1; i <= 4; i++) r.play(i, 'submit', { picks });
  return r;
}
test('witness: voting changes one award at a time, including after a saved room resumes', () => {
  const { play, see, board, reload } = solvedWitness();
  const propose = (value) =>
    play(1, 'proposeRule', { side: 0, slot: 0, value });
  const approve = (voters) => {
    assert.throws(() =>
      play(voters[0] === 1 ? 2 : 1, 'ruleVote', { value: true }),
    );
    for (const n of voters) play(n, 'ruleVote', { value: true });
  };
  assert.throws(() => propose(0));
  assert.throws(() => propose(3));
  propose(1);
  approve([1, 3]);
  assert.deepEqual(see().scores, [7, 9]);
  propose(0);
  approve([2, 4]);
  assert.deepEqual(board().scores, [7, 8]);
  reload();
  assert.throws(() => propose(null));
  propose(2);
  approve([2, 4]);
  assert.deepEqual(see().scores, [9, 8]);
  propose(null);
  reload();
  approve([1, 3]);
  assert.deepEqual(board().scores, [9, 9]);
  assert.equal(board().rows[0][0].adjusted, false);
});
test('witness: reopening an old result preserves scores and retires incompatible pending votes', () => {
  const r = solvedWitness();
  for (const row of r.g.rows.flat()) row.points = 2;
  r.g.scores = [6, 6];
  for (const value of [1, null]) {
    r.g.motion = { turn: r.g.turn, ruling: { side: 0, slot: 0, value } };
    r.reload();
    assert.deepEqual(r.see().scores, [6, 6]);
    assert.equal(r.see().motion, undefined);
  }
  r.play(1, 'proposeRule', { side: 0, slot: 0, value: 3 });
  for (const n of [1, 3]) r.play(n, 'ruleVote', { value: true });
  assert.deepEqual(r.board().scores, [6, 7]);
});
test('twin: a departed speaker cannot stall the queue or a missing double hold up the bonus', () => {
  const { g, play, all, see } = room('twin', 6);
  all();
  for (let n = 1; n <= 6; n++) play(n, 'respond', { text: `Слово ${n}` });
  const [first, second, third, fourth] = see().order;
  play(third, 'leave');
  const turn = g.turn;
  play(first, 'leave');
  assert.equal(g.session.order[g.session.cursor], second);
  assert.throws(() => play(g.admin, 'control', { command: 'speaker', turn }));
  play(second, 'doneSpeaking', { index: g.session.cursor });
  assert.equal(g.session.order[g.session.cursor], fourth);
  while (g.phase === 'discuss')
    play(g.session.order[g.session.cursor], 'doneSpeaking', {
      index: g.session.cursor,
    });
  const odd = g.session.odd;
  if (g.players.some((p) => p.number === odd)) play(odd, 'leave');
  for (const p of g.players) play(p.number, 'suspect', { pick: String(odd) });
  assert.equal(g.phase, 'result');
  for (const p of g.players) assert.equal(g.points[p.number], 2);
});

test('twin: brief loss of connection preserves the current turn', () => {
  const { g, play, all, see } = room('twin');
  all();
  for (let n = 1; n <= 4; n++) play(n, 'respond', { text: `Слово ${n}` });
  const speaker = see().speaking;
  disconnect(g, `private-${speaker}`, 300);
  assert.deepEqual(see().missing, [speaker]);
  play(speaker, 'resume', {}, 1000);
  assert.equal(see().speaking, speaker);
  assert.deepEqual(see().missing, []);
});

test('no one needs to rate a debate after the only juror has left', () => {
  const { g, play, all, see } = room('debate', 3);
  all();
  for (const n of [1, 2, 3]) play(n, 'voteTopic', { choice: 0 });
  const pair = see().speakers;
  play(6 - pair[0] - pair[1], 'leave');
  all(pair);
  assert.equal(g.phase, 'result');
  assert.deepEqual(Object.values(g.points), [0, 0]);
});

test('twin: ownership follows speaking order; only double sees bonus', () => {
  const { g, all, play, see, board } = room('twin');
  all();
  for (let n = 1; n <= 4; n++) play(n, 'respond', { text: `слово ${n}` });
  assert.equal(g.phase, 'discuss');
  for (const [index, n] of see().order.entries()) {
    assert.equal(see().speaking, n);
    assert.throws(() => play((n % 4) + 1, 'doneSpeaking', { index }));
    play(n, 'doneSpeaking', { index });
  }
  assert.equal(g.phase, 'suspect');
  for (let n = 1; n <= 4; n++)
    play(n, 'suspect', { pick: String((n % 4) + 1) });
  assert.equal(g.phase, 'bonus');
  assert.ok(!board().optionsList);
  play(g.session.odd, 'bonus', { pick: '1' });
  assert.equal(g.phase, 'result');
});
test('debate: a late proposal gives earlier voters a chance to consider it', () => {
  const { all, play, see, g } = room('debate', 3);
  all();
  assert.throws(() => play(1, 'propose', { text: see().topic }));
  play(1, 'voteTopic', { choice: 0 });
  play(2, 'voteTopic', { choice: 0 });
  play(3, 'propose', { text: 'Вареники — валюта.' });
  assert.throws(() => play(1, 'voteTopic', { choice: 0, proposalCount: 0 }));
  play(3, 'voteTopic', { choice: 1 });
  assert.equal(g.phase, 'pitch');
  assert.equal(see().progress.done, 1);
  play(1, 'voteTopic', { choice: 1 });
  play(2, 'voteTopic', { choice: 0 });
  assert.equal(see().topic, 'Вареники — валюта.');
});
test('debate: secret vote, both speakers finish, listener ratings settle', () => {
  const { g, play, all, see, board } = room('debate');
  all();
  play(3, 'propose', { text: 'Вареники — валюта.' });
  for (const n of [1, 2, 3]) play(n, 'voteTopic', { choice: 1 });
  assert.equal(board().topicVote, undefined);
  play(4, 'voteTopic', { choice: 0 });
  assert.equal(see().topic, 'Вареники — валюта.');
  all(see().speakers);
  assert.equal(g.phase, 'rate');
  for (const n of [1, 2, 3, 4].filter((id) => !g.session.speakers.includes(id)))
    play(n, 'rate', { idea0: '4', idea1: '4', case0: '4', case1: '5' });
  assert.equal(g.phase, 'result');
});
test('exchange: restart undoes credit, orders and limited powers, not previous balances', () => {
  const { g, all, play, control, see } = room('exchange', 4, {
    variant: 'credit',
  });
  all();
  all();
  for (let n = 1; n <= 4; n++) play(n, 'order', { orders: { 0: 1 } });
  assert.equal(g.phase, 'result');
  all();
  const w = see().wallet;
  play(1, 'borrow');
  control(1, 'restart');
  assert.equal(see().round, 2);
  assert.equal(see().wallet.cash, w.cash);
  assert.equal(see().wallet.debt, w.debt);
  assert.deepEqual(see().wallet.stock, w.stock);
  assert.equal(see().wallet.role[0], w.role[0]);
});
test('removing an AFK player blocks the old connection, not the remaining room', () => {
  const { g, control, play } = room('chat');
  control(1, 'start');
  control(1, 'kick', { number: 4 });
  assert.throws(() => play(4, 'resume'));
  assert.throws(() => play(4, 'say', { text: 'ні' }));
  control(1, 'restart');
  assert.equal(g.session.people.length, 3);
});
test('can skip just one AFK answer, which returns in the very next stage', () => {
  const { play, control, see, all } = room('mind');
  all();
  const f = see().focus;
  const away = [2, 3, 4].find((id) => id !== f);
  for (const n of [1, 2, 3, 4].filter((n) => n !== away))
    play(n, 'imitate', { text: 'Пиріг ' + n });
  assert.throws(() => control(away, 'skipPlayer', { number: 1 }));
  control(1, 'skipPlayer', { number: away });
  assert.equal(see(away).phase, 'recognize');
  for (const n of [1, 2, 3, 4].filter((n) => n !== f))
    play(n, 'recognize', { pick: String(see(f).own) });
  assert.equal(see(away).points[away], 2);
});
test('chat: ordinary players can pause during handover; admin cannot read aliases, reveal on quorum', () => {
  const { g, control, play, see, board, all } = room('chat');
  all();
  for (const n of [1, 2, 3, 4]) play(n, 'say', { text: `Репліка ${n}` });
  assert.ok(!board().alias && !board().owners && !board().persona);
  assert.ok(!see().owners);
  disconnect(g, 'private-1', 500);
  control(2, 'pause', {}, 600);
  expire(g, 21000);
  assert.equal(see(2).admin, 2);
  control(2, 'resume', {}, 22000);
  play(1, 'resume', {}, 23000);
  expire(g, g.timer.end);
  assert.equal(g.phase, 'unmask');
  for (const id of [1, 2, 3, 4]) {
    const others = [1, 2, 3, 4].filter((n) => n !== id);
    const choices = {};
    for (let i = 0; i < 4; i++)
      if (i !== see(id).alias) choices['p' + i] = String(others.shift());
    play(id, 'unmask', choices);
  }
  assert.equal(g.phase, 'result');
});
test('auction: wait and solve count separately; locked team need not submit', () => {
  const { g, play, all, see, board } = room('auction');
  all();
  for (const n of [1, 2, 3, 4]) play(n, 'bid', { amount: '12' });
  assert.equal(g.phase, 'market');
  assert.ok(!board().intel);
  for (const n of [1, 3]) play(n, 'solve', { pick: '0' });
  all([2, 4]);
  assert.equal(g.phase, 'bid');
  for (const n of [2, 4]) play(n, 'bid', { amount: '15' });
  assert.equal(g.phase, 'market');
  for (const n of [2, 4]) play(n, 'solve', { pick: '1' });
  assert.equal(see().phase, 'result');
});
test('parasite: each target confirms its own mission, not the hunter', () => {
  const { g, play, see, all, board } = room('parasite');
  all();
  assert.ok(!board().secret && !see().links);
  all();
  for (const n of [1, 2, 3, 4]) {
    const target = see(n).secret.target;
    assert.throws(() =>
      play(n, 'guess', { hunter: target, mission: see(n).choices[0] }),
    );
    const hunter = [1, 2, 3, 4].find((id) => g.session.links[id].target === n);
    play(n, 'guess', { hunter, mission: g.session.links[hunter].mission });
  }
  assert.equal(g.phase, 'review');
  for (const link of Object.values(board().links)) {
    assert.equal(link.guess, undefined);
    assert.equal(link.choices, undefined);
  }
  const target = see().links[1].target;
  play(target, 'confirmMission', { value: true });
  assert.throws(() => play(target, 'confirmMission', { value: false }));
  for (const n of [1, 2, 3, 4].filter((n) => n !== target))
    play(n, 'confirmMission', { value: false });
  assert.equal(g.phase, 'result');
  assert.ok(see().links[1].done);
  for (const n of [1, 2, 3, 4]) {
    assert.equal(see(n).earned[n], g.points[n]);
    assert.equal(
      see(n).earned[n],
      (n === 1 ? g.session.links[1].reward : 0) + 2,
    );
  }
});
test('butterfly: concealed hands, unanimous transition and opponent-approved correction', () => {
  const { g, play, see, all, board } = room('butterfly');
  all();
  for (const n of [1, 2, 3, 4]) play(n, 'trap', { pick: '0' });
  assert.equal(g.phase, 'cards');
  assert.ok(!board().hand && !board().deck);
  all();
  for (const n of [1, 2, 3, 4]) play(n, 'chain', { a: '0', b: '1', c: '2' });
  const previous = see().solutions[0].credited[0];
  play(1, 'proposeRule', { side: 0, slot: 0, value: !previous });
  assert.throws(() => play(1, 'control', { command: 'skip' }));
  const eligible = previous ? [1, 3] : [2, 4];
  assert.throws(() => play((eligible[0] % 2) + 1, 'ruleVote', { value: true }));
  for (const n of eligible) play(n, 'ruleVote', { value: true });
  assert.equal(see().solutions[0].credited[0], !previous);
});
for (const mode of ['hotline', 'wordbid'])
  test(`${mode}: only the current administrator can advance a result`, () => {
    const { g, play, see, all, control, board } = room(mode);
    all();
    for (let i = 0; i < 4 && g.phase !== 'result'; i++) control(1, 'skip');
    const turn = g.turn;
    assert.ok(see().adminAdvance);
    assert.ok(!see().canAgree && !see(2).canAgree && !board().canAgree);
    if (mode === 'wordbid') assert.deepEqual(board().progress, { done: 0, total: 4 });
    assert.throws(() => play(2, 'agree', { value: true }));
    assert.throws(() => control(2, 'skip'));
    control(1, 'transfer', { number: 2 });
    assert.throws(() => control(1, 'skip'));
    disconnect(g, 'private-1', 200);
    assert.equal(g.turn, turn);
    control(2, 'skip');
    assert.equal(g.round, 2);
    assert.throws(() => play(2, 'control', { command: 'skip', turn }));
  });
test('hotline: listeners can reward a wrong caller; names appear only after the last vote', () => {
  const { g, play, see, all, board, reload } = room('hotline', 5);
  all();
  const [caller, defender] = see().speakers;
  const [a, b, c] = [1, 2, 3, 4, 5].filter(n => !see().speakers.includes(n));
  all([caller, defender]);
  expire(g, g.timer.end);
  const choices = see(a).choices;
  const right = choices.indexOf(see(defender).motive);
  const wrong = (right + 1) % 6;
  assert.throws(() => play(caller, 'identify', { pick: String(right), praise: 'yes' }));
  assert.throws(() => play(defender, 'identify', { pick: String(right), praise: 'yes' }));
  play(caller, 'identify', {pick:String(wrong)});
  play(a, 'identify', {pick:String(right), praise:'yes'});
  assert.throws(() => play(a, 'identify', {pick:String(right), praise:'yes'}));
  play(b, 'identify', {pick:String(right), praise:'yes'});
  reload();
  for (const state of [board(), see(caller), see(defender), see(c)]) {
    assert.ok(!state.breakdown && !state.approvals && !state.praise);
  }
  play(c, 'identify', {pick:String(wrong)});
  const result=board();
  assert.equal(result.earned[caller],2);
  assert.equal(result.callerBonus,2);
  assert.equal(result.earned[a],1);
  assert.equal(result.earned[c],0);
  assert.deepEqual(result.breakdown.map(x=>x.text),choices);
  assert.deepEqual(result.breakdown[right].voters,[a,b]);
  assert.deepEqual(result.breakdown[wrong].voters,[caller,c].sort((x,y)=>x-y));
  assert.equal(result.breakdown.filter(x=>!x.voters.length).length,4);
  assert.deepEqual(see(defender).breakdown,result.breakdown);
});
test('hotline: players can overturn a bonus only by majority; new timer starts on next round', () => {
  const { g, play, see, all, board, control } = room('hotline');
  all();
  all(see().speakers);
  expire(g, g.timer.end);
  const [a, b] = see().speakers;
  const voters = [1, 2, 3, 4].filter((n) => n !== b);
  for (const n of voters)
    play(n, 'identify', {
      pick: String(see(n).choices.indexOf(see(b).motive)),
      ...(n!==a?{praise:'yes'}:{}),
    });
  assert.equal(see().points[a],4);
  assert.equal(see().points[b], 1);
  play(a, 'proposeRule', { side: 1, slot: null, value: false });
  assert.throws(() => control(1, 'skip'));
  assert.throws(() => play(b, 'ruleVote', { value: true }));
  play(voters[0], 'ruleVote', { value: true });
  assert.equal(see().points[b], 1);
  play(voters[1], 'ruleVote', { value: true });
  assert.equal(board().points[b], 0);
  assert.equal(board().points[a],4);
  control(1, 'skip');
  assert.equal(see().round, 2);
});
