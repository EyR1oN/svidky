import test from 'node:test';
import assert from 'node:assert/strict';
import { modes } from '../worker/src/party/index.mjs';

function* deal(mode, rounds, size = 4) {
  const g = { bags: {}, turn: 0 };
  for (let i = 0; i < rounds; i++) {
    const r = { people: Array.from({length: size}, (_, j) => ({ number: j + 1, team: j % 2 })) };
    modes[mode].start(g, r, 0);
    yield r;
  }
}

function distinct(values, count) {
  assert.equal(values.length, count);
  assert.ok(values.every(x => typeof x === 'string' && x.trim() && x === x.trim()));
  assert.equal(new Set(values.map(x => x.toLowerCase())).size, count);
}

test('parasite: every seat in a 15 by 15 game gets a distinct mission', () => {
  const rounds = [...deal('parasite', 15, 15)];
  distinct(rounds.flatMap(r => Object.values(r.links).map(x => x.mission)), 225);
  distinct([...deal('parasite', 64)].map(r => r.topic), 64);
});

test('butterfly: every story has three steps, noise and two different traps', () => {
  const paths = [...deal('butterfly', 32)].flatMap(r => r.paths);
  distinct(paths.map(p => p.start), 64);
  for (const p of paths) distinct([p.start, ...p.truth, p.end, p.noise, ...p.traps], 8);
});

test('mind: every question offers six distinct answers', () => {
  const rounds = [...deal('mind', 120)];
  distinct(rounds.map(r => r.question), 120);
  for (const r of rounds) distinct(r.options, 6);
});

test('auction: each case has a reveal and evidence consistent with all six profiles', () => {
  const rounds = [...deal('auction', 72)];
  distinct(rounds.map(r => r.story), 72);
  distinct(rounds.map(r => r.why), 72);
  for (const r of rounds) {
    const {labels, sources} = modes.auction.view({phase:'bid'},r);
    distinct(labels, 5);
    distinct(sources, 5);
    distinct(r.suspects.map(p => p.name), 6);
    distinct(r.suspects.map(p => p.traits.join('|')), 6);
    for (const {slot, choices, label} of r.lots) {
      assert.equal(label, labels[slot]);
      distinct(choices, slot < 3 ? 3 : 2);
      for (const choice of choices)
        assert.equal(r.suspects.filter(p => p.traits[slot] === choice).length, 6 / choices.length);
    }
  }
});
