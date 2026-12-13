import {
  check,
  phase,
  draw,
  result,
  pickSpeakers,
  writing,
} from './common.mjs';
import { categories, topics } from './debate-cards.mjs';
function newTopic(g) {
  const category = draw(g, 'debateTopics', categories);
  return draw(g, `debate:${category}`, topics[category]);
}
export const debate = {
  min: 3,
  start(g, r, now) {
    if (!g.stats) g.rounds = r.people.length * g.cycles;
    Object.assign(r, {
      speakers: pickSpeakers(g, r.people),
      topic: newTopic(g),
      proposals: [],
      ratings: {},
    });
    phase(g, 'pitch', now, 45);
  },
  act(g, r, id, m, now) {
    if (id) {
      if (g.phase === 'pitch' && m.type === 'propose') {
        check(!r.proposals.some((x) => x.id === id));
        const text = writing(m.text, 160);
        check(!r.proposals.some((x) => x.text === text), 'Ця тема вже є.');
        r.proposals.push({ id, text });
        return;
      }
      check(
        g.phase === 'rate' &&
          m.type === 'rate' &&
          !r.speakers.includes(id) &&
          !r.ratings[id],
      );
      const scores = ['idea0', 'case0', 'idea1', 'case1'].map((k) => {
        check(
          typeof m[k] === 'string' && /^[1-5]$/.test(m[k]),
          'Оціни обидва виступи за двома критеріями.',
        );
        return +m[k];
      });
      // Preserve the gap but don't let a juror suppress both competitors.
      for (const j of [0, 1]) {
        const lift = Math.max(0, (6 - scores[j] - scores[j + 2]) / 2);
        scores[j] += lift;
        scores[j + 2] += lift;
      }
      r.ratings[id] = scores;
      return;
    }
    if (g.phase === 'pitch' && m.type === 'reroll') {
      r.topic = newTopic(g);
      return;
    }
    if (g.phase === 'pitch' && m.type === 'choose') {
      const proposal = r.proposals.find((_, i) => String(i) === m.pick);
      check(proposal);
      r.topic = proposal.text;
    } else check(m.type === 'next');
    if (g.phase === 'pitch') return phase(g, 'speech1', now, 45);
    if (g.phase === 'speech1') return phase(g, 'speech2', now, 45);
    if (g.phase === 'speech2') return phase(g, 'rate', now, 45);
    check(g.phase === 'rate');
    const jury = Object.values(r.ratings);
    check(
      jury.length ||
        !r.people.some(
          (p) =>
            !r.speakers.includes(p.number) &&
            g.players.some((x) => x.online && x.number === p.number),
        ),
      'Зачекай хоча б на одну оцінку.',
    );
    r.averages = r.speakers.map((speaker, i) => {
      const values = [0, 1].map((j) =>
        jury.length
          ? Math.round(
              (10 * jury.reduce((sum, marks) => sum + marks[2 * i + j], 0)) /
                jury.length,
            ) / 10
          : 0,
      );
      g.points[speaker] =
        Math.round(((g.points[speaker] || 0) + values[0] + values[1]) * 10) /
        10;
      return values;
    });
    result(g);
  },
  view(g, r, id) {
    const data = { speakers: r.speakers, topic: r.topic };
    if (g.phase === 'pitch') {
      if (!id) data.proposals = r.proposals.map((x) => x.text);
      data.sent = r.proposals.some((x) => x.id === id);
    }
    if (g.phase === 'speech1' || g.phase === 'speech2')
      data.speaking = r.speakers[g.phase === 'speech1' ? 0 : 1];
    if (g.phase === 'rate' || g.phase === 'result')
      data.count = Object.keys(r.ratings).length;
    if (g.phase === 'rate') data.sent = !!r.ratings[id];
    if (g.phase === 'result') data.averages = r.averages;
    return data;
  },
};
