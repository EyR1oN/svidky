import { variants, modifiers } from './exchange-config.js';

const formats = {
  classic: 'Почніть із цього режиму. По 75 с на обговорення та заявки.',
  blitz: '8 активів. 25 с на обговорення й 30 с на заявки. Рівно 5 раундів.',
  chaos: 'Новини вдвічі сильніші. Глобальна подія кожного раунду.',
  credit:
    'Можна взяти позику 300 ◉. Борг зростає на 15 ◉ за кожне закриття торгів.',
  teams:
    'По двоє або більше в кожному фонді. Спільні гроші, роль і ціль. Власні чутки та заявки.',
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
  document.querySelector('.center>.kicker').textContent =
    `${solo ? '3' : '4'}–20 гравців + ведучий`;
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
    'Торгуй котами, кавою і здоровим глуздом. Збери чутки, переконай друзів та обійди ринок.',
  meta: '100 активів · 5 режимів',
  art: `<g transform="rotate(9 65 65)"><path d="M20 88L46 55L65 67L94 33L83 25L116 16L110 50L102 42L68 84L49 71L29 96Z"/><rect x="38" y="86" width="13" height="22" rx="3"/><rect x="59" y="91" width="13" height="17" rx="3"/><rect x="80" y="78" width="13" height="30" rx="3"/><rect x="101" y="60" width="13" height="48" rx="3"/></g>`,
  rules: [
    'Мета — найбільший капітал у фіналі: монети плюс товари за останньою ціною мінус борг. Для бонусу виконай таємну ціль і проведи щонайменше дві угоди. Бонус — 100, 150 або 200 ◉, з правилом «Амбіції» він подвоюється. За нічиєї перемога спільна.',
    'Прочитай чутки на телефоні. Відсоток — шанс вгадати знак новини, а не зміни ціни. На загальній стрічці можуть бути вигадки. Переконуй, блефуй, домовляйся голосом. Не показуй екран.',
    'Під час обговорення можна застосувати роль. Аналітик діє під час торгів. У командному режимі роль і бонус належать усьому фонду: узгодьте, хто натискає кнопку.',
    'Заявка одна на раунд. Плюс купує, мінус продає. Монети резервуються за максимальною ціною з комісією. Виручка доступна з наступного раунду. Нуль або відсутність заявки — пас.',
    'У фондах доступні монети й запаси розподіляються між гравцями онлайн на початку торгів. Невикористані частки залишаються у фонді. Твій ліміт видно на телефоні.',
    'Усі угоди виконуються одночасно за ціною після впливу попиту, до публікації новин. Далі ціну змінюють події, дефіцит, інерція й другий товар того ж сектора. У підсумку відкрий рядок активу для деталей.',
    'Ведучий керує етапами. Таймер — орієнтир, заявки приймаються до закриття ведучим. У «Капіталізмі» можна один раз позичити 300 ◉ під 15 ◉ за раунд до кінця гри.',
  ],
  screen,
};
const money = (n) => n.toLocaleString('uk-UA') + ' ◉';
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
    Новина ${delta(c.news)} · сектор ${delta(c.pair)} · дефіцит ${delta(c.scarcity)} · глобальна подія ${delta(c.global)} · інерція ${delta(c.trend)} · повернення до бази ${delta(c.anchor)}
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
function tips({ g, esc }) {
  return (
    `<section class="marketBox" id="myTips"><h3>Особисті чутки</h3><small>Відсоток — надійність чутки, а не зміна ціни.</small>` +
    g.tips
      .map(
        (t) =>
          `<div class="signal"><div class="spread"><b>${esc(g.assets[t.i].name)}</b><strong class="${t.up ? 'rise' : 'fall'}">${t.up ? '▲' : '▼'} ${t.accuracy}%</strong></div>${esc(t.message)}<small>${esc(t.source)}${g.changes ? (g.changes[t.i].news > 0 === t.up ? ' · ✓ підтверджено' : ' · ✕ хибна') : ''}</small></div>`,
      )
      .join('') +
    '</section>'
  );
}
function ticket({ g, esc }) {
  if (g.order)
    return `<section class="marketBox"><h3 class="accepted" role="status">✓ Заявку прийнято</h3>${g.order.some(Boolean) ? g.order.map((q, i) => (q ? `<p>${esc(g.assets[i].name)} · ${q > 0 ? 'купити' : 'продати'} ${Math.abs(q)}</p>` : '')).join('') : 'Цей раунд — пас.'}<small>Угоди відбудуться, коли ведучий закриє торги.</small></section>`;
  return `<form class="marketBox" data-action="order"><h3>Твоя заявка · ${money(g.limits.cash)}</h3><small>− продати · + купити. ${g.variant === 'teams' ? 'Це твоя частка фонду. ' : ''}Усі нулі — пас.</small>
  <details id="feeInfo"><summary>Резерв і ціни</summary>Резервуємо максимальну ціну з комісією ${g.fee}%. Гроші за продаж можна витратити в наступному раунді.</details>
  ${g.assets
    .map(
      (
        x,
        i,
      ) => `<div class="orderLine"><div><b>${esc(x.name)} · ${x.price}</b><small>У тебе: ${g.limits.stock[i]} · купити ≤ ${x.buy} · продати ≥ ${x.sell}</small><strong class="intent"></strong></div>
  <div class="stepper"><button type="button" class="quiet" data-cmd="minus:${i}" aria-label="Зменшити: ${esc(x.name)}">−</button><input aria-label="${esc(x.name)}: кількість" type="number" name="${i}" data-asset="${i}" step="1" min="${-g.limits.stock[i]}" value="0" required><button type="button" class="quiet" data-cmd="plus:${i}" aria-label="Збільшити: ${esc(x.name)}">+</button></div></div>`,
    )
    .join('')}
  <div class="commitOrder"><output id="reserve" aria-live="polite"></output><button class="primary full">Подати заявку</button></div></form>`;
}
export function updateOrders(g) {
  const form = document.querySelector('[data-action="order"]');
  if (!form) return;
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
  output.textContent = invalid
    ? invalid.validity.rangeUnderflow
      ? 'Недостатньо одиниць для продажу'
      : 'Введи ціле число або 0'
    : left < 0
      ? 'Бракує ' + money(-left)
      : `Резерв: ${money(spent)} · вільно ${money(left)}`;
  output.className = invalid || left < 0 ? 'fall' : '';
  submit.disabled = left < 0 || !!invalid;
  submit.textContent =
    buys || sells
      ? `Подати заявку · ${[buys ? `+${buys}` : '', sells ? `−${sells}` : ''].filter(Boolean).join(' / ')}`
      : 'Пасувати →';
}
export function stepOrder(g, i, step) {
  const input = document.querySelector(`[data-asset="${i}"]`);
  input.value = Math.max(+input.min, Math.trunc(Number(input.value)) + step);
  updateOrders(g);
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
        ? `<p>Куплено на ${money(w.receipt.spent)} · продано на ${money(w.receipt.received)} · від ролі +${w.receipt.bonus} ◉</p>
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
  const top = `<div class="marketTop"><div><span class="kicker">Раунд ${g.round} / ${g.rounds}</span><h2>${heading}</h2><small>${esc(g.format)} · ${esc(g.rule)}</small></div>${timer}${action}</div>
  ${trade ? `<p role="status">Заявок: <span data-live-count="orders">${g.submittedCount}</span> / ${g.people.length} · онлайн ${g.online}. ${host ? 'Решта пропустять торги після закриття.' : ''}</p>` : ''}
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
    return `<div class="exchange exchangeHost">${top}${victory}${brief ? '<p>Чутки й ролі вже на телефонах. Дайте час на переговори в Discord.</p>' : ''}<div class="marketGrid">${closed ? rank(ctx) + market : market + rank(ctx)}</div></div>`;
  const w = g.wallet;
  const own = closed
    ? portfolio(ctx) +
      `<details id="checkTips"><summary>Які чутки справдилися?</summary>${tips(ctx)}</details>`
    : trade
      ? flow +
        (w.role[2] === 'flow' ? briefcase(ctx) : '') +
        `<details id="signals"><summary>Мої чутки й ціль</summary>${tips(ctx)}${w.role[2] === 'flow' ? '' : briefcase(ctx)}</details>` +
        ticket(ctx)
      : `<p class="briefHint">${g.variant === 'teams' ? 'Обговоріть чутки й узгодьте здібність із фондом.' : 'Обговоріть чутки в Discord. Заявки — далі.'}</p>` +
        tips(ctx);
  const panes = [
    ['own', closed ? 'Мій звіт' : trade ? 'Заявка' : 'Чутки', own],
    ['market', 'Ринок', tape(g, esc) + market],
    ['rank', 'Рейтинг', rank(ctx)],
  ];
  if (brief) panes.splice(1, 0, ['role', 'Роль і ціль', briefcase(ctx)]);
  if (final) panes.unshift(panes.pop());
  return `<div class="exchange exchangePlayer">${top}${victory}
    <div class="walletStrip"><span>${g.variant === 'teams' ? 'Фонд' : 'Капітал'} <b>${money(w.value)}</b></span><span>Готівка <b>${money(w.cash)}</b></span>${w.debt ? `<span class="fall">Борг ${money(w.debt)}</span>` : ''}</div>
    ${!closed && w.stock.some(Boolean) ? `<details id="inventory"><summary>Мої активи · ${w.stock.filter(Boolean).length}</summary>${w.stock.map((q, i) => (q ? `<div class="spread line">${esc(g.assets[i].name)} × ${q}<b>${money(q * g.assets[i].price)}</b></div>` : '')).join('')}</details>` : ''}
    <nav aria-label="Розділи біржі" class="marketTabs">${panes.map(([key, label], i) => `<button type="button" aria-pressed="${i === 0}" data-cmd="marketPane:${key}">${label}${key === 'market' && !closed && g.posts.length ? ` · ${g.posts.length}` : ''}</button>`).join('')}</nav>
    ${panes.map(([key, , body], i) => `<div data-market-pane="${key}" ${i ? 'hidden' : ''}>${body}</div>`).join('')}</div>`;
}
