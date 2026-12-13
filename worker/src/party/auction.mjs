import { check, draw, one, phase, result, shuffle } from './common.mjs';

const cases =
  `На відкритті музею оригінал картини замінили малюнком кота.|Оригінал сховали від протікання даху, а на порожню стіну повісили жарт.
У нічному експресі зникли всі чайні ложки.|Ложки стали реквізитом для таємного концерту в останньому вагоні.
На фіналі конкурсу замість переможця оголосили ім’я папуги.|На трибуні лежала картка з репетиції шоу тварин.
Хтось викупив увесь лід у приморському містечку.|У дворі готували крижану статую до річниці знайомства.
У редакції зникла перша шпальта ранкової газети.|Аркуш склали літачком для суперечки про дальність польоту.
Перед показом мод усі туфлі виявилися лівими.|Праві зібрали для рекламного фото й не повернули вчасно.
У планетарії сузір’я склалися в напис «Вибач».|Так намагалися помиритися після забутої річниці.
На ярмарку хтось підмінив цінники на вірші.|Замість грошей за покупки мали розповідати поезії.
З міської ратуші опівночі пролунало тринадцять ударів.|Зайвий удар записали для радіовистави, але увімкнули зовнішні колонки.
Хтось забрав із готелю всі таблички «Не турбувати».|Табличками виклали на газоні прохання дати місту поспати.
У залі аукціону старий чайник купили за мільйон.|Усередині було сховано перший рукопис знаменитої письменниці.
Із бібліотеки повернули книжку на сто років раніше дати видачі.|На штампі помилково прокрутили колесо століть.
На стадіоні табло показало рахунок завтрашнього матчу.|На великому екрані випадково відкрили прогноз із домашньої ліги.
На вокзалі оголосили посадку на поїзд до Місяця.|Нове оголошення для дитячої вистави почули всі платформи.
У кондитерській всі тістечка раптом стали синіми.|Звичайні вершки замінили кремом із чорниць.
На даху театру з’явився справжній човен.|Для вистави просто неба декорацію доставили на поверх вище.
З готельного холу зникло піаніно.|Інструмент перевезли до номера гостя для приватного концерту.
Перед прем’єрою всі квитки поміняли на запрошення до цирку.|Дві друкарські коробки поїхали за адресами одна одної.
На виставці роботів усі машини одночасно вклонилися.|Учасникам непомітно розіслали спільну програму привітання.
Місцеве радіо цілу годину транслювало муркотіння.|Студійний кіт заснув на кнопці прямого ефіру.
У сквері кожна лавка отримала власне ім’я.|Так перетворили парк на квест для випускників.
У порту хтось перейменував яхту на «Понеділок».|Власнику хотіли подарувати понеділок, на який приємно чекати.
У ресторані замість меню гостям принесли карти скарбів.|Шеф заховав десерт у дворі до запуску нового меню.
На терасі серед літа з’явився сніговик.|Це був рекламний макет із білої вати.
В ательє всі ґудзики розклали за нотами.|З різних розмірів склали партитуру для музичного кліпу.
У кінотеатрі замість титрів показали список покупок.|На флешці монтажера переплутали два текстові файли.
У парку на всі статуї вдягнули шарфи.|Це була нічна акція місцевого гуртка в’язання.
Під час балу хтось наповнив фонтан лимонадом.|Місто відкривало свято цитрусових на день пізніше, ніж планували.
На відкритті кав’ярні всі чашки мали однакове ім’я.|Бариста тренувався писати каліграфічно й переплутав стоси.
З оранжереї зник рідкісний кактус.|Його перевезли на побачення з єдиною квітучою рослиною того ж виду.
До міської ради надійшло п’ятсот однакових листівок.|До принтера потрапив увесь тираж привітань для мешканців.
З колекції антиквара зник єдиний годинник, що йшов назад.|Його позичили для зворотного відліку на фестивалі.
В аеропорту на стрічку виїхали тільки порожні валізи.|Ціла група випробовувала витривалість нових коліс.
На гастролях замість декорацій розпакували садові меблі.|Вантажівки переплутали однакові склади на сусідніх вулицях.
У шкільному музеї знайшли фото класу з майбутнього.|Випускники залишили колаж із прогнозом своїх професій.
У картинній галереї всі портрети повернули обличчям до стіни.|На зворотах полотен була друга, прихована виставка.`
    .split('\n')
    .map((row) => row.split('|'));

const names =
  'Аліса Богдан Віра Гліб Дана Єва Захар Іван Кіра Лев Марта Ніна Остап Павло Роман Соломія Тарас Уляна Федір Христина Ярина Мирон Назар Олеся'.split(
    ' ',
  );
const sources = [
  ['Запис камери', 'Одяг', 'Пальто', 'Худі', 'Куртка'],
  ['Банківська виписка', 'Покупка', 'Кава', 'Вода', 'Сік'],
  ['Свідок біля входу', 'Сумка', 'Рюкзак', 'Валіза', 'Без сумки'],
  ['Журнал дзвінків', 'Дзвінок', 'До 12:00', 'Після 12:00'],
  ['Експертиза слідів', 'Взуття', 'Кеди', 'Черевики'],
];
function makeCase() {
  // All six ordered pairs of distinct symbols: any two of the first
  // three attributes identify one person; a single lot never does.
  const rows = shuffle([
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ]);
  const people = shuffle(names)
    .slice(0, 6)
    .map((name) => ({ name, traits: [] }));
  const lots = sources.map(([source, label, ...values], i) => {
    const choices = shuffle(values);
    const indexes =
      i < 3 ? rows.map((row) => row[i]) : shuffle([0, 0, 0, 1, 1, 1]);
    people.forEach((p, j) => p.traits.push(choices[indexes[j]]));
    return { source, label, choices, slot: i };
  });
  return { people, lots: shuffle(lots) };
}
const teamOf = (r, id) => r.people.find((p) => p.number === id).team;
const truth = (r, lot) => r.suspects[r.culprit].traits[r.lots[lot].slot];
const winner = (r) => r.sales[r.lot]?.winner;
const numeric = (value, max) =>
  typeof value === 'string' &&
  /^(0|[1-9]\d{0,2})$/.test(value) &&
  Number(value) <= max;
function settle(r) {
  const bids = r.bids.map((team) => {
    const sorted = Object.values(team).sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) / 2)] || 0;
  });
  const w =
    Math.max(...bids) === 0
      ? null
      : bids[0] === bids[1]
        ? one([0, 1])
        : Number(bids[1] > bids[0]);
  r.sales.push({ winner: w, bids });
  if (w !== null) {
    r.cash[w] -= bids[w];
    r.intel[w].push({ lot: r.lot, text: truth(r, r.lot), original: true });
  }
}
function closeLot(g, r, now) {
  const last = r.lot === r.lots.length - 1;
  for (const team of [0, 1]) {
    if (r.locked[team] !== null) continue;
    const votes = Object.values(r.solves[team]);
    const counts = r.suspects.map(
      (_, i) => votes.filter((x) => x === i).length,
    );
    const high = Math.max(...counts);
    if (high && counts.indexOf(high) === counts.lastIndexOf(high)) {
      r.locked[team] = counts.indexOf(high);
      r.at[team] = r.lot + 1;
    }
  }
  if (last || r.locked.every((x) => x !== null)) {
    const correct = [0, 1].filter((t) => r.locked[t] === r.culprit);
    r.winners = correct.filter((t) =>
      correct.every((o) => r.cash[t] >= r.cash[o]),
    );
    for (const t of r.winners) g.scores[t]++;
    return result(g);
  }
  r.lot++;
  r.bids = [{}, {}];
  r.solves = [{}, {}];
  r.offer = null;
  phase(g, 'bid', now, 45);
}
export const auction = {
  teams: true,
  min: 4,
  start(g, r, now) {
    const [story, why] = draw(g, 'cases', cases);
    const { people, lots } = makeCase();
    Object.assign(r, {
      story,
      why,
      suspects: people,
      lots,
      culprit: one([0, 1, 2, 3, 4, 5]),
      cash: [100, 100],
      intel: [[], []],
      bids: [{}, {}],
      solves: [{}, {}],
      sales: [],
      locked: [null, null],
      at: [null, null],
      lot: 0,
    });
    phase(g, 'bid', now, 45);
  },
  act(g, r, id, m, now) {
    if (!id) {
      check(m.type === 'next');
      if (g.phase === 'bid') {
        settle(r);
        return phase(g, 'market', now, 60);
      }
      check(g.phase === 'market');
      return closeLot(g, r, now);
    }
    const t = teamOf(r, id),
      other = 1 - t;
    check(r.locked[t] === null, 'Ваша команда вже дала відповідь.');
    if (g.phase === 'bid') {
      check(m.type === 'bid' && !Object.hasOwn(r.bids[t], id));
      check(numeric(m.amount, r.cash[t]), 'Перевір ставку й залишок монет.');
      r.bids[t][id] = +m.amount;
      return;
    }
    check(g.phase === 'market');
    const lot = r.lots[r.lot];
    if (m.type === 'offer') {
      check(winner(r) === t && !r.offer && r.locked[other] === null);
      check(
        numeric(m.price, r.cash[other]) &&
          +m.price > 0 &&
          numeric(m.claim, lot.choices.length - 1),
        'Перевір ціну та твердження.',
      );
      r.offer = {
        price: +m.price,
        claim: lot.choices[+m.claim],
        bought: false,
      };
    } else if (m.type === 'buy') {
      check(
        winner(r) === other &&
          r.offer &&
          !r.offer.bought &&
          r.cash[t] >= r.offer.price,
      );
      r.cash[t] -= r.offer.price;
      r.cash[other] += r.offer.price;
      r.offer.bought = true;
      r.intel[t].push({ lot: r.lot, text: r.offer.claim, original: false });
    } else if (m.type === 'verify') {
      const clue = r.intel[t].find((x) => x.lot === m.lot);
      check(clue && !clue.original && !clue.checked && r.cash[t] >= 10);
      r.cash[t] -= 10;
      clue.checked = true;
      clue.previous = clue.text;
      clue.text = truth(r, m.lot);
    } else {
      check(
        m.type === 'solve' &&
          !Object.hasOwn(r.solves[t], id) &&
          numeric(m.pick, 5),
      );
      r.solves[t][id] = +m.pick;
    }
  },
  view(g, r, id) {
    const { story, cash, suspects, lot, sales } = r;
    const data = {
      story,
      cash,
      suspects,
      lot,
      sales,
      labels: sources.map((x) => x[1]),
      sources: r.lots.map((x) => x.source),
      locked: r.locked.map((x) => x !== null),
    };
    if (g.phase === 'result')
      return {
        ...data,
        culprit: r.culprit,
        why: r.why,
        answers: r.locked,
        at: r.at,
        winners: r.winners,
        proof: r.lots.map((_, i) => truth(r, i)),
      };
    const votes = g.phase === 'bid' ? r.bids : r.solves;
    data.counts = votes.map((team) => Object.keys(team).length);
    if (!id || !r.people.some((p) => p.number === id)) return data;
    const t = teamOf(r, id);
    data.intel = r.intel[t];
    data.sent = Object.hasOwn(votes[t], id);
    if (g.phase === 'market') {
      if (winner(r) === t) data.claims = r.lots[lot].choices;
      if (r.offer)
        data.offer = {
          price: r.offer.price,
          bought: r.offer.bought,
          ...(winner(r) === t ? { claim: r.offer.claim } : {}),
        };
    }
    return data;
  },
};
