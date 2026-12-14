import {
  award,
  check,
  draw,
  one,
  phase,
  result,
  shuffle,
  writing,
} from './common.mjs';
import { prompts } from './mind-cards.mjs';

export const mind = {
  min: 3,
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    g.stats ??= {};
    const ids = r.people.map((p) => p.number);
    for (const id of ids) g.stats[id] ??= { turns: 0, readers: {} };
    const least = Math.min(...ids.map((id) => g.stats[id].turns));
    const ready = ids.filter((id) => g.stats[id].turns === least);
    r.focus = one(
      ready.length === 1 ? ready : ready.filter((id) => id !== g.previousFocus),
    );
    g.previousFocus = r.focus;
    const card = draw(
      g,
      'imitations',
      prompts,
      (c) =>
        !g.lastQuestions?.includes(c.stem) &&
        !g.lastMindScenes?.includes(c.scene),
    );
    g.lastMindScenes = [...(g.lastMindScenes || []), card.scene].slice(-12);
    g.lastQuestions = [...(g.lastQuestions || []), card.stem].slice(-15);
    Object.assign(r, { question: card.text, texts: {}, votes: {} });
    phase(g, 'compose', now, 60);
  },
  act(g, r, id, m, now) {
    if (id) {
      if (g.phase === 'compose') {
        check(m.type === 'imitate' && !r.texts[id]);
        r.texts[id] = writing(m.text, 140);
        return;
      }
      check(
        g.phase === 'recognize' &&
          m.type === 'recognize' &&
          id !== r.focus &&
          !r.votes[id],
      );
      check(typeof m.pick === 'string' && /^(0|[1-9]\d*)$/.test(m.pick));
      const author = r.authors[m.pick];
      check(author && author !== id, 'Обери чужу відповідь.');
      r.votes[id] = author;
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'compose') {
      const online = (n) => g.players.some((p) => p.number === n && p.online);
      const authors = Object.keys(r.texts).map(Number);
      check(
        m.force || r.texts[r.focus] || !online(r.focus),
        'Дочекайся справжньої відповіді.',
      );
      check(
        m.force ||
          authors.length >= 3 ||
          !r.texts[r.focus] ||
          !r.people.some((p) => online(p.number) && !r.texts[p.number]),
        'Потрібні хоча б дві підробки.',
      );
      r.authors = shuffle(authors);
      if (r.texts[r.focus] && authors.length >= 3)
        return phase(
          g,
          'recognize',
          now,
          g.shared ? Math.max(45, authors.length * 8) : 45,
        );
      r.skipped = true;
    } else check(g.phase === 'recognize');
    r.earned = Object.fromEntries(r.people.map((p) => [p.number, 0]));
    const stats = g.stats[r.focus];
    stats.turns++;
    for (const p of r.people) {
      const author = r.votes[p.number];
      if (!author) continue;
      const reader = (stats.readers[p.number] ??= {
        nick: p.nick,
        hits: 0,
        total: 0,
      });
      reader.total++;
      if (author === r.focus) {
        r.earned[p.number] += 2;
        reader.hits++;
      }
      r.earned[author]++;
    }
    for (const p of r.people) award(g, p.number, r.earned[p.number]);
    result(g);
  },
  view(g, r, id) {
    const writing = g.phase === 'compose';
    const entries = writing ? r.texts : r.votes;
    const data = {
      question: r.question,
      focus: r.focus,
      count: Object.keys(entries).length,
      sent: !!entries[id],
    };
    if (!writing) {
      data.ballot = r.authors.map((n) => r.texts[n]);
      if (id) data.own = r.authors.indexOf(id);
    }
    if (g.phase === 'result')
      Object.assign(data, {
        authors: r.authors,
        votes: r.votes,
        earned: r.earned,
        skipped: r.skipped,
        stats: g.stats,
      });
    return data;
  },
};
