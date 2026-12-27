import {
  variants,
  modifiers,
  guarantees,
  advicePay as pay,
} from './exchange-config.js';

const formats = {
  classic: 'Для першої гри. Переговори й заявки без жорсткого ліміту часу.',
  blitz: '8 активів. 40 с на переговори й 30 с на заявки. Рівно 5 раундів.',
  chaos: 'Новини вдвічі сильніші. Глобальна подія кожного раунду.',
  credit:
    'Можна взяти позику 300 ◉. Борг зростає на 15 ◉ за кожне закриття торгів.',
  teams:
    'Від двох у фонді. Спільні гроші, професія, ціль і порада. Власні чутки та заявки.',
};
export function exchangeSetup(select) {
  return `<label>Режим<select name="variant">${select(variants, 'classic')}</select></label>
  <p id="formatText"></p><div id="funds" class="row" hidden><label>Фонд А<input name="a" value="Бики" required maxlength="24"></label><label>Фонд Б<input name="b" value="Ведмеді" required maxlength="24"></label></div>
  <label>Правило вечора<select name="modifier">${select({ ...modifiers, random: 'Сюрприз · випадкове правило' }, 'plain')}</select></label>`;
}
export function configureExchange() {
  const { variant, modifier, rounds, a, b } =
    document.getElementById('setup').elements;
  const cash =
    modifier.value === 'rich' ? 1500 : modifier.value === 'small' ? 650 : 1000;
  document.getElementById('formatText').textContent =
    `${formats[variant.value]} ${modifier.value === 'random' ? 'Стартові умови визначить жереб.' : `Базовий капітал: ${money(cash)}.`}`;
  const solo = variant.value !== 'teams';
  document.getElementById('funds').hidden = solo;
  a.disabled = b.disabled = solo;
  rounds.disabled = variant.value === 'blitz';
  if (rounds.disabled) rounds.value = '5';
  rounds.closest('label').hidden = rounds.disabled;
  document.querySelector('.setupTitle .kicker').textContent =
    `${solo ? '3' : '4'}–20 гравців`;
}
export function marketPane(key) {
  for (const section of document.querySelectorAll('[data-market-pane]'))
    section.hidden = section.dataset.marketPane !== key;
  for (const button of document.querySelectorAll('.marketTabs button'))
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.cmd === 'marketPane:' + key),
    );
}
export const exchangeLobby = (g) =>
  `<div class="marketIntro"><strong>${variants[g.variant]}</strong> · ${g.modifier === 'random' ? 'Сюрприз на старті' : modifiers[g.modifier]}<p>${formats[g.variant]}</p></div>`;
export const exchange = {
  name: 'Біржа абсурду',
  color: '#57e9bc',
  tag: 'Стратегія · торги та блеф',
  size: '3–20',
  min: 3,
  max: 20,
  description:
    'Радник чи Аферист? Переконай друга укласти угоду й виріши, чи варто довіряти пораді для тебе.',
  meta: '100 активів · 5 режимів',
  art: `<g transform="rotate(9 65 65)"><path d="M20 88L46 55L65 67L94 33L83 25L116 16L110 50L102 42L68 84L49 71L29 96Z"/><rect x="38" y="86" width="13" height="22" rx="3"/><rect x="59" y="91" width="13" height="17" rx="3"/><rect x="80" y="78" width="13" height="30" rx="3"/><rect x="101" y="60" width="13" height="48" rx="3"/></g>`,
  rules: [
    'Професія діє всю партію, а намір і адресата отримуєш на раунд. Радник прагне вигідної угоди для адресата, Аферист — невигідної. Не показуй екран!',
    'Кожен актив має три справжні документи. Ти бачиш лише частину. Під час переговорів покажи окремі документи друзям або залиш їх у себе. Чужі документи пересилати не можна. Публічні чутки можуть бути блефом.',
    `Порадь один актив і переконай адресата в Discord. За купівлю Раднику потрібне зростання, за продаж — падіння. Аферисту навпаки. Успіх +${pay.hit} ◉, невдача −${pay.miss} ◉. Без зміни ціни або без виконання поради — 0.`,
    'Гарантія резервує 20, 50 або 100 ◉ до закриття торгів. Її можна підвищити до початку торгів. З твоїх грошей компенсуємо лише збиток від виконаної угоди з комісією, у межах гарантії. Решта розблокується.',
    `Під час торгів обери, чи приймати пораду. За підтверджену угоду від однієї одиниці +${pay.follow} ◉, за вгаданий намір ще +${pay.guess} ◉. Рахуємо рух від ціни угоди до закриття, без комісії. У фонді приймає один учасник, а загальна позиція фонду має змінитися в потрібний бік.`,
    'Мета — найбільший капітал у фіналі: монети плюс товари за останньою ціною мінус борг. Для бонусу виконай таємну ціль і проведи щонайменше дві угоди. Бонус — 100, 150 або 200 ◉, з правилом «Амбіції» він подвоюється. За нічиєї перемога спільна.',
    'Відсотки в документах додаються. Підсумкова ціна залежить ще й від сектора, дефіциту та ринку. У рейтингу видно, як часто поради кожного були вигідні отримувачу.',
    'Під час обговорення можна застосувати здібність професії. Аналітик діє під час торгів. Фонд має одну професію й одну пораду: домовтеся, хто натискає кнопку.',
    'Заявка одна на раунд. Плюс купує, мінус продає. Монети резервуються за максимальною ціною з комісією. Виручка доступна з наступного раунду. Нуль або відсутність заявки — пас.',
    'У фондах доступні монети й запаси розподіляються між гравцями онлайн на початку торгів. Невикористані частки залишаються у фонді. Твій ліміт видно на телефоні.',
    'Усі угоди виконуються одночасно за ціною після впливу попиту, до публікації новин. Далі ціну змінюють події, дефіцит, інерція й другий товар того ж сектора. У підсумку відкрий рядок активу для деталей.',
    'Торги закриваються після всіх заявок. Лише в «Бліці» таймер закриває їх автоматично. Без заявки ти пропускаєш торги. У «Капіталізмі» можна один раз позичити 300 ◉ під 15 ◉ за раунд до кінця гри.',
  ],
  screen,
};
const money = (n) => n.toLocaleString('uk-UA') + ' ◉';
const signedMoney = (n) => (n > 0 ? '+' : '') + money(n);
const intention = (key) => (key === 'honest' ? 'Радник' : 'Аферист');
const verb = (side) => (side === 'buy' ? 'купити' : 'продати');
const portfolioName = (g, id) =>
  g.ranking.find((a) => a.id === id)?.name ??
  g.people.find((p) => p.number === id)?.nick ??
  'Учасник';
const summary = (g, link, esc) =>
  `${verb(link.side)} ${esc(g.assets[link.asset].name)}`;
function reputation(g, id) {
  const stats = g.ranking.find((x) => x.id === id)?.reputation;
  if (!stats) return 'Ще немає історії порад';
  return `Вигідних: ${stats.good} · невигідних: ${stats.bad} · без руху: ${stats.flat} · не виконано: ${stats.ignored}`;
}
function coverage(g, tip) {
  const amount = tip.sent?.guarantee ?? 0;
  const options = guarantees.filter((n) => n <= g.wallet.cash);
  if (tip.sent) {
    const higher = options.filter((n) => n > amount);
    return `<p>Гарантія: <b>${money(amount)}</b></p>${higher.length ? `<details id="raise"><summary>Збільшити гарантію</summary><small>Зменшити суму вже не вийде.</small><div class="raiseOptions">${higher.map((n) => `<button class="quiet" type="button" data-cmd="guarantee:${n}">До ${money(n)}</button>`).join('')}</div></details>` : ''}`;
  }
  return `<label>Гарантія зі своїх коштів<select name="guarantee">${options.map((n) => `<option value="${n}">${n ? money(n) : 'Без гарантії'}</option>`).join('')}</select></label>
 <small>Резерв до закриття. Відшкодуєш лише збиток у межах цієї суми.</small>`;
}

function adviceCard({ g, esc, form }) {
  const tip = g.advice;
  if (!tip)
    return '<p>Коло порад уже розподілено. Торгуй як звичайно, а наступного раунду будь онлайн під час роздачі.</p>';
  const honest = tip.intent === 'honest';
  const target = esc(portfolioName(g, tip.to));
  const available = tip.sent
    ? []
    : ['buy', 'sell'].flatMap((side) =>
        tip[side].map((i) => {
          const docs = known(g).filter((d) => d.i === i);
          const note = docs.length
            ? ` · ${docs.map((d) => pct(d.impact)).join(', ')}`
            : '';
          return `<option value="${side}:${i}">${verb(side)} ${esc(g.assets[i].name)}${note}</option>`;
        }),
      );
  const decision = tip.sent
    ? `<p class="accepted" role="status">✓ Пораду надіслано: ${summary(g, tip.sent, esc)}</p>${coverage(g, tip)}`
    : available.length
      ? form(
          'recommend',
          `<label>Одна порада${g.variant === 'teams' ? ' від фонду' : ''}<select name="proposal" required><option value="">Обери дію й актив</option>${available.join('')}</select></label><output id="proposalPreview"></output>${coverage(g, tip)}`,
          'Надіслати пораду',
        )
      : '<p>Адресат офлайн або немає доступної угоди.</p>';
  return `<section class="marketBox adviceCard">
    <small>Таємний намір ${g.variant === 'teams' ? 'фонду ' : ''}на цей раунд</small>
    <h3 class="${honest ? 'rise' : 'fall'}">${intention(tip.intent)} → ${target}</h3>
    <p>${honest ? 'Порадь купити те, що зросте, або продати те, що впаде.' : 'Порадь купити те, що впаде, або продати те, що зросте.'}</p>
    ${decision}
    <small>Переконай у Discord. Якщо дослухаються: успіх +${pay.hit}, помилка −${pay.miss} ◉. ${tip.sent ? '' : 'Змінити надіслану пораду не можна.'}</small>
  </section>`;
}

function incomingCard(g, esc) {
  const tip = g.incoming;
  if (!tip) return '';
  const name = esc(portfolioName(g, tip.from));
  const buy = tip.side === 'buy';
  const possible = buy
    ? g.limits.cash >= g.assets[tip.asset].buy
    : g.limits.stock[tip.asset] > 0;
  let response;
  if (g.phase === 'brief')
    response =
      'Попроси показати доказ або підняти гарантію. Запитай друзів, які ще є новини про цей актив.';
  else if (g.followed)
    response =
      g.followed === g.me
        ? `✓ Пораду прийнято${g.ownGuess ? ' · твій прогноз: ' + intention(g.ownGuess) : ''}`
        : 'Пораду вже прийняв інший учасник фонду.';
  else if (g.order) response = 'Заявку подано без прийняття поради.';
  else if (!possible)
    response =
      (buy ? 'Бракує коштів для купівлі.' : 'У тебе немає цього товару.') +
      (g.variant === 'teams' ? ' Пораду може прийняти колега з лімітом.' : '');
  else
    response = `<label>Твоє рішення<select name="decision">
    <option value="">Не приймати пораду</option>
    <option value="use">Прийняти</option>
    <option value="honest">Прийняти · Радник</option>
    <option value="fraud">Прийняти · Аферист</option>
    </select></label><input type="hidden" name="added" value="">
    <small>За угоду +${pay.follow} ◉. Вгадай намір: Радник допомагає, Аферист шкодить. Це ще +${pay.guess} ◉. За згоди додамо 1 од., якщо вибрано 0.</small>
    <div id="followStatus" role="status"></div>`;
  const evidence = known(g).filter((d) => d.i === tip.asset);
  return `<section class="incoming"><small>Порада від «${name}»</small><h3>${summary(g, tip, esc)}</h3>
    <b>${tip.guarantee ? `Гарантія до ${money(tip.guarantee)}` : 'Без гарантії'}</b>
    <small>${reputation(g, tip.from)}</small>
    <p>Відомо: ${evidence.length}/3 · ${evidence.map((d) => pct(d.impact)).join(' / ') || 'запитай про докази'}</p>${response}</section>`;
}

function adviceReport({ g, esc, host }) {
  if (!g.report) return '';
  const rows = g.report.map((x) => {
    const mine = x.from === g.accountId || x.to === g.accountId;
    const source = esc(portfolioName(g, x.from)),
      target = esc(portfolioName(g, x.to));
    return `<div class="adviceRow${mine ? ' personalAdvice' : ''}">
      <b>${source} → ${target}</b> · ${summary(g, x, esc)}
      <div>${intention(x.intent)} · <strong class="${tone(x.reward)}">${signedMoney(x.reward)}</strong></div>
      ${x.guarantee ? `<small>Гарантія ${money(x.guarantee)} · збиток ${money(x.loss)} · виплачено ${money(x.paid)}</small>` : ''}
      ${x.used ? `<small>Угода → закриття: ${x.entry} → ${x.close} ◉ · ${target}: ${signedMoney(x.received)}${x.guess ? ` · ${x.guess === x.intent ? '✓' : '✕'} прогноз: ${intention(x.guess)}` : ''}</small>` : `<small>${x.offset ? 'Зустрічні угоди фонду скасували ефект поради' : 'Пораду не виконано'} · 0 ◉</small>`}
    </div>`;
  });
  if (!rows.length) return '<p>Цього раунду порад не надсилали.</p>';
  const mine = (i) => [g.report[i].from, g.report[i].to].includes(g.accountId);
  const own = rows.filter((_, i) => mine(i)),
    rest = rows.filter((_, i) => !mine(i));
  return `<section class="marketBox"><h3>Хто кого переконав</h3>${host ? rows.join('') : own.join('') + (rest.length ? `<details id="adviceReport"><summary>Інші поради · ${rest.length}</summary>${rest.join('')}</details>` : '')}</section>`;
}
const pct = (n) => (n > 0 ? '+' : '') + n + '%';
const tone = (n) => (n > 0 ? 'rise' : n < 0 ? 'fall' : 'flat');
const delta = (n) => `<span class="${tone(n)}">${pct(n)}</span>`;
function candles(history) {
  if (!history.length) return '<span class="opening">Відкриття</span>';
  const lo = Math.min(...history.map((c) => c.low)),
    hi = Math.max(...history.map((c) => c.high));
  const y = (p) => 3 + ((hi - p) * 32) / Math.max(1, hi - lo);
  return `<svg viewBox="0 0 120 38" class="candles" aria-label="Історія ціни">${history
    .map(({ open, high, low, close }, i) => {
      const x = 114 - (history.length - i - 1) * 8;
      return `<g class="${tone(close - open)}"><path stroke="currentColor" d="M${x},${y(high)}V${y(low)}"/><rect x="${x - 2.8}" y="${y(Math.max(open, close))}" width="5.6" height="${Math.max(1.6, Math.abs(y(open) - y(close)))}" fill="currentColor"/></g>`;
    })
    .join('')}</svg>`;
}
function spark(line) {
  if (line.length < 2) return '';
  const hi = Math.max(...line),
    lo = Math.min(...line);
  return `<svg viewBox="0 0 120 34" class="spark ${tone(line.at(-1) - line[0])}" role="img" aria-label="Капітал від ${line[0]} до ${line.at(-1)}"><polyline points="${line.map((v, i) => `${(i * 118) / (line.length - 1) + 1},${31 - (28 * (v - lo)) / Math.max(1, hi - lo)}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>`;
}
function tape(g, esc) {
  const notes =
    g.phase === 'result'
      ? g.changes.map((c, i) => `${g.assets[i].name} · ${c.headline}`)
      : g.posts;
  const text = notes.length
    ? notes.map(esc).join('　 ◆　 ')
    : 'Публічний канал · не плутай чутки з перевіреними новинами';
  return (
    `<div class="tape"><b>${g.phase === 'result' ? 'НОВИНИ' : 'ЧУТКИ'}</b><div><span style="--speed:${Math.max(14, text.length / 12)}s">${text}</span></div></div>` +
    (g.posts.length && g.phase !== 'result'
      ? `<details id="posts"><summary>Неперевірені повідомлення · ${g.posts.length}</summary>${g.posts.map((s) => `<p>${esc(s)}</p>`).join('')}</details>`
      : '')
  );
}
function board({ g, esc }) {
  const last = g.phase === 'result';
  return `<div class="quotes">${g.assets
    .map((x, i) => {
      const c = g.changes?.[i],
        change = x.history.at(-1)?.change || 0;
      const head = `<span><b>${esc(x.name)}</b><small>${esc(x.category)}</small></span>${candles(x.history)}<span class="quoteNum">${money(x.price)}<br>${delta(change)}</span>`;
      if (!last) return `<div class="quote">${head}</div>`;
      return `<details id="quote${i}"><summary class="quote">${head}</summary>
    <div class="breakdown"><strong>${esc(c.headline)}</strong>
    <p>Попит ${delta(c.flow)} → угоди: купівля ${money(c.buy)}, продаж ${money(c.sell)}.</p>
    ${(c.documents ?? []).map((d) => `<div class="documentLine">${delta(d.impact)} ${esc(d.message)}</div>`).join('')}
    Сума новин ${delta(c.news)} · сектор ${delta(c.pair)} · дефіцит ${delta(c.scarcity)} · глобальна подія ${delta(c.global)} · інерція ${delta(c.trend)} · повернення до бази ${delta(c.anchor)}
    <small>Ціну округлено. Сумарний рух після торгів обмежено від −65% до +75%.</small></div></details>`;
    })
    .join('')}</div>`;
}
function rank({ g, esc }) {
  return `<section class="marketBox rank"><h3>Капітал · ◉</h3>${g.ranking
    .map(
      (
        a,
        i,
      ) => `<div class="rankItem ${a.id === g.accountId ? 'myFund' : ''}"><div><b>${a.value === g.ranking[0].value ? '★' : i + 1} ${esc(a.name)}</b>${spark(a.line)}<strong>${money(a.value)}</strong></div>
  ${
    a.reputation
      ? `<details class="reputation" id="rep-${a.id}"><summary>Репутація · ${a.reputation.good} вдалих із ${a.reputation.good + a.reputation.bad + a.reputation.flat}</summary>
    <small>${reputation(g, a.id)}</small>${a.reputation.history.map((x) => `<p>№${x.round} · ${esc(x.recipient)} · ${summary(g, x, esc)} · ${{ good: 'вигідно', bad: 'невигідно', flat: 'без руху', ignored: 'не виконано' }[x.outcome]}${x.paid ? ' · виплата ' + money(x.paid) : ''}</p>`).join('')}</details>`
      : ''
  }
  ${a.goal ? `<small>${esc(a.role)} · ${a.goal.met ? '✓ +' + a.goal.bonus : 'Без бонусу'} · ${esc(a.goal.text)}</small>` : ''}</div>`,
    )
    .join('')}</section>`;
}
function briefcase({ g, esc, button, form, field }) {
  const w = g.wallet,
    [title, description, type] = w.role;
  const active =
    w.uses &&
    !g.effect &&
    (type === 'flow' ? g.phase === 'trade' : g.phase === 'brief');
  const target =
    type === 'rival'
      ? field(
          'Суперник',
          'rival',
          g.ranking
            .filter((a) => a.id !== g.accountId)
            .map((a) => [a.id, a.name]),
        )
      : ['asset', 'bluff'].includes(type)
        ? field(
            'Актив',
            'asset',
            g.assets.map((a, i) => [i, a.name]),
          ) +
          (type === 'bluff'
            ? field('Публічна чутка', 'direction', [
                ['up', 'Оптимістична'],
                ['down', 'Песимістична'],
              ])
            : '')
        : '';
  return `<section id="myRole" class="marketBox roleBox"><small>${g.variant === 'teams' ? 'Спільна роль фонду' : 'Твоя роль'}${w.role[3] === 0 ? ' · діє автоматично' : ` · використань: ${w.uses}`}</small><h3>${esc(title)}</h3>
  <p>${esc(description)}</p>
  ${g.effect ? `<p class="accepted" role="status">${esc(g.effect.note)} ${g.effect.i !== undefined ? esc(g.assets[g.effect.i].name) : ''}</p>` : active ? form('power', target, 'Використати здібність') : w.uses && type === 'flow' ? '<small>Здібність відкриється під час торгів.</small>' : ''}
  ${g.variant === 'credit' && !w.loan && g.phase === 'brief' ? `<details id="loan"><summary>Кредит · 300 ◉</summary><p>+15 ◉ боргу за кожне закриття торгів. До фіналу повернеш ${money(300 + 15 * (g.rounds - g.round + 1))}.</p>${button('borrow', 'Взяти кредит', 'quiet full')}</details>` : ''}
  <div class="line"><span class="kicker">${w.objective.met ? '✓ Ціль виконано' : 'Таємна ціль'} · +${w.objective.bonus} ◉</span>${esc(w.objective.text)}</div></section>`;
}
function known(g) {
  return [
    ...new Map(
      [...g.tips, ...(g.inbox ?? []).map((x) => x.document)]
        .filter((x) => x.id)
        .map((x) => [x.id, x]),
    ).values(),
  ];
}
function tips({ g, esc, button }) {
  const documents = known(g);
  if (!documents.length)
    return `<section class="marketBox">${g.tips.map((t) => `<p>${esc(g.assets[t.i].name)} · ${esc(t.message)}</p>`).join('')}</section>`;
  const groups = [...new Set(documents.map((d) => d.i))];
  const contacts = g.ranking.filter((a) => a.id !== g.accountId);
  const list = groups
    .map((i) => {
      const docs = documents.filter((d) => d.i === i);
      const total = docs.reduce((sum, d) => sum + d.impact, 0);
      return `<section class="dossier"><div class="spread"><b>${esc(g.assets[i].name)}</b><small>${docs.length}/3 · сума ${delta(total)}</small></div>${docs
        .map((d) => {
          const own = g.tips.some((t) => t.id === d.id);
          const from = g.inbox
            .filter((x) => x.document.id === d.id)
            .map((x) => esc(portfolioName(g, x.from)));
          const share =
            g.phase === 'brief' && own
              ? `<details id="share-${d.id}"><summary>Показати доказ</summary><div class="shareList">${contacts
                  .map((a) => {
                    const sent = g.shown.some(
                      (x) => x.id === d.id && x.to === a.id,
                    );
                    return button(
                      `share:${d.id}:${a.id}`,
                      `${sent ? '✓ ' : ''}${esc(a.name)}${a.id === g.advice?.to ? ' · адресат' : ''}`,
                      'quiet',
                      sent,
                    );
                  })
                  .join('')}</div></details>`
              : '';
          return `<article class="signal">${delta(d.impact)} ${esc(d.message)}
       <small>${esc(d.source)} · ✓ Біржа${from.length ? ' · від ' + from.join(', ') : ''}</small>${share}</article>`;
        })
        .join('')}</section>`;
    })
    .join('');
  return `<section class="marketBox" id="myTips"><h3>Підтверджені документи</h3><small>Три документи на актив. Відсотки додаються, але на ціну впливає і ринок.</small>${list}</section>`;
}
function ticket({ g, esc }) {
  if (g.order)
    return `<section class="marketBox"><h3 class="accepted" role="status">✓ Заявку прийнято</h3>${incomingCard(g, esc)}${g.order.some(Boolean) ? g.order.map((q, i) => (q ? `<p>${esc(g.assets[i].name)} · ${q > 0 ? 'купити' : 'продати'} ${Math.abs(q)}</p>` : '')).join('') : 'Цей раунд — пас.'}<small>Угоди відбудуться після закриття торгів.</small></section>`;
  return `<form class="marketBox" data-action="order">${incomingCard(g, esc)}<h3>${g.variant === 'teams' ? 'Твоя частка фонду' : 'Доступно'} · ${money(g.limits.cash)}</h3>
  <details id="feeInfo"><summary>Резерв і ціни</summary>Резервуємо максимальну ціну з комісією ${g.fee}%. Гроші за продаж можна витратити в наступному раунді.</details>
  ${g.assets
    .map((x, i) => ({ x, i }))
    .sort(
      (a, b) =>
        Number(b.i === g.incoming?.asset) - Number(a.i === g.incoming?.asset),
    )
    .map(
      ({
        x,
        i,
      }) => `<div class="orderLine"><div><b>${esc(x.name)} · ${x.price}</b><small>У тебе: ${g.limits.stock[i]} · купити ≤ ${x.buy} · продати ≥ ${x.sell}</small><strong class="intent"></strong></div>
  <div class="stepper"><button type="button" class="quiet" data-cmd="minus:${i}" aria-label="Зменшити: ${esc(x.name)}">−</button><input aria-label="${esc(x.name)}: кількість" type="number" name="${i}" data-asset="${i}" step="1" min="${-g.limits.stock[i]}" value="0" required><button type="button" class="quiet" data-cmd="plus:${i}" aria-label="Збільшити: ${esc(x.name)}">+</button></div></div>`,
    )
    .join('')}
  <div class="commitOrder"><output id="reserve" aria-live="polite"></output><button class="primary full">Подати заявку</button></div></form>`;
}
export function updateOrders(g, changed) {
  const proposal = document.querySelector('[data-action=recommend] select');
  if (proposal) {
    const preview = document.getElementById('proposalPreview');
    preview.textContent = proposal.value
      ? proposal.selectedOptions[0].textContent
      : '';
    proposal.form.querySelector('button.primary').disabled = !proposal.value;
  }
  const form = document.querySelector('[data-action="order"]');
  if (!form) return;
  let mismatch = false;
  const decision = form.elements.namedItem('decision');
  if (decision) {
    const input = form.querySelector(`[data-asset="${g.incoming.asset}"]`);
    const auto = form.elements.namedItem('added');
    const direction = g.incoming.side === 'buy' ? 1 : -1;
    if (changed === input) auto.value = '';
    if (changed === decision) {
      if (decision.value && Number(input.value) === 0) {
        input.value = direction;
        auto.value = '1';
      } else if (!decision.value && auto.value) {
        input.value = 0;
        auto.value = '';
      }
    }
    mismatch = !!decision.value && Number(input.value) * direction <= 0;
    const hint = form.querySelector('#followStatus');
    hint.textContent = !decision.value
      ? ''
      : mismatch
        ? 'Зміни кількість або відмовся від поради.'
        : `У заявці: ${verb(g.incoming.side)} ${Math.abs(+input.value)} од.${decision.value !== 'use' ? ` · прогноз: ${intention(decision.value)}` : ''}`;
    hint.className = mismatch ? 'fall' : 'rise';
  }
  let spent = 0,
    buys = 0,
    sells = 0;
  for (const input of form.querySelectorAll('[data-asset]')) {
    const q = Number(input.value),
      i = +input.dataset.asset;
    spent += Math.max(0, q) * g.assets[i].buy;
    buys += Math.max(q, 0);
    sells += Math.max(-q, 0);
    input.className = tone(q);
    const intent = input.closest('.orderLine').querySelector('.intent');
    intent.className = 'intent ' + tone(q);
    intent.textContent = q
      ? `${q > 0 ? 'Купити' : 'Продати'} ${Math.abs(q)} од.`
      : '';
    input.previousElementSibling.disabled = q <= -g.limits.stock[i];
  }
  const left = g.limits.cash - spent;
  const invalid = [...form.querySelectorAll('[data-asset]')].find(
    (input) => !input.validity.valid,
  );
  for (const input of form.querySelectorAll('[data-asset]')) {
    const x = g.assets[input.dataset.asset];
    input.nextElementSibling.disabled = +input.value >= 0 && x.buy > left;
  }
  const output = form.querySelector('output'),
    submit = form.querySelector('.primary');
  output.textContent = mismatch
    ? 'Заявка не відповідає пораді'
    : invalid
      ? invalid.validity.rangeUnderflow
        ? 'Недостатньо одиниць для продажу'
        : 'Введи ціле число або 0'
      : left < 0
        ? 'Бракує ' + money(-left)
        : `Резерв: ${money(spent)} · вільно ${money(left)}`;
  output.className = mismatch || invalid || left < 0 ? 'fall' : '';
  submit.disabled = mismatch || left < 0 || !!invalid;
  submit.classList.toggle('passOrder', !buys && !sells);
  submit.textContent =
    buys || sells
      ? `Подати заявку · ${[buys ? `+${buys}` : '', sells ? `−${sells}` : ''].filter(Boolean).join(' / ')}`
      : 'Пасувати →';
}
export function stepOrder(g, i, step) {
  const input = document.querySelector(`[data-asset="${i}"]`);
  input.value = Math.max(+input.min, Math.trunc(Number(input.value)) + step);
  updateOrders(g, input);
}
function portfolio({ g, esc }) {
  const w = g.wallet;
  return `<section class="marketBox"><div class="spread"><div><small>${g.variant === 'teams' ? 'Капітал фонду' : 'Мій капітал'}</small><strong class="net">${money(w.value)}</strong></div>${spark(w.line)}</div>
    <div>Готівка ${money(w.cash)}${w.debt ? ' · борг ' + money(w.debt) : ''}</div>
    ${
      w.stock.some(Boolean)
        ? `<small>${w.stock
            .map((q, i) => (q ? `${esc(g.assets[i].name)} × ${q}` : ''))
            .filter(Boolean)
            .join(' · ')}</small>`
        : ''
    }
    ${
      w.receipt
        ? `<p>Куплено на ${money(w.receipt.spent)} · продано на ${money(w.receipt.received)} · від професії +${w.receipt.bonus} ◉ · за поради ${signedMoney(w.receipt.advice ?? 0)} · гарантії ${signedMoney(w.receipt.compensation ?? 0)}</p>
    ${g.order?.some(Boolean) ? `<details id="receipt"><summary>Мої угоди</summary>${g.order.map((q, i) => (q ? `<div class="line">${esc(g.assets[i].name)} · ${q > 0 ? 'Купівля' : 'Продаж'} ${Math.abs(q)} × ${money(q > 0 ? g.assets[i].buy : g.assets[i].sell)}</div>` : '')).join('')}</details>` : '<small>Цього раунду без угод.</small>'}`
        : ''
    }</section>`;
}
function screen(ctx) {
  const { g, host, esc, next, timer, button } = ctx;
  const brief = g.phase === 'brief',
    trade = g.phase === 'trade',
    closed = g.phase === 'result',
    final = closed && g.round === g.rounds;
  const heading = brief
    ? 'Обговорення'
    : trade
      ? 'Торги відкрито'
      : final
        ? 'Фінал'
        : 'Рахунок';
  const report = closed
    ? g.changes.reduce(
        (best, c, i) =>
          Math.abs(c.change) > Math.abs(g.changes[best].change) ? i : best,
        0,
      )
    : 0;
  const action = final
    ? host
      ? button('lobby', 'До лобі', 'primary')
      : ''
    : next(
        brief ? 'Відкрити торги' : trade ? 'Закрити торги' : 'Наступний раунд',
      );
  const top = `${host || closed ? `<div class="marketTop"><div>${host ? `<span class="kicker">Раунд ${g.round} / ${g.rounds}</span>` : ''}<h2>${heading}</h2><small>${esc(g.format)} · ${esc(g.rule)}</small></div>${timer}${action}</div>` : ''}
  ${trade ? `<small role="status">Заявок: <span data-live-count="orders">${g.submittedCount}</span> / ${g.people.length} · онлайн ${g.online}. ${host ? 'Решта пропустять торги після закриття.' : ''}</small>` : ''}
  ${closed ? `<div class="newsFlash"><b>${esc(g.assets[report].name)} ${delta(g.changes[report].change)}</b> · ${esc(g.changes[report].headline)}<small>${esc(g.shock[0])} ${delta(g.shock[1])}</small></div>` : ''}
  ${host ? tape(g, esc) : ''}`;
  const market = `<section class="marketBox"><div class="spread"><h3>Котирування</h3><small>${closed ? 'Натисни на актив для деталей' : 'Ціна до торгів'}</small></div>${board(ctx)}</section>`;
  const flow = g.flow
    ? `<div class="marketBox">Попит зараз: ${g.flow.map((q, i) => `${esc(g.assets[i].name)} ${q > 0 ? '+' : ''}${q}`).join(' · ')}</div>`
    : '';
  const champions =
    final && g.ranking.length
      ? g.ranking
          .filter((a) => a.value === g.ranking[0].value)
          .map((a) => esc(a.name))
      : [];
  const victory = champions.length
    ? `<h2 class="victory">${champions.length === 1 ? 'Перемога' : 'Спільна перемога'} · ${champions.join(', ')} · ${money(g.ranking[0].value)}</h2>`
    : '';
  if (host)
    return `<div class="exchange exchangeHost">${top}${victory}${brief ? `<p>Надіслано порад: <b>${g.recommended ?? 0} з ${g.advisers ?? 0}</b>. Запитуйте в Discord: «У кого є третій документ? Яку гарантію даєш?»</p>` : ''}<div class="marketGrid">${closed ? `<div>${rank(ctx)}${adviceReport(ctx)}</div>` + market : market + rank(ctx)}</div></div>`;
  const w = g.wallet;
  const own = closed
    ? portfolio(ctx) +
      (final ? '' : adviceReport(ctx)) +
      `<details id="checkTips"><summary>Які документи я бачив?</summary>${tips(ctx)}</details>`
    : trade
      ? flow +
        (w.role[2] === 'flow' ? briefcase(ctx) : '') +
        `<details id="signals"><summary>Мої документи й ціль</summary>${tips(ctx)}${w.role[2] === 'flow' ? '' : briefcase(ctx)}</details>` +
        ticket(ctx)
      : `<nav class="talkLinks"><a href="#myTips">Документи · ${known(g).length}</a><a href="#myAdvice">${g.advice?.sent ? 'Моя порада' : 'Дати пораду'} ↓</a></nav>` +
        incomingCard(g, esc) +
        `<div class="negotiations">${tips(ctx)}<div id="myAdvice">${adviceCard(ctx)}</div></div>`;
  const panes = [
    ['own', closed ? 'Мій звіт' : trade ? 'Заявка' : 'Переговори', own],
    ['market', 'Ринок', tape(g, esc) + market],
    ['rank', 'Рейтинг', rank(ctx)],
  ];
  if (brief)
    panes.splice(1, 0, [
      'role',
      'Роль і ціль',
      `<small>${esc(g.format)} · ${esc(g.rule)}</small>` + briefcase(ctx),
    ]);
  if (final) panes.unshift(panes.pop());
  return `<div class="exchange exchangePlayer">${top}${victory}
    <div class="walletStrip"><span>${g.variant === 'teams' ? 'Фонд' : 'Капітал'} <b>${money(w.value)}</b></span><span>Готівка <b>${money(w.cash)}</b></span>${w.debt ? `<span class="fall">Борг ${money(w.debt)}</span>` : ''}</div>
    ${w.reserved ? `<small>Гарантія: ${money(w.reserved)} · вільно ${money(w.cash - w.reserved)}</small>` : ''}
    ${brief && g.advice ? `<div class="adviceGoal">${intention(g.advice.intent)} → ${esc(portfolioName(g, g.advice.to))} · ${g.advice.sent ? '✓ готово' : g.advice.intent === 'honest' ? 'порадь вигідну угоду' : 'порадь невигідну угоду'}</div>` : ''}
    ${!closed && w.stock.some(Boolean) ? `<details id="inventory"><summary>Мої активи · ${w.stock.filter(Boolean).length}</summary>${w.stock.map((q, i) => (q ? `<div class="spread line">${esc(g.assets[i].name)} × ${q}<b>${money(q * g.assets[i].price)}</b></div>` : '')).join('')}</details>` : ''}
    <nav aria-label="Розділи біржі" class="marketTabs">${panes.map(([key, label], i) => `<button type="button" aria-pressed="${i === 0}" data-cmd="marketPane:${key}">${label}${key === 'own' && g.incoming && !g.order ? ' •' : ''}${key === 'market' && !closed && g.posts.length ? ` · ${g.posts.length}` : ''}</button>`).join('')}</nav>
    ${final ? `<details id="finalAdvice"><summary>Поради останнього раунду</summary>${adviceReport(ctx)}</details>` : ''}
    ${panes.map(([key, , body], i) => `<div data-market-pane="${key}" ${i ? 'hidden' : ''}>${body}</div>`).join('')}</div>`;
}
