import {
  games,
  gallery,
  poster,
  partyScreen,
  rules as gameRules,
} from './party.js';
import { callLength } from './hotline.js';
import { refreshChat, revealChat } from './chat.js';
import { selectChain } from './butterfly.js';
import { trapReady } from './wordtrap.js';
import { countHint } from './wordbid.js';
import { pickCard } from './double.js';
import { inspire, updateSplit } from './opinion.js';
import { updateEcho, zoomEcho } from './echo.js';
import { task, turnBar, pathGuide } from './turn.js';
import {
  adminMenu,
  boardLink,
  groupControls,
  stageGuide,
  controlMessage,
} from './room-play.js';
import {
  exchangeSetup,
  configureExchange,
  updateOrders,
  stepOrder,
  exchangeLobby,
  marketPane,
} from './exchange.js';
const $ = (id) => document.getElementById(id);
let mode = 'witness';
const game = () => (g?.legacy ? games[mode].classic : games[mode]);
const usesCycles = () =>
  [
    'hotline',
    'debate',
    'wordtrap',
    'mind',
    'wordbid',
    'double',
    'opinion',
    'echo',
  ].includes(mode);
const isTeam = () => game().teams || g?.variant === 'teams';
const app = $('app');
const mobile = window.pozaMobile;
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
  L: 'Легко',
  M: 'Звичайно',
  S: 'Складно',
  X: 'Експерт',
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
  if (
    (!e.key || ['sv2:host', 'sv2:last'].includes(e.key)) &&
    app.querySelector('.collection')
  )
    home();
});
function playerToResume() {
  try {
    const code = sessionStorage.getItem('sv2:activeRoom');
    if (code && read('id:' + code)) return code;
  } catch {
    // Use the most recent room if the tab has no storage.
  }
  return read('last', null);
}
function otherRooms(code) {
  const rooms = read('recentRooms', []);
  return Array.isArray(rooms)
    ? rooms.filter((c) => c !== code && codeRE.test(c) && read('id:' + c))
    : [];
}
function rememberPlayer(code) {
  try {
    sessionStorage.setItem('sv2:activeRoom', code);
  } catch {
    // Local storage is the fallback for other tabs.
  }
  save('recentRooms', [code, ...otherRooms(code)].slice(0, 10));
  if (read('last') !== code) save('last', code);
}
function forgetPlayer(code) {
  try {
    if (sessionStorage.getItem('sv2:activeRoom') === code)
      sessionStorage.removeItem('sv2:activeRoom');
  } catch {}
  const remaining = otherRooms(code);
  save('recentRooms', remaining);
  if (read('last') === code) save('last', remaining[0] ?? null);
}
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
function formError(form, text) {
  const alert = form.querySelector('.formError');
  if (!alert) return notify(text);
  alert.textContent = text;
  alert.hidden = false;
  alert.scrollIntoView({ block: 'nearest' });
}
const errorSlot = '<p role="alert" class="formError" hidden></p>';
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
  boardOnly = false,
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
  return text.replace(/[\s-]/gu, '').toUpperCase();
}
function reset() {
  clearRoomHeader();
  app.classList.remove('arrive');
  boardOnly = false;
  delete app.dataset.phase;
  delete app.dataset.view;
  delete app.dataset.game;
  delete app.dataset.turn;
  $('toast').hidden = true;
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
let catalog;
function home(restore = false) {
  reset();
  mode = 'witness';
  const active = playerToResume();
  app.innerHTML = `<section class="spread welcome"><div>
    <h1>Усі в зборі<em>?</em></h1>
    <p>Обери гру й запроси друзів. Кожен грає зі свого екрана.</p>
    </div><div class="homeActions">${active ? button('resume', 'Повернутися до гри · ' + esc(active), 'primary') : ''}
    ${button('entry', 'Приєднатися за кодом →', active ? 'quiet' : 'primary')}</div></section>
    <div class="catalogHead">
      <h2>Ігри <small id="found" aria-live="polite">${Object.keys(games).length}</small></h2>
      <input id="gameSearch" type="search" placeholder="Знайти гру…" aria-label="Пошук за назвою або темою" autocomplete="off">
      <label><span>Гравців</span><select id="partySize" aria-label="Кількість гравців"><option value="0">Усі</option>${Array.from(
        { length: 19 },
        (_, i) => i + 3,
      )
        .map((n) => `<option value="${n}">${n === 21 ? '21+' : n}</option>`)
        .join('')}</select></label>
    </div>
    <div id="emptyCatalog" hidden><p>Нічого не знайшли. Спробуй іншу назву або кількість гравців.</p>${button('resetFilters', 'Показати всі ігри', 'quiet')}</div>
    ${gallery()}
    ${mobile ? '<button class="quiet full" data-mobile="privacy">Політика конфіденційності</button>' : ''}`;
  if (restore && catalog) {
    $('gameSearch').value = catalog.phrase;
    $('partySize').value = catalog.size;
    filterGames();
    window.scrollTo(0, catalog.top);
    app
      .querySelector(`[data-cmd="${catalog.command}"]`)
      ?.focus({ preventScroll: true });
  }
  catalog = null;
}
const searchable = (text) =>
  text.toLowerCase().replace(/[^а-яіїєґa-z0-9]/gu, '');
function filterGames() {
  const size = Number($('partySize').value);
  const phrase = searchable($('gameSearch').value);
  let matches = 0;
  for (const card of app.querySelectorAll('.cover')) {
    const fits =
      !size ||
      (size >= +card.dataset.min &&
        (!card.dataset.max || size <= +card.dataset.max));
    card.hidden = !(
      fits &&
      searchable(card.querySelector('.coverText').textContent).includes(phrase)
    );
    if (!card.hidden) matches++;
  }
  $('found').textContent = matches;
  $('emptyCatalog').hidden = matches !== 0;
}
function setup() {
  window.scrollTo(0, 0);
  app.innerHTML = wrap(`${button('home', '← Усі ігри', 'quiet backLink')}
    <div class="setupTitle" style="--accent:${game().color}">
      <div class="badgeArt">${poster(mode)}</div>
      <div><span class="kicker">${game().size} гравців</span><h1>${game().name}</h1></div>
    </div>
    <p class="setupText">${game().description}</p>
    <form id="setup" class="panel stack">
    <label>Твій нік<input name="creator" minlength="2" maxlength="24" required value="${esc(nick)}" autocomplete="nickname" placeholder="Від 2 символів"></label>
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
        ? `<details class="teamSettings"><summary>Назви команд · Сови й Лисиці</summary><div class="row"><label>Команда А<input name="a" value="Сови" maxlength="24" required></label>
    <label>Команда Б<input name="b" value="Лисиці" maxlength="24" required></label></div></details>`
        : ''
    }
    ${
      mode === 'witness'
        ? `<label>Складність<select name="level">${select(levels, 'M')}</select></label>
    <label>До скількох балів граємо?<select name="target">${select({ 12: '12 балів', 18: '18 балів', 24: '24 бали', 0: 'Без обмеження' }, 12)}</select></label>`
        : usesCycles()
          ? `<label>Кількість кіл<select name="cycles">${select({ 1: '1 коло', 2: '2 кола', 3: '3 кола' }, 1)}</select></label><p>${mode === 'echo' ? 'За коло кожен раз дає підказку. Усі грають і голосують зі своїх екранів.' : mode === 'opinion' ? 'За коло кожен пропонує одну дилему. Після прогнозів усі побачать, хто що обрав.' : mode === 'double' ? 'За коло кожен один раз пояснює пару, а решту раундів відгадує.' : mode === 'wordbid' ? 'За коло кожен двічі торгується: раз починає, раз відповідає. В інших раундах відгадує.' : mode === 'mind' ? 'За коло кожен один раз стане головним гравцем.' : mode === 'wordtrap' ? 'За коло кожен раз пояснює, раз відгадує, а решту раундів ставить пастки.' : mode === 'debate' ? 'Кожен бере участь у двох дискусіях за коло. Сторони визначає жереб.' : 'Одне коло — по одному дзвінку на гравця. Кожен встигне і зателефонувати, і відповісти.'}</p>`
          : `<label>Раундів у партії<select name="rounds">${select({ 3: '3 · швидка гра', 5: '5 · стандарт', 10: '10 · довга гра', 15: '15 · марафон' }, 5)}</select></label>`
    }
    ${errorSlot}<button class="primary full">Створити кімнату →</button><small>Ти теж граєш. Код для друзів з’явиться в лобі.</small></form>`);
  if (mode === 'exchange') configureExchange();
}
function entry(message = '') {
  reset();
  mode = 'witness';
  const last = playerToResume();
  app.innerHTML =
    wrap(`${button('home', '← Усі ігри', 'quiet backLink')}<h1>Приєднатися до гри</h1>
    ${message ? `<div class="notice">${esc(message)}</div>` : ''}
    <form class="panel" id="entry"><label>Код кімнати або посилання
    <input required id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Наприклад, R7CX3K"></label>
    <small>Введи 6 символів із запрошення або встав посилання.</small>
    ${errorSlot}<button class="primary full">Знайти кімнату →</button></form>
    ${mobile ? '<button class="quiet full" data-mobile="qr">Зчитати QR-код зі знімка</button>' : ''}
    ${last ? button('resume', 'Повернутися · ' + esc(last), 'quiet') : ''}`);
}
function connect(code, hostToken, board = false) {
  reset();
  if (!codeRE.test(code)) return entry('Перевір код кімнати.');
  room = code;
  boardOnly = board;
  hosting = !!hostToken || boardOnly;
  token = boardOnly ? null : hostToken || read('id:' + room, null) || uuid();
  if (!hosting) save('id:' + room, token);
  if (hostToken) rememberTabHost({ code, token });
  history.replaceState(
    hosting ? { code } : null,
    '',
    boardOnly ? '/?board=' + code : hosting ? '/?role=host' : '/?code=' + code,
  );
  openSocket();
}
function openSocket() {
  clearRoomHeader();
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
      JSON.stringify(
        boardOnly
          ? { type: 'auth', board: true }
          : {
              type: 'auth',
              host: hosting,
              id: token,
              seen: deckHistory(read('mode:' + room, null)),
            },
      ),
    );
  socket.onmessage = (e) => {
    if (ws !== socket) return;
    clearTimeout(deadline);
    const data = JSON.parse(e.data);
    if (data.error) {
      if ($('join')) return formError($('join'), data.error);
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
    if (changed || data.paused || data.skippedTurn) $('echoViewer')?.close();
    const newProposal =
      !changed &&
      data.phase === 'pitch' &&
      g.topicVote != null &&
      data.proposals?.length > g.proposals?.length;
    const newScore =
      !changed &&
      data.phase === 'doubleConfirm' &&
      data.revision !== g.revision;
    const noMore =
      !changed && data.phase === 'doubleGuess' && data.noMore && !g.noMore;
    const newMotion = data.motion && !g?.motion;
    const reportsChanged =
      data.canReport !== g?.canReport ||
      JSON.stringify(data.reports) !== JSON.stringify(g?.reports);
    const myTurn =
      data.phase === 'discuss' &&
      data.speaking === data.me &&
      data.me &&
      data.speaking !== g?.speaking;
    const newTip =
      !changed && data.phase === 'brief' && data.incoming && !g.incoming;
    const proof =
      !changed &&
      data.phase === 'brief' &&
      data.inbox?.length > g.inbox?.length;
    const raised =
      !changed &&
      data.phase === 'brief' &&
      data.incoming?.guarantee > g.incoming?.guarantee;
    const accepted =
      !hosting &&
      !changed &&
      ((data.sent && !g.sent) ||
        (data.phase === 'trade' && data.order && !g.order) ||
        (g.options && !data.options && data.phase === 'answers'));
    const sameControl =
      !changed &&
      data.admin === g.admin &&
      data.paused === g.paused &&
      data.handover === g.handover &&
      data.support === g.support &&
      data.election === g.election &&
      data.agreed === g.agreed &&
      data.players.length === g.players.length &&
      data.players.every((p, i) => p.online === g.players[i].online);
    const sameChat =
      sameControl &&
      data.progress?.done === g.progress?.done &&
      data.skippedTurn === g.skippedTurn &&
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
      sameControl &&
      data.skippedTurn === g.skippedTurn &&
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
    const joined = data.me && !me;
    if (g?.admin !== data.admin) dismissMenu();
    g = data;
    mode = g.mode || 'witness';
    if (changed) save('mode:' + room, mode);
    if (!boardOnly && changed && g.drawn) saveDraws(g.drawn);
    offset = g.now - Date.now();
    me = g.players.find((p) => p.number === g.me);
    if (me) {
      if (joined) rememberPlayer(room);
      if (!dirty || nick === me.nick) {
        nick = me.nick;
        dirty = false;
      }
      save('nick', me.nick);
    }
    if (!boardOnly && Number.isInteger(g.package))
      save('history', [...new Set([...seen(), g.package])]);
    if (keepForm || keepBallot) {
      for (const count of app.querySelectorAll('[data-live-count]')) {
        const key = count.dataset.liveCount;
        count.textContent =
          key === 'ready'
            ? g.progress.done
            : key === 'orders'
              ? g.submittedCount
              : key === 'total'
                ? g.count
                : g.counts[Number(key)];
      }
      if (g.shared && me && !boardOnly) updateRoomMenu(true);
    } else if (sameChat) {
      refreshChat(g, esc, ack);
      if (reportsChanged && g.shared && me && !boardOnly) updateRoomMenu(true);
    } else render();
    if (reportsChanged && data.reports) notify('Нова скарга в меню «Кімната».');
    if (reportsChanged && data.canReport === false)
      notify('Скаргу надіслано адміністратору кімнати.');
    if (newTip) notify('Тобі надійшла порада. Відкрий «Переговори».');
    if (newProposal) notify('Додали нову тезу. Проголосуй ще раз.');
    if (newScore) notify('Бали змінилися. Звірте їх і підтвердьте ще раз.');
    if (noMore) notify('Підказки закінчилися. Можна дописати відповідь.');
    if (proof) notify('Тобі показали документ. Відкрий «Переговори».');
    if (raised) notify(`Гарантію збільшено до ${g.incoming.guarantee} ◉.`);
    if (changed || accepted || myTurn || newMotion) {
      $('toast').hidden = true;
      window.scrollTo(0, 0);
      if (accepted)
        app.querySelector('.accepted')?.scrollIntoView({ block: 'nearest' });
      if (me && g.shared && !newMotion)
        $('announcement').textContent = accepted
          ? 'Дію підтверджено.'
          : `Новий етап. ${task(g, me) ?? ''}`;
    }
  };
  socket.onclose = (e) => {
    clearTimeout(deadline);
    if (ws !== socket) return;
    if (e.code === 4000) {
      if (boardOnly) {
        home();
        notify('Табло закрито.');
        return;
      }
      if (e.reason === 'transferred') {
        if (tabHost()?.code === room) rememberTabHost(null);
        if (read('host')?.code === room) save('host', null);
        return connect(room, null, true);
      }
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
        forgetPlayer(room);
        if (e.reason !== 'removed') save('id:' + room, null);
        entry(
          e.reason === 'removed'
            ? 'Адміністратор виключив тебе з кімнати.'
            : e.reason === 'left'
              ? 'Ти вийшов з кімнати.'
              : 'Кімнату закрито або код неправильний.',
        );
      }
      return;
    }
    attempts++;
    for (const [key, fields] of captureForms())
      interruptedForms.set(key, fields);
    clearRoomHeader();
    app.innerHTML = wrap(
      `<h2>Зв’язок перервався</h2><p>Повертаємо тебе в кімнату ${room}…</p>${button('home', 'На головну', 'quiet')}`,
    );
    retry = setTimeout(openSocket, Math.min(8000, 500 * 2 ** attempts));
  };
}
function send(type, extra = {}) {
  if (boardOnly) return;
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
    ${errorSlot}<button class="primary full">Приєднатися →</button></form>`
  }
    ${button('entry', 'Інша кімната', 'quiet')}`);
}
function playerName(p) {
  return esc(p.nick) + (p.online ? '' : ' (офлайн)');
}
function lobby() {
  const online = g.players.filter((p) => p.online).length;
  const managing = hosting || (g.shared && g.admin === g.me);
  const ready = g.ready?.length ?? 0;
  const available = canPlay();
  const scope =
    mode === 'witness'
      ? `${levels[g.level]} · ${g.target ? 'до ' + g.target + ' балів' : 'без ліміту'}`
      : mode === 'opinion'
        ? `Кіл: ${g.cycles}`
        : mode === 'hotline'
          ? callLength(g.cycles, online)
          : `Раундів: ${usesCycles() ? g.cycles * online : g.rounds}`;
  const profile = hosting
    ? ''
    : `<details id="profile"><summary>${isTeam() && !managing ? 'Змінити нік або команду' : 'Змінити нік'}</summary>
    <label>Нік · зберігається автоматично<input id="nick" value="${esc(nick)}" minlength="2" maxlength="24" autocomplete="nickname"></label>
    ${isTeam() && !managing ? button('switch', 'Перейти в «' + name(1 - me.team) + '»', 'quiet') : ''}</details>`;
  const status = (p) =>
    !p.online
      ? '<small>Поза мережею</small>'
      : g.ready?.includes(p.number)
        ? '<small class="readyMark">✓ Готовий</small>'
        : '';
  const invite =
    hosting || g.shared
      ? `<section class="panel inviteCard"><div><small>Код кімнати</small><div class="code">${room}</div></div>
    <div class="inviteActions">${
      mobile
        ? `<button class="${available ? 'quiet' : 'primary'}" data-mobile="share">Запросити</button>${button('copy', 'Копіювати', 'quiet')}`
        : button('copy', 'Копіювати посилання', available ? 'quiet' : 'primary')
    } ${button('qr', 'QR-код', 'quiet')}</div></section>`
      : '';
  const heading = `<div class="spread lobbyHeading"><h1>Лобі</h1><small>${mode === 'chat' ? `${g.chatMode === 'roles' ? 'Увійди в роль' : 'Інкогніто'} · ${g.minutes} хв · ` : ''}${usesCycles() && !available ? `Кіл: ${g.cycles}` : scope}</small></div>
    ${stageGuide(g, me, esc)}${mode === 'exchange' ? exchangeLobby(g) : ''}
    ${invite}<div class="spread rosterTitle"><h2>${isTeam() ? 'Команди' : 'Учасники'}</h2><small>${online} онлайн${ready ? ' · Готові: ' + ready : ''}</small></div>`;
  const start =
    mode === 'wordtrap'
      ? trapReady(g, button, esc)
      : groupControls(g, button, esc);
  if (!isTeam())
    return `${heading}<section class="panel roster">${g.players.map((p) => `<div class="spread line"><b>${esc(p.nick)}${p === me ? ' · ти' : ''}${p.number === g.admin ? ' <small>адмін</small>' : ''}</b>${status(p)}</div>`).join('') || '<p>Запроси друзів за кодом.</p>'}${profile}</section>
      ${hosting ? button('next', 'Почати гру →', 'primary full', !available) : start}`;
  const chosen = g.players.find((p) => p.number === selected && p.online);
  const cards = teams
    .map(
      (t) => `<section class="panel ${teamClass(t)}">
    <h3 class="team">${name(t)} · ${roster(t).length}</h3>
    ${
      roster(t)
        .map((p) => {
          const text = `<span>${esc(p.nick)}${p === me ? ' · ти' : ''}</span>${status(p)}`;
          return managing && p.online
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
  return `${heading}
    ${g.replay ? `<div class="notice">Переграємо раунд ${g.round} з новими підказками. Рахунок збережено: ${name(0)} ${g.scores[0]} : ${g.scores[1]} ${name(1)}. Потрібно по двоє онлайн у кожній команді.</div>` : ''}
    <div class="grid teamRoster">${cards}</div>
    ${
      managing
        ? `${
            chosen
              ? `<div class="panel"><b>${esc(chosen.nick)}</b><p>Для обміну натисни на гравця з іншої команди.</p>
      <div class="row">${button('move', 'Перевести в «' + name(1 - chosen.team) + '»')}
      ${button('cancel', 'Скасувати', 'quiet')}</div></div>`
              : `<div class="spread shuffleLine"><small>Натисни на ім’я, щоб змінити команду.</small>${button('shuffle', 'Перемішати', 'quiet', online < 2)}</div>`
          }
      ${hosting ? button('next', mode === 'witness' ? 'Роздати уламки всім →' : 'Почати гру →', 'primary', !available) : ''}`
        : ''
    }${profile}${start}`;
}
function answers() {
  const statuses = teams
    .map(
      (t) =>
        `<div class="line spread"><b>${name(t)}</b>Відповіли: ${g.submitted[t]} з ${g.expected?.[t] ?? g.submitted[t] + roster(t).filter((p) => !p.voted).length}</div>`,
    )
    .join('');
  if (!g.options)
    return `<section class="panel"><h2 ${hosting ? '' : 'class="accepted" role="status"'}>${hosting ? 'Відповіді' : '✓ Твої відповіді прийнято'}</h2><div role="status">${statuses}</div>
    ${hosting ? (g.pendingOnline ? '<p>Чекаємо на обов’язкові відповіді всіх, хто онлайн.</p>' : button('force', 'Завершити без гравців офлайн', 'quiet')) : ''}</section>`;
  const group = (t) =>
    g.options[t]
      .map(
        (opts, i) =>
          `<label>${slots[i]}<select ${t === me.team ? 'required' : ''} data-t="${t}" data-i="${i}"><option value="">— Обрати —</option>${select(Object.fromEntries(opts.map((x) => [x, x])), draft[t][i])}</select></label>`,
      )
      .join('');
  return `<div id="ballot">
    <nav aria-label="Розділи відповідей"><a class="team ${teamClass(me.team)}" href="#own">Своя справа ↓</a><a class="team ${teamClass(1 - me.team)}" href="#bonus">Чужа справа ↓</a></nav>
    <div class="grid">
      <section id="own" class="panel ${teamClass(me.team)}"><h2 class="team">Своя справа · +2</h2>
      <p>${name(me.team)} · усі три обов’язкові</p>${group(me.team)}</section>
      <section id="bonus" class="panel ${teamClass(1 - me.team)}"><h2 class="team">Чужа справа · +1</h2>
      <p>${name(1 - me.team)} · За бажанням. Бал за кожну правильну відповідь, навіть якщо суперники теж вгадали.</p>${group(1 - me.team)}</section>
    </div><div class="formEnd"><small id="ownProgress" role="status"></small>${button('submit', 'Підтвердити відповіді', 'primary full')}</div></div>`;
}
function witnessReview(rows, team) {
  if (!hosting && !g.shared) return '';
  return `<details class="ruling" id="review-${team}"><summary>Скоригувати результат</summary>
  <p>${g.shared ? 'Додаткові бали має схвалити більшість суперників. Щоб зняти бали, потрібна згода більшості команди, яка їх втрачає.' : 'Змінюй бали кожної команди окремо. Зміни одразу бачать усі.'}</p>
  ${rows
    .map((r, i) => {
      const choice = (recipient, award, answer) =>
        button(
          `adjust:${team}:${i}:${r.points ^ award}`,
          `${name(recipient)} · ${r.points & award ? 'Зняти' : 'Зарахувати'} ${award === 2 ? '2 бали' : '1 бал'}`,
          'quiet',
          !answer,
        );
      return `<div class="line"><b>${slots[i]}</b><div class="rulingActions" role="group" aria-label="${slots[i]}">
    ${choice(team, 2, r.own)}
    ${choice(1 - team, 1, r.steal)}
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
    <br>${name(t)}: ${esc(r.ownTie ? 'Нічия' : r.own || '—')} ${r.points & 2 ? '<b>✓ +2</b>' : ''}
    <br>${name(1 - t)}: ${esc(r.stealTie ? 'Нічия' : r.steal || '—')} ${r.points & 1 ? '<b>✓ +1</b>' : ''}
    ${r.adjusted ? `<br><small class="gold">${g.shared ? 'Спільне рішення' : 'Рішення ведучого'}</small>` : ''}</div>`,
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
  const personal = g.shared && !hosting;
  const warning =
    hosting && g.interrupted?.length
      ? `<div class="notice">Під час раунду втратили зв’язок або вийшли: ${g.interrupted.map(esc).join(', ')}. Команді могло забракнути підказок.
    ${button('redial', canPlay() ? 'Переграти раунд' : 'Запросити заміну в лобі', 'quiet')}</div>`
      : '';
  const absent = g.players.filter((p) => !p.online);
  const heading =
    personal && g.phase !== 'result'
      ? `<div class="caseSummary"><span>${esc(g.theme)}</span><div>${teams.map((t) => `<b class="${teamClass(t)}">${name(t)} · ${g.scores[t]}</b>`).join('')}</div></div>
    ${absent.length ? `<p class="notice" role="status">${absent.map(playerName).join(', ')}. Може бракувати підказок.</p>` : ''}`
      : `<div class="spread witnessHeader"><span class="kicker">Раунд ${g.round} · ${esc(g.theme)}</span><small>${g.target ? 'Ціль: ' + g.target : 'Без ліміту'}</small></div>
    <div class="grid score">${teams
      .map(
        (
          t,
        ) => `<div class="panel ${teamClass(t)}"><div class="spread"><span class="team">${name(t)}</span>${g.scores[t]}</div>
      <small>${roster(t).map(playerName).join(', ')}</small></div>`,
      )
      .join('')}</div>
    ${warning}${
      personal
        ? ''
        : `<div class="steps">${Object.entries(phases)
            .map(([k, v]) =>
              k === g.phase ? `<b>${v}</b>` : `<span>${v}</span>`,
            )
            .join('')}</div>`
    }`;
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
            : hosting && !boardOnly
              ? 'Передати слово'
              : g.paused
                ? 'Пауза'
                : 'Чекає на чергу';
      const inner = `<span class="team">${name(t)}</span><span class="clock" data-talk-clock="${t}">${fmt(talk.left[t])}</span><small>${status}</small>`;
      return hosting && !boardOnly
        ? button(
            'talk:' + t,
            inner,
            'talkcard ' + teamClass(t) + (active ? ' active' : ''),
            active || !talk.left[t],
          )
        : `<div class="talkcard ${teamClass(t)}${active ? ' active' : ''}">${inner}</div>`;
    };
    const instruction = g.paused
      ? 'Допит на паузі.'
      : boardOnly
        ? 'Слухайте команду, чий таймер зараз працює.'
        : !hosting && me
          ? talk.active === null
            ? talk.first === null
              ? 'Допит ось-ось почнеться.'
              : 'Час команди завершився.'
            : me.team === talk.active
              ? 'Перекажіть підказки з пам’яті. Визначте, хто, де і що трапилося.'
              : 'Слухайте суперників. За кожну правильну відповідь у їхній справі — +1.'
          : talk.active === null
            ? talk.first === null
              ? 'Оберіть команду, яку допитувати першою. Її таймер почнеться одразу.'
              : talk.left.some(Boolean)
                ? 'Обери команду, яка має час, або переходь до відповідей.'
                : 'Час обох команд минув. Натисни «Далі».'
            : 'Час іде для підсвіченої команди. Можна перемкнути команду або натиснути «Далі».';
    return (
      heading +
      `<section class="panel">${personal ? '' : `<h2>Допит</h2><p id="instruction">${instruction}</p>`}
    <div class="grid talkTeams">${teams.map(card).join('')}</div>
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
    `<section class="${personal ? 'clueStack' : 'panel'}">
    ${
      personal
        ? ''
        : `<div class="spread"><h2>Запам’ятовування</h2><div class="clock" id="clock"></div></div>
    <p id="instruction">${
      hosting
        ? 'Усі читають свої підказки мовчки. Час спливе — текст зникне.'
        : 'Читай мовчки. Після відліку підказки зникнуть.'
    }</p>`
    }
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
      if (!left && g.talk.active === t && !g.shared) {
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
  const clock = $('clock');
  const overtime = g.suggested && !left;
  const time = overtime
    ? 'Без ліміту'
    : `${g.timer.end ? '' : 'Ⅱ '}${fmt(left)}`;
  if (clock.textContent !== time) {
    clock.textContent = time;
    clock.classList.toggle(
      'urgent',
      !g.suggested && !!g.timer.end && left <= 10,
    );
    clock.classList.toggle('overtime', !!overtime);
    clock.setAttribute(
      'aria-label',
      g.suggested
        ? overtime
          ? 'Час не обмежено'
          : `Орієнтовно ${left} с`
        : !left
          ? 'Час минув'
          : `${g.timer.end ? 'Залишилося' : 'Пауза'}: ${left} с`,
    );
    if ($('timeNote'))
      $('timeNote').textContent = g.suggested
        ? g.paused
          ? 'Пауза'
          : overtime
            ? ''
            : 'Орієнтир'
        : !left
          ? 'Час минув'
          : !g.timer.end
            ? 'Пауза'
            : g.shared
              ? ({
                  study: 'До допиту',
                  chatting: 'Час чату',
                  hunt: 'До підозр',
                  phone: 'Дзвінок',
                  explaining: 'Пояснення',
                  brief: 'До торгів',
                  trade: 'До закриття',
                }[g.phase] ?? '')
              : '';
  }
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
      $('clues')?.replaceChildren();
      if (!$('instruction')) return;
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
function formState({
  now,
  count,
  counts,
  submittedCount,
  pending,
  progress,
  ...state
}) {
  return JSON.stringify([progress?.total, state]);
}
function captureForms() {
  return new Map(
    [...app.querySelectorAll('form[data-action]')]
      .filter((f) => f.dataset.turn === String(g.turn))
      .map((f) => [f.dataset.turn + ':' + f.dataset.action, new FormData(f)]),
  );
}
function clearRoomHeader() {
  $('echoViewer')?.close();
  $('reportDialog')?.close();
  $('siteHeader').classList.remove('inRoom');
  $('identity').hidden = true;
  $('roomControls').hidden = true;
  $('roomControls').replaceChildren();
  $('announcement').textContent = '';
  app.style.removeProperty('--game');
  document.title = 'Поза протоколом · Ігри для друзів';
}
function updateRoomMenu(sameTurn) {
  const slot = $('roomControls');
  const open = sameTurn && $('roomTools')?.open;
  const boardOpen = open && $('boardTools')?.open;
  const reportsOpen = open && $('reports')?.open;
  const top = slot.querySelector('.roomSheet')?.scrollTop ?? 0;
  const focus = slot.contains(document.activeElement)
    ? document.activeElement
    : null;
  slot.hidden = false;
  slot.innerHTML = adminMenu(g, room, button, esc);
  if (open) $('roomTools').open = true;
  if (boardOpen) $('boardTools').open = true;
  if (reportsOpen && $('reports')) $('reports').open = true;
  if (open) slot.querySelector('.roomSheet').scrollTop = top;
  if (focus) {
    const cmd = focus.dataset.cmd;
    const replacement =
      open && cmd
        ? slot.querySelector(`[data-cmd="${CSS.escape(cmd)}"]`)
        : null;
    (
      replacement ??
      slot.querySelector(
        boardOpen ? '#boardTools summary' : '#roomTools > summary',
      )
    ).focus({ preventScroll: true });
  }
}
function playerHeader(sameTurn) {
  const identity = $('identity');
  $('siteHeader').classList.add('inRoom');
  app.style.setProperty('--game', game().color);
  identity.hidden = false;
  const round =
    g.phase === 'lobby'
      ? ''
      : mode === 'opinion' && g.cycle
        ? `Коло ${g.cycle}/${g.cycles}${g.position ? ` · Дилема ${g.position}/${g.size}` : ''}`
        : `Раунд ${g.round}${mode === 'witness' ? '' : ' / ' + g.rounds}`;
  identity.innerHTML = `<b style="color:${game().color}">${game().name}</b>
    <div>${round ? `<span>${round}</span>` : ''}<small>${esc(me.nick)}${isTeam() ? ` · ${name(me.team)}` : ''}</small></div>`;
  document.title = `${g.phase === 'lobby' ? 'Лобі' : round} · ${game().name}`;
  updateRoomMenu(sameTurn);
}
function dismissMenu(focus = false) {
  if (!$('roomTools')?.open) return;
  $('roomTools').open = false;
  if (focus)
    $('roomTools').querySelector('summary').focus({ preventScroll: true });
}
function reportDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'reportDialog';
  dialog.setAttribute('aria-labelledby', 'reportTitle');
  const people = g.players
    .filter((p) => p.number !== g.me)
    .map((p) => `<option value="${p.number}">${esc(p.nick)}</option>`)
    .join('');
  dialog.innerHTML = `<h2 id="reportTitle">Повідомити про порушення</h2>
    <p>Адміністратор кімнати побачить причину й вибраний нік, без твого імені або приватних карток. Якщо проблема з адміністратором, можна переобрати його в меню «Кімната».</p>
    <form method="dialog" class="stack">
    <label>На що скаржишся?<select name="subject"><option value="0">Контент у кімнаті</option>${people}</select></label>
    <label>Причина<select name="reason"><option value="abuse">Образи або погрози</option><option value="content">Неприйнятний контент</option><option value="personal">Чужі особисті дані</option><option value="spam">Спам</option></select></label>
    <button class="primary" value="send">Надіслати скаргу</button>
    <button class="quiet" value="cancel">Скасувати</button></form>`;
  dialog.onclose = () => {
    const form = dialog.querySelector('form');
    dialog.remove();
    if (dialog.returnValue === 'send')
      send('reportIssue', {
        number: Number(form.elements.subject.value),
        reason: form.elements.reason.value,
      });
  };
  document.body.append(dialog);
  dialog.showModal();
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#roomTools')) dismissMenu();
});
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('#roomTools')) dismissMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dismissMenu(true);
});
function gameBar() {
  const self = hosting
    ? boardOnly
      ? 'Публічне табло'
      : 'Табло ведучого'
    : esc(me.nick) + (isTeam() ? ` · ${name(me.team)}` : '');
  const round =
    g.phase !== 'lobby' &&
    !g.legacy &&
    mode !== 'witness' &&
    mode !== 'exchange'
      ? mode === 'opinion' && g.cycle
        ? `<span class="kicker">Коло ${g.cycle} / ${g.cycles}${g.position ? ` · Дилема ${g.position} / ${g.size}` : ''}</span>`
        : `<span class="kicker">Раунд ${g.round} / ${g.rounds}</span>`
      : '';
  const timer =
    !hosting && g.timer && mode !== 'witness' && !g.legacy && !g.standby
      ? '<div class="playerClock"><span class="clock" id="clock" role="timer"></span><small id="timeNote"></small></div>'
      : '';
  return `<div class="gameBar"><div><div class="gameLabel" style="color:${game().color}">${game().name}</div>${round}<small>${self}</small></div>${timer}</div>`;
}
function progress() {
  for (const group of app.querySelectorAll('.roleGuess')) {
    const answer = group.querySelector('input:checked');
    group.querySelector('.roleStatus').textContent = answer
      ? '✓ Обрано'
      : 'Обрати роль';
  }
  if ($('ownProgress')) {
    const count = draft[me.team].filter(Boolean).length;
    const steals = draft[1 - me.team].filter(Boolean).length;
    $('ownProgress').textContent =
      `Своя справа: ${count}/3${steals ? ' · Додатково: ' + steals : ''}`;
    const submit = app.querySelector('[data-cmd=submit]');
    submit.disabled = count !== 3;
    submit.textContent = submit.disabled
      ? 'Обери всі три'
      : 'Підтвердити відповіді';
  }
  for (const form of app.querySelectorAll('form[data-action]')) {
    if (mode === 'echo') updateEcho(form);
    const label = form.querySelector('.formProgress');
    if (!label) continue;
    const fields = [...form.querySelectorAll('[required]')];
    const total = new Set(fields.map((x) => x.name)).size;
    if (!total) continue;
    const missing = new Set(
      fields.filter((x) => x.validity.valueMissing).map((x) => x.name),
    );
    const footer = label.parentElement;
    footer.classList.toggle('incomplete', missing.size > 0);
    if (total < 2) continue;
    if (
      ['rate', 'unmask', 'wordVote', 'pairRatings'].includes(
        form.dataset.action,
      )
    ) {
      const submit = footer.querySelector('.primary');
      submit.dataset.submitLabel ??= submit.textContent;
      footer.classList.toggle('findMissing', missing.size > 0);
      submit.textContent = missing.size
        ? 'Знайти пропуск'
        : submit.dataset.submitLabel;
    }
    label.textContent = missing.size
      ? `Заповнено: ${total - missing.size} з ${total}`
      : `✓ Заповнено всі ${total}`;
    label.classList.toggle('complete', !missing.size);
  }
}
function boardScreen() {
  const empty = () => '';
  let content;
  if (g.phase === 'lobby')
    content = `<section class="panel"><h2>Приєднуйтесь за кодом</h2><div class="code">${room}</div>${g.players.map((p) => `<div class="line">${playerName(p)}</div>`).join('')}</section>`;
  else if (mode === 'witness') content = playing();
  else content = partyScreen({ ...g, host: true }, null, empty, esc);
  const progress =
    g.progress && !g.adminAdvance
      ? `<p>Участь: ${g.progress.done} / ${g.progress.total}</p>`
      : '';
  return (
    gameBar() +
    (g.paused ? '<p class="notice">Гра на паузі</p>' : '') +
    content +
    progress +
    `<small>Лише перегляд · кімната ${room}</small>`
  );
}
function render() {
  const saved = new Map([...interruptedForms, ...captureForms()]);
  interruptedForms.clear();
  const focus = document.activeElement;
  const editing = focus?.id === 'nick';
  const activeForm = focus?.form?.dataset.action;
  const typing =
    (focus?.type === 'text' || focus?.tagName === 'TEXTAREA') &&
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
  app.dataset.phase = g.phase;
  app.dataset.game = mode;
  app.dataset.view = hosting ? 'host' : me ? 'player' : 'joining';
  const sameTurn = app.dataset.turn === String(g.turn);
  app.classList.toggle('arrive', !sameTurn && !hosting);
  const personal = g.shared && me && !hosting;
  const moveFocus =
    !sameTurn &&
    personal &&
    app.contains(focus) &&
    focus.matches(':focus-visible');
  app.dataset.turn = g.turn;
  const previousControl = sameTurn ? focus?.dataset.cmd : null;
  const previousField =
    sameTurn && focus?.name && focus.form?.dataset.action
      ? {
          action: focus.form.dataset.action,
          name: focus.name,
          value: focus.value,
        }
      : null;
  const oldPane = sameTurn
    ? app.querySelector('[data-market-pane]:not([hidden])')?.dataset.marketPane
    : null;
  if (boardOnly) {
    app.innerHTML = boardScreen();
    for (const el of app.querySelectorAll('form,button,.ruling')) el.remove();
    if (sameTurn) for (const id of expanded) if ($(id)) $(id).open = true;
    if ($('chatLog')) $('chatLog').scrollTop = $('chatLog').scrollHeight;
    tick();
    return;
  }
  if (personal) playerHeader(sameTurn);
  app.innerHTML =
    (!hosting && !g.hostOnline
      ? '<div class="notice">Ведучий відновлює зв’язок. Чекаємо до 5 хвилин.</div>'
      : '') +
    (!hosting && !me
      ? join()
      : (personal ? turnBar(g, button) : gameBar()) +
        (g.handover
          ? '<p class="notice">Адміністратор офлайн. Якщо за 20 секунд не повернеться, права отримає інший гравець.</p>'
          : '') +
        (g.paused
          ? '<div role="status" class="notice">Гра на паузі. Час збережено.</div>'
          : '') +
        (g.phase !== 'lobby' ? stageGuide(g, me, esc) : '') +
        (g.motion ? groupControls(g, button, esc) : '') +
        (g.skippedTurn
          ? '<p class="notice">Ти пропускаєш цей етап. З наступного знову граєш.</p>'
          : '') +
        `<div class="stageBody" ${g.paused || g.skippedTurn ? 'inert' : ''}>` +
        (g.phase === 'lobby'
          ? lobby()
          : mode === 'witness'
            ? playing()
            : partyScreen(g, me, button, esc)) +
        '</div>' +
        (g.phase === 'lobby' || g.phase === 'market' || g.motion
          ? ''
          : groupControls(g, button, esc)) +
        (hosting ? adminMenu(g, room, button, esc) : '') +
        (personal
          ? ''
          : `<div class="spread line roomFooter"><small>Кімната ${room}</small>
    ${hosting ? '' : button('leave', 'Вийти з кімнати', 'quiet')}</div>`));
  if (moveFocus) {
    const heading = app.querySelector('h1,h2');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }
  if (sameTurn) for (const id of expanded) if ($(id)) $(id).open = true;
  if (!sameTurn && $('ranking') && window.innerWidth >= 900)
    $('ranking').open = true;
  for (const newForm of app.querySelectorAll('form[data-action]')) {
    newForm.dataset.turn = g.turn;
    const previous = saved.get(g.turn + ':' + newForm.dataset.action);
    for (const [key, value] of previous || []) {
      const field = newForm.elements.namedItem(key);
      if (field?.type === 'checkbox') field.checked = true;
      else if (field) field.value = value;
    }
    // Another member of this fund accepted while this draft was still open.
    if (
      newForm.dataset.action === 'order' &&
      previous?.get('added') &&
      g.followed &&
      g.incoming
    )
      newForm.elements.namedItem(String(g.incoming.asset)).value = '0';
    distinctOptions(newForm);
    if (newForm.dataset.action === 'hint') countHint(newForm.elements.text);
    if (newForm.dataset.action === 'pickPair') pickCard(newForm);
    if (newForm.dataset.action === 'forecast') {
      updateSplit(newForm);
    }
  }
  if (editing && $('nick')) {
    $('nick').focus({ preventScroll: true });
    $('nick').setSelectionRange(cursor, cursor);
  }
  if (typing) {
    const input = app.querySelector(
      `form[data-action="${activeForm}"] [name="${focus.name}"]`,
    );
    if (input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(cursor, cursor);
    }
  }
  if (mode === 'exchange') {
    if (oldPane) marketPane(oldPane);
    updateOrders(g);
    if (focus?.dataset.asset !== undefined)
      app
        .querySelector(`[data-asset="${focus.dataset.asset}"]`)
        ?.focus({ preventScroll: true });
  }
  if (previousControl)
    app
      .querySelector(`[data-cmd="${CSS.escape(previousControl)}"]`)
      ?.focus({ preventScroll: true });
  if (previousField && !typing) {
    const fields = app.querySelectorAll(
      `form[data-action="${CSS.escape(previousField.action)}"] [name="${CSS.escape(previousField.name)}"]`,
    );
    [...fields]
      .find((field) => field.value === previousField.value)
      ?.focus({ preventScroll: true });
  }
  const bid = app.querySelector('[data-action="bid"] input[name="amount"]');
  if (bid) updateBid(bid);
  progress();
  if (reviewing && $('chatLog')) $('chatLog').scrollTop = oldTop;
  if (g.phase === 'chatting' && $('chatLog')) {
    const log = $('chatLog');
    log.scrollTop = reading ? oldTop : log.scrollHeight;
    if (reading) log.dataset.read = oldLog.dataset.read;
    log.onscroll = () => {
      if (!log.isConnected) return;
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
  const field = e.target;
  const error = field.form?.querySelector('.formError');
  if (error) error.hidden = true;
  if (field.form?.dataset.action) {
    field.closest('.fieldIssue')?.classList.remove('fieldIssue');
    if (field.required && field.type !== 'radio' && field.tagName !== 'SELECT')
      progress();
  }
  if (e.target.id === 'gameSearch') return filterGames();
  if (e.target.closest('.teamSettings')) {
    const f = e.target.form.elements;
    e.target.closest('.teamSettings').querySelector('summary').textContent =
      `Назви команд · ${f.a.value} й ${f.b.value}`;
  }
  if (e.target.type === 'range' && e.target.form?.dataset.action === 'forecast')
    updateSplit(e.target.form);
  if (e.target.dataset.limit) countHint(e.target);
  if (e.target.dataset.asset !== undefined) updateOrders(g, e.target);
  if (e.target.name === 'amount' && mode === 'auction') updateBid(e.target);
  if (e.target.id === 'nick') {
    nick = e.target.value;
    dirty = true;
  }
};
function updateBid(input) {
  const value = input.valueAsNumber;
  const tooSmall = g.locked.some(Boolean) && value > 0 && value < 15;
  const submit = input.form.querySelector('button.primary');
  submit.disabled = !input.validity.valid || tooSmall;
  submit.textContent = tooSmall
    ? 'Мінімум 15 або пас'
    : value === 0
      ? 'Пасувати'
      : input.validity.valid
        ? `Поставити ${value} ◉`
        : 'Перевір суму';
  for (const preset of input.form.querySelectorAll('[data-cmd^="bidAmount:"]'))
    preset.setAttribute(
      'aria-pressed',
      String(+preset.dataset.cmd.split(':')[1] === value),
    );
}
function distinctOptions(form) {
  if (form?.dataset.action === 'chain') return selectChain(form);
  if (form?.dataset.action === 'unmask' && g.chatMode === 'roles') return;
  if (form?.dataset.action !== 'unmask') return;
  const fields = [...form.querySelectorAll('select')];
  const selected = new Set(fields.map((field) => field.value).filter(Boolean));
  for (const field of fields)
    for (const option of field.options)
      option.disabled =
        option.value !== field.value && selected.has(option.value);
}
app.onchange = (e) => {
  const el = e.target;
  if (el.name === 'decision' || el.name === 'proposal') updateOrders(g, el);
  if (el.id === 'partySize') return filterGames();
  if (el.tagName === 'SELECT') distinctOptions(el.form);
  if (['variant', 'modifier'].includes(el.name)) configureExchange();
  if (el.dataset.t !== undefined)
    draft[+el.dataset.t][+el.dataset.i] = el.value;
  progress();
  if (el.id === 'nick' && me && dirty) send('edit', { nick });
};
app.onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.id === 'nick' && me) e.target.blur();
};
app.addEventListener('focusin', (event) => {
  if (event.target.id === 'sayText') revealChat(event.target);
});
// Guide the player to the first missing answer, including folded profiles.
app.addEventListener(
  'invalid',
  (event) => {
    const field = event.target;
    const settings = field.closest('.teamSettings');
    if (settings) settings.open = true;
    const form = field.form;
    if (!form?.dataset.action || !field.validity.valueMissing) return;
    event.preventDefault();
    if (
      field !==
      form.querySelector('input:invalid, select:invalid, textarea:invalid')
    )
      return;
    const profile = field.closest('.roleGuess');
    if (profile) profile.open = true;
    const block = field.closest('fieldset, .chatGuess') ?? field;
    block.classList.add('fieldIssue');
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
    notify(
      profile
        ? 'Обери роль для цього учасника.'
        : field.type === 'radio' || field.tagName === 'SELECT'
          ? 'Зроби вибір у виділеному полі.'
          : 'Заповни виділене поле.',
    );
  },
  true,
);
app.onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  if (mobile && ['setup', 'join'].includes(form.id) && !mobile.accept(form))
    return;
  if (form.dataset.action) {
    const data = Object.fromEntries(new FormData(form));
    if (form.dataset.action === 'say') {
      $('sayText').dataset.pending = data.text;
      $('sayText').focus();
    }
    if (form.dataset.action === 'recommend') {
      const [side, asset] = data.proposal.split(':');
      return send('recommend', {
        side,
        asset,
        guarantee: Number(data.guarantee),
      });
    }
    if (form.dataset.action === 'order') {
      const orders = Object.fromEntries(
        Object.entries(data)
          .filter(([key]) => /^\d+$/.test(key))
          .map(([k, v]) => [k, Number(v)]),
      );
      return send('order', {
        orders,
        follow: !!data.decision,
        guess:
          data.decision && data.decision !== 'use' ? data.decision : undefined,
      });
    }
    if (data.hunter) data.hunter = +data.hunter;
    return send(form.dataset.action, data);
  }
  if (form.id === 'entry') {
    const code = incoming($('code').value);
    if (!codeRE.test(code))
      return formError(
        form,
        'Перевір код: 6 латинських літер або цифр, без I, O, 0 і 1.',
      );
    connect(code);
  } else if (form.id === 'setup') {
    const data = new FormData(form);
    const btn = form.querySelector('button');
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'Створюємо кімнату…';
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          nick: data.get('creator'),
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
        return formError(form, result.error || 'Не вдалося створити кімнату.');
      save('mode:' + result.code, mode);
      save('id:' + result.code, result.token);
      return connect(result.code);
    } catch {
      formError(form, 'Не вдалося створити кімнату. Перевір підключення.');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  } else if (form.id === 'join')
    send('join', {
      team: preferred,
      nick,
      seen: deckHistory(mode),
    });
};
$('roomControls').onclick = app.onclick = async (e) => {
  const btn = e.target.closest('[data-cmd]');
  if (!btn) return;
  const [cmd, n, slot, value] = btn.dataset.cmd.split(':');
  switch (cmd) {
    case 'resetFilters':
      $('gameSearch').value = '';
      $('partySize').value = '0';
      filterGames();
      $('gameSearch').focus();
      return;
    case 'dismissTools':
      dismissMenu(true);
      return;
    case 'reportIssue':
      return reportDialog();
    case 'inspire':
      return inspire(btn.form);
    case 'moveSplit':
      return updateSplit(btn.form, Number(n));
    case 'passDilemma':
      if (
        confirm(
          'Не додавати дилему цього кола? Ти все одно голосуєш і прогнозуєш.',
        )
      )
        send(cmd);
      return;
    case 'pairCard':
      return pickCard(btn.form, n);
    case 'echoZoom':
      return zoomEcho(btn);
    case 'refreshPair': {
      const first = btn.form.elements.first.value;
      return send(cmd, { keep: first === '' ? null : Number(first) });
    }
    case 'pairPass':
      if (confirm('Пропустити відповідь за 0 балів?')) send(cmd);
      return;
    case 'noMore':
      return send(cmd);
    case 'changeRating':
      return send(cmd, { number: +n, value: +slot });
    case 'reportPair':
      return send(cmd, { value: !g.reported });
    case 'control': {
      const msg = controlMessage(g, n, slot);
      if (msg) send('control', msg);
      return;
    }
    case 'copyBoard':
      try {
        await navigator.clipboard.writeText(boardLink(room));
        notify('Посилання на табло скопійовано.');
      } catch {
        prompt('Посилання на табло', boardLink(room));
      }
      return;
    case 'agree':
      if (
        !g.agreed &&
        g.phase === 'chatting' &&
        $('sayText')?.value.trim() &&
        !confirm(
          'У тебе є ненадіслане повідомлення. Якщо всі готові, чат закриється. Завершити?',
        )
      )
        return;
      if (
        !g.agreed &&
        g.phase === 'market' &&
        app.querySelector('[data-action="solve"] select')?.value &&
        !confirm(
          'Ти вибрав підозрюваного, але ще не проголосував. Пропустити голосування за цей лот?',
        )
      )
        return;
      return send('agree', { value: !g.agreed, revision: g.revision });
    case 'elect':
      return send('elect', { number: +n });
    case 'voteTopic':
      return send('voteTopic', {
        choice: +n,
        proposalCount: g.proposals.length,
      });
    case 'doneSpeaking':
      return send('doneSpeaking', { index: +n });
    case 'confirmMission':
      return send('confirmMission', { value: n === 'yes' });
    case 'ruleVote':
      return send('ruleVote', { value: n === 'yes' });
    case 'share':
      return send('share', { document: n, to: Number(slot) });
    case 'guarantee':
      return send('guarantee', { amount: Number(n) });
    case 'bidAmount':
      btn.form.elements.amount.value = n;
      btn.form.elements.amount.dispatchEvent(
        new Event('input', { bubbles: true }),
      );
      return;
    case 'chainPick':
      return selectChain(btn.form, n);
    case 'marketPane':
      marketPane(n);
      app.querySelector('.marketTabs')?.scrollIntoView({ block: 'start' });
      return;
    case 'speaker':
      return send(cmd, { index: +n });
    case 'react':
      return send(cmd, { index: +n, on: !g.likes.includes(+n) });
    case 'latest':
      $('chatLog').scrollTop = $('chatLog').scrollHeight;
      return;
    case 'adjust':
      return send(g.shared ? 'proposeRule' : 'adjust', {
        side: +n,
        slot: slot === '' ? null : +slot,
        value: JSON.parse(value),
      });
    case 'home':
      return home(true);
    case 'setup':
      catalog = {
        phrase: $('gameSearch').value,
        size: $('partySize').value,
        top: window.scrollY,
        command: btn.dataset.cmd,
      };
      mode = n || 'witness';
      return setup();
    case 'credit':
      return send(cmd, { number: +n, done: !g.links[n].done });
    case 'ready':
      return send('ready', { value: !g.ready.includes(g.me), plan: g.plan });
    case 'voteWord':
      return send('voteWord', { guessed: n === 'yes' });
    case 'heard': {
      const entry = g.entries.find((x) => x.number === +n);
      return send(cmd, { number: +n, hit: !entry.hit });
    }
    case 'exclude':
    case 'restoreTrap':
      return send('exclude', { number: +n, removed: cmd === 'exclude' });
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
      if ($('gameSearch'))
        catalog = {
          phrase: $('gameSearch').value,
          size: $('partySize').value,
          top: window.scrollY,
          command: cmd,
        };
      return entry();
    case 'resume':
      return connect(playerToResume());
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
      if (confirm('Повернути всіх у лобі й обнулити рахунок?'))
        g.shared ? send('control', { command: 'lobby' }) : send(cmd);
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
        g.phase === 'brief' &&
        g.recommended < g.advisers &&
        !confirm('Ще не всі надіслали поради. Відкрити торги без решти?')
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
  $('guide').innerHTML = app.querySelector('.collection, #entry')
    ? close +
      '<h2 id="guideTitle">Як почати</h2><p><b>Є запрошення?</b> Відкрий посилання або натисни «Приєднатися за кодом» і введи шість символів.</p><p><b>Створюєш гру?</b> Обери гру, введи нік і надішли друзям код, QR або посилання. У лобі кожен підтверджує готовність.</p><p><b>Під час гри</b> дивись на завдання під назвою етапу. Кнопка «?» відкриває правила, а «Кімната» — учасників і керування. Якщо адмін відійшов, там можна обрати іншого.</p>'
    : game().rules
      ? close + `<h2 id="guideTitle">${game().name}</h2>` + gameRules(game())
      : witnessGuide;
  if (g?.shared && me) {
    const when = app.querySelector('.stageGuide')?.innerText;
    const clock = g.timer
      ? g.suggested
        ? 'Час — орієнтир. Навіть після нуля можна надіслати відповідь.'
        : 'Коли час спливе, етап завершиться автоматично.'
      : '';
    $('guideTitle').insertAdjacentHTML(
      'afterend',
      pathGuide(g) +
        (when && g.phase !== 'lobby'
          ? `<p class="helpNow">${esc(when)}</p>`
          : '') +
        (clock ? `<p>${clock}</p>` : ''),
    );
  }
  $('guide').showModal();
  $('guide').scrollTop = 0;
};
$('brand').onclick = (e) => {
  e.preventDefault();
  home();
};
const params = new URLSearchParams(location.search);
const initial = incoming(params.get('code') || '');
const lastHost = read('host', null);
const publicCode = incoming(params.get('board') || '');
if (codeRE.test(publicCode)) connect(publicCode, null, true);
else if (codeRE.test(initial)) connect(initial);
else if (params.get('role') === 'player') entry();
else if (params.get('role') === 'host') {
  const code = history.state?.code;
  const active = code === lastHost?.code ? lastHost : hostToResume();
  if (active && (!code || active.code === code))
    connect(active.code, active.token);
  else if (!code) setup();
  else home();
} else home();
