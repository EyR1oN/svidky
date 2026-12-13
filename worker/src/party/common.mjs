import { shuffle } from '../cases.mjs';
export { shuffle };
export function check(ok, message = 'Ця дія зараз недоступна.') {
  if (!ok) throw Error(message);
}
export const one = (list) => list[Math.floor(Math.random() * list.length)];
// If a full ring is no longer possible, cover the least-played roles first.
function balancePair(stats, ids) {
  const turns = (id, slot) => stats.turns?.[id]?.[slot] ?? 0;
  const ranked = [0, 1].map((slot) =>
    shuffle(ids).sort((a, b) => turns(a, slot) - turns(b, slot)),
  );
  const [a, b] = ranked[0],
    [c, d] = ranked[1];
  // With two turns left in each role, avoid leaving the same person alone.
  if (
    a !== c &&
    b === d &&
    turns(a, 0) === turns(b, 0) &&
    turns(c, 1) === turns(d, 1)
  )
    return [b, c];
  if (a !== c) return [a, c];
  return turns(b, 0) - turns(a, 0) < turns(d, 1) - turns(c, 1)
    ? [b, c]
    : [a, d];
}
// A shuffled ring gives everyone both parts, including groups of odd size.
export function pickSpeakers(g, people) {
  const ids = people.map((p) => p.number);
  g.stats ??= { members: ids, queue: [] };
  const online = new Set(ids);
  if (g.stats.balancing) return balancePair(g.stats, ids);
  if (!g.stats.queue.length) {
    // Rotate opponents around a fixed seat (round-robin cycles). For odd
    // groups the first (n-1)/2 rings share no edges.
    const seats = (g.stats.seats ??= shuffle(g.stats.members));
    const offset = g.stats.cycle ?? 0;
    const ring = [seats[0]];
    for (let i = 0; i < seats.length - 1; i++) {
      const step = i % 2 ? -(i + 1) / 2 : i / 2;
      ring.push(
        seats[1 + ((offset + step + seats.length - 1) % (seats.length - 1))],
      );
    }
    g.stats.cycle = (offset + 1) % (seats.length - 1);
    g.stats.queue = shuffle(
      ring.map((id, i) => [id, ring[(i + 1) % ring.length]]),
    );
  }
  // Postpone unavailable pairs instead of throwing away the rest of the circle.
  const index = g.stats.queue.findLastIndex((pair) =>
    pair.every((id) => online.has(id)),
  );
  if (index >= 0 && ids.every((id) => g.stats.members.includes(id)))
    return g.stats.queue.splice(index, 1)[0];
  g.stats.balancing = true;
  return balancePair(g.stats, ids);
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
export function freshDeck(list, history = [], id = (i) => i) {
  const seen = new Set(history);
  // Draw unseen cards first. Hold the newest quarter back for half a
  // cycle, then mix them in so the same cards don't always come last.
  const latest = new Set(history.slice(-Math.ceil(list.length / 4)));
  const fresh = [],
    older = [],
    held = [];
  for (const i of shuffle([...list.keys()])) {
    if (!seen.has(id(i))) fresh.push(i);
    else if (latest.has(id(i))) held.push(i);
    else older.push(i);
  }
  const early = older.splice(
    0,
    Math.max(0, Math.ceil(list.length / 2) - fresh.length),
  );
  return [...shuffle([...held, ...older]), ...early, ...fresh];
}
export function record(g, key, index) {
  const recent = (g.recent ??= {});
  recent[key] = [...(recent[key] || []).filter((id) => id !== index), index];
  if (!g.session) return;
  const indices = ((g.session.drawn ??= {})[key] ??= []);
  if (!indices.includes(index)) indices.push(index);
}
export function draw(g, key, list, prefer) {
  if (!g.bags[key]?.length) {
    g.bags[key] = freshDeck(list, g.recent?.[key]);
  }
  const bag = g.bags[key];
  const seen = prefer ? new Set(g.recent?.[key]) : null;
  const position = prefer
    ? bag.findLastIndex((index) => !seen.has(index) && prefer(list[index]))
    : -1;
  const index = position < 0 ? bag.pop() : bag.splice(position, 1)[0];
  record(g, key, index);
  return list[index];
}
export function phase(g, name, now, seconds = 0) {
  g.phase = name;
  g.turn++;
  g.timer = seconds ? { end: now + seconds * 1000 } : null;
}
export function result(g) {
  if (g.session.speakers && g.stats?.queue) {
    const turns = (g.stats.turns ??= {});
    g.session.speakers.forEach((id, slot) => {
      const counts = (turns[id] ??= [0, 0]);
      counts[slot]++;
    });
  }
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
// A split audience is ideal. With just two judges, a split is one of two.
export function performance(hits, total) {
  if (!hits) return 0;
  return hits < total && (hits * 2 > total || total === 2) ? 4 : 1;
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
