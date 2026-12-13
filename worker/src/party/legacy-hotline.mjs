import {
  shuffle,
  check,
  phase,
  result,
  award,
  pickSpeakers,
  record,
  freshDeck,
} from './common.mjs';
import { themes } from './hotline-cards.mjs';

// Rooms already in progress finish under their original rules.
const sides = ['caller', 'operator'];
const keys = (list) => [...list.keys()];

// Each block covers every theme on both ends, with no self-matches.
// Store indices in the room, not hundreds of cards in every snapshot.
function refill(g) {
  const decks = sides.map((side) => {
    const history = g.recent?.[side] ?? [];
    return themes.map((group, k) =>
      freshDeck(
        group,
        history.filter((i) => Math.floor(i / group.length) === k),
        (i) => k * group.length + i,
      ),
    );
  });
  const calls = [];
  for (let row = 0; row < themes[0].length; row++) {
    const groups = shuffle(keys(themes));
    for (const [i, left] of groups.entries()) {
      const right = groups[(i + 1) % groups.length];
      calls.push([
        [left, decks[0][left].pop()],
        [right, decks[1][right].pop()],
      ]);
    }
  }
  // The room pops from the end; play the freshest block first.
  return calls.reverse();
}

function ballot(side, [group, index]) {
  const near = shuffle(keys(themes[group]).filter((i) => i !== index)).slice(
    0,
    5,
  );
  return shuffle([
    themes[group][index][side].text,
    ...near.map((i) => themes[group][i][side].text),
  ]);
}

function score(g, r) {
  r.listenerVotes = r.people.filter(
    (p) => !r.speakers.includes(p.number) && r.answers[p.number],
  ).length;
  r.earned = {};
  r.hits = [0, 0];
  for (const p of r.people) {
    const part = r.speakers.indexOf(p.number);
    let earned = 0;
    for (const [i, key] of sides.entries()) {
      if (i === part || r.answers[p.number]?.[key] !== r.cards[key].text)
        continue;
      if (part === -1) r.hits[i]++;
      earned += part === -1 ? 1 : 2;
    }
    r.earned[p.number] = earned;
  }
  r.speakers.forEach((id, i) => {
    if (r.hits[i] * 2 > r.listenerVotes) r.earned[id]++;
  });
  for (const p of r.people) award(g, p.number, r.earned[p.number]);
  result(g);
}

export const hotline = {
  min: 3,
  adjust(g, r, { side, value }) {
    check(
      r.hits[side] * 2 > (r.listenerVotes ?? r.people.length - 2),
      'За цю роль немає бонусу.',
    );
    r.revoked ??= [false, false];
    if (r.revoked[side] === !value) return;
    const id = r.speakers[side],
      delta = value ? 1 : -1;
    r.revoked[side] = !value;
    r.earned[id] += delta;
    award(g, id, delta);
  },
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    r.speakers = pickSpeakers(g, r.people);
    if (!g.bags.calls?.length) g.bags.calls = refill(g);
    const pair = g.bags.calls.pop();
    r.cards = {};
    r.options = {};
    r.answers = {};
    sides.forEach((key, i) => {
      const [group, index] = pair[i];
      record(g, key, group * themes[group].length + index);
      r.cards[key] = themes[group][index][key];
      r.options[key] = ballot(key, pair[i]);
    });
    phase(g, 'ring', now);
  },
  act(g, r, id, m, now) {
    if (id) {
      check(g.phase === 'identify' && m.type === 'identify' && !r.answers[id]);
      const answer = {};
      for (const [i, key] of sides.entries()) {
        if (r.speakers[i] === id) {
          check(!Object.hasOwn(m, key));
          continue;
        }
        check(
          typeof m[key] === 'string' && /^[0-5]$/.test(m[key]),
          'Обери відповідь для кожної невідомої ролі.',
        );
        answer[key] = r.options[key][+m[key]];
      }
      r.answers[id] = answer;
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'ring') return phase(g, 'phone', now, 60);
    if (g.phase === 'phone') return phase(g, 'identify', now, 45);
    check(g.phase === 'identify');
    score(g, r);
  },
  view(g, r, id) {
    const data = { speakers: r.speakers };
    if (g.phase === 'result')
      return {
        ...data,
        reveal: r.cards,
        hits: r.hits,
        listenerVotes: r.listenerVotes,
        revoked: r.revoked ?? [false, false],
        earned: r.earned,
        ownGuess: r.answers[id],
      };
    const part = r.speakers.indexOf(id);
    if (part !== -1) data.secret = r.cards[sides[part]];
    if (g.phase === 'identify') {
      data.count = Object.keys(r.answers).length;
      if (r.people.some((p) => p.number === id)) {
        data.sent = !!r.answers[id];
        if (!data.sent)
          data.choices = Object.fromEntries(
            sides.flatMap((key, i) =>
              i === part ? [] : [[key, r.options[key]]],
            ),
          );
      }
    }
    return data;
  },
};
