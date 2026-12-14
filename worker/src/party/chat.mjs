import {
  shuffle,
  check,
  phase,
  result,
  draw,
  award,
  writing,
  performance,
} from './common.mjs';
import { rooms, personas, adjectives, nouns } from './chat-cards.mjs';

const active = (o) => o.posts >= 3 && o.chars >= 40;
const firstIndex = (r) => (r.sequence ?? r.messages.length) - r.messages.length;
function react(r, id, alias, m) {
  const likes = (r.likes[id] ??= []);
  const previous = likes.findIndex((x) => x.index === m.index);
  check(Number.isInteger(m.index) && typeof m.on === 'boolean');
  if (!m.on) {
    if (previous >= 0) likes.splice(previous, 1);
    return;
  }
  if (previous >= 0) return;
  const msg = r.messages[m.index - firstIndex(r)];
  check(msg && msg.alias !== alias, 'Обери чуже повідомлення.');
  check(likes.length < 3, 'Уже є три реакції. Спочатку зніми одну.');
  // Keep the selected line even after it leaves the rolling chat window.
  likes.push({ ...msg, index: m.index });
}
function settle(g, r) {
  const roles = g.chatMode === 'roles';
  const applause = new Map();
  const fans = r.owners.map(() => new Set());
  for (const [voter, likes] of Object.entries(r.likes)) {
    for (const msg of likes) {
      fans[msg.alias].add(voter);
      if (!applause.has(msg.index))
        applause.set(msg.index, { ...msg, count: 0 });
      applause.get(msg.index).count++;
    }
  }
  const ranked = [...applause.values()].sort((a, b) => b.count - a.count);
  if (ranked.length && ranked[0].count !== ranked[1]?.count) r.best = ranked[0];
  const key = r.owners.map((o, i) =>
    roles ? r.choices[i].indexOf(o.persona) : o.number,
  );
  for (const [i, o] of r.owners.entries()) {
    const guesses = Object.entries(r.answers).filter(([n]) => +n !== o.number);
    o.hits = guesses.filter(([, p]) => p[i] === key[i]).length;
    o.total = guesses.length;
    o.correct =
      r.answers[o.number]?.filter((n, j) => i !== j && n === key[j]).length ??
      0;
    o.active = active(o);
    o.hidden = !roles && o.active && o.total > 0 && o.hits * 2 < o.total;
    o.performance = roles ? performance(o.hits, o.total) : o.hidden ? 2 : 0;
    o.laughs = fans[i].size;
    o.highlight = r.best?.alias === i ? 2 : 0;
    o.earned = o.active
      ? o.correct + o.performance + o.laughs + o.highlight
      : 0;
    award(g, o.number, o.earned);
  }
  result(g);
}
export const chat = {
  min: 3,
  max: 16,
  adjust(g, r, { side, slot, value }) {
    const o = r.owners[slot];
    check(
      side === 0 && Number.isInteger(slot) && o?.active && o.performance,
      'Немає бонусу за роль.',
    );
    if (!!o.revoked === !value) return;
    o.revoked = !value;
    const delta = value ? o.performance : -o.performance;
    o.earned += delta;
    award(g, o.number, delta);
  },
  start(g, r, now) {
    const [title, ...topics] = draw(g, 'chatScenes2', rooms);
    const topic = draw(
      g,
      `seed2:${rooms.findIndex((x) => x[0] === title)}`,
      topics,
    );
    const first = shuffle(adjectives),
      second = shuffle(nouns);
    const used = new Set();
    const roles = g.chatMode === 'roles';
    const owners = shuffle(r.people).map(({ number }) => {
      let persona;
      do persona = draw(g, 'personas2', personas);
      while (used.has(persona));
      used.add(persona);
      return { number, persona, posts: 0, chars: 0 };
    });
    const profiles = owners.map((o) =>
      roles
        ? r.people.find((p) => p.number === o.number).nick
        : `${first.pop()} ${second.pop()}`,
    );
    const choices = roles
      ? owners.map((o) => {
          const start = Math.floor(personas.indexOf(o.persona) / 10) * 10;
          return shuffle([
            o.persona,
            ...shuffle(
              personas.slice(start, start + 10).filter((x) => x !== o.persona),
            ).slice(0, 4),
          ]);
        })
      : null;
    Object.assign(r, {
      title,
      topic,
      owners,
      profiles,
      choices,
      likes: {},
      messages: [],
      sequence: 0,
      last: {},
      answers: {},
    });
    phase(g, 'chatting', now, (g.minutes ?? 3) * 60);
  },
  act(g, r, id, m, now) {
    const alias = r.owners.findIndex((o) => o.number === id);
    if (id && m.type === 'react') {
      check(
        ['chatting', 'unmask'].includes(g.phase) && !r.answers[id],
        'Вибір уже зафіксовано.',
      );
      return react(r, id, alias, m);
    }
    if (id && g.phase === 'chatting') {
      check(
        m.type === 'say' && g.timer?.end > now,
        'Чат призупинено або час вийшов.',
      );
      check(
        r.last[id] === undefined || now - r.last[id] >= 700,
        'Зачекай секунду.',
      );
      const text = writing(m.text, 240),
        o = r.owners[alias];
      o.posts = (o.posts || 0) + 1;
      o.chars = (o.chars || 0) + [...text.replace(/\s/gu, '')].length;
      r.sequence = (r.sequence ?? r.messages.length) + 1;
      r.messages.push({ alias, text });
      if (r.messages.length > 120) r.messages.shift();
      r.last[id] = now;
      return;
    }
    if (id) {
      check(
        g.phase === 'unmask' &&
          m.type === 'unmask' &&
          !r.answers[id] &&
          !Object.hasOwn(m, 'p' + alias),
      );
      const picks = r.owners.map((_, i) => {
        if (i === alias) return r.choices ? null : id;
        const v = m['p' + i];
        check(
          typeof v === 'string' &&
            (r.choices
              ? /^[0-4]$/.test(v)
              : r.people.some((p) => String(p.number) === v)),
          'Обери відповідь для кожного профілю.',
        );
        return +v;
      });
      if (!r.choices)
        check(
          new Set(picks).size === picks.length,
          'Кожному профілю потрібен інший гравець.',
        );
      r.answers[id] = picks;
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'chatting')
      return phase(
        g,
        'unmask',
        now,
        Math.max(
          90,
          g.shared ? (r.people.length - 1) * 20 : r.people.length * 12,
        ),
      );
    check(g.phase === 'unmask');
    settle(g, r);
  },
  view(g, r, id) {
    const { title, topic, profiles, messages } = r;
    const data = {
      title,
      topic,
      profiles,
      messages,
      sequence: r.sequence ?? messages.length,
    };
    const alias = r.owners.findIndex((o) => o.number === id);
    if (alias >= 0) {
      const o = r.owners[alias],
        likes = r.likes?.[id] ?? [];
      Object.assign(data, {
        alias,
        persona: o.persona,
        posts: o.posts || 0,
        chars: o.chars || 0,
        myLast: r.last[id],
        sent: !!r.answers[id],
        likes: likes.map((x) => x.index),
        older: likes.filter((x) => x.index < firstIndex(r)),
      });
      if (g.phase === 'unmask' && r.choices)
        data.choices = r.choices.map((list, i) => (i === alias ? null : list));
    }
    if (g.phase === 'unmask') data.count = Object.keys(r.answers).length;
    if (g.phase === 'result')
      Object.assign(data, {
        owners: r.owners,
        best: r.best,
        myMap: r.answers[id]?.map((v, i) => (r.choices ? r.choices[i][v] : v)),
      });
    return data;
  },
};
