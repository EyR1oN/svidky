const progress = (g) =>
  `Для балів: повідомлень ${Math.min(3, g.posts || 0)}/3 · символів без пробілів ${Math.min(40, g.chars || 0)}/40`;
const icons = [...'🐝🦊🐼🐯🐳🐙🦉🦁🐸🐧🐹🐰🐵🐢🐬🦄'];
const author = (g, i, esc) =>
  `<b style="color:hsl(${(i * 137 + 40) % 360} 85% 78%)">${icons[i]} ${esc(g.profiles[i])}</b>`;
function reaction(g, index, alias) {
  if (g.board || g.host || g.sent || g.alias === alias || g.owners) return '';
  return `<button type="button" class="laugh" data-cmd="react:${index}" aria-label="Відзначити репліку ${index + 1}" aria-pressed="${g.likes.includes(index)}">😂</button>`;
}
const reactions = (g) =>
  g.host || g.sent
    ? ''
    : `<small id="likeCount">😂 Обрано: ${g.likes.length}/3</small><div id="pastLikes">${older(g)}</div>`;
const older = (g) =>
  (g.older || [])
    .map(
      (m) =>
        `<small>Реакція на попередню репліку №${m.index + 1} ${reaction(g, m.index, m.alias)}</small>`,
    )
    .join('');
const messageList = (g, esc, messages = g.messages) =>
  messages
    .map(
      ({ alias, text }, i) =>
        `<div class="bubble ${alias === g.alias ? 'mine' : ''}">${reaction(g, g.sequence - messages.length + i, alias)}${author(g, alias, esc)}${esc(text)}</div>`,
    )
    .join('');
// On short screens the sticky composer can cover the bottom of the log.
// Move the page, not the log: someone reading older messages keeps their place.
export function revealChat(input) {
  const log = document.getElementById('chatLog');
  if (!log || !input?.form) return;
  const overlap =
    log.getBoundingClientRect().bottom - input.form.getBoundingClientRect().top;
  if (overlap > 0) window.scrollBy(0, Math.ceil(overlap) + 10);
}
export function refreshChat(g, esc, ack = false) {
  const log = document.getElementById('chatLog');
  if (!log) return;
  const bottom = log.scrollHeight - log.scrollTop - log.clientHeight <= 8;
  const sequence = g.sequence ?? g.messages.length;
  const added = sequence - Number(log.dataset.sequence);
  if (added > 0) {
    const anchor = [...log.children].find(
      (el) =>
        el.getBoundingClientRect().bottom > log.getBoundingClientRect().top,
    );
    const y = anchor?.getBoundingClientRect().top;
    log.insertAdjacentHTML(
      'beforeend',
      messageList(g, esc, g.messages.slice(-added)),
    );
    while (log.childElementCount > g.messages.length)
      log.firstElementChild.remove();
    if (!bottom && anchor?.isConnected)
      log.scrollTop += anchor.getBoundingClientRect().top - y;
    log.dataset.sequence = sequence;
  }
  const counter = document.getElementById('chatProgress');
  if (counter) counter.textContent = progress(g);
  const count = document.getElementById('likeCount');
  if (count) {
    count.textContent = `😂 Обрано: ${g.likes.length}/3`;
    document.getElementById('pastLikes').innerHTML = older(g);
    for (const btn of log.querySelectorAll('.laugh'))
      btn.setAttribute(
        'aria-pressed',
        String(g.likes.includes(+btn.dataset.cmd.split(':')[1])),
      );
  }
  const input = document.getElementById('sayText');
  if (ack && input && input.value === input.dataset.pending) input.value = '';
  if (bottom) {
    log.scrollTop = log.scrollHeight;
    log.dataset.read = sequence;
    if (added && input && document.activeElement === input) revealChat(input);
  }
  const jump = document.getElementById('chatJump');
  if (g.board) return;
  const unread = sequence - Number(log.dataset.read);
  jump.hidden = unread <= 0;
  jump.textContent = `Нові повідомлення: ${unread} ↓`;
}
export const chat = {
  name: 'Груповий чат',
  tag: 'Таємні ролі · імпровізація',
  color: '#92ceff',
  min: 3,
  max: 16,
  size: '3–16',
  meta: '2 режими · 500 зав’язок · 300 ролей',
  description:
    'Сховайся за псевдонімом або грай під своїм ніком. Впізнавай друзів, відігруй роль і збирай 😂.',
  art: `<path d="M20 20H85Q99 20 99 34V66Q99 80 85 80H53L23 99 28 80Q10 79 10 63V34Q10 20 20 20Z"/><path d="M105 48Q122 48 122 65V86Q122 99 107 99L111 115 85 99H65Q53 99 51 86H87Q105 86 105 67Z"/><g fill="var(--accent)"><circle cx="32" cy="50" r="6"/><circle cx="54" cy="50" r="6"/><circle cx="76" cy="50" r="6"/></g>`,
  rules: [
    'Вимкніть мікрофони на 3, 5 або 7 хвилин. Пишіть від імені персонажа, не називаючи роль. Для будь-яких балів за раунд потрібно хоча б 3 повідомлення й 40 символів сумарно без пробілів.',
    'Інкогніто: +1 за кожного вгаданого друга, +2 якщо тебе впізнало менше половини тих, хто відповів. Без чужих голосів бонусу немає.',
    'Увійди в роль: ніки відкриті. За кожну вгадану роль +1. Якщо твою роль вгадала більшість, але не всі, отримуєш +4. Серед двох відповідей достатньо однієї правильної. В інших випадках +1, якщо впізнав хоч хтось, інакше 0. За порушення інші гравці можуть зняти бонус голосуванням.',
    'Познач 😂 до трьох чужих реплік до підтвердження відповідей. Кожен прихильник дає +1 незалежно від кількості його реакцій. Єдина найпопулярніша репліка отримує ще +2. Реакції приховані до підсумків.',
  ],
  screen({
    g,
    host,
    mine,
    nick,
    next,
    timer,
    panel,
    esc,
    form,
    field,
    players,
    waiting,
    button,
  }) {
    const live = g.phase === 'chatting';
    const roles = g.chatMode === 'roles';
    const sequence = g.sequence ?? g.messages.length;
    const log = `<div class="chatLog ${host ? 'hostLog' : ''}" role="log" id="chatLog" data-sequence="${sequence}" data-read="${sequence}" data-turn="${g.turn}">${messageList(g, esc)}</div>`;
    const history = `<details id="historyChat"><summary>Перечитати чат · ${g.messages.length}</summary>${log}</details>`;
    if (live)
      return panel(
        `<div class="chatTop"><div><small>${roles ? 'Увійди в роль' : 'Інкогніто'}</small><h2>${esc(g.title)}</h2></div>${timer}</div>
         <div class="chatSeed"><b>Початок розмови</b>${esc(g.topic)}</div>` +
          (!host
            ? `<div class="chatIdentity">Ти · ${author(g, g.alias, esc)}<div>${esc(g.persona)}</div></div><div class="chatMeters"><small id="chatProgress">${progress(g)}</small>${reactions(g)}</div>`
            : '') +
          log +
          '<button id="chatJump" type="button" class="quiet" data-cmd="latest" hidden></button>' +
          (host
            ? next(roles ? 'Вгадати ролі' : 'Хто є хто?')
            : `<form class="say" data-action="say"><input id="sayText" name="text" autocomplete="off" aria-label="Повідомлення" placeholder="Напиши в образі…" required maxlength="240"><button class="primary" aria-label="Надіслати">➤</button></form>`),
      );
    if (g.owners)
      return panel(
        (g.best
          ? `<div class="paper"><small>🏆 РЕПЛІКА РАУНДУ · 😂 ${g.best.count}</small>${esc(g.best.text)}<small>${nick(g.owners[g.best.alias].number)}</small></div>`
          : '') +
          g.owners
            .map(
              (
                {
                  number,
                  persona,
                  hits,
                  total,
                  correct,
                  revoked,
                  active,
                  performance,
                  laughs,
                  highlight,
                  earned,
                },
                i,
              ) =>
                `<div class="line">${author(g, i, esc)} ${roles ? '' : '→ ' + nick(number)} ${number === mine ? '(ти)' : g.myMap ? (g.myMap[i] === (roles ? persona : number) ? '✓' : '✕') : ''}<p>${esc(persona)}</p><small>Вгадано: ${correct} · впізнали: ${hits}/${total}</small>
                ${active ? `<p>За роль +${revoked ? 0 : performance} · 😂 +${laughs} ${highlight ? '· 🏆 +2' : ''} · <b>Разом +${earned}</b></p>` : '<p>0 балів · замало повідомлень або символів</p>'}
                ${(host || g.shared) && active && performance ? `<details class="ruling" id="review-${i}"><summary>Скоригувати результат</summary><p>Не відіграно або названо роль? ${g.shared ? 'Постав на голосування.' : ''} Решта балів збережеться.</p>${button(`adjust:0:${i}:${!!revoked}`, revoked ? 'Повернути бонус' : 'Зняти бонус', 'quiet')}</details>` : ''}</div>`,
            )
            .join('') +
          history,
      );
    const targets = players
      .filter((p) => p.number !== mine)
      .map((p) => [p.number, p.nick]);
    return panel(
      timer +
        `<h2>${roles ? 'Хто яку роль грав?' : 'Хто є хто?'}</h2><p>Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length}</p>` +
        reactions(g) +
        history +
        (host
          ? next('Зняти маски')
          : g.sent
            ? waiting
            : `<p>${roles ? 'Відкривай нік, читай репліки й обирай роль.' : `Ти — ${esc(g.profiles[g.alias])}. Кожне ім’я використай один раз.`} До підтвердження можна змінити 😂.</p>` +
              form(
                'unmask',
                g.profiles
                  .map((name, i) =>
                    g.alias === i
                      ? ''
                      : roles
                        ? `<details class="chatGuess roleGuess" id="role-${i}"><summary>${author(g, i, esc)} <small class="roleStatus">Обрати роль</small></summary>${quotes(g, i, esc)}<fieldset class="picks"><legend>Яка роль?</legend>${g.choices[i].map((role, k) => `<label><input type="radio" name="p${i}" value="${k}" required><span>${esc(role)}</span></label>`).join('')}</fieldset></details>`
                        : `<div class="chatGuess">${field(`${icons[i]} ${esc(name)}`, 'p' + i, targets)}${quotes(g, i, esc)}</div>`,
                  )
                  .join(''),
                'Підтвердити вибір',
              )),
    );
  },
};
function quotes(g, alias, esc) {
  const messages = g.messages
    .map((m, i) => ({ ...m, index: g.sequence - g.messages.length + i }))
    .filter((m) => m.alias === alias);
  if (!messages.length)
    return '<small>У збереженій історії немає реплік.</small>';
  const lines = messages
    .map(
      (m) =>
        `<div class="chatQuote">${reaction(g, m.index, alias)}${esc(m.text)}</div>`,
    )
    .join('');
  if (g.chatMode === 'roles')
    return `<div class="roleQuotes" tabindex="0" aria-label="Репліки гравця">${lines}</div>`;
  return `<details id="quotes-${alias}"><summary>Репліки · ${messages.length}</summary>${lines}</details>`;
}
