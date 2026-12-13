import {
  shuffle,
  check,
  phase,
  result,
  draw,
  award,
  writing,
} from './common.mjs';
import { rooms, personas, adjectives, nouns } from './chat-cards.mjs';

function scenario(g) {
  const i = draw(
    g,
    'chatRooms',
    rooms.map((_, i) => i),
  );
  const [title, ...topics] = rooms[i];
  return { title, topic: draw(g, `topics${i}`, topics) };
}
export const chat = {
  min: 3,
  max: 16,
  adjust(g, r, { side, slot, value }) {
    const owner = r.owners[slot];
    check(
      side === 0 && Number.isInteger(slot) && owner?.hidden,
      'Бонусу за маскування немає.',
    );
    if (!!owner.revoked === !value) return;
    owner.revoked = !value;
    award(g, owner.number, value ? 2 : -2);
  },
  start(g, r, now) {
    const first = shuffle(adjectives),
      second = shuffle(nouns);
    const profiles = r.people.map(() => `${first.pop()} ${second.pop()}`);
    const used = new Set();
    const owners = shuffle(r.people).map(({ number }) => {
      let persona;
      do persona = draw(g, 'personas', personas);
      while (used.has(persona));
      used.add(persona);
      return { number, persona };
    });
    Object.assign(r, scenario(g), {
      profiles,
      owners,
      answers: {},
      messages: [],
      last: {},
    });
    phase(g, 'chatting', now, 180);
  },
  act(g, r, id, m, now) {
    const alias = r.owners.findIndex((x) => x.number === id);
    if (id && g.phase === 'chatting') {
      check(
        m.type === 'say' && g.timer?.end > now,
        'Чат призупинено або час вийшов.',
      );
      check(
        r.last[id] === undefined || now - r.last[id] >= 700,
        'Зачекай секунду.',
      );
      const text = writing(m.text, 240);
      const owner = r.owners[alias];
      owner.posts = (owner.posts || 0) + 1;
      owner.chars = (owner.chars || 0) + [...text.replace(/\s/gu, '')].length;
      r.messages.push({ alias, text });
      if (r.messages.length > 120) r.messages.shift();
      r.last[id] = now;
      return;
    }
    if (id) {
      check(g.phase === 'unmask' && m.type === 'unmask' && !r.answers[id]);
      const choices = r.owners.map((_, i) => (i === alias ? id : m['p' + i]));
      check(
        !Object.hasOwn(m, 'p' + alias) &&
          choices.every(
            (n, i) =>
              i === alias || r.people.some((p) => String(p.number) === n),
          ) &&
          new Set(choices.map(Number)).size === choices.length,
        'Кожному профілю потрібен інший гравець.',
      );
      r.answers[id] = choices.map(Number);
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'chatting') return phase(g, 'unmask', now, 90);
    check(g.phase === 'unmask');
    for (const [i, owner] of r.owners.entries()) {
      const guesses = Object.entries(r.answers).filter(
        ([v]) => Number(v) !== owner.number,
      );
      owner.hits = guesses.filter(([, p]) => p[i] === owner.number).length;
      owner.total = guesses.length;
      owner.hidden =
        owner.total > 0 &&
        owner.hits * 2 < owner.total &&
        (owner.posts || 0) >= 3 &&
        owner.chars >= 40;
      owner.correct =
        r.answers[owner.number]?.filter(
          (n, j) => i !== j && n === r.owners[j].number,
        ).length || 0;
      award(g, owner.number, owner.correct + (owner.hidden ? 2 : 0));
    }
    result(g);
  },
  view(g, r, id) {
    const { title, topic, profiles, messages } = r;
    const data = { title, topic, profiles, messages };
    const alias = r.owners.findIndex((x) => x.number === id);
    if (alias >= 0)
      Object.assign(data, {
        alias,
        persona: r.owners[alias].persona,
        posts: r.owners[alias].posts || 0,
        chars: r.owners[alias].chars || 0,
        sent: !!r.answers[id],
        myLast: r.last[id],
      });
    if (g.phase === 'unmask') data.count = Object.keys(r.answers).length;
    if (g.phase === 'result')
      Object.assign(data, { owners: r.owners, myMap: r.answers[id] });
    return data;
  },
};
