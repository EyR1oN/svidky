import { groupControls } from './room-play.js';
export const auction = {
  name: 'Аукціон правди',
  color: '#ff9989',
  teams: true,
  min: 4,
  size: '4+',
  meta: '72 справи · 15 джерел доказів',
  tag: 'Торги · 2 команди',
  description:
    'Купуйте докази, продавайте блеф і знайдіть винуватця раніше, ніж закінчаться монети.',
  art: `<g transform="rotate(-28 65 65)"><rect x="29" y="21" width="69" height="47" rx="9"/><path d="M55 59H72V110Q64 125 55 110Z"/><path d="M42 21V68M85 21V68" stroke="var(--accent)" stroke-width="5"/></g><circle cx="29" cy="94" r="19"/><path d="M29 82L38 94L29 106L20 94Z" fill="var(--accent)"/>`,
  rules: [
    'Знайдіть одну людину серед шести. Усі п’ять доказів правдиві й стосуються тієї самої людини. Кожна команда починає справу зі 100 ігровими монетами.',
    'Кожен надсилає закриту ставку. Сервер бере середню за порядком ставку команди, з двох центральних — меншу. Вища ставка виграє і списується. За рівних додатних ставок вирішує жереб. Два нулі — лот пропущено.',
    'Власники доказу можуть один раз продати підказку: правду або вигадку. Команда домовляється голосом, діє перша надіслана пропозиція або покупка. Перевірка за 10 монет показує оригінал. Покупки й перевірки спільні для команди.',
    'Після кожного лота можна дати остаточну відповідь або почекати. Перемагає найпопулярніша версія серед поданих голосів. За нічиєї або без голосів команда чекає, а після 5-го лота лишається без відповіді.',
    'Якщо суперники вже зафіксували відповідь, кожен наступний доказ коштує щонайменше 15 монет. Завжди можна пасувати за 0.',
    'Правильна відповідь приносить перемогу в справі. Якщо обидві правильні, виграє більший залишок монет. За рівних залишків обидві команди отримують по балу. Новий раунд — новий бюджет.',
  ],
  screen({
    g,
    mine,
    host,
    players,
    esc,
    panel,
    timer,
    next,
    field,
    form,
    button,
  }) {
    const t = players.find((p) => p.number === mine)?.team;
    const who = (i) => esc(g.suspects[i]?.name || 'Без версії');
    const last = g.lot === 4;
    const market = g.phase === 'market';
    const sale = g.sales[g.lot];
    const balances = `<div class="grid score">${g.cash.map((cash, i) => `<div class="panel ${i ? 'b' : 'a'}"><div class="team">${esc(g.names[i])}</div>${cash} ◉<small>${g.locked[i] ? 'Відповідь зафіксовано' : (market ? 'Версій: ' : 'Ставок: ') + `<span data-live-count="${i}">${g.counts?.[i]}</span>`}</small></div>`).join('')}</div>`;
    const lineup = `<table id="suspects" class="suspects"><caption>Досьє · 6 підозрюваних</caption>
      <thead><tr><th>Ім’я</th>${g.labels.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead>
      <tbody>${g.suspects.map((s, i) => `<tr><th scope="row">${i + 1}. ${esc(s.name)}</th>${s.traits.map((x, j) => `<td><small>${esc(g.labels[j])}</small>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>${!host && g.phase !== 'result' ? '<a class="jumpLink" href="#bidTop">↑ До лота</a>' : ''}`;
    const story = `<h2 id="bidTop">${esc(g.story)}</h2>`;
    if (g.phase === 'result')
      return (
        panel(
          story +
            `<div class="paper"><small>ХТО ЦЕ ЗРОБИВ</small><h2>${who(g.culprit)}</h2>${esc(g.why)}</div>` +
            g.names
              .map(
                (name, i) =>
                  `<div class="line"><b>${esc(name)} · ${who(g.answers[i])}</b> ${g.winners.includes(i) ? '✓ +1' : ''}<p>${g.cash[i]} ◉ · ${g.at[i] ? 'Лот ' + g.at[i] : 'Без рішення'}</p></div>`,
              )
              .join('') +
            `<details id="proof"><summary>Усі докази</summary>${g.proof.map((x, i) => `<p>${esc(g.sources[i])}: ${esc(x)}</p>`).join('')}</details>`,
        ) + lineup
      );
    const saleResult = sale
      ? `<b>${sale.winner === null ? 'Лот пропущено' : `Доказ отримує команда «${esc(g.names[sale.winner])}»`}</b>`
      : '';
    const lot = `<h2>${esc(g.sources[g.lot])}</h2>${saleResult}`;
    const solo =
      !market && g.locked.some(Boolean)
        ? '<p>Без суперників: від 15 монет або пас.</p>'
        : '';
    if (host)
      return (
        story +
        balances +
        solo +
        panel(`<div class="auctionHost"><div><span class="kicker">Лот ${g.lot + 1} / 5 · ${market ? 'Обмін' : 'Закриті ставки'}</span>${lot}</div>
          ${sale ? `<p>${esc(g.names[0])}: ${sale.bids[0]} ◉ · ${esc(g.names[1])}: ${sale.bids[1]} ◉</p>` : ''}${timer}</div>`) +
        `<div class="spread line"><span>${market ? (last ? 'Останній лот. Команди, надішліть фінальні версії.' : 'Обговоріть пропозиції. Команди можуть зафіксувати відповідь.') : 'Після закриття лота враховуються надіслані ставки.'}</span>` +
        next(
          market
            ? last
              ? 'Розкрити справу'
              : 'Завершити обмін'
            : 'Закрити ставки',
        ) +
        '</div>' +
        lineup
      );
    const locked = g.locked[t];
    const header = `<div class="auctionPlayer" id="bidTop">
      <small>${esc(g.story)}</small>${lot}
      <div class="lotBalances">${g.cash
        .map(
          (cash, i) => `<div class="${i ? 'b' : 'a'}">
        <b class="team">${esc(g.names[i])}</b> <span>${cash} ◉</span>
        <small>${g.locked[i] ? 'Версію обрано' : sale ? `Ставка: ${sale.bids[i]} ◉` : `Ставок: <span data-live-count="${i}">${g.counts[i]}</span>`}</small></div>`,
        )
        .join('')}</div>
      ${solo}<nav class="quickLinks"><a href="#suspects">Досьє ↓</a>${g.intel.length ? `<a href="#evidence">Докази · ${g.intel.length}</a>` : ''}${market && !locked ? '<a href="#solve">Версія ↓</a>' : ''}</nav>
    </div>`;
    const intel = g.intel.length
      ? panel(
          `<h3 id="evidence">Ваші докази</h3>` +
            g.intel
              .slice()
              .reverse()
              .map(
                (x) =>
                  `<div class="line"><small>${esc(g.sources[x.lot])} · ${x.original ? 'Оригінал' : x.checked ? (x.previous === x.text ? 'Підтверджено' : 'Блеф! Було: ' + esc(x.previous)) : 'Слова суперників'}</small><h3>${esc(x.text)}</h3>${market && !locked && !x.original && !x.checked ? button('verify:' + x.lot, 'Перевірити · 10 ◉', 'quiet', g.cash[t] < 10) : ''}</div>`,
              )
              .join(''),
        )
      : '';
    if (locked)
      return (
        header +
        panel('Вашу відповідь зафіксовано. Чекайте розкриття.') +
        intel +
        lineup
      );
    const amount = (label, key, min, max, defaultValue) =>
      `<label>${label}<input type="number" inputmode="numeric" min="${min}" max="${max}" value="${Math.min(defaultValue, max)}" name="${key}" required></label>`;
    if (!market)
      return (
        header +
        panel(
          g.sent
            ? '<p class="accepted" role="status">✓ Ставку прийнято. Чекаємо закриття лота.</p>'
            : form(
                'bid',
                amount(
                  `Твоя ставка · доступно ${g.cash[t]} ◉`,
                  'amount',
                  0,
                  g.cash[t],
                  g.locked.some(Boolean) ? (g.cash[t] >= 15 ? 15 : 0) : 10,
                ) +
                  `<div class="bidPresets">${[0, 10, 15, 25, 50]
                    .filter(
                      (n) =>
                        n <= g.cash[t] &&
                        (!g.locked.some(Boolean) || n === 0 || n >= 15),
                    )
                    .map((n) =>
                      button('bidAmount:' + n, n ? String(n) : 'Пас', 'quiet'),
                    )
                    .join('')}</div>`,
                'Подати ставку',
              ),
        ) +
        intel +
        lineup
      );
    let trade = '';
    if (sale.winner !== null && !g.locked[1 - t]) {
      if (g.offer) {
        trade = panel(
          `<h3>${g.offer.bought ? 'Продано' : 'Пропозиція'} · ${g.offer.price} ◉</h3>` +
            (g.offer.claim
              ? `<p>Ваша версія: ${esc(g.offer.claim)}</p>`
              : g.offer.bought
                ? 'Підказка в доказах.'
                : `<p>Суперники можуть блефувати. Після покупки можна перевірити за 10 ◉.</p>` +
                  button(
                    'buy',
                    'Купити за ' + g.offer.price + ' ◉',
                    'primary full',
                    g.cash[t] < g.offer.price,
                  )),
        );
      } else if (sale.winner === t && g.cash[1 - t]) {
        trade = panel(
          `<details id="offer"><summary>Продати правду або блеф</summary><p>Покупець дізнається зміст лише після оплати. Виставляйте одну пропозицію на команду.</p>${form(
            'offer',
            field(
              'Що передамо?',
              'claim',
              g.claims.map((x, i) => [i, x]),
            ) + amount('Ціна в монетах', 'price', 1, g.cash[1 - t], 5),
            'Запропонувати',
          )}</details>`,
        );
      } else if (sale.winner !== t)
        trade = panel('Можеш домовитися із суперниками про купівлю підказки.');
    }
    const solve = g.sent
      ? '<p class="accepted" role="status">✓ Голос прийнято</p>'
      : form(
          'solve',
          field(
            'Хто це зробив?',
            'pick',
            g.suspects.map((p, i) => [i, p.name]),
          ),
          'Голосувати за версію',
        );
    return (
      header +
      intel +
      trade +
      `<section class="panel" id="solve">${solve}${groupControls(g, button, esc)}</section>` +
      lineup
    );
  },
};
