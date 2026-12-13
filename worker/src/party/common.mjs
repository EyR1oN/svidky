import { shuffle } from '../cases.mjs';
export { shuffle };
export function check(ok, message = 'Ця дія зараз недоступна.') {
  if (!ok) throw Error(message);
}
export const one = (list) => list[Math.floor(Math.random() * list.length)];
// A shuffled ring gives everyone both parts, including groups of odd size.
export function pickSpeakers(g, people) {
  const ids = people.map((p) => p.number);
  const previous = g.stats?.members;
  if (
    !previous ||
    previous.length !== ids.length ||
    ids.some((id, i) => id !== previous[i])
  ) {
    g.stats = { members: ids, queue: [] };
  }
  if (!g.stats.queue.length) {
    const ring = shuffle(ids);
    g.stats.queue = shuffle(
      ring.map((id, i) => [id, ring[(i + 1) % ring.length]]),
    );
  }
  return g.stats.queue.pop();
}
// A separate bag per room and content type. Persist only indexes for future draws.
export function draw(g, key, list) {
  if (!g.bags[key]?.length) g.bags[key] = shuffle([...list.keys()]);
  return list[g.bags[key].pop()];
}
export function phase(g, name, now, seconds = 0) {
  g.phase = name;
  g.turn++;
  g.timer = seconds ? { end: now + seconds * 1000 } : null;
}
export function result(g) {
  // This is the board at the moment the host revealed the result, not the
  // live lobby. Leaving the page later must not change the winner.
  g.session.standings = standings(g);
  phase(g, 'result');
}
export function standings(g) {
  const playing = new Set(g.session.people.map((p) => p.number));
  return g.players
    .filter((p) => playing.has(p.number) || Object.hasOwn(g.points, p.number))
    .map(({ number, nick }) => ({ number, nick }));
}
export function award(g, number, value) {
  g.points[number] = (g.points[number] || 0) + value;
}
export function writing(value, max) {
  check(typeof value === 'string', 'Введи текст.');
  const text = value
    .normalize()
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\s]+/gu,
      ' ',
    )
    .trim();
  check(text && text.length <= max, `Введи від 1 до ${max} символів.`);
  return text;
}
