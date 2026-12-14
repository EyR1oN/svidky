import {
  check,
  award,
  phase,
  draw,
  result,
  pickSpeakers,
  writing,
  shuffle,
} from './common.mjs';
import { categories, topics } from './debate-cards.mjs';
function newTopic(g) {
  const category = draw(g, 'motions', categories);
  return draw(g, `motion:${category}`, topics[category]);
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
    phase(g, 'pitch', now);
  },
  act(g, r, id, m, now) {
    if (id) {
      if (g.phase === 'pitch' && m.type === 'propose') {
        check(!r.proposals.some((x) => x.id === id));
        const text = writing(m.text, 160);
        check(
          ![r.topic, ...r.proposals.map((x) => x.text)].some(
            (topic) => topic.toLowerCase() === text.toLowerCase(),
          ),
          'Ця тема вже є.',
        );
        r.proposals.push({ id, text });
        // A vote for the only option is not a vote against a later proposal.
        if (g.shared) r.topicVotes = {};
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
    if (g.phase === 'pitch') {
      r.sides = shuffle(['За', 'Проти']);
      return phase(g, 'discussion', now);
    }
    if (['discussion', 'speech1', 'speech2'].includes(g.phase))
      return phase(g, 'rate', now, 45);
    check(g.phase === 'rate');
    const jury = Object.values(r.ratings);
    check(
      m.force ||
        jury.length ||
        !r.people.some(
          (p) =>
            !r.speakers.includes(p.number) &&
            g.players.some((x) => x.online && x.number === p.number),
        ),
      'Зачекай хоча б на одну оцінку.',
    );
    const totals = r.speakers.map((_, i) =>
      [0, 1].map((j) => jury.reduce((sum, marks) => sum + marks[2 * i + j], 0)),
    );
    r.averages = totals.map((values) =>
      values.map((sum) =>
        jury.length ? Math.round((10 * sum) / jury.length) / 10 : 0,
      ),
    );
    // Compare exact sums before rounding the averages for display.
    r.criteria = r.speakers.map((speaker, i) => {
      const points = totals[i].map((sum, j) =>
        jury.length ? 1 + Math.sign(sum - totals[1 - i][j]) : 0,
      );
      award(g, speaker, points[0] + points[1]);
      return points;
    });
    result(g);
  },
  view(g, r, id) {
    const data = { speakers: r.speakers, topic: r.topic, sides: r.sides };
    if (g.phase === 'pitch') {
      if (!id) data.proposals = r.proposals.map((x) => x.text);
      data.sent = r.proposals.some((x) => x.id === id);
    }
    if (g.phase === 'rate' || g.phase === 'result')
      data.count = Object.keys(r.ratings).length;
    if (g.phase === 'rate') data.sent = !!r.ratings[id];
    if (g.phase === 'result')
      Object.assign(data, { averages: r.averages, criteria: r.criteria });
    return data;
  },
};
