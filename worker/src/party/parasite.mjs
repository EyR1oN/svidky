import { check, shuffle, draw, phase, result, award } from './common.mjs';

const topics = [
  'Ви на безлюдному острові. Що зі зламаного літака врятуєте першим?',
  'У вашому під’їзді оселився привид. Як домовитися про правила співжиття?',
  'Ви летите на Марс без зворотного квитка. Що візьмете з дому?',
  'Дракон просить роботу у вашій кав’ярні. Що йому доручити?',
  'Усі коти заговорили. Які таємниці доведеться приховати?',
  'Запропонуйте новий закон для міста, де ніхто не спить.',
  'Ви купили готель під водою. Чим заманити перших гостей?',
  'У вас одна машина часу на всіх. Куди вирушаєте і чому?',
  'Оберіть три речі, які перестануть існувати завтра.',
  'На Землі скасували гроші. Чим тепер платити за піцу?',
  'Ваша команда керує парком динозаврів. Як організувати екскурсію?',
  'Ви застрягли в ліфті з відомим фокусником. Як вибратися?',
  'Одна людина в компанії стала невидимою. Як це використати?',
  'Що треба взяти в експедицію до центру Землі?',
  'Ви відкриваєте школу для супергероїв. Які три предмети обов’язкові?',
  'Складіть програму найгіршого весілля у світі.',
  'Якби телефони показували думки, хто першим відмовився б від свого?',
  'Вам подарували порожній стадіон. Як заробити на ньому за вихідні?',
  'Оберіть талісман і гімн для вашої компанії.',
  'Ви на тиждень помінялися тілами. Що треба пояснити друзям?',
  'Інопланетяни просять показати один земний фільм. Що обираєте?',
  'В океані знайшли плавуче місто. Хто поїде туди жити?',
  'Усі речі в домі ожили. З якою буде найважче домовитися?',
  'Кого з вас обрали б мером маленького містечка і чому?',
  'Складіть меню ресторану, де їжу подають лише вночі.',
  'Ви мусите жити рік у грі. Який світ підійде всім?',
  'Яку професію варто віддати роботам уже завтра?',
  'Придумайте олімпійську дисципліну, в якій ви могли б перемогти.',
  'Що ви заховаєте в капсулі часу для друзів через сто років?',
  'Яку одну незручність повсякденного життя ви б скасували?',
  'Сонце зникне на тиждень. Як підготуватися?',
  'Збудуйте спільний дім мрії, де в кожного своя дивна кімната.',
];
const missions = [
  ...'вода гроші їжа друзі вогонь план телефон час робота музика допомога люди команда собака ключ ніч море кава машина світло інтернет проблема ідея місто будинок разом завтра ніколи точно просто реально серйозно звичайно спочатку взагалі добре'
    .split(' ')
    .map((w) => `Сказати «${w}»`),
  ...[
    'А чому?',
    'Я не знаю',
    'Я думаю',
    'Це залежить',
    'А якщо',
    'Можна просто',
    'У мене є ідея',
    'Ні, ну',
    'У сенсі?',
    'Це правда',
    'Я теж',
    'Та ні',
  ].map((w) => `Вимовити «${w}»`),
  'Перебити співрозмовника',
  'Поставити запитання саме тобі',
  'Назвати колір',
  'Назвати число понад десять',
  'Згадати фільм',
  'Звернутися до когось на ім’я',
  'Згадати тварину',
  'Назвати країну',
  'Попросити повторити',
  'Погодитися з твоєю думкою',
  'Заперечити твою пропозицію',
  'Запропонувати голосування',
  'Розповісти випадок із життя',
  'Згадати день тижня',
  'Засміятися вголос',
  'Повторити за тобою два слова',
  'Назвати страву',
  'Згадати пору року',
  'Назвати професію',
  'Порівняти два варіанти',
  'Назвати суперсилу',
  'Поставити два запитання поспіль',
  'Згадати гру',
  'Вимовити англійське слово',
  'Перелічити три речі',
  'Змінити свою думку вголос',
];
export const parasite = {
  min: 4,
  max: 15,
  start(g, r, now) {
    r.topic = draw(g, 'topics', topics);
    const ring = shuffle(r.people);
    r.links = {};
    const assigned = [];
    for (const [i, p] of ring.entries()) {
      let mission;
      do mission = draw(g, 'missions', missions);
      while (assigned.includes(mission));
      assigned.push(mission);
      r.links[p.number] = {
        target: ring[(i + 1) % ring.length].number,
        mission,
      };
    }
    for (const link of Object.values(r.links)) {
      const actual = Object.values(r.links).find(
        (x) => r.links[x.target] === link,
      );
      link.choices = shuffle([
        actual.mission,
        ...shuffle(
          missions.filter((m) => m !== actual.mission && m !== link.mission),
        ).slice(0, 5),
      ]);
    }
    phase(g, 'hunt', now, 180);
  },
  act(g, r, id, m, now) {
    const link = r.links[id];
    if (id && g.phase === 'suspect' && m.type === 'guess') {
      check(
        !link.guess &&
          r.links[m.hunter] &&
          Number.isInteger(m.hunter) &&
          m.hunter !== id &&
          link.choices.includes(m.mission),
      );
      link.guess = { hunter: m.hunter, mission: m.mission };
      return;
    }
    check(!id);
    if (g.phase === 'review' && m.type === 'credit') {
      check(Number.isInteger(m.number) && r.links[m.number]);
      const x = r.links[m.number];
      x.done = !x.done;
      return;
    }
    check(m.type === 'next');
    if (g.phase === 'hunt') return phase(g, 'suspect', now);
    if (g.phase === 'suspect') return phase(g, 'review', now);
    check(g.phase === 'review');
    for (const p of r.people) {
      const x = r.links[p.number],
        guess = r.links[x.target].guess;
      if (x.done) award(g, p.number, 2);
      x.caught =
        Number(guess?.hunter === p.number) +
        Number(guess?.mission === x.mission);
      award(g, x.target, x.caught);
    }
    result(g);
  },
  view(g, r, id) {
    const link = r.links[id];
    const data = { topic: r.topic };
    if (['review', 'result'].includes(g.phase))
      return { ...data, links: r.links };
    if (g.phase === 'suspect')
      data.count = Object.values(r.links).filter((x) => x.guess).length;
    if (link) {
      data.secret = { target: link.target, mission: link.mission };
      if (g.phase === 'suspect')
        Object.assign(data, { choices: link.choices, sent: !!link.guess });
    }
    return data;
  },
};
