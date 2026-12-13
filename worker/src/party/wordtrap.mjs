import {
  award,
  check,
  draw,
  phase,
  pickSpeakers,
  result,
  writing,
} from './common.mjs';
import { words } from './wordtrap-words.mjs';

function key(text) {
  return text
    .toLowerCase()
    .replace(/['’ʼ`\u0300\u0301]/gu, '')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();
}

function review(g, r, now) {
  // Keep the existing wire format, but each mark belongs to one player.
  r.groups = Object.entries(r.traps).map(([id, text]) => ({
    text,
    authors: [Number(id)],
    hit: !!r.reports[id],
  }));
  phase(g, 'checkWords', now);
}

function settle(g, r, guessed) {
  const hit = new Set(
    r.groups.filter((group) => group.hit).flatMap((group) => group.authors),
  );
  r.outcome = hit.size ? 'trap' : guessed ? 'pair' : 'pass';
  r.earned = {};
  for (const { number } of r.people) {
    let points = 0;
    if (r.outcome === 'pair' && r.speakers.includes(number)) points = 2;
    if (r.outcome === 'trap' && r.traps[number])
      points = hit.has(number) ? 2 : 1;
    r.earned[number] = points;
    award(g, number, points);
  }
  result(g);
}

export const wordtrap = {
  min: 3,
  migrate(r) {
    // Preserve a ruling already shown in an open review, then let the host
    // correct each entry separately. Never rewrite completed scores.
    r.groups = r.groups.flatMap(({ authors, hit }) =>
      authors.map((id) => ({
        text: r.traps[id],
        authors: [id],
        hit,
      })),
    );
  },
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    r.speakers = pickSpeakers(g, r.people);
    r.word = draw(g, 'trapWords', words);
    r.traps = {};
    r.reports = {};
    phase(g, 'planting', now, 40);
  },
  act(g, r, id, m, now) {
    if (id) {
      check(!r.speakers.includes(id), 'Пастки готують лише слухачі.');
      if (g.phase === 'planting' && m.type === 'plant') {
        const text = writing(m.text, 60);
        const normalized = key(text);
        check(
          /\p{L}/u.test(normalized) &&
            normalized.replaceAll(' ', '').length >= 2,
          'Введи слово або коротку фразу.',
        );
        check(
          !` ${normalized} `.includes(` ${key(r.word)} `),
          'Не можна використовувати саму відповідь.',
        );
        r.traps[id] = text;
        return;
      }
      if (g.phase === 'inspectTraps' && m.type === 'exclude') {
        check(
          Number.isInteger(m.number) &&
            Object.hasOwn(r.traps, m.number) &&
            typeof m.removed === 'boolean',
        );
        // Keep each author's entry separate, including identical words.
        if (m.removed) r.removals[m.number] ??= id;
        else delete r.removals[m.number];
        return;
      }
      check(
        g.phase === 'explaining' &&
          m.type === 'heard' &&
          r.traps[id] &&
          typeof m.hit === 'boolean',
      );
      r.reports[id] = m.hit;
      return;
    }
    if (g.phase === 'planting' && m.type === 'next') {
      check(Object.keys(r.traps).length, 'Потрібна хоча б одна пастка.');
      r.removals = {};
      return phase(g, 'inspectTraps', now, 30);
    }
    if (g.phase === 'inspectTraps' && m.type === 'next') {
      check(
        r.speakers.every((n) =>
          g.players.some((p) => p.number === n && p.online),
        ),
        'Дочекайся обох співрозмовників або переграй раунд.',
      );
      // Only the remaining entries can be reported, confirmed or scored.
      for (const number of Object.keys(r.removals)) delete r.traps[number];
      return phase(g, 'explaining', now, 60);
    }
    if (g.phase === 'explaining' && m.type === 'next') return review(g, r, now);
    check(g.phase === 'checkWords');
    if (m.type === 'mark') {
      const group = r.groups.find((x) => x.authors.includes(m.number));
      check(group && typeof m.hit === 'boolean');
      group.hit = m.hit;
      return;
    }
    check(m.type === 'rule' && typeof m.guessed === 'boolean');
    settle(g, r, m.guessed);
  },
  view(g, r, id) {
    const data = { speakers: r.speakers };
    if (g.phase === 'checkWords' || g.phase === 'result') {
      return {
        ...data,
        word: r.word,
        groups: r.groups,
        outcome: r.outcome,
        earned: r.earned,
      };
    }
    data.count = Object.keys(r.traps).length;
    if (g.phase === 'inspectTraps') {
      data.removedCount = Object.keys(r.removals).length;
      data.count -= data.removedCount;
      if (id && !r.speakers.includes(id)) {
        data.entries = Object.entries(r.traps).map(([number, text]) => ({
          number: Number(number),
          text,
          removedBy: r.removals[number],
        }));
      }
    }
    if (id && id !== r.speakers[1]) {
      data.word = r.word;
      if (r.removals?.[id]) data.removed = true;
      if (r.traps[id]) {
        data.mine = r.traps[id];
        data.hit = !!r.reports[id];
      }
    }
    // Only the shared screen gets the alert count, never the text or author.
    if (!id && g.phase === 'explaining')
      data.alerts = Object.values(r.reports).filter(Boolean).length;
    return data;
  },
};
