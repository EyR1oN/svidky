import { one } from './common.mjs';
import { variants, modifiers } from '../../../public/assets/exchange-config.js';
export { variants, modifiers };
// Title, effect, optional target, charges.
export const roles = {
  insider: ['Інсайдер', 'Отримати ще два документи біржі.', null, 2],
  press: [
    'Журналіст',
    'Дізнатися сумарний вплив трьох документів на товар.',
    'asset',
    2,
  ],
  banker: [
    'Банкір',
    'Позичити 400 ◉ без відсотків. Борг віднімається від капіталу.',
  ],
  rich: ['Олігарх', 'На старті отримуєш додаткові 50 ◉.', null, 0],
  bluff: [
    'Піарник',
    'Запустити публічну чутку з обраним напрямом. Вона впливає лише на рішення людей.',
    'bluff',
    2,
  ],
  shield: [
    'Страхувальник',
    'Компенсація падіння одного товару до 180 ◉ за раунд.',
    'asset',
    2,
  ],
  analyst: [
    'Аналітик',
    'Бачити поточну різницю між купівлею і продажем до закриття торгів.',
    'flow',
    2,
  ],
  monopoly: [
    'Монополіст',
    '+120 ◉, якщо на закритті в тебе найбільше одиниць обраного товару без нічиєї.',
    'asset',
  ],
  spy: [
    'Шпигун',
    'Підглянути портфель суперника, без поточних заявок.',
    'rival',
    2,
  ],
  economist: [
    'Економіст',
    'Дізнатися глобальну подію й точний відсоток цього раунду.',
    null,
    2,
  ],
  oracle: ['Оракул', 'Дізнатися, де сума впливів новин найбільша.'],
  skeptic: ['Скептик', 'Дізнатися, де сума впливів новин найменша.', null, 2],
  sponsor: ['Спонсор', 'Отримати 50 ◉ для торгів.'],
  scout: [
    'Розвідник',
    'Побачити напрям новин для обох товарів категорії.',
    'asset',
  ],
  broker: [
    'Брокер',
    'Повернути 5% від обсягу угод цього раунду, до 70 ◉.',
    null,
    2,
  ],
  dividend: [
    'Акціонер',
    '+15 ◉ за кожну позицію портфеля після торгів, до 90 ◉.',
    null,
    2,
  ],
  bear: [
    'Ведмідь',
    '+50 ◉, якщо обраний товар подешевшає. Володіти ним не обов’язково.',
    'asset',
    2,
  ],
  bull: ['Бик', '+50 ◉, якщо обраний товар подорожчає.', 'asset', 2],
  mirror: [
    'Копіювальник',
    'Отримати копію приватних документів суперника.',
    'rival',
    2,
  ],
  collector: [
    'Колекціонер',
    'Отримати одну одиницю найдешевшого товару.',
    null,
    2,
  ],
};

// Actionable private news can now also earn a recommendation payout.
// Reserve trading stipends for powers without a direct price forecast.
export const tradeGrants = {
  bluff: 25,
  analyst: 25,
  spy: 25,
  economist: 15,
  banker: 20,
  monopoly: 20,
  shield: 20,
  scout: 10,
  oracle: 15,
};
for (const [key, amount] of Object.entries(tradeGrants))
  roles[key][1] += ` Ще +${amount} ◉ за угоду в раунді застосування.`;

// Twenty goal families, each with four different contracts. Conditions are
// evaluated against the final book, before any secret bonuses are awarded.
const goals = [
  (n, a) => [
    `Зберегти від ${[450, 600, 750, 900][n]} ◉ готівкою після вирахування боргів`,
    a.cash - a.debt >= [450, 600, 750, 900][n],
  ],
  (n, a) => [
    `Залишити не більше ${[40, 80, 120, 160][n]} ◉ готівкою`,
    a.cash <= [40, 80, 120, 160][n],
  ],
  (n, a) => [
    `Тримати щонайменше ${n + 3} різних активів`,
    a.stock.filter(Boolean).length >= n + 3,
  ],
  (n, a) => [
    `Завершити рівно з ${n + 1} видами активів`,
    a.stock.filter(Boolean).length === n + 1,
  ],
  (n, a) => [
    `Купити від ${[4, 6, 8, 10][n]} одиниць за гру`,
    a.bought >= [4, 6, 8, 10][n],
  ],
  (n, a) => [`Продати від ${n + 1} од. за гру`, a.sold >= n + 1],
  (n, a) => [
    `Здійснити угоди на суму від ${[600, 850, 1100, 1400][n]} ◉`,
    a.volume >= [600, 850, 1100, 1400][n],
  ],
  (n, a) => [
    `Зібрати від ${n + 3} од. одного активу`,
    Math.max(...a.stock) >= n + 3,
  ],
  (n, a, m) => [
    `Тримати обидва товари: ${m.assets[n * 2].category}`,
    !!(a.stock[n * 2] && a.stock[n * 2 + 1]),
  ],
  (n, a, m) => [
    `Мати від 2 од. «${m.assets[n * 2].name}»`,
    a.stock[n * 2] >= 2,
  ],
  (n, a, m) => [
    `Мати від 3 од. «${m.assets[n * 2 + 1].name}»`,
    a.stock[n * 2 + 1] >= 3,
  ],
  (n, a, m) => [
    `Вкласти від 150 ◉ у сектор «${m.assets[n * 2].category}»`,
    [n * 2, n * 2 + 1].reduce(
      (s, i) => s + a.stock[i] * m.assets[i].price,
      0,
    ) >= 150,
  ],
  (n, a, m) => [
    `Володіти одним із ${n + 1} найдорожчих активів`,
    m.assets.some(
      (x, i) =>
        a.stock[i] && m.assets.filter((y) => y.price > x.price).length <= n,
    ),
  ],
  (n, a, m) => [
    `Володіти одним із ${n + 1} найдешевших активів`,
    m.assets.some(
      (x, i) =>
        a.stock[i] && m.assets.filter((y) => y.price < x.price).length <= n,
    ),
  ],
  (n, a) => [
    `Мати хоча б один раунд із приростом від ${[30, 50, 70, 90][n]} ◉`,
    a.best >= [30, 50, 70, 90][n],
  ],
  (n, a) => [
    `Завершити з товарами на суму від ${[300, 450, 600, 750][n]} ◉`,
    a.value - a.cash + a.debt >= [300, 450, 600, 750][n],
  ],
  (n, a) => [
    `Перевершити стартовий капітал на ${[25, 50, 75, 100][n]} ◉`,
    a.value - a.line[0] >= [25, 50, 75, 100][n],
  ],
  (n, a, m) => [
    `Тримати товари з ${n + 1} або більше категорій`,
    new Set(m.assets.filter((_, i) => a.stock[i]).map((x) => x.category))
      .size >=
      n + 1,
  ],
  (n, a) => [`Здійснити принаймні ${n + 3} угоди за гру`, a.trades >= n + 3],
  (n, a, m) => [
    `Тримати більше одиниць «${m.assets[n * 2].name}», ніж будь-який суперник`,
    leader(m, a, n * 2),
  ],
];
export function leader(m, a, i) {
  return (
    a.stock[i] > 0 &&
    m.accounts.every((b) => b === a || b.departed || b.stock[i] < a.stock[i])
  );
}
export const contracts = goals.flatMap((_, i) =>
  [0, 1, 2, 3].map((n) => 4 * i + n),
);
export function goal(a, m) {
  const family = Math.floor(a.contract / 4),
    level = a.contract % 4;
  const [text, met] = goals[family](level, a, m);
  const easy = [0, 4, 6, 7, 17, 18].includes(family);
  const hard = [1, 3, 11, 16, 19].includes(family);
  const bonus = easy ? 100 : hard ? 200 : 150;
  return {
    text: `${text} · Необхідно угод за гру: 2 або більше`,
    met: met && a.trades >= 2,
    bonus: bonus * (m.modifier === 'prize' ? 2 : 1),
  };
}
export function settings(config) {
  const { variant = 'classic', modifier = 'plain' } = config;
  if (
    typeof variant !== 'string' ||
    !Object.hasOwn(variants, variant) ||
    typeof modifier !== 'string' ||
    (modifier !== 'random' && !Object.hasOwn(modifiers, modifier))
  )
    throw Error('Невідомий режим біржі.');
  return { variant, modifier, ...(variant === 'blitz' ? { rounds: 5 } : {}) };
}
export function chooseModifier(key) {
  return key === 'random' ? one(Object.keys(modifiers).slice(1)) : key;
}
