const sides = ['a', 'b'];
const letter = (side) => (side === 'a' ? 'А' : 'Б');
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const split = (a, total) => `А ${a} : ${total - a} Б`;
const ideas = [
  'Що гірше втратити на рік: улюблену їжу чи улюблене хобі?',
  'Вигадай дві суперсили з кумедними побічними ефектами.',
  'Кого з друзів узяти в подорож, а кого — на безлюдний острів?',
  'Вибір між часом і грошима. Яка сума змусить друзів вагатися?',
  'Що незручніше: випадково надіслати повідомлення не туди чи забути вимкнути мікрофон?',
  'Згадай дві звички, про які ваша компанія постійно сперечається.',
];
export function inspire(form) {
  const output = form.querySelector('.opIdea');
  const others = ideas.filter((s) => s !== output.textContent);
  output.textContent = others[Math.floor(Math.random() * others.length)];
}

export function updateSplit(form, step = 0) {
  const range = form.elements.amount;
  const total = Number(range.max);
  if (step) range.value = String(Number(range.value) + step);
  const a = Number(range.value);
  form
    .querySelector('.opRail')
    .style.setProperty('--cut', `${(100 * a) / total}%`);
  form
    .querySelectorAll('.opDots i')
    .forEach((dot, i) => dot.classList.toggle('blue', i < a));
  form.querySelector('[data-side-count=a]').textContent = a;
  form.querySelector('[data-side-count=b]').textContent = total - a;
  form.querySelector('[data-cmd="moveSplit:-1"]').disabled = a === 0;
  form.querySelector('[data-cmd="moveSplit:1"]').disabled = a === total;
  range.setAttribute('aria-valuetext', `За А: ${a}, за Б: ${total - a}`);
  form.querySelector('button.primary').textContent =
    `Підтвердити · ${a} : ${total - a}`;
}

function write({ g, form, esc, button }) {
  if (g.board)
    return '<h2>Учасники складають дилеми</h2><p>Авторів побачите після прогнозів.</p>';
  if (g.sent)
    return (
      `<p class="accepted" role="status">✓ ${g.draft ? 'Дилему збережено.' : 'Цього кола ти не додаєш питання.'} Чекаємо на інших.</p>` +
      (g.draft
        ? `<p>${esc(g.draft.question)}</p><b>А · ${esc(g.draft.a)}</b><br><b>Б · ${esc(g.draft.b)}</b>`
        : '')
    );
  return (
    form(
      'dilemma',
      `<label>Запитання<input name="question" required maxlength="140" value="Що б ти обрав?" autocomplete="off"></label>
    ${sides.map((s) => `<label class="op-${s}">Варіант ${letter(s)}<input name="${s}" maxlength="120" required autocomplete="off" placeholder="${s === 'a' ? 'Рік без музики' : 'Рік без кіно'}"></label>`).join('')}
    <div class="opIdea" aria-live="polite"></div>${button('inspire', 'Підказати тему', 'quiet')}`,
      'Надіслати дилему',
    ) + button('passDilemma', 'Пропустити без бонусу автора', 'quiet full')
  );
}

function options({ g, esc }, voting = false) {
  return sides
    .map((s) => {
      const content = `<b>${letter(s)}</b><span>${esc(g[s])}${g.mySide === s ? '<small>✓ Твій вибір</small>' : ''}</span>`;
      return voting
        ? `<label class="op-${s}"><input type="radio" name="side" value="${s}" required><span class="opOption">${content}</span></label>`
        : `<div class="opOption op-${s}">${content}</div>`;
    })
    .join('');
}

function forecast(ctx) {
  const { g, form } = ctx;
  if (g.board)
    return (
      options(ctx) + '<p>Кожен прогнозує розподіл голосів інших гравців.</p>'
    );
  if (!g.mySide)
    return (
      options(ctx) +
      '<p>Ти не голосував. Дочекайся результатів цієї дилеми.</p>'
    );
  if (g.sent)
    return (
      options(ctx) +
      `<p class="accepted" role="status">✓ Твій прогноз: ${split(g.myForecast.amount, g.others)}${g.myForecast.boost ? ' · ×2' : ''}</p>`
    );
  return (
    options(ctx) +
    form(
      'forecast',
      `
    <div class="opNumbers"><strong class="op-a">А <span data-side-count="a"></span></strong><small>Без тебе · ${g.others}</small><strong class="op-b"><span data-side-count="b"></span> Б</strong></div>
    <div class="opSlider">
      <button class="quiet" type="button" data-cmd="moveSplit:-1" aria-label="На один голос менше за А">−</button>
      <div class="opRail">
        <div class="opDots" aria-hidden="true">${'<i></i>'.repeat(g.others)}</div>
        <input type="range" name="amount" min="0" max="${g.others}" step="1" value="${Math.floor(g.others / 2)}" aria-label="Скільки інших гравців обрали А">
      </div>
      <button class="quiet" type="button" data-cmd="moveSplit:1" aria-label="На один голос більше за А">+</button>
    </div>
    ${g.canBoost ? `<label class="opBoost"><input type="checkbox" name="boost" value="yes"><span>Подвоїти бали · раз за коло<small>×2 за влучання, −3 замість 0 за промах</small></span></label>` : '<small>Подвоєння вже використано цього кола.</small>'}`,
      'Підтвердити прогноз',
    )
  );
}

function reveal({ g, esc, mine, nick, players }) {
  const voted = players.filter((p) => g.sides[p.number]);
  const total = voted.length;
  const a = voted.filter((p) => g.sides[p.number] === 'a').length;
  const author = g.author
    ? `Автор: <b>${esc(g.authorName)}</b> · бонус +${g.authorBonus}`
    : 'Запасна дилема';
  const blocks = sides
    .map((s) => {
      const group = voted.filter((p) => g.sides[p.number] === s);
      const percent = total
        ? s === 'a'
          ? Math.round((100 * a) / total)
          : 100 - Math.round((100 * a) / total)
        : 0;
      return `<section class="opGroup op-${s}"><div class="opOption"><b>${letter(s)}</b><span>${esc(g[s])}</span><strong>${percent}%</strong></div>
      <div class="opNames">${group.map((p) => `<span class="${mine === p.number ? 'opSelf' : ''}">${nick(p.number)}${mine === p.number ? ' · ти' : ''}</span>`).join('') || 'Ніхто'}</div></section>`;
    })
    .join('');
  const p = g.forecasts[mine];
  const reality = a - Number(g.sides[mine] === 'a');
  const mineText = p
    ? `<div class="opPersonal"><div>Твій прогноз <b>${split(p.amount, total - 1)}</b></div>
    <div>Без твого голосу <b>${split(reality, total - 1)}</b></div>
    <div>За прогноз${p.boost ? ' · ×2' : ''} <b>${signed(g.earned[mine] - (mine === g.author ? g.authorBonus : 0))}</b></div></div>`
    : '';
  const stats = g.records
    ? Object.entries(g.records)
        .map(([key, counts]) => {
          const best = Math.max(0, ...Object.values(counts));
          if (!best) return '';
          const leaders = Object.keys(counts)
            .filter((n) => counts[n] === best)
            .map((n) => nick(Number(n)));
          return `<p><b>${key === 'exact' ? 'Ясновидець' : 'Майстер розбрату'}</b> · ${leaders.join(', ')}<br><small>${key === 'exact' ? 'Точних прогнозів' : 'Балів за дилеми'}: ${best}</small></p>`;
        })
        .join('')
    : '';
  const missing = players.filter((p) => !g.sides[p.number]);
  return `<div class="opNumbers"><strong class="op-a">А ${a}</strong><small>Усі голоси</small><strong class="op-b">${total - a} Б</strong></div>
    <div class="opGroups">${blocks}</div>
    ${missing.length ? `<small>Не голосували: ${missing.map((p) => nick(p.number)).join(', ')}</small>` : ''}
    ${total < 2 ? '<p>Для прогнозу потрібно хоча б два голоси. Раунд без балів.</p>' : ''}
    ${mineText}<p>${author}</p>${stats}`;
}

export const opinion = {
  name: 'Народна думка',
  size: '4–20',
  min: 4,
  max: 20,
  color: '#85c9ff',
  tag: 'Дилеми · прогноз',
  meta: 'Запитання вашої компанії',
  description:
    'Придумай вибір, який розділить друзів навпіл. Чи вгадаєш, як вони проголосують?',
  art: '<g fill="#85c9ff"><circle cx="23" cy="38" r="14"/><circle cx="59" cy="38" r="14"/><circle cx="95" cy="38" r="14"/><circle cx="23" cy="76" r="14"/></g><g fill="#ffac72"><circle cx="59" cy="76" r="14"/><circle cx="95" cy="76" r="14"/></g><path d="M9 105H109" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>',
  rules: [
    'На початку кола кожен пропонує одну дилему з двома варіантами або пропускає. Якщо всі пропустили, зіграєте одну запасну дилему. Порядок випадковий.',
    'Обери А чи Б, навіть якщо це твоє питання. Голос не можна змінити. Імена відкриються всім тільки після прогнозів.',
    'Один кружечок — один інший учасник, який проголосував. Рухай межу між синіми А й помаранчевими Б або натискай − та +. Свій голос не враховуй.',
    'Точний прогноз +5. Похибка до 15% голосів +3, до 30% або на одну людину +1, далі 0. Раз за коло можна подвоїти винагороду, але тоді замість 0 отримаєш −3.',
    'Автору за найближчий до половини розподіл +5, за меншу групу від 40% +4, від 30% +3, від 20% +2, за інший поділ +1. Якщо всі одностайні — 0. Голос автора не враховується для бонусу.',
  ],
  screen(ctx) {
    const { g, panel, form, esc } = ctx;
    const title = g.question ? `<h2>${esc(g.question)}</h2>` : '';
    if (g.phase === 'result') return panel(title + reveal(ctx));
    let content;
    if (g.phase === 'opinionWrite') content = write(ctx);
    else if (g.phase === 'opinionVote')
      content =
        g.board || g.sent
          ? options(ctx) +
            (g.sent
              ? '<p class="accepted" role="status">✓ Голос прийнято. Далі прогноз.</p>'
              : '')
          : form(
              'pickSide',
              `<fieldset class="opVote"><legend>Обери один варіант</legend>${options(ctx, true)}</fieldset>`,
              'Підтвердити вибір',
            );
    else content = forecast(ctx);
    return panel(
      title +
        content +
        (g.board
          ? ''
          : `<small class="opProgress">Готові: <span data-live-count="ready">${g.progress.done}</span> з ${g.progress.total}</small>`),
    );
  },
};
