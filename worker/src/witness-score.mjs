import { check } from './party/common.mjs';

// The two awards are also independent flags. Stored results 0, 1 and 2
// keep their meaning; 3 credits both teams, never three points to one.
function verdict(row) {
  return (
    (row.own === row.correct ? 2 : 0) + (row.steal === row.correct ? 1 : 0)
  );
}

export function witnessCorrection(row, value) {
  check([null, 0, 1, 2, 3].includes(value), 'Перевір результат.');
  const points = value ?? verdict(row);
  check(!(points & 2) || row.own, 'Команда не обрала відповідь.');
  check(!(points & 1) || row.steal, 'Немає відповіді за справу суперників.');
  check((row.points ^ points) !== 3, 'Змінюй бали однієї команди за раз.');
  return points;
}

export function setPoints(g, team, row, points = verdict(row)) {
  const previous = row.points ?? 0;
  g.scores[team] += (points & 2) - (previous & 2);
  g.scores[1 - team] += (points & 1) - (previous & 1);
  row.points = points;
  row.adjusted = points !== verdict(row);
}
