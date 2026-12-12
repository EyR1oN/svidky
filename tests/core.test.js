'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

global.window = {};
require(path.join(root, 'assets/game-data.js'));
require(path.join(root, 'assets/game-core.js'));

const DATA = global.window.SVIDKY_DATA;
const core = global.window.SVIDKY_CORE;

assert.ok(DATA, 'game-data.js should expose SVIDKY_DATA');
assert.ok(core, 'game-core.js should expose SVIDKY_CORE');
assert.ok(DATA.characters.length >= 30, 'character pool should be broad');
assert.ok(DATA.places.length >= 24, 'place pool should be broad');
assert.ok(DATA.events.length >= 30, 'event pool should be broad');

// --- room codes -----------------------------------------------------------
const code = core.makeCode({ seed: 7319, players: 6, difficulty: 'M' });
assert.match(code, /^\d{4}-\d+[A-Z]\d$/, `unexpected code shape: ${code}`);
assert.deepEqual(core.parseCode(code), {
  seed: 7319,
  players: 6,
  difficulty: 'M',
});
assert.deepEqual(core.parseCode(code.toLowerCase().replace('-', ' ')), {
  seed: 7319,
  players: 6,
  difficulty: 'M',
});
assert.throws(() => core.parseCode('7319-6M0'), /checksum/i);
assert.deepEqual(
  core.parseCode(core.makeCode({ seed: 464643, players: 4, difficulty: 'M' })),
  { seed: 464643, players: 4, difficulty: 'M' },
  'wide seeds must survive a code round-trip without truncation',
);
assert.throws(() => core.makeCode({ seed: 1, players: 3, difficulty: 'M' }), /players/i);

// --- difficulty ladder ----------------------------------------------------
assert.equal(core.DIFFICULTIES.L.facts, 3);
assert.equal(core.DIFFICULTIES.M.facts, 5);
assert.equal(core.DIFFICULTIES.S.facts, 7);
assert.equal(core.DIFFICULTIES.X.facts, 8);
assert.ok(core.effectiveFacts('L', 2) >= 3, 'tiny teams still get 3 facts');
assert.ok(core.effectiveFacts('L', 5) >= 5, 'every witness has a fragment');
assert.ok(core.effectiveFacts('X', 3) >= 8, 'chaos keeps its fact count');

// --- teams / active rotation ----------------------------------------------
assert.equal(core.teamForSeat(1, 6).id, 'A');
assert.equal(core.teamForSeat(3, 6).id, 'A');
assert.equal(core.teamForSeat(4, 6).id, 'B');
assert.equal(core.activeTeamForRound(1).id, 'A');
assert.equal(core.activeTeamForRound(2).id, 'B');

// --- deterministic round generation ----------------------------------------
const round1 = core.generateRound({ seed: 7319, players: 6, difficulty: 'M' }, 1, DATA);
const round1again = core.generateRound({ seed: 7319, players: 6, difficulty: 'M' }, 1, DATA);
assert.deepEqual(round1, round1again, 'same code+round must deal identical fragments on every phone');

const round2 = core.generateRound({ seed: 7319, players: 6, difficulty: 'M' }, 2, DATA);
assert.equal(round2.activeTeam.id, 'B');

for (const slot of ['who', 'where', 'what']) {
  assert.equal(round1.options[slot].length, 4, `${slot} offers four candidates`);
  assert.equal(new Set(round1.options[slot]).size, 4, `${slot} candidates are unique`);
  assert.ok(round1.options[slot].includes(round1.answer[slot].label), `${slot} includes the answer`);
}

// Parallel investigation: every roster seat in BOTH teams holds >=1 fragment.
const activeSeats = [...round1.teams.A, ...round1.teams.B];
for (const seat of activeSeats) {
  assert.ok((round1.fragmentsBySeat[seat] || []).length >= 1, `seat ${seat} must hold a fragment`);
}

// No fragment text may be dealt twice anywhere in the round.
const seen = new Set();
for (const seat of activeSeats) {
  for (const frag of round1.fragmentsBySeat[seat]) {
    assert.ok(!seen.has(frag.text), `fragment dealt twice: ${frag.text}`);
    seen.add(frag.text);
    assert.equal(frag.slotLabel, core.SLOT_LABELS[frag.slot]);
  }
}

// Fragments never simply read out a full answer label.
const allLabels = [round1.answer.who.label, round1.answer.where.label, round1.answer.what.label];
for (const text of seen) {
  for (const label of allLabels) {
    assert.ok(!text.includes(label), `fragment leaks full label "${label}": ${text}`);
  }
}

// --- hundreds of rounds -----------------------------------------------------
const triples = new Set();
for (let seed = 1000; seed <= 1199; seed += 1) {
  for (let round = 1; round <= 3; round += 1) {
    const r = core.generateRound({ seed, players: 6, difficulty: 'M' }, round, DATA);
    triples.add(`${r.answer.who.id}|${r.answer.where.id}|${r.answer.what.id}`);
  }
}
assert.ok(triples.size >= 300, `expected >=300 distinct cases in sample, got ${triples.size}`);

// --- difficulty flavour ------------------------------------------------------
const easy = core.generateRound({ seed: 44, players: 6, difficulty: 'L' }, 1, DATA);
const chaos = core.generateRound({ seed: 44, players: 6, difficulty: 'X' }, 1, DATA);
const countFrags = (r) => Object.values(r.fragmentsBySeat).flat().length;
assert.equal(countFrags(easy), 6, 'easy deals 3 fragments to each of the two teams');
assert.ok(countFrags(chaos) > countFrags(easy));
assert.deepEqual(easy.forbiddenWords, []);
assert.ok(chaos.forbiddenWords.length >= 2);
assert.ok(core.DIFFICULTIES.X.timeSeconds < core.DIFFICULTIES.L.timeSeconds);
assert.ok(core.DIFFICULTIES.X.viewSeconds < core.DIFFICULTIES.L.viewSeconds);

// --- data integrity ---------------------------------------------------------
for (const [name, pool] of [['characters', DATA.characters], ['places', DATA.places], ['events', DATA.events]]) {
  const ids = new Set();
  for (const entry of pool) {
    assert.ok(!ids.has(entry.id), `${name}: duplicate id ${entry.id}`);
    ids.add(entry.id);
    assert.equal(entry.clues.length, 3, `${name}/${entry.id} needs exactly 3 clues`);
    assert.ok(entry.clues.every((c) => c.trim().length > 3), `${name}/${entry.id} has an empty clue`);
    assert.ok(!entry.clues.join(' ').includes(entry.label), `${name}/${entry.id} clue leaks its own label`);
  }
}
const placeIds = new Set(DATA.places.map((p) => p.id));
const eventIds = new Set(DATA.events.map((e) => e.id));
for (const ch of DATA.characters) {
  assert.ok(ch.refs.length >= 2 && ch.eventRefs.length >= 3, `${ch.id} needs compatible places and events`);
  assert.ok(ch.refs.every((id) => placeIds.has(id)), `${ch.id} references a missing place`);
  assert.ok(ch.eventRefs.every((id) => eventIds.has(id)), `${ch.id} references a missing event`);
}

// --- player invite links (назви команд їдуть у посиланні) -------------------
const link = core.buildPlayerLink('https://eyr1on.github.io/svidky/', { seed: 7319, players: 6, difficulty: 'M' }, { A: 'Сині Ведмеді', B: 'Червоні Вовки' }, 4);
assert.ok(link.startsWith('https://eyr1on.github.io/svidky/?'), `invite link shape: ${link}`);
const parsedLink = core.parsePlayerLink(new URL(link).search);
assert.deepEqual(parsedLink.codeObj, { seed: 7319, players: 6, difficulty: 'M' });
assert.deepEqual(parsedLink.teamNames, { A: 'Сині Ведмеді', B: 'Червоні Вовки' });
assert.equal(parsedLink.seat, 4);

const noNames = core.parsePlayerLink('?code=7319-6M3');
assert.deepEqual(noNames.teamNames, { A: '', B: '' });
assert.equal(noNames.seat, null);

const badCode = core.parsePlayerLink('?code=0000-0Z0&a=Сині');
assert.equal(badCode.codeObj, null, 'broken code in link is ignored, not fatal');
assert.equal(badCode.teamNames.A, 'Сині');

// --- фаза ведучого їде у посиланні: телефони підхоплюють темп ведучого -------
assert.deepEqual(core.SESSION_PHASES, ['lobby', 'distribute', 'interrogateA', 'interrogateB', 'guessing', 'result']);
const phaseLink = core.buildPlayerLink('https://eyr1on.github.io/svidky/', { seed: 7319, players: 6, difficulty: 'M' }, { A: 'Сині', B: 'Червоні' }, null, { phase: 'interrogateA' });
const parsedPhase = core.parsePlayerLink(new URL(phaseLink).search);
assert.equal(parsedPhase.phase, 'interrogateA');
assert.equal(core.parsePlayerLink('?code=7319-6M3').phase, null);
assert.equal(core.parsePlayerLink('?code=7319-6M3&phase=bogus').phase, null, 'unknown phase in link is ignored');
assert.equal(core.parsePlayerLink('?code=7319-6M3&phase=result').phase, 'result');
assert.equal(core.parsePlayerLink('?code=7319-6M3&phase=lobby').phase, 'lobby');

// --- live-кімната Cloudflare: room + player token їдуть у посиланні ----------
const liveLink = core.buildPlayerLink('https://svidky.example.workers.dev/', { seed: 7319, players: 6, difficulty: 'M' }, { A: 'Сині', B: 'Червоні' }, null, { phase: 'guessing', room: 'a1b2c3d4e5f6a1b2', playerToken: 'tokenplayer123456' });
const parsedLive = core.parsePlayerLink(new URL(liveLink).search);
assert.equal(parsedLive.phase, 'guessing');
assert.equal(parsedLive.room, 'a1b2c3d4e5f6a1b2');
assert.equal(parsedLive.playerToken, 'tokenplayer123456');
const noLive = core.parsePlayerLink('?code=7319-6M3');
assert.equal(noLive.room, null);
assert.equal(noLive.playerToken, null);

// --- явний склад команд: місця не зобов'язані йти підряд ---------------------
const rosterRound = core.generateRound(
  { seed: 7319, players: 4, difficulty: 'M' },
  1,
  DATA,
  { A: [2, 5], B: [1, 4, 6] },
);
assert.deepEqual(rosterRound.teams, { A: [2, 5], B: [1, 4, 6] });
assert.equal(rosterRound.activeTeam.id, 'A');
for (const seat of [2, 5, 1, 4, 6]) {
  assert.ok((rosterRound.fragmentsBySeat[seat] || []).length >= 1, `roster seat ${seat} must hold a fragment`);
}
for (const [team, seats] of Object.entries(rosterRound.teams)) {
  const texts = seats.flatMap((s) => rosterRound.fragmentsBySeat[s].map((f) => f.text));
  assert.equal(new Set(texts).size, texts.length, `team ${team} fragments must be unique within the team`);
}
const rosterRound2 = core.generateRound(
  { seed: 7319, players: 4, difficulty: 'M' },
  2,
  DATA,
  { A: [2, 5], B: [1, 4, 6] },
);
assert.ok((rosterRound2.fragmentsBySeat[1] || []).length >= 1, 'round 2 deals to team B roster seats');
assert.ok((rosterRound2.fragmentsBySeat[2] || []).length >= 1, 'round 2 also deals to team A (parallel investigation)');
assert.ok(core.DIFFICULTIES.L.studySeconds > core.DIFFICULTIES.X.studySeconds);

// --- короткий код кімнати: 6 однозначних символів, з нього все відновлюється ---
const roomCode = core.makeRoomCode({ seed: 424242, players: 8, difficulty: 'S' });
assert.match(roomCode, /^[A-HJ-NP-Z2-9]{6}$/, 'room code is six unambiguous chars: ' + roomCode);
assert.deepEqual(core.parseRoomCode(roomCode), { seed: 424242, players: 8, difficulty: 'S', code: roomCode });
assert.deepEqual(core.parseRoomCode(roomCode.toLowerCase()), { seed: 424242, players: 8, difficulty: 'S', code: roomCode });
assert.throws(() => core.parseRoomCode('AAAAAA'), /checksum/i);
assert.throws(() => core.parseRoomCode('AOIL01'), /format/i);
const codeLink = core.buildPlayerLink('https://svidky.example.workers.dev/', { seed: 424242, players: 8, difficulty: 'S' }, { A: 'Сині', B: 'Червоні' }, null, { roomCode: roomCode });
assert.ok(new URL(codeLink).searchParams.get('code') === roomCode, 'invite link carries the short room code');
assert.equal(core.parsePlayerLink(new URL(codeLink).search).roomCode, roomCode);
assert.deepEqual(core.parsePlayerLink(new URL(codeLink).search).codeObj, { seed: 424242, players: 8, difficulty: 'S' });

// --- хеш рівня і спроби генерації (анти-повтор для знайомих гравців) ----------
const attempt0 = core.generateRound({ seed: 4643, players: 4, difficulty: 'M' }, 1, DATA, undefined, 0);
const attempt1 = core.generateRound({ seed: 4643, players: 4, difficulty: 'M' }, 1, DATA, undefined, 1);
assert.equal(core.levelHash(attempt0.answer), core.levelHash(attempt0.answer), 'level hash is stable');
assert.notEqual(core.levelHash(attempt0.answer), core.levelHash(attempt1.answer), 'next attempt is a different case');
assert.match(core.levelHash(attempt0.answer), /^[0-9a-f]+$/);
assert.deepEqual(
  core.generateRound({ seed: 4643, players: 4, difficulty: 'M' }, 1, DATA, undefined, 0).answer,
  attempt0.answer,
  'attempt 0 is deterministic',
);

console.log(`core.test.js OK — distinct sampled cases: ${triples.size}, sample code: ${code}`);
