import { games, gallery, partyScreen, rules as gameRules } from './party.js';
import { callLength } from './hotline.js';
import { refreshChat } from './chat.js';
import {
  exchangeSetup,
  configureExchange,
  updateOrders,
  stepOrder,
  exchangeLobby,
} from './exchange.js';
const $ = (id) => document.getElementById(id);
let mode = 'witness';
const game = () => (g?.legacy ? games[mode].classic : games[mode]);
const usesCycles = () =>
  ['hotline', 'debate', 'wordtrap', 'mind'].includes(mode);
const isTeam = () => game().teams || g?.variant === 'teams';
const app = $('app');
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        ch
      ],
  );
const teams = [0, 1],
  slots = ['Хто?', 'Де?', 'Що трапилося?'];
const phases = {
  study: 'Уламки',
  talk: 'Допит',
  answers: 'Відповіді',
  result: 'Підсумок',
};
const levels = {
  L: 'Легко · 60 с',
  M: 'Звичайно · 45 с',
  S: 'Складно · 35 с',
  X: 'Експерт · 25 с',
};
const memory = new Map();
function read(key, fallback) {
  if (memory.has(key)) return memory.get(key) ?? fallback;
  try {
    return JSON.parse(localStorage.getItem('sv2:' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem('sv2:' + key, JSON.stringify(value));
    memory.delete(key);
  } catch {
    memory.set(key, value);
    notify('Браузер не зберігає історію. Не закривай вкладку під час гри.');
  }
}
window.addEventListener('storage', (e) => {
  if (!e.key) memory.clear();
  else if (e.key.startsWith('sv2:')) memory.delete(e.key.slice(4));
  if ((!e.key || e.key === 'sv2:host') && app.querySelector('.collection'))
    home();
});
function tabHost() {
  try {
    return JSON.parse(sessionStorage.getItem('sv2:activeHost'));
  } catch {
    return null;
  }
}
function rememberTabHost(value) {
  try {
    if (value) sessionStorage.setItem('sv2:activeHost', JSON.stringify(value));
    else sessionStorage.removeItem('sv2:activeHost');
  } catch {
    // The latest host is also available from the shared browser store.
  }
}
function hostToResume() {
  return tabHost() ?? read('host', null);
}
let toastTimer;
function notify(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4200);
}
const button = (cmd, text, style = '', disabled = false) =>
  `<button type="button" data-cmd="${cmd}" class="${style}" ${disabled ? 'disabled' : ''}>${text}</button>`;
const wrap = (body) => `<div class="center">${body}</div>`;
const select = (values, choice) =>
  Object.entries(values)
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${String(choice) === v ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
let ws,
  room,
  token,
  hosting,
  g,
  me,
  selected,
  draft = [[], []],
  retry,
  attempts = 0,
  offset = 0,
  preferred = null;
let nick = read('nick', ''),
  dirty = false;
let interruptedForms = new Map();
const uuid = () => crypto.randomUUID();
const name = (t) => esc(g.names[t]);
const teamClass = (t) => (t ? 'b' : 'a');
const roster = (t) => g.players.filter((p) => p.team === t);
const canPlay = () =>
  isTeam()
    ? teams.every((t) => roster(t).filter((p) => p.online).length >= 2)
    : g.players.filter((p) => p.online).length >= game().min &&
      g.players.filter((p) => p.online).length <= (game().max || Infinity);
const link = () => `${location.origin}/?code=${room}`;
const seen = () => {
  const ids = read('history', []);
  return Array.isArray(ids)
    ? ids.filter((i) => Number.isInteger(i) && i >= 0 && i < 6000)
    : [];
};
const codeRE = /^[A-HJ-NP-Z2-9]{6}$/;
function deckKey(gameMode) {
  return (
    (['mind', 'hotline', 'chat', 'twin'].includes(gameMode)
      ? 'decks:v2:'
      : 'decks:') + gameMode
  );
}
function deckHistory(gameMode) {
  return gameMode && gameMode !== 'witness'
    ? read(deckKey(gameMode), {})
    : seen();
}
function saveDraws(draws) {
  const decks = deckHistory(mode);
  for (const [key, indices] of Object.entries(draws)) {
    const fresh = new Set(indices);
    decks[key] = [
      ...(decks[key] || []).filter((i) => !fresh.has(i)),
      ...fresh,
    ].slice(-2000);
  }
  save(deckKey(mode), decks);
}
function incoming(raw) {
  let text = raw.trim();
  if (text.includes('?')) {
    try {
      text = new URL(text, location.href).searchParams.get('code') || '';
    } catch {
      return '';
    }
  }
  return text.toUpperCase();
}
function reset() {
  interruptedForms.clear();
  clearTimeout(retry);
  const old = ws;
  ws = null;
  old?.close();
  g = me = preferred = selected = null;
  draft = [[], []];
  dirty = false;
  attempts = 0;
  history.replaceState(null, '', '/');
  window.scrollTo(0, 0);
}
function home() {
  reset();
  mode = 'witness';
  const last = hostToResume();
  app.innerHTML = `<section class="spread welcome"><div>
    <span class="kicker">Ігри для голосового чату</span>
    <h1>Усі в зборі<em>?</em></h1>
    <p>Ведучий обирає гру й показує табло. Друзі заходять із телефонів.</p>
    ${last ? `<p>${button('restore', 'Повернутися до табло · ' + esc(last.code), 'quiet')}</p>` : ''}
    </div>${button('entry', 'Приєднатися за кодом →', 'primary')}</section>${gallery(button)}`;
}
function setup() {
  window.scrollTo(0, 0);
  app.innerHTML =
    wrap(`${button('home', '← Усі ігри', 'quiet')}<p></p><span class="kicker">${game().size} гравців + ведучий</span><h1>${game().name}</h1>
    <p>${game().description}</p>
    <form id="setup" class="panel stack">
    ${mode === 'exchange' ? exchangeSetup(select) : ''}
    ${
      mode === 'chat'
        ? `<label>Режим<select name="chatMode"><option value="incognito">Інкогніто · вгадай друзів</option><option value="roles">Увійди в роль · вгадай персонажів</option></select></label>
    <p>Інкогніто — під псевдонімами. У другому режимі всі бачать справжні ніки й вгадують ролі.</p>
    <label>Час на переписку<select name="minutes">${select({ 3: '3 хвилини', 5: '5 хвилин', 7: '7 хвилин' }, 3)}</select></label>`
        : ''
    }
    ${
      game().teams
        ? `<div class="row"><label>Команда А<input name="a" value="Сови" maxlength="24" required></label>
    <label>Команда Б<input name="b" value="Лисиці" maxlength="24" required></label></div>`
        : ''
    }
    ${
      mode === 'witness'
        ? `<label>Складність · час на запам’ятовування<select name="level">${select(levels, 'M')}</select></label>
    <label>До скількох балів граємо?<select name="target">${select({ 12: '12 балів', 18: '18 балів', 24: '24 бали', 0: 'Без обмеження' }, 12)}</select></label>`
        : usesCycles()
          ? `<label>Кількість кіл<select name="cycles">${select({ 1: '1 коло', 2: '2 кола', 3: '3 кола' }, 1)}</select></label><p>${mode === 'mind' ? 'За коло кожен один раз стане головним гравцем.' : mode === 'wordtrap' ? 'За коло кожен раз пояснює, раз відгадує, а решту раундів ставить пастки.' : mode === 'debate' ? 'У кожному колі всі виступлять двічі: раз першими й раз другими.' : 'Одне коло — по одному дзвінку на гравця. Кожен встигне і зателефонувати, і відповісти.'}</p>`
          : `<label>Раундів у партії<select name="rounds">${select({ 3: '3 · швидка гра', 5: '5 · стандарт', 10: '10 · довга гра', 15: '15 · марафон' }, 5)}</select></label>`
    }
    <button class="primary full">Створити лобі →</button></form>`);
  if (mode === 'exchange') configureExchange();
}
function entry(message = '') {
  reset();
  mode = 'witness';
  const last = read('last', null);
  app.innerHTML = wrap(`<span class="kicker">Гравець</span><h1>Приєднатися</h1>
    ${message ? `<div class="notice">${esc(message)}</div>` : ''}
    <form class="panel" id="entry"><label>Код кімнати або посилання
    <input required id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Наприклад, R7CX3K"></label>
    <button class="primary full">Знайти кімнату →</button></form>
    ${last ? button('resume', 'Повернутися · ' + esc(last), 'quiet') : ''}`);
}
function connect(code, hostToken) {
  reset();
  if (!codeRE.test(code)) return entry('Перевір код кімнати.');
  room = code;
  hosting = !!hostToken;
  token = hostToken || read('id:' + room, null) || uuid();
  if (!hosting) save('id:' + room, token);
  if (hosting) rememberTabHost({ code, token });
  history.replaceState(
    hosting ? { code } : null,
    '',
    hosting ? '/?role=host' : '/?code=' + code,
  );
  openSocket();
}
function openSocket() {
  app.innerHTML =
    wrap(`<h2>${attempts ? 'Відновлюємо зв’язок…' : 'Підключення…'}</h2>
    <p>Кімната ${room}</p>${button('home', 'На головну', 'quiet')}`);
  const socket = new WebSocket(
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${room}`,
  );
  ws = socket;
  const deadline = setTimeout(() => socket.close(), 10000);
  socket.onopen = () =>
    socket.send(
      JSON.stringify({
        type: 'auth',
        host: hosting,
        id: token,
        seen: deckHistory(read('mode:' + room, null)),
      }),
    );
  socket.onmessage = (e) => {
    if (ws !== socket) return;
    clearTimeout(deadline);
    const data = JSON.parse(e.data);
    if (data.error) {
      if (me && dirty) {
        nick = me.nick;
        dirty = false;
        render();
      }
      notify(data.error);
      return;
    }
    attempts = 0;
    const changed = g?.turn !== data.turn;
    const sameChat =
      !changed &&
      data.phase === 'chatting' &&
      $('chatLog') &&
      data.hostOnline === g.hostOnline &&
      data.timer.end === g.timer.end &&
      data.timer.left === g.timer.left;
    const ack = sameChat && data.myLast !== g.myLast;
    // Peer votes change counters, not the form. Replacing a native select
    // while it is open cancels the choice on mobile browsers.
    const keepForm =
      !changed &&
      !hosting &&
      app.querySelector('form[data-action]') &&
      data.phase !== 'chatting' &&
      formState(g) === formState(data);
    // Do not close an open native select when someone else votes.
    const keepBallot =
      !changed &&
      data.options &&
      $('ballot') &&
      g.hostOnline === data.hostOnline &&
      g.players.length === data.players.length &&
      g.players.every((p, i) => p.online === data.players[i].online);
    if (
      selected &&
      !data.players.some((p) => p.number === selected && p.online)
    )
      selected = null;
    if (changed) {
      draft = [[], []];
      selected = null;
      dirty = false;
    }
    g = data;
    mode = g.mode || 'witness';
    if (changed) save('mode:' + room, mode);
    if (changed && g.drawn) saveDraws(g.drawn);
    offset = g.now - Date.now();
    me = g.players.find((p) => p.number === g.me);
    if (me) {
      save('last', room);
      if (!dirty || nick === me.nick) {
        nick = me.nick;
        dirty = false;
      }
      save('nick', me.nick);
    }
    if (Number.isInteger(g.package))
      save('history', [...new Set([...seen(), g.package])]);
    if (keepForm) {
      for (const count of app.querySelectorAll('[data-live-count]')) {
        const key = count.dataset.liveCount;
        count.textContent =
          key === 'orders'
            ? g.submittedCount
            : key === 'total'
              ? g.count
              : g.counts[Number(key)];
      }
    } else if (sameChat) refreshChat(g, esc, ack);
    else if (!keepBallot) render();
    if (changed) window.scrollTo(0, 0);
  };
  socket.onclose = (e) => {
    clearTimeout(deadline);
    if (ws !== socket) return;
    if (e.code === 4000) {
      if (e.reason === 'replaced') {
        if (hosting && tabHost()?.code === room) rememberTabHost(null);
        home();
        notify('Гру відкрито в іншій вкладці.');
        return;
      }
      if (hosting) {
        if (tabHost()?.code === room) rememberTabHost(null);
        if (read('host')?.code === room) save('host', null);
        home();
        notify('Кімнату закрито.');
      } else {
        if (read('last') === room) save('last', null);
        save('id:' + room, null);
        entry(
          e.reason === 'left'
            ? 'Ти вийшов з кімнати.'
            : 'Кімнату закрито або код неправильний.',
        );
      }
      return;
    }
    attempts++;
    for (const [key, fields] of captureForms())
      interruptedForms.set(key, fields);
    app.innerHTML = wrap(
      `<h2>Зв’язок перервався</h2><p>Повертаємо тебе в кімнату ${room}…</p>${button('home', 'На головну', 'quiet')}`,
    );
    retry = setTimeout(openSocket, Math.min(8000, 500 * 2 ** attempts));
  };
}
function send(type, extra = {}) {
  if (ws?.readyState !== 1) return notify('Чекаємо на підключення.');
  ws.send(JSON.stringify({ type, turn: g.turn, ...extra }));
}
function join() {
  const locked = g.phase !== 'lobby';
  if (preferred === null)
    preferred = roster(0).length > roster(1).length ? 1 : 0;
  return wrap(`<span class="kicker">${game().name} · Кімната ${room}</span><h1>${locked ? 'Гра вже триває' : isTeam() ? 'Обери команду' : 'Приєднатися'}</h1>
  ${
    locked
      ? '<p>Склад зафіксовано. Дочекайся повернення в лобі або відкрий гру в браузері, з якого ти приєднався.</p>'
      : `<form id="join" class="panel"><label>Твій нік<input id="nick" value="${esc(nick)}" placeholder="Від 2 символів" minlength="2" maxlength="24" autocomplete="nickname" required></label>
    ${
      isTeam()
        ? `<div class="grid">${teams
            .map((t) =>
              button(
                'team:' + t,
                `${t === preferred ? '✓ ' : ''}${name(t)} · ${roster(t).length}<br><small>${roster(t).map(playerName).join(', ') || 'Поки нікого'}</small>`,
                teamClass(t) + (t === preferred ? ' selected' : ''),
              ),
            )
            .join('')}</div>`
        : `<p>У кімнаті: ${g.players.map(playerName).join(', ') || 'поки нікого'}</p>`
    }
    <p></p><button class="primary full">Приєднатися →</button></form>`
  }
    ${button('entry', 'Інша кімната', 'quiet')}`);
}
function playerName(p) {
  return esc(p.nick) + (p.online ? '' : ' (офлайн)');
}
function lobby() {
  const online = g.players.filter((p) => p.online).length;
  const invite = hosting
    ? `<section class="panel spread"><div><small>Код кімнати</small><div class="code">${room}</div></div>
    <div>${button('copy', 'Копіювати посилання', 'primary')} ${button('qr', 'QR-код', 'quiet')}</div></section>`
    : '';
  if (!isTeam())
    return `<div class="spread"><h1>Лобі</h1><p>${online} онлайн · ${mode === 'chat' ? `${g.chatMode === 'roles' ? 'Увійди в роль' : 'Інкогніто'} · ${g.minutes} хв · ` : ''}${mode === 'hotline' ? callLength(g.cycles, online) : usesCycles() ? `Раундів: ${g.cycles * online}` : g.rounds + ' раундів'}</p></div>${invite}
    <section class="panel">${g.players.map((p) => `<div class="line">${playerName(p)}${p === me ? ' (ти)' : ''}</div>`).join('') || '<p>Поділися кодом із друзями в Discord.</p>'}
    ${hosting ? `<div class="spread"><small>Для гри: ${game().size} гравців онлайн</small>${button('next', 'Почати гру →', 'primary', !canPlay())}</div>` : `<details id="profile"><summary>Змінити нік</summary><label>Нік<input id="nick" value="${esc(nick)}" maxlength="24"></label></details>Чекаємо на ведучого.`}</section>
    `;
  const chosen = g.players.find((p) => p.number === selected && p.online);
  const cards = teams
    .map(
      (t) => `<section class="panel ${teamClass(t)}">
    <h3 class="team">${name(t)} · ${roster(t).length}</h3>
    ${
      roster(t)
        .map((p) => {
          const text = `<span>${esc(p.nick)}${p === me ? ' (ти)' : ''}</span>${p.online ? '' : '<small>Поза мережею</small>'}`;
          return hosting && p.online
            ? button(
                'select:' + p.number,
                text,
                'person' + (p === chosen ? ' selected' : ''),
              )
            : `<div class="person line">${text}</div>`;
        })
        .join('') || '<small>Чекаємо на гравців</small>'
    }</section>`,
    )
    .join('');
  return `<div class="spread"><h1>Лобі</h1><p>${online} онлайн</p></div>
    ${g.replay ? `<div class="notice">Переграємо раунд ${g.round} з новими підказками. Рахунок збережено: ${name(0)} ${g.scores[0]} : ${g.scores[1]} ${name(1)}. Потрібно по двоє онлайн у кожній команді.</div>` : ''}
    ${
      hosting
        ? `${invite}
    <div class="spread"><p>Перемішати всіх онлайн порівну між командами.</p>${button('shuffle', 'Перемішати гравців', '', online < 2)}</div>`
        : ''
    }
    <div class="grid">${cards}</div>
    ${
      hosting
        ? `${
            chosen
              ? `<div class="panel"><b>${esc(chosen.nick)}</b><p>Для обміну натисни на гравця з іншої команди.</p>
      <div class="row">${button('move', 'Перевести в «' + name(1 - chosen.team) + '»')}
      ${button('cancel', 'Скасувати', 'quiet')}</div></div>`
              : '<p>Натисни на гравця, щоб змінити його команду.</p>'
          }
      <div class="spread line"><span>${canPlay() ? (mode === 'witness' ? `${levels[g.level]} · ${g.target ? 'до ' + g.target + ' балів' : 'без ліміту'}` : `Раундів: ${g.rounds}`) : 'Для старту потрібно по двоє в кожній команді.'}</span>
      ${button('next', mode === 'witness' ? 'Роздати уламки всім →' : 'Почати гру →', 'primary', !canPlay())}</div>`
        : `<p>Ведучий почне гру. Після обговорення кожен відповідає зі свого пристрою.</p>
      <details id="profile"><summary>Змінити нік або команду</summary>
      <label>Нік · зберігається автоматично<input id="nick" value="${esc(nick)}" maxlength="24"></label>
      ${button('switch', 'Перейти в «' + name(1 - me.team) + '»')}</details>`
    }`;
}
function answers() {
  const statuses = teams
    .map(
      (t) =>
        `<div class="line spread"><b>${name(t)}</b>Відповіли: ${g.submitted[t]} з ${g.expected?.[t] ?? g.submitted[t] + roster(t).filter((p) => !p.voted).length}</div>`,
    )
    .join('');
  if (!g.options)
    return `<section class="panel"><h2>${hosting ? 'Відповіді' : '✓ Твої відповіді прийнято'}</h2><div role="status">${statuses}</div>
    ${hosting ? (g.pendingOnline ? '<p>Чекаємо на обов’язкові відповіді всіх, хто онлайн.</p>' : button('force', 'Завершити без гравців офлайн', 'quiet')) : ''}</section>`;
  const group = (t) =>
    g.options[t]
      .map(
        (opts, i) =>
          `<label>${slots[i]}<select data-t="${t}" data-i="${i}"><option value="">— Обрати —</option>${select(Object.fromEntries(opts.map((x) => [x, x])), draft[t][i])}</select></label>`,
      )
      .join('');
  return `<div id="ballot">
    <nav><a class="team ${teamClass(me.team)}" href="#own">Своя справа<br>+2 ↓</a><a class="team ${teamClass(1 - me.team)}" href="#bonus">Перехоплення<br>+1 ↓</a></nav>
    <p>У кожному питанні перемагає варіант із найбільшою кількістю голосів. За нічиєї — 0 балів.</p>
    <div class="grid">
      <section id="own" class="panel ${teamClass(me.team)}"><h2 class="team">Своя справа · +2</h2>
      <p>${name(me.team)} · Обери всі три відповіді.</p>${group(me.team)}</section>
      <section id="bonus" class="panel ${teamClass(1 - me.team)}"><h2 class="team">Перехоплення · +1</h2>
      <p>${name(1 - me.team)} · За бажанням. Бал за кожен вгаданий пункт, де суперники помилилися.</p>${group(1 - me.team)}</section>
    </div>${button('submit', 'Підтвердити відповіді', 'primary full')}</div>`;
}
function witnessReview(rows, team) {
  if (!hosting) return '';
  return `<details class="ruling" id="review-${team}"><summary>Скоригувати результат</summary>
  <p>Обери, кому зарахувати кожен пункт. Зміни одразу бачать усі.</p>
  ${rows
    .map((r, i) => {
      const choice = (value, text, disabled = false) =>
        button(
          `adjust:${team}:${i}:${value}`,
          text,
          r.points === value ? 'primary' : 'quiet',
          disabled || r.points === value,
        );
      return `<div class="line"><b>${slots[i]}</b><div class="rulingActions">
    ${choice(2, `${name(team)} +2`, !r.own)}
    ${choice(1, `${name(1 - team)} +1`, !r.steal)}
    ${choice(0, '0 балів')}
    ${r.adjusted ? button(`adjust:${team}:${i}:null`, 'Скасувати зміну', 'quiet') : ''}
    </div></div>`;
    })
    .join('')}</details>`;
}
function results() {
  return `<h2>${g.winner !== null ? 'Перемога команди «' + name(g.winner) + '»!' : 'Розгадка раунду'}</h2>
    <div class="grid">${g.rows
      .map(
        (
          rows,
          t,
        ) => `<section class="panel ${teamClass(t)}"><h3 class="team">Справа · ${name(t)}</h3>
    ${rows
      .map(
        (
          r,
          i,
        ) => `<div class="line"><small>${slots[i]}</small><br><strong>${esc(r.correct)}</strong>
    <br>${name(t)}: ${esc(r.ownTie ? 'Нічия' : r.own || '—')} ${r.points === 2 ? '✓ +2' : ''}
    <br>Перехоплення · ${name(1 - t)}: ${esc(r.stealTie ? 'Нічия' : r.steal || '—')} ${r.points === 1 ? '✓ +1' : ''}
    ${r.adjusted ? '<br><small class="gold">Рішення ведучого</small>' : ''}</div>`,
      )
      .join('')}${witnessReview(rows, t)}</section>`,
      )
      .join('')}</div>
    ${
      hosting
        ? g.winner === null
          ? button(
              'next',
              'Наступний раунд · роздати уламки',
              'primary',
              !canPlay(),
            ) +
            (canPlay()
              ? ''
              : '<p>Дочекайтеся підключення щонайменше двох гравців у кожній команді.</p>')
          : button('lobby', 'Зіграти ще · в лобі', 'primary')
        : ''
    }`;
}
function playing() {
  const warning =
    hosting && g.interrupted?.length
      ? `<div class="notice">Під час раунду втратили зв’язок або вийшли: ${g.interrupted.map(esc).join(', ')}. Команді могло забракнути підказок.
    ${button('redial', canPlay() ? 'Переграти раунд' : 'Запросити заміну в лобі', 'quiet')}</div>`
      : '';
  const heading = `<div class="spread"><span class="kicker">Раунд ${g.round}　/　${esc(g.theme)}</span><small>${g.target ? 'Ціль: ' + g.target : 'Без ліміту'}</small></div>
    <div class="grid score">${teams
      .map(
        (
          t,
        ) => `<div class="panel ${teamClass(t)}"><div class="spread"><span class="team">${name(t)}</span>${g.scores[t]}</div>
      <small>${roster(t).map(playerName).join(', ')}</small></div>`,
      )
      .join('')}</div>
    ${warning}<div class="steps">${Object.entries(phases)
      .map(([k, v]) => (k === g.phase ? `<b>${v}</b>` : `<span>${v}</span>`))
      .join('')}</div>`;
  if (g.standby)
    return (
      heading +
      '<section class="panel">Ти був поза мережею під час роздачі. Долучишся з наступного раунду.</section>'
    );
  if (g.phase === 'result') return heading + results();
  if (g.phase === 'answers') return heading + answers();
  if (g.phase === 'talk') {
    const talk = g.talk || {
      active: null,
      first: null,
      left: [0, 0],
      deadline: null,
    };
    const fmt = (s) =>
      `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const card = (t) => {
      const active = talk.active === t;
      const status = !talk.left[t]
        ? 'Час минув'
        : active
          ? 'Говорить зараз'
          : talk.first === null
            ? hosting
              ? 'Почати допит'
              : 'Ще не починали'
            : hosting
              ? 'Передати слово'
              : 'Таймер зупинено';
      const inner = `<span class="team">${name(t)}</span><span class="clock" data-talk-clock="${t}">${fmt(talk.left[t])}</span><small>${status}</small>`;
      return hosting
        ? button(
            'talk:' + t,
            inner,
            'talkcard ' + teamClass(t) + (active ? ' active' : ''),
            active || !talk.left[t],
          )
        : `<div class="talkcard ${teamClass(t)}${active ? ' active' : ''}">${inner}</div>`;
    };
    const instruction =
      !hosting && me
        ? talk.active === null
          ? talk.first === null
            ? 'Ведучий зараз обере першу команду.'
            : 'Чекайте на рішення ведучого.'
          : me.team === talk.active
            ? 'Перекажіть підказки з пам’яті. Визначте, хто, де і що трапилося.'
            : 'Слухайте суперників. За їхні пропущені відповіді можна отримати бали.'
        : talk.active === null
          ? talk.first === null
            ? 'Оберіть команду, яку допитувати першою. Її таймер почнеться одразу.'
            : talk.left.some(Boolean)
              ? 'Обери команду, яка має час, або переходь до відповідей.'
              : 'Час обох команд минув. Натисни «Далі».'
          : 'Час іде для підсвіченої команди. Можна перемкнути команду або натиснути «Далі».';
    return (
      heading +
      `<section class="panel"><div class="spread"><h2>Допит</h2></div>
    <p id="instruction">${instruction}</p>
    <div class="grid">${teams.map(card).join('')}</div>
    ${
      hosting
        ? `<div class="spread line"><span>Таймер кожної команди йде лише під час її допиту.</span>${button('next', 'Далі — до відповідей →', 'primary')}</div>`
        : ''
    }
    </section>`
    );
  }
  return (
    heading +
    `<section class="panel">
    <div class="spread"><h2>Запам’ятовування</h2><div class="clock" id="clock"></div></div>
    <p id="instruction">${
      hosting
        ? 'Усі читають свої підказки мовчки. Час спливе — текст зникне.'
        : 'Читай мовчки. Після відліку підказки зникнуть.'
    }</p>
    <div id="clues">${(g.clues || []).map((c, i) => `<div class="paper"><small>УЛАМОК ${i + 1}</small>${esc(c)}</div>`).join('')}</div>
    ${
      hosting
        ? `<div class="spread"><div>${button('pause', g.timer.end ? 'Пауза' : 'Продовжити', 'quiet')} ${button('extend', '+30 с', 'quiet')}</div>
      ${button('skip', 'Пропустити час → до допиту', 'primary')}</div>`
        : ''
    }
    </section>`
  );
}
function tick() {
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (g?.phase === 'talk' && g.talk) {
    for (const el of app.querySelectorAll('[data-talk-clock]')) {
      const t = +el.dataset.talkClock;
      let left = g.talk.left[t];
      if (g.talk.active === t && g.talk.deadline)
        left = Math.max(
          0,
          Math.ceil((g.talk.deadline - Date.now() - offset) / 1000),
        );
      if (!left && g.talk.active === t) {
        g.talk.left[t] = 0;
        g.talk.active = null;
        g.talk.deadline = null;
        return render();
      }
      el.textContent = `${g.talk.active === t ? '● ' : ''}${fmt(left)}`;
    }
    return;
  }
  if (!$('clock') || !g?.timer) return;
  const left = Math.max(
    0,
    Math.ceil(
      (g.timer.end ? g.timer.end - Date.now() - offset : g.timer.left) / 1000,
    ),
  );
  $('clock').textContent = `${g.timer.end ? '' : 'Ⅱ '}${fmt(left)}`;
  if (g.phase === 'chatting' && $('sayText')) {
    const input = $('sayText');
    const submit = input.form.querySelector('button');
    input.readOnly = !g.timer.end || !left;
    submit.disabled = input.readOnly;
    input.placeholder = !g.timer.end
      ? 'Пауза'
      : !left
        ? 'Час минув'
        : 'Напиши в образі…';
  }
  if (g.phase === 'study') {
    const skip = app.querySelector('[data-cmd=skip]');
    if (skip && !left) skip.textContent = 'Почати допит →';
    if (hosting)
      for (const el of app.querySelectorAll(
        '[data-cmd=pause],[data-cmd=extend]',
      ))
        el.disabled = !left;
    if (!left || !g.timer.end) {
      $('clues').replaceChildren();
      $('instruction').textContent = left
        ? 'Пауза. Текст повернеться після продовження.'
        : hosting
          ? 'Час минув. Починай допит, коли всі готові.'
          : 'Підказки приховано. Дочекайся своєї черги.';
    }
  }
}
setInterval(tick, 150);
document.addEventListener('visibilitychange', tick);
function formState({ now, count, counts, submittedCount, ...state }) {
  return JSON.stringify(state);
}
function captureForms() {
  return new Map(
    [...app.querySelectorAll('form[data-action]')]
      .filter((f) => f.dataset.turn === String(g.turn))
      .map((f) => [f.dataset.turn + ':' + f.dataset.action, new FormData(f)]),
  );
}
function render() {
  const saved = new Map([...interruptedForms, ...captureForms()]);
  interruptedForms.clear();
  const focus = document.activeElement;
  const editing = focus?.id === 'nick';
  const activeForm = focus?.form?.dataset.action;
  const typing =
    focus?.tagName === 'INPUT' &&
    focus.type === 'text' &&
    activeForm &&
    saved.has(g.turn + ':' + activeForm);
  const cursor = editing || typing ? focus.selectionStart : null;
  const expanded = [...app.querySelectorAll('details[open]')].map(
    (el) => el.id,
  );
  const oldLog = $('chatLog');
  const oldTop = oldLog?.scrollTop;
  const reviewing =
    g.phase === 'unmask' && oldLog?.dataset.turn === String(g.turn);
  const reading =
    g.phase === 'chatting' &&
    oldLog?.dataset.turn === String(g.turn) &&
    oldLog.scrollHeight - oldLog.clientHeight - oldLog.scrollTop > 8;
  app.innerHTML =
    (!hosting && !g.hostOnline
      ? '<div class="notice">Ведучий відновлює зв’язок. Чекаємо до 5 хвилин.</div>'
      : '') +
    (!hosting && !me
      ? join()
      : `<div class="gameLabel" style="color:${game().color}">${game().name}</div>` +
        (hosting || !isTeam()
          ? ''
          : `<p>${esc(me.nick)}　·　${name(me.team)}</p>`) +
        (g.phase === 'lobby'
          ? (mode === 'exchange' ? exchangeLobby(g) : '') + lobby()
          : mode === 'witness'
            ? playing()
            : partyScreen(g, me, button, esc)) +
        `<div class="spread line"><small>Кімната ${room}</small>
    ${hosting ? `<details id="menu"><summary>Керування кімнатою</summary>${g.replay ? button('lobby', 'Обнулити рахунок', 'quiet') : g.phase !== 'lobby' ? button('lobby', 'Повернути всіх у лобі', 'quiet') : ''} ${button('close', 'Закрити кімнату', 'quiet danger')}</details>` : button('leave', 'Вийти з кімнати', 'quiet')}</div>`);
  for (const id of expanded) if ($(id)) $(id).open = true;
  for (const newForm of app.querySelectorAll('form[data-action]')) {
    newForm.dataset.turn = g.turn;
    for (const [key, value] of saved.get(
      g.turn + ':' + newForm.dataset.action,
    ) || [])
      if (newForm.elements.namedItem(key))
        newForm.elements.namedItem(key).value = value;
    distinctOptions(newForm);
  }
  if (editing && $('nick')) {
    $('nick').focus({ preventScroll: true });
    $('nick').setSelectionRange(cursor, cursor);
  }
  if (typing) {
    const input = app.querySelector(
      `form[data-action="${activeForm}"] input[name="${focus.name}"]`,
    );
    if (input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(cursor, cursor);
    }
  }
  if (mode === 'exchange') {
    updateOrders(g);
    if (focus?.dataset.asset !== undefined)
      app
        .querySelector(`[data-asset="${focus.dataset.asset}"]`)
        ?.focus({ preventScroll: true });
  }
  if (reviewing && $('chatLog')) $('chatLog').scrollTop = oldTop;
  if (g.phase === 'chatting' && $('chatLog')) {
    const log = $('chatLog');
    log.scrollTop = reading ? oldTop : log.scrollHeight;
    if (reading) log.dataset.read = oldLog.dataset.read;
    log.onscroll = () => {
      if (log.scrollHeight - log.scrollTop - log.clientHeight <= 8) {
        log.dataset.read = log.dataset.sequence;
        $('chatJump').hidden = true;
      }
    };
    if (reading) refreshChat(g, esc);
  }
  tick();
}
app.oninput = (e) => {
  if (e.target.dataset.asset !== undefined) updateOrders(g);
  if (e.target.id === 'nick') {
    nick = e.target.value;
    dirty = true;
  }
};
function distinctOptions(form) {
  if (form?.dataset.action === 'unmask' && g.chatMode === 'roles') return;
  if (!['unmask', 'chain'].includes(form?.dataset.action)) return;
  const fields = [...form.querySelectorAll('select')];
  const selected = new Set(fields.map((field) => field.value).filter(Boolean));
  for (const field of fields)
    for (const option of field.options)
      option.disabled =
        option.value !== field.value && selected.has(option.value);
}
app.onchange = (e) => {
  const el = e.target;
  if (el.tagName === 'SELECT') distinctOptions(el.form);
  if (el.name === 'variant') configureExchange();
  if (el.dataset.t !== undefined)
    draft[+el.dataset.t][+el.dataset.i] = el.value;
  if (el.id === 'nick' && me && dirty) send('edit', { nick });
};
app.onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.id === 'nick' && me) e.target.blur();
};
app.onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.dataset.action) {
    const data = Object.fromEntries(new FormData(form));
    if (form.dataset.action === 'say') {
      $('sayText').dataset.pending = data.text;
      $('sayText').focus();
    }
    if (form.dataset.action === 'order') {
      const orders = Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, Number(v)]),
      );
      return send('order', { orders });
    }
    if (data.hunter) data.hunter = +data.hunter;
    return send(form.dataset.action, data);
  }
  if (form.id === 'entry') {
    const code = incoming($('code').value);
    if (!codeRE.test(code))
      return notify('Введи шість символів із табло або встав посилання.');
    connect(code);
  } else if (form.id === 'setup') {
    const data = new FormData(form);
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ...(usesCycles() ? { cycles: +data.get('cycles') } : {}),
          ...(mode === 'chat'
            ? { chatMode: data.get('chatMode'), minutes: +data.get('minutes') }
            : {}),
          ...(mode === 'exchange'
            ? { variant: data.get('variant'), modifier: data.get('modifier') }
            : {}),
          rounds: +data.get('rounds') || 5,
          level: data.get('level') || 'M',
          target: +data.get('target'),
          names:
            game().teams || data.get('variant') === 'teams'
              ? [data.get('a'), data.get('b')]
              : ['А', 'Б'],
        }),
      });
      const result = await response.json();
      if (!response.ok)
        return notify(result.error || 'Не вдалося створити кімнату.');
      save('host', result);
      save('mode:' + result.code, mode);
      connect(result.code, result.token);
    } catch {
      notify('Не вдалося створити кімнату. Перевір підключення.');
    } finally {
      btn.disabled = false;
    }
  } else if (form.id === 'join')
    send('join', {
      team: preferred,
      nick,
      seen: deckHistory(mode),
    });
};
app.onclick = async (e) => {
  const btn = e.target.closest('[data-cmd]');
  if (!btn) return;
  const [cmd, n, slot, value] = btn.dataset.cmd.split(':');
  switch (cmd) {
    case 'speaker':
      return send(cmd, { index: +n });
    case 'react':
      return send(cmd, { index: +n, on: !g.likes.includes(+n) });
    case 'evidence':
      return send(cmd, { index: +n });
    case 'latest':
      $('chatLog').scrollTop = $('chatLog').scrollHeight;
      return;
    case 'adjust':
      return send('adjust', {
        side: +n,
        slot: slot === '' ? null : +slot,
        value: JSON.parse(value),
      });
    case 'home':
      return home();
    case 'setup':
      mode = n || 'witness';
      return setup();
    case 'credit':
      return send(cmd, { number: +n, done: !g.links[n].done });
    case 'heard':
      return send(cmd, { hit: !g.hit });
    case 'exclude':
    case 'restoreTrap':
      return send('exclude', { number: +n, removed: cmd === 'exclude' });
    case 'mark': {
      const group = g.groups.find((x) => x.authors.includes(+n));
      return send(cmd, { number: +n, hit: !group.hit });
    }
    case 'rule':
      return send(cmd, { guessed: n === 'yes' });
    case 'borrow':
    case 'reroll':
      return send(cmd);
    case 'redial':
      if (
        confirm(
          mode === 'witness'
            ? `${canPlay() ? 'Роздати нову справу?' : 'Відкрити лобі для заміни гравців?'} Поточну справу й голоси скасуємо. Рахунок і номер раунду збережемо.`
            : 'Розпочати цей раунд заново з гравцями онлайн? Поточні картки й введені дані буде втрачено.',
        )
      )
        send(cmd);
      return;
    case 'choose':
      return send(cmd, { pick: n });
    case 'plus':
    case 'minus':
      return stepOrder(g, +n, cmd === 'plus' ? 1 : -1);
    case 'verify':
      return send(cmd, { lot: +n });
    case 'buy':
      return send(cmd);
    case 'entry':
      return entry();
    case 'resume':
      return connect(read('last'));
    case 'restore': {
      const last = hostToResume();
      return last ? connect(last.code, last.token) : home();
    }
    case 'copy':
      try {
        await navigator.clipboard.writeText(link());
        notify('Посилання скопійовано');
      } catch {
        prompt('Скопіюй посилання', link());
      }
      return;
    case 'qr': {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = `<form method="dialog"><button class="quiet">Закрити</button></form><h2>${room}</h2><div id="qr"></div>`;
      document.body.append(dialog);
      dialog.onclose = () => dialog.remove();
      dialog.showModal();
      new QRCode($('qr'), { text: link(), width: 200, height: 200 });
      return;
    }
    case 'team':
      preferred = +n;
      render();
      return;
    case 'select': {
      const a = g.players.find((p) => p.number === selected && p.online);
      const b = g.players.find((p) => p.number === +n);
      if (a && b && a.team !== b.team) {
        send('swap', { a: selected, b: +n });
        selected = null;
      } else selected = selected === +n ? null : +n;
      render();
      return;
    }
    case 'cancel':
      selected = null;
      render();
      return;
    case 'move':
    case 'shuffle':
      send(cmd, { a: selected });
      selected = null;
      return;
    case 'switch':
      return send('edit', { nick, team: 1 - me.team });
    case 'force':
      if (confirm('Показати розгадку? Врахуємо лише вже надіслані голоси.'))
        send('next');
      return;
    case 'lobby':
      if (confirm('Повернути всіх у лобі й обнулити рахунок?')) send(cmd);
      return;
    case 'close':
      if (confirm('Закрити кімнату для всіх?')) send(cmd);
      return;
    case 'leave':
      if (
        g.phase === 'lobby' ||
        confirm('Вийти? Повернутися можна буде лише в лобі.')
      )
        send(cmd);
      return;
    case 'submit':
      return send(cmd, { picks: draft });
    case 'talk':
      return send('talk', { team: +n });
    case 'skip':
    case 'next':
      if (
        g.phase === 'planting' &&
        g.count < g.people.length - 2 &&
        !confirm('Ще не всі поставили пастки. Перейти до перевірки без решти?')
      )
        return;
      if (
        g.phase === 'inspectTraps' &&
        !g.count &&
        !confirm('Усі пастки вилучено. Почати пояснення без пасток?')
      )
        return;
      if (
        mode === 'twin' &&
        g.phase === 'bonus' &&
        !g.sent &&
        !confirm('Двійник ще не відповів. Завершити без бонусної спроби?')
      )
        return;
      if (
        [
          'respond',
          'suspect',
          'rate',
          'unmask',
          'chain',
          'trap',
          'predict',
          'compose',
          'recognize',
        ].includes(g.phase) &&
        g.count <
          g.people.length -
            (g.phase === 'rate' ? 2 : g.phase === 'recognize' ? 1 : 0) &&
        !confirm('Ще не всі відповіли. Врахувати лише надіслані відповіді?')
      )
        return;
      if (
        mode === 'auction' &&
        ['bid', 'market'].includes(g.phase) &&
        teams.some(
          (team) =>
            !g.locked[team] &&
            (g.phase === 'bid' || g.lot === 4 || g.counts[team] > 0) &&
            g.counts[team] < g.people.filter((p) => p.team === team).length,
        ) &&
        !confirm(
          g.phase === 'bid'
            ? 'Не всі зробили ставку. Закрити лот?'
            : 'Не всі проголосували. Голоси, які вже подали, можуть остаточно зафіксувати відповідь. Завершити обмін?',
        )
      )
        return;
      if (
        mode === 'exchange' &&
        g.phase === 'trade' &&
        g.submittedCount < g.people.length &&
        !confirm(
          'Не всі подали заявки. Закрити торги? Решта пропустить цей раунд.',
        )
      )
        return;
      if (
        mode === 'hotline' &&
        g.phase === 'identify' &&
        g.count < g.people.length - (g.legacy ? 0 : 1) &&
        !confirm(
          'Ще не всі відповіли. Розкрити картки й зарахувати лише подані відповіді?',
        )
      )
        return;
      return send(cmd);
    case 'pause':
    case 'extend':
      return send(cmd);
  }
};
const witnessGuide = $('guide').innerHTML;
$('help').onclick = () => {
  const close =
    '<form method="dialog"><button aria-label="Закрити" class="quiet">✕</button></form>';
  $('guide').innerHTML = app.querySelector('.collection')
    ? close +
      '<h2 id="guideTitle">Як почати</h2><p>Ведучий обирає гру, створює кімнату й показує табло в Discord. Гравці відкривають посилання або вводять код на своїх телефонах. Правила кожної гри доступні в кімнаті.</p>'
    : game().rules
      ? close + `<h2 id="guideTitle">${game().name}</h2>` + gameRules(game())
      : witnessGuide;
  $('guide').showModal();
};
$('brand').onclick = (e) => {
  e.preventDefault();
  home();
};
const params = new URLSearchParams(location.search);
const initial = incoming(params.get('code') || '');
const lastHost = read('host', null);
if (codeRE.test(initial)) connect(initial);
else if (params.get('role') === 'player') entry();
else if (params.get('role') === 'host') {
  const code = history.state?.code;
  const active = code === lastHost?.code ? lastHost : hostToResume();
  if (active && (!code || active.code === code))
    connect(active.code, active.token);
  else if (!code) setup();
  else home();
} else home();
