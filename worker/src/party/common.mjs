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
    // Rotate opponents around a fixed seat (round-robin cycles). For odd
    // groups the first (n-1)/2 rings share no edges.
    const seats = (g.stats.seats ??= shuffle(ids));
    const offset = g.stats.cycle ?? 0;
    const ring = [seats[0]];
    for (let i = 0; i < ids.length - 1; i++) {
      const step = i % 2 ? -(i + 1) / 2 : i / 2;
      ring.push(
        seats[1 + ((offset + step + ids.length - 1) % (ids.length - 1))],
      );
    }
    g.stats.cycle = (offset + 1) % (ids.length - 1);
    g.stats.queue = shuffle(
      ring.map((id, i) => [id, ring[(i + 1) % ring.length]]),
    );
  }
  return g.stats.queue.pop();
}
// Merge bounded lists of deck indices, never arbitrary browser keys into game state.
export function remember(g, history) {
  if (!history || typeof history !== 'object' || Array.isArray(history)) return;
  const recent = (g.recent ??= {});
  for (const [key, ids] of Object.entries(history)) {
    if (
      !/^[\p{L}\d :’_-]{1,50}$/u.test(key) ||
      key in Object.prototype ||
      !Array.isArray(ids)
    )
      continue;
    if (!Object.hasOwn(recent, key) && Object.keys(recent).length >= 64)
      continue;
    recent[key] = [
      ...new Set([
        ...(recent[key] || []),
        ...ids.filter((i) => Number.isInteger(i) && i >= 0 && i < 3000),
      ]),
    ].slice(-2000);
  }
}
function freshDeck(g, key, list) {
  const bag = shuffle([...list.keys()]);
  const seen = new Map(g.recent?.[key]?.map((id, i) => [id, i + 1]));
  return bag.sort((a, b) => (seen.get(b) || 0) - (seen.get(a) || 0));
}
export function record(g, key, index) {
  if (!g.session) return;
  const indices = ((g.session.drawn ??= {})[key] ??= []);
  if (!indices.includes(index)) indices.push(index);
}
export function draw(g, key, list, prefer) {
  if (!g.bags[key]?.length) {
    g.bags[key] = freshDeck(g, key, list);
    if (g.recent && !prefer) delete g.recent[key];
  }
  const bag = g.bags[key];
  const seen = prefer ? new Set(g.recent?.[key]) : null;
  const position = prefer
    ? bag.findLastIndex((index) => !seen.has(index) && prefer(list[index]))
    : -1;
  const index = position < 0 ? bag.pop() : bag.splice(position, 1)[0];
  if (!bag.length && g.recent) delete g.recent[key];
  record(g, key, index);
  return list[index];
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
