import { shuffle } from '../cases.mjs';
export { shuffle };
export function check(ok, message = 'Ця дія зараз недоступна.') {
  if (!ok) throw Error(message);
}
export const one = (list) => list[Math.floor(Math.random() * list.length)];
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
  phase(g, 'result');
}
export function award(g, number, value) {
  g.points[number] = (g.points[number] || 0) + value;
}
