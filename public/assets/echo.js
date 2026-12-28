import { illustrations } from './echo-deck.js';

const image = (id, large = false) =>
  `/assets/echo/${large ? '' : 'small/'}${id}.webp`;

function picture(id, i, { board, mine, vote, choose, caption = '', original }) {
  const own = mine === id;
  const selectable = choose && !own;
  const label = original
    ? 'Автор'
    : own
      ? 'Твоя'
      : vote === id
        ? 'Твій вибір'
        : '';
  const name = `№${i + 1} · ${illustrations[id]}`;
  const art = `<img src="${image(id)}" alt="${illustrations[id]}" width="300" height="450">
    <span class="echoNumber">${i + 1}${label ? ` · ${label}` : ''}</span>`;
  return `<div class="echoTile${own ? ' own' : ''}${vote === id || original ? ' chosen' : ''}">
    <div class="echoPicture">
      ${
        selectable
          ? `<label><input type="radio" name="card" value="${id}" aria-label="Обрати ${name}" required>${art}</label>`
          : art
      }
      ${board ? '' : `<button type="button" class="echoZoom" data-cmd="echoZoom:${id}" aria-label="Збільшити ${name}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg></button>`}
    </div>${caption}</div>`;
}

function grid(ids, options, extra = '') {
  return `<div class="echoGrid ${extra}" data-size="${ids.length}">${ids
    .map((id, i) => picture(id, i, options))
    .join('')}</div>`;
}

// Zoom is a local preview. Choosing here updates the same draft as a tap in
// the grid; only the separate form submission sends a move to the server.
export function zoomEcho(button) {
  const set = button.closest('.echoGrid');
  const controls = [...set.querySelectorAll('.echoZoom')];
  let index = controls.indexOf(button);
  const dialog = document.createElement('dialog');
  dialog.id = 'echoViewer';
  dialog.setAttribute('aria-label', 'Перегляд ілюстрацій');
  dialog.innerHTML = `<div class="echoTools">
      <button class="quiet" type="button" aria-label="Попередня картка">←</button>
      <span aria-live="polite"></span>
      <button class="quiet" type="button" aria-label="Наступна картка">→</button>
      <button class="quiet" type="button">Закрити</button>
    </div>
    <div class="echoQuote"></div>
    <img alt="" draggable="false">
    <button class="primary full" type="button"></button>`;
  const [back, forward, close, pick] = dialog.querySelectorAll('button');
  const img = dialog.querySelector('img');
  const counter = dialog.querySelector('span');
  dialog.querySelector('.echoQuote').textContent =
    document.querySelector('.echoHint strong')?.textContent ?? '';
  const currentId = () => controls[index].dataset.cmd.split(':')[1];
  const currentInput = () =>
    document.querySelector(`.echoPicture input[value="${currentId()}"]`);
  function show(step) {
    index = (index + step + controls.length) % controls.length;
    const id = currentId();
    const input = currentInput();
    img.alt = illustrations[id];
    img.style.backgroundImage = `url("${image(id)}")`;
    img.removeAttribute('src');
    img.src = image(id, true);
    counter.textContent = `${index + 1} з ${controls.length}`;
    pick.hidden = !set.querySelector('input');
    pick.disabled = !input;
    pick.textContent = !input
      ? 'Твоя картка'
      : `${input.checked ? '✓ Обрано' : 'Обрати'} №${index + 1}`;
  }
  pick.onclick = () => {
    const target = currentInput();
    dialog.close();
    target?.click();
    target?.focus({ preventScroll: true });
  };
  back.onclick = () => show(-1);
  forward.onclick = () => show(1);
  close.onclick = () => dialog.close();
  dialog.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(e.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  let start;
  img.ontouchstart = (e) => {
    start = e.touches.length === 1 ? e.touches[0] : null;
  };
  img.ontouchend = (e) => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    const dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > Math.max(45, Math.abs(dy))) show(dx < 0 ? 1 : -1);
    start = null;
  };
  back.hidden = forward.hidden = controls.length < 2;
  img.onerror = () => {
    if (!img.src.includes('/small/')) img.src = image(currentId());
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  show(0);
  dialog.showModal();
}

export function updateEcho(form) {
  const selected = form.querySelector('input:checked');
  const text = form.elements.namedItem('text');
  const submit = form.querySelector('button.primary');
  submit.disabled = !selected || (text !== null && !text.value.trim());
  submit.textContent = !selected
    ? 'Обери картку'
    : text
      ? text.value.trim()
        ? 'Надіслати підказку'
        : 'Додай підказку'
      : 'Підтвердити №' +
        selected.closest('label').querySelector('.echoNumber').textContent;
}

function reveal({ g, nick, mine, players, panel }, clue) {
  if (g.cancelled) return panel(`<h2>${g.cancelled}</h2>Раунд без балів.`);
  const ids = players.map((p) => p.number);
  const pairs = ids.filter((n) => n < g.votes[n] && g.votes[g.votes[n]] === n);
  const headline = pairs.length
    ? `<strong>Відлуння · +2 обом</strong>${pairs.map((n) => `<b>${nick(n)} ↔ ${nick(g.votes[n])}</b>`).join('')}`
    : 'Цього разу взаємного вибору немає.';
  const cards = g.table
    .map((id, i) => {
      const who = ids.find((n) => g.cards[n] === id);
      const voters = ids.filter((n) => g.votes[n] === who);
      const author = g.author === who;
      const votes = voters
        .map((n) => `<span>${n === g.author ? '★ ' : ''}${nick(n)}</span>`)
        .join('');
      const caption = `<div class="echoCaption">
      <b>${nick(who)}${who === mine ? ' · ти' : ''}</b>
      <small>${votes ? 'Обрали:' : 'Без голосів'}</small>${votes}</div>`;
      return picture(id, i, { board: g.board, caption, original: author });
    })
    .join('');
  const tally = ids
    .map((n) => {
      const score = g.bonuses[n];
      const items = [
        score.echo && 'взаємний вибір +2',
        score.guessed && 'влучання +2',
        score.unique && 'єдине влучання в автора +2',
        score.lure && `голоси інших +${score.lure}`,
      ].filter(Boolean);
      return `<div class="line"><div class="spread"><b>${nick(n)}${n === mine ? ' · ти' : ''}</b>
      <strong>+${g.earned[n]}</strong></div><small>${items.join(' · ') || 'Без балів'}${g.votes[n] ? '' : ' · без голосу'}</small></div>`;
    })
    .join('');
  const number = (owner) => g.table.indexOf(g.cards[owner]) + 1;
  const choice = g.votes[mine];
  const outcome = mine
    ? `<span>${choice ? `Твій вибір: №${number(choice)}` : 'Без голосу'} · <b>+${g.earned[mine]} за раунд</b></span>`
    : '';
  return `${clue}<div class="echoOutcome"><strong>Картка автора: №${number(g.author)}</strong>${outcome}</div>
    <div class="echoMatch">${headline}</div>
    <div class="echoGrid echoResults">${cards}</div>
    <small>★ — вибір автора</small>
    <details id="echoBreakdown"><summary>За що нараховано бали</summary>${tally}</details>`;
}

function screen(ctx) {
  const { g, mine, esc, nick, form, panel } = ctx;
  const author = mine === g.author;
  const clue = g.hint
    ? `<div class="echoHint"><small>Підказка · ${nick(g.author)}</small><strong>«${esc(g.hint)}»</strong></div>`
    : '';
  if (g.phase === 'result') return reveal(ctx, clue);
  const voting = g.phase === 'echoVote';
  const progress = `<small class="echoProgress">${voting ? 'Обрали' : 'Відповіли'}: <span data-live-count="ready">${g.progress.done}</span> з ${g.progress.total}</small>`;
  if (g.board)
    return g.phase === 'echoHint'
      ? panel(
          `<h2>${nick(g.author)} готує підказку</h2>Картки видно лише на особистих екранах.`,
        )
      : clue +
          (voting
            ? grid(g.table, { board: true })
            : panel(
                '<h2>Гравці підбирають ілюстрації</h2>Далі з’явиться спільна галерея.',
              ));
  if (g.phase === 'echoHint' && !author)
    return `<small class="echoProgress">Твої картки · поки що лише перегляд</small>${grid(g.hand, {})}`;
  if (g.sent && !voting)
    return `${clue}<p class="accepted" role="status">✓ ${author ? 'Підказку надіслано. Далі обереш найвлучнішу відповідь.' : 'Картку додано. Далі шукатимеш картку автора.'}</p>
      ${progress}${grid([g.myCard], {}, 'echoSingle')}`;
  if (g.sent)
    return `${clue}<p class="accepted" role="status">✓ Вибір прийнято. Коли всі проголосують, побачиш, хто обрав тебе.</p>
      ${progress}${grid(g.table, { mine: g.myCard, vote: g.myVote })}`;
  const hint = g.phase === 'echoHint';
  const choices = grid(voting ? g.table : g.hand, {
    mine: g.myCard,
    choose: true,
  });
  const text = hint
    ? `<label class="echoInput">Твоя підказка<input name="text" autocomplete="off" required maxlength="100" placeholder="Наприклад: Я тебе тримаю"></label>`
    : '';
  return `${clue}${hint ? '' : progress}${form(
    g.phase,
    `<fieldset class="echoChoices"><legend class="srOnly">${voting ? 'Спільна галерея' : 'Твоя рука'}</legend>${choices}</fieldset>${text}`,
    'Обери картку',
  )}`;
}

export const echo = {
  name: 'Відлуння',
  tag: 'Асоціації · ілюстрації',
  size: '3–12',
  min: 3,
  max: 12,
  color: '#b1d6ff',
  meta: `${Object.keys(illustrations).length} карток`,
  description:
    'Підбери картинку до натяку друга. Чи впізнаєте ви одне одного серед чужих асоціацій?',
  poster: `<div aria-hidden="true" class="echoFan">${[124, 151, 52].map((id) => `<img loading="lazy" width="80" height="120" src="${image(id)}" alt="">`).join('')}</div>`,
  rules: [
    'У кожного п’ять приватних карток. За коло кожен один раз стає автором. Автор обирає одну картку й пише натяк, наприклад «Я тебе тримаю». Номер і назви предметів краще залишити в таємниці.',
    'Решта додає до натяку по одній своїй ілюстрації. Натисни лупу, щоб збільшити малюнок і гортати сусідні. Після підтвердження змінити вибір не можна.',
    'Усі одночасно обирають чужу картку в анонімній галереї. Гравці шукають оригінал. Автор вибирає відповідь, яка найкраще передає його задум.',
    'Відлуння: якщо будь-які двоє обрали одне одного, обидва отримують по +2. Це працює навіть між двома відгадувачами.',
    'Відгадувачу +2 за картку автора. За кожного іншого відгадувача, який обрав твою картку, ще +1, але не більше +2. Автору +2, якщо його картку знайшла рівно одна людина. Бали додаються.',
    'Наприклад, Оля загадала кота, а Тарас додав повітряного змія. Якщо тільки Тарас упізнав кота, а Оля обрала змія, в обох по +4 ще до голосів за картку Тараса.',
    'Після розкриття обговоріть асоціації. Зіграні картки заміняться, решта залишаться в руці. Після останнього кола перемагає найбільша сума балів.',
  ],
  screen,
};
