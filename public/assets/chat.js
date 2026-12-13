const progress = (g) =>
  `Для бонусу: повідомлень ${Math.min(3, g.posts || 0)}/3 · символів без пробілів ${Math.min(40, g.chars || 0)}/40`;
const messageList = (g, esc) =>
  g.messages
    .map(
      ({ alias, text }) =>
        `<div class="bubble ${alias === g.alias ? 'mine' : ''}"><b style="color:hsl(${(alias * 137 + 40) % 360} 85% 78%)">${esc(g.profiles[alias])}</b>${esc(text)}</div>`,
    )
    .join('');
export function refreshChat(g, esc, ack = false) {
  const log = document.getElementById('chatLog');
  if (!log) return;
  const bottom =
    ack || log.scrollHeight - log.scrollTop - log.clientHeight < 50;
  log.innerHTML = messageList(g, esc);
  const counter = document.getElementById('chatProgress');
  if (counter) counter.textContent = progress(g);
  const input = document.getElementById('sayText');
  if (ack && input && input.value === input.dataset.pending) input.value = '';
  if (bottom) log.scrollTop = log.scrollHeight;
}
export const chat = {
  name: 'Груповий чат',
  tag: 'Анонімність · імпровізація',
  color: '#92ceff',
  min: 3,
  max: 16,
  size: '3–16',
  meta: '150 зав’язок · 90 ролей',
  description:
    'Влаштуйте переполох у чужій переписці. Хто з друзів ховається за ніком «Сонний Пельмень»?',
  art: `<path d="M20 20H85Q99 20 99 34V66Q99 80 85 80H53L23 99 28 80Q10 79 10 63V34Q10 20 20 20Z"/><path d="M105 48Q122 48 122 65V86Q122 99 107 99L111 115 85 99H65Q53 99 51 86H87Q105 86 105 67Z"/><g fill="var(--accent)"><circle cx="32" cy="50" r="6"/><circle cx="54" cy="50" r="6"/><circle cx="76" cy="50" r="6"/></g>`,
  rules: [
    'На три хвилини вимкніть мікрофони в Discord. Кожен отримує псевдонім і таємну роль на телефоні. Пишіть у чат гри від імені персонажа. Ведучий показує переписку без справжніх ніків.',
    'Після розмови визнач, хто за яким профілем писав. Одне ім’я можна обрати лише раз. Переписку можна перечитати.',
    'За кожного вгаданого друга — 1 бал. Ще 2 за маскування, якщо ти надіслав щонайменше 3 повідомлення на 40 символів без пробілів сумарно й тебе впізнало менше половини тих, хто вгадував. Без чужих відповідей бонусу немає.',
    'Якщо гравець ігнорував свою роль, ведучий може зняти бонус за маскування після розкриття профілів.',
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
    const heading = `<h2>${esc(g.title)}</h2><div class="chatSeed"><b>Адміністратор</b>${esc(g.topic)}</div>`;
    const log = `<div class="chatLog" role="log" id="chatLog">${messageList(g, esc)}</div>`;
    const history = `<details id="historyChat"><summary>Перечитати чат</summary>${log}</details>`;
    if (live)
      return panel(
        heading +
          timer +
          (!host
            ? `<div class="chatIdentity"><b>Ти · ${esc(g.profiles[g.alias])}</b><div>${esc(g.persona)}</div><small id="chatProgress">${progress(g)}</small></div>`
            : '') +
          log +
          (host
            ? next('Хто є хто?')
            : `<form class="say" data-action="say"><input id="sayText" name="text" autocomplete="off" aria-label="Повідомлення" placeholder="Напиши в образі…" required maxlength="240"><button class="primary" aria-label="Надіслати">➤</button></form>`),
      );
    if (g.owners)
      return panel(
        heading +
          g.owners
            .map(
              ({ number, persona, hits, total, hidden, correct, revoked }, i) =>
                `<div class="line"><b>${esc(g.profiles[i])} → ${nick(number)} ${number === mine ? '(ти)' : g.myMap ? (g.myMap[i] === number ? '✓' : '✕') : ''}</b><p>${esc(persona)}</p><small>Вгадано: ${correct} · впізнали: ${hits}/${total} ${revoked ? '· бонус знято ведучим' : hidden ? '· +2 за маскування' : ''}</small>
                ${host && hidden ? `<details class="ruling" id="review-${i}"><summary>Скоригувати результат</summary><p>Гравець ігнорував роль? Бали за здогадки збережуться.</p>${button(`adjust:0:${i}:${!!revoked}`, revoked ? 'Повернути бонус +2' : 'Зняти бонус −2', 'quiet')}</details>` : ''}</div>`,
            )
            .join('') +
          history,
      );
    const targets = players
      .filter((p) => p.number !== mine)
      .map((p) => [p.number, p.nick]);
    return panel(
      heading +
        timer +
        `<h2>Хто є хто?</h2><p>Відповіли: <span data-live-count="total">${g.count}</span> / ${players.length}</p>` +
        history +
        (host
          ? next('Зняти маски')
          : g.sent
            ? waiting
            : `<p>Ти — ${esc(g.profiles[g.alias])}. Кожне ім’я використай один раз.</p>` +
              form(
                'unmask',
                g.profiles
                  .map((name, i) =>
                    g.alias === i ? '' : field(esc(name), 'p' + i, targets),
                  )
                  .join(''),
                'Викрити друзів',
              )),
    );
  },
};
