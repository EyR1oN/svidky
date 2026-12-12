/* «СВІДКИ» — UI: пульт ведучого (великий екран) + екран гравця (телефон).
 * Сервера нема: стан ведучого живе в його браузері, уламки кожного
 * гравця рахуються локально з коду кімнати, місця й номера раунду.
 */
(function () {
  'use strict';

  var DATA = window.SVIDKY_DATA;
  var CORE = window.SVIDKY_CORE;
  if (!DATA || !CORE) return;

  var HOST_KEY = 'svidky.host.v1';
  var PLAYER_KEY = 'svidky.player.v1';
  var PHASES = ['lobby', 'distribute', 'interrogateA', 'interrogateB', 'guessing', 'result'];

  function $(id) { return document.getElementById(id); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function fmtTime(totalSeconds) {
    var s = Math.max(0, Math.ceil(totalSeconds));
    var m = Math.floor(s / 60);
    var rest = s % 60;
    return m + ':' + String(rest).padStart(2, '0');
  }
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? Object.assign({}, fallback, JSON.parse(raw)) : Object.assign({}, fallback);
    } catch (e) { return Object.assign({}, fallback); }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватний режим */ }
  }

  /* ---------------- навігація ---------------- */
  function showView(name) {
    document.body.dataset.view = name;
    $('homeView').hidden = name !== 'home';
    $('hostView').hidden = name !== 'host';
    $('playerView').hidden = name !== 'player';
    if (name === 'host') renderHost();
    if (name === 'player') { renderTeamChoice(); renderPlayer(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  document.querySelectorAll('[data-show-view]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.dataset.showView === 'player') forceJoinView = true;
      showView(btn.dataset.showView);
    });
  });
  document.querySelectorAll('[data-home]').forEach(function (el) {
    el.addEventListener('click', function () { showView('home'); });
  });
  var dialog = $('howDialog');
  $('howOpenBtn').addEventListener('click', function () {
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  });
  $('howCloseBtn').addEventListener('click', function () { dialog.close(); });

  /* ---------------- статистика пулів ---------------- */
  (function renderDataStats() {
    var triples = DATA.characters.reduce(function (sum, ch) {
      var places = ch.refs.filter(function (id) {
        return DATA.places.some(function (p) { return p.id === id; });
      }).length;
      var events = (ch.eventRefs || []).filter(function (id) {
        return DATA.events.some(function (e) { return e.id === id; });
      }).length;
      return sum + places * events;
    }, 0);
    $('dataStats').textContent =
      DATA.characters.length + ' персонажів · ' + DATA.places.length + ' місць · ' + DATA.events.length +
      ' подій = ' + triples + ' сумісних історій. Жоден вечір не повторить попередній.';
  })();

  /* ================= ВЕДУЧИЙ ================= */
  function defaultHostState() {
    return {
      code: null, codeObj: null, players: 6, difficulty: 'M', target: 12,
      teamNames: { A: 'Команда А', B: 'Команда Б' }, seatNames: [],
      roomToken: null, hostToken: null, playerToken: null, rosterTeams: null, roomCode: null,
      scores: { A: 0, B: 0 }, round: 1, phase: 'lobby', started: false, dealtRound: 0, attempt: 0, seenUnion: [], submissions: { round: 0, teams: {} }, lastResult: null, facts: [],
      guesses: {}, stealGuesses: {}, stealSlots: [], checked: false,
      activePoints: 0, stealPoints: 0, log: [], finished: false,
    };
  }
  var host = loadJSON(HOST_KEY, defaultHostState());
  if (host.code && host.started === undefined) host.started = true;
  var hostEditing = !host.code;
  var setupPlayers = host.codeObj ? host.codeObj.players : (host.players || 6);
  var timer = { remaining: 90, running: false, endAt: 0 };

  function saveHost() {
    saveJSON(HOST_KEY, host);
    publishHostSync();
  }
  function currentHostRound() {
    return host.codeObj ? CORE.generateRound(host.codeObj, host.round, DATA, host.rosterTeams || undefined, host.attempt || 0) : null;
  }
  function teamName(id) {
    return (host.teamNames && host.teamNames[id]) || (id === 'A' ? 'Команда А' : 'Команда Б');
  }

  /* --- жива синхронізація з ведучим (Cloudflare WebSocket, якщо доступна) --- */
  var hostSyncClient = null;
  var hostSyncLive = false;
  var hostLivePresence = {};

  function randomTokenHex(bytes) {
    var arr = new Uint8Array(bytes);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(arr);
    else for (var i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256);
    return Array.from(arr).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function ensureHostTokens() {
    if (!host.roomToken) host.roomToken = randomTokenHex(16);
    if (!host.hostToken) host.hostToken = randomTokenHex(24);
    if (!host.playerToken) host.playerToken = randomTokenHex(24);
  }
  function hostSyncPayload() {
    if (!host.codeObj) return null;
    return {
      v: 1,
      code: host.code,
      round: host.round,
      phase: host.phase,
      teamNames: { A: teamName('A'), B: teamName('B') },
      players: host.codeObj.players,
      difficulty: host.codeObj.difficulty,
      finished: Boolean(host.finished),
      started: Boolean(host.started),
      rosterTeams: host.rosterTeams || null,
      attempt: host.attempt || 0,
      roomCode: host.roomCode || null,
      result: host.phase === 'result' ? host.lastResult || null : null,
      scores: { A: host.scores.A || 0, B: host.scores.B || 0 },
      timer: {
        running: Boolean(timer.running),
        endsAt: timer.running ? timer.endAt : null,
        remaining: timer.running ? Math.max(0, (timer.endAt - Date.now()) / 1000) : timer.remaining,
      },
    };
  }
  function publishHostSync() {
    if (hostSyncClient) hostSyncClient.publishState(hostSyncPayload());
  }
  function publishHostDeal() {
    if (!hostSyncClient || !host.codeObj || !host.started) return;
    host.dealtRound = host.round;
    var round = currentHostRound();
    if (!round) return;
    var deals = {};
    Object.keys(round.fragmentsBySeat).forEach(function (seat) {
      deals[seat] = round.fragmentsBySeat[seat].map(function (f) {
        return { text: f.text, slotLabel: f.slotLabel, kind: f.kind };
      });
    });
    hostSyncClient.publishRaw({ type: 'deal', round: host.round, code: host.code, deals: deals });
    saveHost();
    renderHost();
  }
  var hostSelectedSeat = null;
  function hostSeatConnected(seat) {
    return Boolean(hostLivePresence[seat] && hostLivePresence[seat].connected);
  }
  function hostTeamSeats() {
    var out = { A: [], B: [] };
    Object.keys(hostLivePresence || {}).forEach(function (key) {
      var entry = hostLivePresence[key];
      if (entry && entry.connected) out[entry.team === 'B' ? 'B' : 'A'].push(Number(key));
    });
    out.A.sort(function (a, b) { return a - b; });
    out.B.sort(function (a, b) { return a - b; });
    return out;
  }

  function connectHostSync() {
    if (!host.codeObj || !window.SVIDKY_SYNC) return;
    ensureHostTokens();
    if (!host.roomCode) {
      try { host.roomCode = CORE.makeRoomCode(host.codeObj); } catch (e) { host.roomCode = null; }
    }
    saveJSON(HOST_KEY, host);
    if (hostSyncClient) hostSyncClient.close();
    hostSyncClient = window.SVIDKY_SYNC.connect(
      { role: 'host', room: host.roomCode || host.roomToken, token: host.hostToken, playerToken: host.playerToken, players: host.codeObj.players, roomCode: host.roomCode || undefined },
      function (event) {
        if (event && event.type === 'presence') {
          hostLivePresence = event.seats || {};
          renderHost();
        } else if (event && event.type === 'seen-union') {
          host.seenUnion = event.hashes || [];
          saveJSON(HOST_KEY, host);
        } else if (event && event.type === 'submissions') {
          host.submissions = { round: event.round, teams: event.teams || {} };
          saveJSON(HOST_KEY, host);
          renderHost();
        }
      },
      function (online) {
        hostSyncLive = online;
        renderHost();
      }
    );
    publishHostSync();
    publishHostDeal();
  }

  function resetTimer(seconds) {
    timer.remaining = seconds;
    timer.running = false;
    timer.endAt = 0;
    renderTimer();
    publishHostSync();
  }
  function renderTimer() {
    var el = $('timerDisplay');
    var left = timer.running ? Math.max(0, (timer.endAt - Date.now()) / 1000) : timer.remaining;
    el.textContent = fmtTime(left);
    el.classList.toggle('is-running', timer.running);
    el.classList.toggle('is-low', timer.running && left <= 10);
    $('timerToggleBtn').textContent = timer.running ? 'Пауза' : 'Старт таймера';
  }

  function setPhase(phase) {
    host.phase = phase;
    if (phase === 'interrogateA' || phase === 'interrogateB') {
      var round = currentHostRound();
      resetTimer(round ? round.settings.timeSeconds : 90);
    } else {
      timer.running = false;
      renderTimer();
    }
    saveHost();
    renderHost();
  }

  function renderOptions(container, slots, selected, stateClass) {
    container.innerHTML = '';
    var round = currentHostRound();
    if (!round) return;
    slots.forEach(function (slot) {
      var wrap = document.createElement('div');
      wrap.className = 'guess-slot';
      var title = document.createElement('h4');
      title.innerHTML = escapeHtml(CORE.SLOT_LABELS[slot]) + ' <small>— ' + (selected[slot] ? 'обрано' : 'не обрано') + '</small>';
      wrap.appendChild(title);
      var list = document.createElement('div');
      list.className = 'option-list';
      round.options[slot].forEach(function (label) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'option-btn' + (selected[slot] === label ? ' is-selected' : '') + (stateClass && stateClass[slot] === label ? ' is-correct' : '');
        btn.textContent = label;
        btn.dataset.slot = slot;
        btn.dataset.value = label;
        btn.setAttribute('aria-pressed', selected[slot] === label ? 'true' : 'false');
        list.appendChild(btn);
      });
      wrap.appendChild(list);
      container.appendChild(wrap);
    });
  }

  function renderInviteQr() {
    var box = $('inviteQr');
    if (!box) return;
    if (!window.QRCode || !host.codeObj) { box.innerHTML = ''; return; }
    ensureHostTokens();
    var key = host.code + '|' + host.roomToken;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = '';
    var base = new URL(location.href);
    base.search = '';
    base.hash = '';
    var link = CORE.buildPlayerLink(base.toString(), host.codeObj, host.teamNames, null, {
      phase: 'lobby', room: host.roomToken, playerToken: host.playerToken,
    });
    try {
      new window.QRCode(box, {
        text: link, width: 176, height: 176,
        colorDark: '#0b1220', colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M,
      });
    } catch (e) { box.innerHTML = ''; }
  }

  function renderHost() {
    var hasGame = Boolean(host.code);
    $('hostSetup').hidden = hasGame && !hostEditing;
    $('codePanel').hidden = !hasGame;
    $('hostPlay').hidden = !hasGame || !host.started;
    if (!hasGame) {
      $('playerCountOut').textContent = String(setupPlayers);
      return;
    }

    var round = currentHostRound();
    if (!host.roomCode && host.codeObj) {
      try { host.roomCode = CORE.makeRoomCode(host.codeObj); } catch (e) { host.roomCode = null; }
    }
    $('roomCodeText').textContent = host.roomCode || host.code;
    $('scoreNameA').textContent = teamName('A');
    $('scoreNameB').textContent = teamName('B');
    $('scoreA').textContent = String(host.scores.A);
    $('scoreB').textContent = String(host.scores.B);
    function rosterNames(teamId) {
      var seats = (host.rosterTeams && host.rosterTeams[teamId]) || round.teams[teamId];
      return seats.map(function (seat) {
        var entry = hostLivePresence[seat];
        return entry && entry.nick ? entry.nick : ('Місце ' + seat);
      }).join(', ');
    }
    $('scoreSeatsA').textContent = rosterNames('A');
    $('scoreSeatsB').textContent = rosterNames('B');
    $('roundOut').textContent = String(host.round);
    $('activeTeamOut').textContent = 'Ходить: ' + teamName(round.activeTeam.id);

    var live = hostLivePresence || {};
    function seatReady(s) { return Boolean(live[s] && live[s].ready && live[s].readyRound === host.round); }
    var teamSeatsNow = hostTeamSeats();
    var presentCount = teamSeatsNow.A.length + teamSeatsNow.B.length;
    var activeRoster = (host.rosterTeams && host.rosterTeams[round.activeTeam.id]) || teamSeatsNow[round.activeTeam.id];
    var readyCount = activeRoster.filter(seatReady).length;
    $('presenceCount').textContent = presentCount + ' з ' + host.codeObj.players + ' тут' +
      (Object.keys(live).length ? ' · готові до допиту: ' + readyCount : '');

    var seatMap = $('seatMap');
    seatMap.innerHTML = '';
    var capSplit = Math.ceil(host.codeObj.players / 2);
    var teamCaps = host.started && host.rosterTeams
      ? { A: host.rosterTeams.A.length, B: host.rosterTeams.B.length }
      : { A: capSplit, B: host.codeObj.players - capSplit };
    ['A', 'B'].forEach(function (teamId) {
      var col = document.createElement('div');
      col.className = 'roster-team team-' + teamId;
      var occupied = teamSeatsNow[teamId].slice().sort(function (a, b) { return a - b; });
      var head = document.createElement('div');
      head.className = 'roster-head';
      head.innerHTML = '<strong>' + escapeHtml(teamName(teamId)) + '</strong><small>' + occupied.length + ' тут</small>';
      col.appendChild(head);
      var slots = Math.max(teamCaps[teamId], occupied.length);
      for (var slotIndex = 0; slotIndex < slots; slotIndex += 1) {
        var btn = document.createElement('button');
        btn.type = 'button';
        if (occupied[slotIndex] != null) {
          var occSeat = occupied[slotIndex];
          var entry = live[occSeat] || {};
          btn.className = 'roster-slot occupied' + (hostSelectedSeat === occSeat ? ' is-selected' : '') + (seatReady(occSeat) ? ' is-ready' : '');
          btn.dataset.seat = String(occSeat);
          btn.disabled = Boolean(host.started);
          btn.innerHTML = '<b>' + occSeat + '</b><span>' + escapeHtml(entry.nick || ('Місце ' + occSeat)) + '</span><small>' + (seatReady(occSeat) ? 'готовий ✓' : (entry.commander ? 'командир ★' : 'тут')) + '</small>';
        } else {
          btn.className = 'roster-slot empty' + (hostSelectedSeat ? ' is-target' : '');
          btn.dataset.emptyTeam = teamId;
          btn.disabled = Boolean(host.started) || !hostSelectedSeat;
          btn.innerHTML = '<span>Вільне місце</span><small>' + escapeHtml(teamName(teamId)) + '</small>';
        }
        col.appendChild(btn);
      }
      seatMap.appendChild(col);
    });
    var rosterHint = $('rosterHint');
    if (rosterHint) {
      if (host.started) {
        rosterHint.hidden = true;
      } else if (hostSelectedSeat) {
        var selEntry = live[hostSelectedSeat] || {};
        rosterHint.hidden = false;
        rosterHint.textContent = 'Вибрано: ' + (selEntry.nick || ('місце ' + hostSelectedSeat)) + '. Тепер тисни порожнє місце (перехід у команду) або іншого гравця (обмін). Повторний тиск скасовує вибір.';
      } else {
        rosterHint.hidden = false;
        rosterHint.textContent = 'Переставити гравця: тисни його картку, потім порожнє місце або іншого гравця.';
      }
    }

    var syncAvailable = Boolean(window.SVIDKY_SYNC && window.SVIDKY_SYNC.resolveBase());
    $('lobbyBox').hidden = Boolean(host.started) || !syncAvailable;
    var setCommanderBtn = $('setCommanderBtn');
    if (setCommanderBtn) {
      var selectedEntry = hostSelectedSeat ? live[hostSelectedSeat] : null;
      setCommanderBtn.hidden = !(hostSelectedSeat && !host.started && selectedEntry);
      if (selectedEntry) {
        setCommanderBtn.textContent = selectedEntry.commander
          ? 'Вже командир: ' + (selectedEntry.nick || '')
          : 'Зробити командиром: ' + (selectedEntry.nick || '');
        setCommanderBtn.disabled = Boolean(selectedEntry.commander);
      }
    }
    if (!host.started) {
      var canStart = teamSeatsNow.A.length >= 2 && teamSeatsNow.B.length >= 2;
      $('startGameBtn').disabled = !canStart;
      $('startGameBtn').textContent = canStart
        ? 'Почати гру · ' + presentCount + ' гравців'
        : 'Почати гру · тут ' + presentCount + ' (треба щонайменше по 2 у команді)';
      $('lobbyHint').textContent = teamSeatsNow.A.length < 2 || teamSeatsNow.B.length < 2
        ? 'Ще бракує гравців у команді «' + teamName(teamSeatsNow.A.length < 2 ? 'A' : 'B') + '». Гравці можуть обрати команду на вході.'
        : 'Команди укомплектовані. Можна переставляти гравців картками вище і стартувати.';
    }
    renderInviteQr();

    var primaryPhaseBtn = $('primaryPhaseBtn');
    var subsNow = (host.submissions && host.submissions.round === host.round) ? host.submissions.teams : {};
    var bothSubmitted = Boolean(subsNow.A && subsNow.B);
    if (host.phase === 'lobby') {
      primaryPhaseBtn.textContent = 'Гру ще не почато — старт кнопкою вгорі';
      primaryPhaseBtn.disabled = true;
    } else if (host.phase === 'distribute') {
      if (host.dealtRound !== host.round) {
        primaryPhaseBtn.textContent = 'Роздати уламки всім гравцям';
      } else {
        primaryPhaseBtn.textContent = 'Уламки роздано · До допиту команди А';
      }
      primaryPhaseBtn.disabled = false;
    } else if (host.phase === 'interrogateA') {
      primaryPhaseBtn.textContent = 'Завершити допит А · до допиту команди Б';
      primaryPhaseBtn.disabled = false;
    } else if (host.phase === 'interrogateB') {
      primaryPhaseBtn.textContent = 'Завершити допит Б · до відповідей';
      primaryPhaseBtn.disabled = false;
    } else if (host.phase === 'guessing') {
      primaryPhaseBtn.textContent = bothSubmitted
        ? 'Порівняти відповіді і підбити підсумки'
        : 'Чекаємо відповіді командирів…';
      primaryPhaseBtn.disabled = !bothSubmitted;
    } else {
      primaryPhaseBtn.textContent = 'Раунд завершено';
      primaryPhaseBtn.disabled = true;
    }
    $('backToDistributeBtn').hidden = host.phase === 'distribute' || host.phase === 'lobby';

    var readyEl = $('readyStatusOut');
    if (host.phase === 'lobby') readyEl.textContent = 'Лобі — чекаємо гравців';
    else if (host.phase === 'distribute') readyEl.textContent = 'Готові до допиту: ' + readyCount + ' з ' + activeRoster.length;
    else if (host.phase === 'interrogateA') readyEl.textContent = 'Допит команди А — вона обговорює у своєму каналі';
    else if (host.phase === 'interrogateB') readyEl.textContent = 'Допит команди Б — вона обговорює у своєму каналі';
    else if (host.phase === 'guessing') readyEl.textContent = 'Командири записують відповіді';
    else readyEl.textContent = 'Раунд завершено';
    $('gotoPlayBtn').hidden = !host.started;

    document.querySelectorAll('#phaseSteps li').forEach(function (li) {
      var idx = PHASES.indexOf(li.dataset.phase);
      var cur = PHASES.indexOf(host.phase);
      li.classList.toggle('is-active', idx === cur);
      li.classList.toggle('is-done', idx < cur);
    });

    var solved = host.phase === 'result';
    [['who', 'slotWho'], ['where', 'slotWhere'], ['what', 'slotWhat']].forEach(function (pair) {
      var el = $(pair[1]);
      el.textContent = solved ? round.answer[pair[0]].label : '?';
      el.parentElement.classList.toggle('is-solved', solved);
    });

    var forbidden = round.forbiddenWords || [];
    $('forbiddenBox').hidden = !forbidden.length;
    $('forbiddenWords').innerHTML = forbidden.map(function (w) {
      return '<span class="chip">' + escapeHtml(w.replace(/\*$/, '')) + '</span>';
    }).join('');

    var guessing = host.phase === 'guessing';
    $('guessPanel').hidden = !guessing;
    if (guessing) {
      var subs = (host.submissions && host.submissions.round === host.round) ? host.submissions.teams : {};
      var subA = subs.A ? 'надіслала' : 'ще не надіслала';
      var subB = subs.B ? 'надіслала' : 'ще не надіслала';
      $('submissionStatus').textContent =
        teamName('A') + ': ' + subA + ' · ' + teamName('B') + ': ' + subB;
      $('forceResultBtn').hidden = Boolean(subs.A && subs.B);
      $('submissionList').innerHTML = ['A', 'B'].map(function (teamId) {
        var sub = subs[teamId];
        var label = teamName(teamId) + (sub ? ' — відповіді командира «' + escapeHtml(sub.byNick || '') + '»' : '');
        if (!sub) return '<figure><figcaption>' + escapeHtml(label) + '</figcaption><span class="is-empty">Ще немає відповідей</span></figure>';
        var lines = CORE.SLOT_ORDER.map(function (slot) {
          return CORE.SLOT_LABELS[slot] + ' ' + escapeHtml(sub.answers[slot] || '—');
        }).join('<br>');
        return '<figure><figcaption>' + escapeHtml(label) + '</figcaption>' + lines + '</figure>';
      }).join('');
    }

    $('resultPanel').hidden = !solved;
    if (solved) {
      $('resultAnswers').innerHTML = CORE.SLOT_ORDER.map(function (slot) {
        return '<figure><figcaption>' + escapeHtml(CORE.SLOT_LABELS[slot]) + '</figcaption><strong>' +
          escapeHtml(round.answer[slot].label) + '</strong></figure>';
      }).join('');
      var resultLines = [];
      if (host.lastResult && Array.isArray(host.lastResult.breakdown)) {
        host.lastResult.breakdown.forEach(function (row) {
          resultLines.push(
            CORE.SLOT_LABELS[row.slot] + ': ' + teamName('A') + ' «' + (row.aAnswer || '—') + '» +' + row.aPoints +
            ' · ' + teamName('B') + ' «' + (row.bAnswer || '—') + '» +' + row.bPoints
          );
        });
      }
      $('resultBreakdown').textContent =
        (resultLines.length ? resultLines.join('  |  ') + '  ·  ' : '') +
        teamName('A') + ': +' + (host.lastResult ? host.lastResult.deltaA : host.activePoints || 0) + ' · ' +
        teamName('B') + ': +' + (host.lastResult ? host.lastResult.deltaB : host.stealPoints || 0) +
        (host.finished ? ' · Партію виграла команда «' + teamName(host.scores.A >= host.scores.B ? 'A' : 'B') + '»!'
          : ' · Рахунок ' + host.scores.A + ':' + host.scores.B + '.');
      $('nextRoundBtn').textContent = host.finished ? 'Нова партія з цим кодом ↺' : 'Наступний раунд →';
    }

    renderTimer();
  }

  function addLog(text) {
    host.log = (host.log || []).concat(text).slice(-40);
  }

  function createMatch() {
    if (hostSyncClient) { hostSyncClient.close(); hostSyncClient = null; }
    hostLivePresence = {};
    var difficulty = (document.querySelector('input[name="difficulty"]:checked') || {}).value || 'M';
    var seed = 10000 + Math.floor(Math.random() * 790000);
    var codeObj = { seed: seed, players: setupPlayers, difficulty: difficulty };
    host.codeObj = codeObj;
    host.code = CORE.makeCode(codeObj);
    host.roomCode = CORE.makeRoomCode(codeObj);
    host.players = setupPlayers;
    host.difficulty = difficulty;
    host.target = Number($('targetScore').value || 12);
    host.teamNames = {
      A: $('teamNameA').value.trim() || 'Команда А',
      B: $('teamNameB').value.trim() || 'Команда Б',
    };
    host.seatNames = [];
    host.roomToken = randomTokenHex(16);
    host.hostToken = randomTokenHex(24);
    host.playerToken = randomTokenHex(24);
    host.scores = { A: 0, B: 0 };
    host.round = 1;
    host.attempt = pickRoundAttempt(1);
    host.started = !(window.SVIDKY_SYNC && window.SVIDKY_SYNC.resolveBase());
    host.phase = host.started ? 'distribute' : 'lobby';
    host.facts = [];
    host.guesses = {}; host.stealGuesses = {}; host.stealSlots = [];
    host.checked = false; host.activePoints = 0; host.stealPoints = 0;
    host.finished = false;
    host.log = [];
    addLog('Партію створено: ' + setupPlayers + ' гравців, складність «' + CORE.DIFFICULTIES[difficulty].label + '», код ' + host.code + '.');
    hostEditing = false;
    saveHost();
    var round = currentHostRound();
    resetTimer(round.settings.timeSeconds);
    renderHost();
    connectHostSync();
    $('codePanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function refreshRosterForNextRound() {
    if (!host.codeObj || !Object.keys(hostLivePresence || {}).length) return;
    var roster = hostTeamSeats();
    var total = roster.A.length + roster.B.length;
    if (roster.A.length < 1 || roster.B.length < 1 || total < 2) return;
    var current = host.rosterTeams;
    var same = current && current.A.join(',') === roster.A.join(',') && current.B.join(',') === roster.B.join(',');
    if (same) return;
    host.rosterTeams = roster;
    var resized = { seed: host.codeObj.seed, players: total, difficulty: host.codeObj.difficulty };
    host.codeObj = resized;
    host.code = CORE.makeCode(resized);
    host.players = total;
    addLog('Склад на наступний раунд оновлено: ' + total + ' гравців.');
  }

  function pickRoundAttempt(roundNo) {
    var union = new Set(host.seenUnion || []);
    Object.keys(loadSeenStore()).forEach(function (h) { union.add(h); });
    for (var attempt = 0; attempt < 200; attempt += 1) {
      var candidate = CORE.generateRound(host.codeObj, roundNo, DATA, host.rosterTeams || undefined, attempt);
      if (!union.has(CORE.levelHash(candidate.answer))) return attempt;
    }
    return 0;
  }

  function resetRoundState() {
    refreshRosterForNextRound();
    host.attempt = pickRoundAttempt(host.round);
    host.dealtRound = 0;
    host.submissions = { round: 0, teams: {} };
    host.lastResult = null;
    host.facts = [];
    host.guesses = {}; host.stealGuesses = {}; host.stealSlots = [];
    host.checked = false; host.activePoints = 0; host.stealPoints = 0;
    host.phase = 'distribute';
    var round = currentHostRound();
    if (round) resetTimer(round.settings.timeSeconds);
  }

  function finishRoundIfTargetReached() {
    if (!host.target) return;
    if (host.scores.A >= host.target || host.scores.B >= host.target) host.finished = true;
  }

  function bothSubmitted() {
    var subs = (host.submissions && host.submissions.round === host.round) ? host.submissions.teams : {};
    return Boolean(subs.A && subs.B);
  }

  function computeResult() {
    var round = currentHostRound();
    if (!round || host.phase !== 'guessing') return;
    var subs = (host.submissions && host.submissions.round === host.round) ? host.submissions.teams : {};
    var delta = { A: 0, B: 0 };
    var breakdown = CORE.SLOT_ORDER.map(function (slot) {
      var correct = round.answer[slot].label;
      var aAns = subs.A && subs.A.answers ? subs.A.answers[slot] || '' : '';
      var bAns = subs.B && subs.B.answers ? subs.B.answers[slot] || '' : '';
      var aCorrect = aAns === correct;
      var bCorrect = bAns === correct;
      var bPredForA = subs.B && subs.B.prediction ? subs.B.prediction[slot] === correct : false;
      var aPredForB = subs.A && subs.A.prediction ? subs.A.prediction[slot] === correct : false;
      var aPoints = aCorrect ? 2 : (bPredForA ? 1 : 0);
      var bPoints = bCorrect ? 2 : (aPredForB ? 1 : 0);
      delta.A += aPoints;
      delta.B += bPoints;
      return {
        slot: slot, aAnswer: aAns, bAnswer: bAns,
        aCorrect: aCorrect, bCorrect: bCorrect, aPoints: aPoints, bPoints: bPoints,
      };
    });
    host.scores.A += delta.A;
    host.scores.B += delta.B;
    host.lastResult = {
      answers: {
        who: round.answer.who.label,
        where: round.answer.where.label,
        what: round.answer.what.label,
      },
      breakdown: breakdown,
      deltaA: delta.A,
      deltaB: delta.B,
    };
    addLog('Раунд ' + host.round + ' підбито: ' + teamName('A') + ' +' + delta.A + ', ' + teamName('B') + ' +' + delta.B + '.');
    host.phase = 'result';
    finishRoundIfTargetReached();
    saveHost();
    renderHost();
  }

  function startGame() {
    if (!host.codeObj || host.started) return;
    var roster = hostTeamSeats();
    var total = roster.A.length + roster.B.length;
    if (roster.A.length < 2 || roster.B.length < 2) return;
    var resized = { seed: host.codeObj.seed, players: total, difficulty: host.codeObj.difficulty };
    host.codeObj = resized;
    host.code = CORE.makeCode(resized);
    host.players = total;
    host.rosterTeams = roster;
    host.started = true;
    host.round = 1;
    host.scores = { A: 0, B: 0 };
    host.log = [];
    hostSelectedSeat = null;
    addLog('Гру почато: ' + total + ' гравців (' + roster.A.length + ' проти ' + roster.B.length + ').');
    resetRoundState();
    host.phase = 'distribute';
    saveHost();
    renderHost();
    $('hostPlay').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('startGameBtn').addEventListener('click', startGame);

  $('playersMinus').addEventListener('click', function () {
    setupPlayers = clamp(setupPlayers - 1, 4, 12);
    $('playerCountOut').textContent = String(setupPlayers);
  });
  $('playersPlus').addEventListener('click', function () {
    setupPlayers = clamp(setupPlayers + 1, 4, 12);
    $('playerCountOut').textContent = String(setupPlayers);
  });
  $('createMatchBtn').addEventListener('click', createMatch);
  $('editSetupBtn').addEventListener('click', function () {
    hostEditing = true;
    renderHost();
    $('hostSetup').scrollIntoView({ behavior: 'smooth' });
  });
  $('resetAllBtn').addEventListener('click', function () {
    if (!window.confirm('Скинути все і почати з чистого аркуша?\nКод, рахунок, назви команд і склад команд буде видалено з цього браузера.')) return;
    try { localStorage.removeItem(HOST_KEY); } catch (e) { /* приватний режим */ }
    if (hostSyncClient) {
      hostSyncClient.publishRaw({ type: 'close-room' });
      var closingHost = hostSyncClient;
      setTimeout(function () { closingHost.close(); }, 200);
      hostSyncClient = null;
    }
    hostSyncLive = false;
    hostLivePresence = {};
    hostSelectedSeat = null;
    host = defaultHostState();
    hostEditing = true;
    setupPlayers = 6;
    $('playerCountOut').textContent = '6';
    $('targetScore').value = '12';
    $('teamNameA').value = 'Команда А';
    $('teamNameB').value = 'Команда Б';
    $('teamPreset').value = 'custom';
    var diff = document.querySelector('input[name="difficulty"][value="M"]');
    if (diff) diff.checked = true;
    resetTimer(90);
    renderHost();
    $('hostSetup').scrollIntoView({ behavior: 'smooth' });
  });

  function startTimer() {
    if (!host.code || timer.running) return;
    if (timer.remaining <= 0) resetTimer(currentHostRound().settings.timeSeconds);
    timer.endAt = Date.now() + timer.remaining * 1000;
    timer.running = true;
    renderTimer();
  }

  $('primaryPhaseBtn').addEventListener('click', function () {
    var round = currentHostRound();
    if (host.phase === 'distribute') {
      if (host.dealtRound !== host.round) {
        publishHostDeal();
        resetTimer(round ? round.settings.studySeconds : 45);
        startTimer();
        publishHostSync();
      } else {
        setPhase('interrogateA');
        startTimer();
      }
    } else if (host.phase === 'interrogateA') {
      setPhase('interrogateB');
      startTimer();
    } else if (host.phase === 'interrogateB') {
      setPhase('guessing');
    } else if (host.phase === 'guessing' && bothSubmitted()) {
      computeResult();
    }
  });
  $('backToDistributeBtn').addEventListener('click', function () { setPhase('distribute'); publishHostDeal(); });

  $('seatMap').addEventListener('click', function (event) {
    if (!host.codeObj || host.started || !hostSyncClient) return;
    var slot = event.target.closest('.roster-slot');
    if (!slot) return;
    var emptyTeam = slot.dataset.emptyTeam;
    if (emptyTeam) {
      if (!hostSelectedSeat) return;
      hostSyncClient.publishRaw({ type: 'move', fromSeat: hostSelectedSeat, toTeam: emptyTeam === 'B' ? 'B' : 'A' });
      hostSelectedSeat = null;
      renderHost();
      return;
    }
    var seat = Number(slot.dataset.seat);
    if (!seat) return;
    if (hostSelectedSeat === seat) {
      hostSelectedSeat = null;
    } else if (hostSelectedSeat) {
      hostSyncClient.publishRaw({ type: 'swap', a: hostSelectedSeat, b: seat });
      hostSelectedSeat = null;
    } else {
      hostSelectedSeat = seat;
    }
    renderHost();
  });

  $('setCommanderBtn').addEventListener('click', function () {
    if (!hostSyncClient || !hostSelectedSeat || host.started) return;
    hostSyncClient.publishRaw({ type: 'set-commander', seat: hostSelectedSeat });
    hostSelectedSeat = null;
    renderHost();
  });
  $('gotoPlayBtn').addEventListener('click', function () {
    $('hostPlay').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('teamPreset').addEventListener('change', function (event) {
    var parts = event.target.value.split('|');
    if (parts.length !== 2) return;
    $('teamNameA').value = parts[0];
    $('teamNameB').value = parts[1];
  });

  $('timerToggleBtn').addEventListener('click', function () {
    if (!host.code) return;
    if (timer.running) {
      timer.remaining = Math.max(0, (timer.endAt - Date.now()) / 1000);
      timer.running = false;
    } else {
      startTimer();
    }
    renderTimer();
    publishHostSync();
  });
  $('timerResetBtn').addEventListener('click', function () {
    var round = currentHostRound();
    resetTimer(round ? round.settings.timeSeconds : 90);
  });
  $('timerExtendBtn').addEventListener('click', function () {
    if (timer.running) timer.endAt += 30000;
    else timer.remaining += 30;
    renderTimer();
    publishHostSync();
  });

  $('forceResultBtn').addEventListener('click', computeResult);

  $('nextRoundBtn').addEventListener('click', function () {
    if (host.finished) {
      host.scores = { A: 0, B: 0 };
      host.round = 1;
      host.finished = false;
      addLog('Нова партія з тим самим кодом ' + host.code + ' (гравці повертають раунд на 1 на своїх телефонах).');
    } else {
      host.round += 1;
      addLog('Почався раунд ' + host.round + '.');
    }
    resetRoundState();
    saveHost();
    renderHost();
    publishHostDeal();
    $('hostPlay').scrollIntoView({ behavior: 'smooth' });
  });
  $('restartMatchBtn').addEventListener('click', function () {
    host.scores = { A: 0, B: 0 };
    host.round = 1;
    host.finished = false;
    resetRoundState();
    addLog('Партію перезапущено з раунду 1.');
    saveHost();
    renderHost();
    publishHostDeal();
  });

  async function copyText(text, okMessage) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    $('copyOk').textContent = okMessage;
    window.setTimeout(function () { $('copyOk').textContent = ''; }, 2600);
  }
  $('copyCodeBtn').addEventListener('click', function () {
    copyText(host.roomCode || host.code, 'Код кімнати скопійовано — друзі можуть ввести його на головній сторінці гри.');
  });
  $('copyInviteBtn').addEventListener('click', function () {
    var base = new URL(location.href);
    base.search = '';
    base.hash = '';
    ensureHostTokens();
    if (!host.roomCode) {
      try { host.roomCode = CORE.makeRoomCode(host.codeObj); } catch (e) { host.roomCode = null; }
    }
    saveJSON(HOST_KEY, host);
    var link = CORE.buildPlayerLink(base.toString(), host.codeObj, host.teamNames, null, {
      phase: host.phase,
      roomCode: host.roomCode || undefined,
      room: host.roomCode ? undefined : host.roomToken,
      playerToken: host.roomCode ? undefined : host.playerToken,
    });
    copyText(link, 'Посилання скопійовано — надішли його друзям.');
  });

  /* ================= ГРАВЕЦЬ ================= */
  var player = loadJSON(PLAYER_KEY, {
    codeStr: '', codeObj: null, seat: null, selectedSeat: null, round: 1,
    peeks: {}, opened: {}, notes: '', revealedRound: null, readyRound: null, phase: 'distribute',
    roomToken: null, playerToken: null, nick: '', preferredSeat: 0, playerId: '',
    teamId: null, teamPref: 'A', rosterTeams: null, deal: { round: 0, fragments: [] }, attempt: 0,
    commander: false, result: null, answerDraft: {}, predictionDraft: {}, submittedLocal: null,
    teamNames: { A: 'Команда А', B: 'Команда Б' },
  });
  if (!player.teamNames || (!player.teamNames.A && !player.teamNames.B)) {
    player.teamNames = { A: 'Команда А', B: 'Команда Б' };
  }
  if (CORE.SESSION_PHASES.indexOf(player.phase) === -1) player.phase = 'distribute';
  if (!player.playerId) player.playerId = randomTokenHex(16);
  var pendingInvitePhase = null;
  var pendingInviteCodeObj = null;
  var forceJoinView = false;
  var urlRoomToken = null;
  var urlPlayerToken = null;
  var urlInviteCodeObj = null;
  var urlInviteNames = null;
  var urlRoomCode = null;
  var urlInvitePhase = null;
  var pendingInviteCodeStr = null;
  var pendingInviteNames = null;
  var pendingRoomToken = null;
  var pendingRoomCode = null;
  var pendingPlayerToken = null;
  var playerSyncClient = null;
  var playerSyncLive = false;
  var lobbyPresence = {};
  var joinRequested = false;
  var playerWelcomed = false;
  var joinTimer = null;
  var fragIndex = 0;
  var viewing = null; // {index, until, totalMs}

  function savePlayer() { saveJSON(PLAYER_KEY, player); }

  var SEEN_KEY = 'svidky.seen.v1';
  function loadSeenStore() {
    try {
      var parsed = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
  }
  function seenHashesList() { return Object.keys(loadSeenStore()).slice(-500); }
  function recordSeen(hash) {
    if (!hash) return;
    try {
      var store = loadSeenStore();
      if (store[hash]) return;
      store[hash] = Date.now();
      var keys = Object.keys(store);
      if (keys.length > 1000) keys.slice(0, keys.length - 1000).forEach(function (k) { delete store[k]; });
      localStorage.setItem(SEEN_KEY, JSON.stringify(store));
    } catch (e) { /* noop */ }
  }

  function loadProfileNick() {
    try {
      var parsed = JSON.parse(localStorage.getItem('svidky.profile') || '{}');
      return typeof parsed.nick === 'string' ? parsed.nick : '';
    } catch (e) { return ''; }
  }
  function saveProfileNick(nick) {
    try { localStorage.setItem('svidky.profile', JSON.stringify({ nick: nick })); } catch (e) { /* noop */ }
  }
  function cleanNick(value) {
    return String(value == null ? '' : value).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  }

  function publishPlayerSync() {
    if (!playerSyncClient) return;
    if (!playerWelcomed) {
      if (player.nick && (joinRequested || player.seat || player.preferredSeat)) {
        playerSyncClient.publishPlayer({
          type: 'join', nick: player.nick, team: player.teamPref || 'A',
          preferredSeat: player.preferredSeat || player.seat || 0,
          seen: seenHashesList(),
        });
      }
      return;
    }
    if (!player.seat) return;
    var ready = player.readyRound === player.round;
    playerSyncClient.publishPlayer({
      type: ready ? 'ready' : 'hello',
      seat: player.seat,
      round: player.round,
      ready: ready,
      seen: seenHashesList(),
    });
  }

  function showPlayerJoinError(message) {
    $('playerJoinError').textContent = message;
    renderPlayer();
  }

  function applySyncState(payload) {
    if (!payload || !player.codeObj) return;
    if (payload.code && player.codeStr && payload.code !== player.codeStr) {
      var parsedCode = null;
      try { parsedCode = CORE.parseCode(payload.code); } catch (e) { parsedCode = null; }
      if (!parsedCode) return;
      stopViewing();
      player.codeStr = payload.code;
      player.codeObj = parsedCode;
      player.deal = { round: 0, fragments: [] };
      player.opened = {};
      player.peeks = {};
      player.revealedRound = null;
      player.readyRound = null;
      fragIndex = 0;
    }
    if (payload.rosterTeams) player.rosterTeams = payload.rosterTeams;
    if (payload.roomCode) player.roomCode = payload.roomCode;
    player.result = payload.phase === 'result' ? payload.result || null : null;
    var roundChanged = payload.round !== player.round;
    if (roundChanged) {
      stopViewing();
      player.readyRound = null;
      player.deal = { round: 0, fragments: [] };
      fragIndex = 0;
    }
    if (payload.teamNames) {
      player.teamNames = {
        A: payload.teamNames.A || 'Команда А',
        B: payload.teamNames.B || 'Команда Б',
      };
    }
    if (payload.attempt !== undefined) player.attempt = payload.attempt || 0;
    player.round = payload.round;
    if (CORE.SESSION_PHASES.indexOf(payload.phase) !== -1) player.phase = payload.phase;
    savePlayer();
    renderPlayer();
  }

  function clearPlayerSession() {
    player.seat = null;
    player.preferredSeat = 0;
    player.teamId = null;
    player.rosterTeams = null;
    player.roomToken = null;
    player.playerToken = null;
    player.roomCode = null;
    player.readyRound = null;
    player.revealedRound = null;
    player.opened = {};
    player.peeks = {};
    player.deal = { round: 0, fragments: [] };
    player.attempt = 0;
    player.commander = false;
    player.result = null;
    player.answerDraft = {};
    player.predictionDraft = {};
    player.submittedLocal = null;
  }

  function forgetCurrentSession() {
    if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
    joinRequested = false;
    if (playerSyncClient) { playerSyncClient.close(); playerSyncClient = null; }
    playerSyncLive = false;
    playerWelcomed = false;
    pendingRoomToken = null;
    pendingPlayerToken = null;
    pendingInviteNames = null;
    pendingInviteCodeStr = null;
    pendingInviteCodeObj = null;
    pendingInvitePhase = null;
    clearPlayerSession();
    player.codeObj = null;
    player.codeStr = '';
    viewing = null;
    fragIndex = 0;
    $('identityMsg').textContent = '';
    savePlayer();
    showLiveJoinFields();
    $('inviteLinkInput').value = '';
    renderTeamChoice();
    renderPlayer();
    renderTeamChoice();
  }

  function showLiveJoinFields() {
    $('liveJoinFields').hidden = false;
    $('joinSubmitBtn').textContent = 'Зайняти місце в грі';
  }

  function connectPlayerSync() {
    var roomCode = player.roomCode || pendingRoomCode;
    var roomToken = roomCode || player.roomToken || pendingRoomToken;
    var playerToken = player.playerToken || pendingPlayerToken || (roomCode ? 'player' : null);
    if (!window.SVIDKY_SYNC || !roomToken || !playerToken) {
      playerSyncLive = false;
      return;
    }
    if (playerSyncClient) playerSyncClient.close();
    playerWelcomed = false;
    var welcomed = false;
    playerSyncClient = window.SVIDKY_SYNC.connect(
      {
        role: 'player', room: roomToken, token: playerToken, roomCode: roomCode || undefined,
        seat: player.preferredSeat || player.seat || 0,
        nick: player.nick || undefined,
        team: player.teamId || player.teamPref || undefined,
        playerId: player.playerId || undefined,
      },
      function (event) {
        if (!event) return;
        if (event.type === 'presence') {
          lobbyPresence = event.seats || {};
          var ownEntry = player.seat ? lobbyPresence[player.seat] : null;
          if (ownEntry) {
            if (ownEntry.nick) player.nick = ownEntry.nick;
            if (ownEntry.team) player.teamId = ownEntry.team;
            player.commander = Boolean(ownEntry.commander);
            $('identityMsg').textContent = '';
            savePlayer();
          }
          renderTeamChoice();
          if (player.seat) renderPlayer();
        } else if (event.type === 'closed') {
          welcomed = false;
          playerWelcomed = false;
          playerSyncLive = false;
          joinRequested = false;
          pendingRoomToken = null;
          pendingPlayerToken = null;
          pendingRoomCode = null;
          pendingInviteNames = null;
          pendingInviteCodeStr = null;
          pendingInviteCodeObj = null;
          pendingInvitePhase = null;
          stopViewing();
          clearPlayerSession();
          player.codeObj = null;
          player.codeStr = '';
          savePlayer();
          showLiveJoinFields();
          $('inviteLinkInput').value = '';
          showPlayerJoinError('Ведучий закрив цю кімнату. Введи код або встав нове посилання від ведучого, щоб увійти в іншу гру.');
          if (playerSyncClient) { playerSyncClient.close(); playerSyncClient = null; }
        } else if (event.type === 'welcome') {
          welcomed = true;
          playerWelcomed = true;
          joinRequested = false;
          if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
          player.seat = event.seat;
          player.preferredSeat = event.seat;
          if (event.team) player.teamId = event.team;
          if (event.nick) player.nick = event.nick;
          playerSyncLive = true;
          pendingRoomToken = null;
          pendingPlayerToken = null;
          pendingInviteNames = null;
          pendingInviteCodeStr = null;
          pendingInviteCodeObj = null;
          savePlayer();
          renderPlayer();
          publishPlayerSync();
        } else if (event.type === 'seat') {
          player.seat = event.seat;
          player.preferredSeat = event.seat;
          if (event.team) player.teamId = event.team;
          savePlayer();
          renderPlayer();
        } else if (event.type === 'error') {
          joinRequested = false;
          if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
          if (event.code === 'room-not-found') {
            playerSyncLive = false;
            playerWelcomed = false;
            pendingRoomToken = null;
            pendingPlayerToken = null;
            pendingInviteNames = null;
            pendingInviteCodeStr = null;
            pendingInviteCodeObj = null;
            pendingInvitePhase = null;
            clearPlayerSession();
            player.codeObj = null;
            player.codeStr = '';
            savePlayer();
            showLiveJoinFields();
            $('inviteLinkInput').value = '';
            showPlayerJoinError('Цієї кімнати вже немає або її закрив ведучий. Відкрий нове посилання від ведучого.');
            if (playerSyncClient) { playerSyncClient.close(); playerSyncClient = null; }
          } else if (player.seat) {
            $('identityMsg').textContent = event.message || 'Не вдалося зберегти зміни.';
          } else {
            showPlayerJoinError(event.message || 'Не вдалося зайняти місце. Спробуй ще раз.');
          }
        } else if (event.type === 'answers-ack') {
          var ackEl = $('answerStatus');
          if (ackEl) ackEl.textContent = 'Відповіді надіслано ✓ Можна ще змінити їх до кінця фази.';
        } else if (event.type === 'deal') {
          if (event.code && player.codeStr && event.code !== player.codeStr) return;
          var prevDealRound = player.deal ? player.deal.round : 0;
          player.deal = { round: event.round, fragments: Array.isArray(event.fragments) ? event.fragments : [] };
          savePlayer();
          var dealtRoundNow = playerRound();
          if (dealtRoundNow && dealtRoundNow.round === event.round) {
            recordSeen(CORE.levelHash(dealtRoundNow.answer));
            publishPlayerSync();
          }
          renderPlayer();
          if (player.deal.round !== prevDealRound && player.phase === 'distribute' && player.deal.fragments.length) {
            startViewing(0, false);
          }
        } else if (event.type === 'state' && (welcomed || playerWelcomed)) {
          applySyncState(event.payload);
        }
      },
      function (online, info) {
        if (!online && info && (info.code === 4001 || info.code === 4002 || info.code === 4003)) {
          var message = info.code === 4001
            ? 'Цей нік уже зайнятий у кімнаті. Вигадай інший і спробуй ще раз.'
            : info.code === 4002
              ? 'У кімнаті більше немає вільних місць.'
              : 'Введи свій нік.';
          joinRequested = false;
          playerSyncLive = false;
          playerWelcomed = false;
          player.seat = null;
          showPlayerJoinError(message);
          if (playerSyncClient) { playerSyncClient.close(); playerSyncClient = null; }
          return;
        }
        playerSyncLive = online && welcomed;
        if (online) publishPlayerSync();
        renderPlayer();
        renderTeamChoice();
      }
    );
    publishPlayerSync();
  }

  function renderTeamChoice() {
    var capObj = pendingInviteCodeObj || player.codeObj;
    var capacity = capObj ? capObj.players : 6;
    var split = Math.ceil(capacity / 2);
    var caps = { A: split, B: capacity - split };
    var counts = { A: 0, B: 0 };
    Object.keys(lobbyPresence || {}).forEach(function (key) {
      var entry = lobbyPresence[key];
      if (!entry || !entry.connected) return;
      var teamId = entry.team === 'B' ? 'B' : entry.team === 'A' ? 'A' :
        (Number(key) <= split ? 'A' : 'B');
      counts[teamId] += 1;
    });
    ['A', 'B'].forEach(function (teamId) {
      var nameEl = $('teamChoice' + teamId + 'Name');
      var countEl = $('teamChoice' + teamId + 'Count');
      if (nameEl) nameEl.textContent = player.teamNames[teamId] || (teamId === 'A' ? 'Команда А' : 'Команда Б');
      if (countEl) {
        countEl.textContent = counts[teamId] >= caps[teamId]
          ? 'команда повна (' + counts[teamId] + '/' + caps[teamId] + ')'
          : 'тут ' + counts[teamId] + ' · місць: ' + caps[teamId];
      }
    });
    document.querySelectorAll('[data-team-choice]').forEach(function (btn) {
      var teamId = btn.dataset.teamChoice;
      var selected = player.teamPref === teamId;
      btn.classList.toggle('is-selected', selected && !player.seat);
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
      btn.disabled = counts[teamId] >= caps[teamId] && !(player.seat && player.teamId === teamId);
    });
  }
  document.querySelectorAll('[data-team-choice]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      player.teamPref = btn.dataset.teamChoice;
      savePlayer();
      renderTeamChoice();
    });
  });
  function adoptInviteText(text) {
    var trimmed = String(text || '').trim();
    if (/^[A-HJ-NP-Z2-9]{6}$/i.test(trimmed)) {
      var decoded = null;
      try { decoded = CORE.parseRoomCode(trimmed); } catch (e) { decoded = null; }
      if (decoded) {
        if (player.roomCode && player.roomCode !== decoded.code) clearPlayerSession();
        pendingRoomCode = decoded.code;
        pendingInviteCodeObj = { seed: decoded.seed, players: decoded.players, difficulty: decoded.difficulty };
        pendingInviteCodeStr = CORE.makeCode(pendingInviteCodeObj);
        urlRoomCode = decoded.code;
        $('inviteLinkInput').value = decoded.code;
        showLiveJoinFields();
        renderTeamChoice();
        connectPlayerSync();
        return true;
      }
    }
    var parsed = null;
    try {
      var url = new URL(String(text || '').trim(), location.href);
      parsed = CORE.parsePlayerLink(url.search);
    } catch (e) { return false; }
    if (!parsed || !parsed.room || !parsed.playerToken || !parsed.codeObj) return false;
    if (player.roomToken && parsed.room !== player.roomToken) clearPlayerSession();
    pendingRoomToken = parsed.room;
    pendingPlayerToken = parsed.playerToken;
    pendingInviteCodeObj = parsed.codeObj;
    pendingInviteCodeStr = CORE.makeCode(parsed.codeObj);
    if (parsed.teamNames.A) player.teamNames.A = parsed.teamNames.A;
    if (parsed.teamNames.B) player.teamNames.B = parsed.teamNames.B;
    if (parsed.teamNames.A || parsed.teamNames.B) {
      pendingInviteNames = { A: parsed.teamNames.A || player.teamNames.A, B: parsed.teamNames.B || player.teamNames.B };
    }
    pendingInvitePhase = parsed.phase;
    urlRoomToken = parsed.room;
    urlPlayerToken = parsed.playerToken;
    urlInviteCodeObj = parsed.codeObj;
    urlInviteNames = pendingInviteNames;
    urlInvitePhase = parsed.phase;
    $('inviteLinkInput').value = String(text || '').trim();
    showLiveJoinFields();
    renderTeamChoice();
    connectPlayerSync();
    return true;
  }

  $('playerJoinForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var errorEl = $('playerJoinError');
    adoptInviteText($('inviteLinkInput').value);

    // Живий вхід за посиланням: нік -> сервер сам видає місце.
    if (((pendingRoomToken && pendingPlayerToken) || pendingRoomCode) && pendingInviteCodeObj) {
      var liveNick = cleanNick($('playerNickInput').value);
      if (liveNick.length < 2) {
        errorEl.textContent = 'Введи свій нік — так тебе побачить ведучий і команда.';
        $('playerNickInput').focus();
        return;
      }
      var liveSameCode = player.codeObj && CORE.makeCode(player.codeObj) === CORE.makeCode(pendingInviteCodeObj);
      player.nick = liveNick;
      saveProfileNick(liveNick);
      player.preferredSeat = liveSameCode && player.seat ? player.seat : 0;
      player.seat = null;
      player.codeObj = pendingInviteCodeObj;
      player.codeStr = CORE.makeCode(pendingInviteCodeObj);
      player.roomToken = pendingRoomToken;
      player.playerToken = pendingPlayerToken;
      if (pendingRoomCode && pendingInviteCodeStr === CORE.makeCode(pendingInviteCodeObj)) {
        player.roomCode = pendingRoomCode;
      }
      if (pendingInvitePhase) player.phase = pendingInvitePhase;
      else if (!liveSameCode) player.phase = 'lobby';
      if (!liveSameCode) {
        player.round = 1; player.peeks = {}; player.opened = {};
        player.revealedRound = null; player.readyRound = null;
        player.teamNames = {
          A: pendingInviteNames && pendingInviteNames.A ? pendingInviteNames.A : (player.teamNames.A || 'Команда А'),
          B: pendingInviteNames && pendingInviteNames.B ? pendingInviteNames.B : (player.teamNames.B || 'Команда Б'),
        };
      }
      pendingInvitePhase = null;
      if (!liveSameCode) player.teamId = null;
      viewing = null;
      fragIndex = 0;
      errorEl.textContent = '';
      savePlayer();
      renderPlayer();
      joinRequested = true;
      connectPlayerSync();
      if (joinTimer) clearTimeout(joinTimer);
      joinTimer = setTimeout(function () {
        if (joinRequested && !player.seat) {
          errorEl.textContent = 'Не вдалося підключитися до кімнати. Перевір посилання або увійди вручну кодом нижче.';
        }
      }, 6000);
      return;
    }
    errorEl.textContent = 'Встав посилання на гру від ведучого — за ним відкривається кімната.';
    $('inviteLinkInput').focus();
  });

  function playerRound() {
    return player.codeObj ? CORE.generateRound(player.codeObj, player.round, DATA, player.rosterTeams || undefined, player.attempt || 0) : null;
  }
  function myFragments(round) {
    if (!round || !player.seat) return [];
    if (player.deal && player.deal.round === round.round && Array.isArray(player.deal.fragments)) {
      return player.deal.fragments.map(function (f, idx) {
        return { id: 'deal-' + idx, slot: f.slot || 'who', slotLabel: f.slotLabel || '', kind: f.kind || '', text: f.text || '' };
      });
    }
    return [];
  }
  function openedList(roundNo) {
    player.opened = player.opened || {};
    return player.opened[String(roundNo)] || [];
  }
  function markOpened(roundNo, index) {
    var list = openedList(roundNo).slice();
    if (list.indexOf(index) === -1) list.push(index);
    player.opened[String(roundNo)] = list;
    savePlayer();
  }
  function peeksLeft(round) {
    var used = (player.peeks || {})[String(round.round)] || 0;
    return Math.max(0, round.settings.peeks - used);
  }

  function startViewing(index, isPeek) {
    var round = playerRound();
    if (!round) return;
    var seconds = isPeek ? round.settings.peekSeconds : round.settings.viewSeconds;
    if (isPeek) {
      if (peeksLeft(round) <= 0) return;
      player.peeks = player.peeks || {};
      player.peeks[String(round.round)] = (player.peeks[String(round.round)] || 0) + 1;
      savePlayer();
    }
    player.readyRound = null;
    fragIndex = index;
    viewing = { index: index, until: Date.now() + seconds * 1000, totalMs: seconds * 1000, isPeek: Boolean(isPeek) };
    publishPlayerSync();
    renderPlayer();
  }

  function stopViewing() {
    if (!viewing) return;
    markOpened(player.round, viewing.index);
    viewing = null;
  }

  function renderPlayer() {
    var joined = Boolean(player.codeObj && player.seat) && !forceJoinView;
    $('playerJoinPanel').hidden = joined;
    $('playerJoinedPanel').hidden = !joined;
    var resumeCard = $('resumeCard');
    if (!joined && player.seat && player.codeStr) {
      resumeCard.hidden = false;
      var resumeTeam = player.teamNames[player.teamId || 'A'] || player.teamId || '';
      $('resumeText').textContent = (player.nick || 'Гравець') + ' · місце ' + player.seat +
        (resumeTeam ? ' · ' + resumeTeam : '') + ' · код ' + player.codeStr +
        '. Якщо кімната ще жива, кнопка нижче поверне тебе на те саме місце.';
    } else {
      resumeCard.hidden = true;
    }
    if (!joined) return;

    var round = playerRound();
    var teamId = player.teamId;
    if (!teamId && player.rosterTeams) {
      teamId = player.rosterTeams.B.indexOf(player.seat) !== -1 ? 'B' : 'A';
    }
    if (!teamId) teamId = CORE.teamForSeat(player.seat, player.codeObj.players).id;
    var team = { id: teamId, label: teamId === 'A' ? 'Команда А' : 'Команда Б' };
    $('mySeatOrb').textContent = String(player.seat);
    $('mySeatOrb').className = 'seat-orb team-' + team.id;
    $('myIdentityTitle').textContent = (player.nick ? player.nick + ' · ' : '') + 'Місце ' + player.seat + ' · ' + (player.teamNames[team.id] || (team.id === 'A' ? 'Команда А' : 'Команда Б'));
    $('myIdentitySub').textContent = (playerSyncLive
      ? player.codeObj.players + ' гравців · ' + round.settings.label + " · живе з'єднання з ведучим"
      : 'Код ' + player.codeStr + ' · ' + player.codeObj.players + ' гравців · ' + round.settings.label + ' · ручний режим');
    $('forgetSessionBtn').hidden = playerSyncLive;

    var liveStatus = $('livePhaseStatus');
    if (playerSyncLive) {
      var phaseTexts = {
        lobby: 'Лобі — ведучий почне гру, коли всі зайдуть. Поки просто скажи в Discord своє місце і нік.',
        distribute: 'Фаза 1 · Уламки — відкривай свої нижче, у своєму темпі.',
        interrogateA: team.id === 'A' ? 'Фаза 2 · Допит вашої команди — обговорюйте у своєму голосовому каналі.' : 'Фаза 2 · Допит команди суперників — слухати і мовчати.',
        interrogateB: team.id === 'B' ? 'Фаза 3 · Допит вашої команди — обговорюйте у своєму голосовому каналі.' : 'Фаза 3 · Допит команди суперників — слухати і мовчати.',
        guessing: player.commander ? 'Фаза 4 · Ти командир — запиши відповіді команди нижче.' : 'Фаза 4 · Відповіді записує командир вашої команди.',
        result: 'Фаза 5 · Розгадка раунду — вона нижче.',
      };
      liveStatus.hidden = false;
      liveStatus.textContent = 'Раунд ' + player.round + ' · ' + (phaseTexts[player.phase] || 'Ведучий веде гру…');
    } else if (player.seat) {
      liveStatus.hidden = false;
      liveStatus.textContent = 'Немає з\'єднання з ведучим — воно відновиться автоматично, щойно зв\'язок повернеться. Якщо кімнату закрито, кнопка нижче дозволить зайти в іншу.';
    } else {
      liveStatus.hidden = true;
    }
    var lobbyEditBox = $('lobbyEditBox');
    lobbyEditBox.hidden = !(playerSyncLive && player.phase === 'lobby');
    if (!lobbyEditBox.hidden) {
      if (document.activeElement !== $('editNickInput')) $('editNickInput').value = player.nick || '';
      var otherTeam = team.id === 'B' ? 'A' : 'B';
      $('switchTeamBtn').textContent = 'Перейти в «' + (player.teamNames[otherTeam] || otherTeam) + '»';
    }
    var commanderCard = $('commanderCard');
    commanderCard.hidden = !(player.phase === 'guessing' && player.commander);
    if (!commanderCard.hidden) renderCommanderForm(round);
    $('revealCard').hidden = playerSyncLive && player.phase !== 'result';
    if (player.phase !== 'result' && player.revealedRound !== player.round) $('revealPanel').hidden = true;
    if (player.phase === 'result' && player.revealedRound !== player.round) renderReveal();
    var isActive = myFragments(round).length > 0 ||
      (player.rosterTeams && (player.rosterTeams.A.indexOf(player.seat) !== -1 || player.rosterTeams.B.indexOf(player.seat) !== -1)) ||
      (player.deal && player.deal.round === round.round && player.deal.fragments.length > 0);
    $('listenerState').hidden = isActive || player.phase === 'lobby';
    $('witnessState').hidden = !isActive || player.phase === 'lobby';
    $('shardCard').hidden = player.phase === 'lobby';
    if (!isActive) {
      viewing = null;
      return;
    }

    var fragments = myFragments(round);
    $('openFragmentBtn').disabled = !fragments.length;
    fragIndex = clamp(fragIndex, 0, Math.max(0, fragments.length - 1));
    var tabs = $('fragTabs');
    tabs.innerHTML = '';
    fragments.forEach(function (frag, index) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'frag-tab' + (index === fragIndex ? ' is-active' : '');
      btn.textContent = 'Уламок ' + (index + 1) + (openedList(round.round).indexOf(index) !== -1 ? ' · бачив' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', index === fragIndex ? 'true' : 'false');
      btn.addEventListener('click', function () {
        stopViewing();
        fragIndex = index;
        renderPlayer();
      });
      tabs.appendChild(btn);
    });

    var frag = fragments[fragIndex];
    var isViewingThis = viewing && viewing.index === fragIndex;
    var alreadySeen = player.phase !== 'distribute' || openedList(round.round).indexOf(fragIndex) !== -1;
    $('fragmentEmpty').hidden = Boolean(isViewingThis || alreadySeen);
    $('fragmentViewer').hidden = !isViewingThis;
    $('fragmentHidden').hidden = Boolean(isViewingThis || !alreadySeen || player.phase === 'result');

    if (isViewingThis && frag) {
      $('fragSlot').textContent = frag.slotLabel;
      $('fragCounter').textContent = 'Уламок ' + (fragIndex + 1) + ' з ' + fragments.length;
      $('fragText').textContent = frag.text;
      updateFragTimer();
    }
    var left = peeksLeft(round);
    $('peekLeft').textContent = String(left);
    $('peekLeft2').textContent = String(left);
    $('peekBtn').disabled = left <= 0;
    $('openAgainBtn').disabled = left <= 0;
    $('hideNowBtn').disabled = !isViewingThis;

    var allOpened = fragments.every(function (_, idx) { return openedList(round.round).indexOf(idx) !== -1; });
    var isReady = player.readyRound === round.round;
    $('readyBtn').disabled = !allOpened;
    $('readyBtnText').textContent = isReady
      ? 'Готово ✓ — натиснути, щоб скасувати'
      : (allOpened ? "Я запам'ятав — готовий" : 'Спершу відкрий усі уламки');
    var showReady = player.phase === 'distribute';
    $('readyBtn').hidden = !showReady;
    $('readyHint').hidden = !showReady || allOpened;
    $('readyDone').hidden = !showReady || !isReady;
    if (isReady) $('readyDone').textContent = 'Готово ✓ Скажи ведучому в Discord: «місце ' + player.seat + ' готовий». Допит почнеться, коли він почує всіх.';
  }

  function updateFragTimer() {
    if (!viewing) return;
    var leftMs = Math.max(0, viewing.until - Date.now());
    var pct = viewing.totalMs ? (leftMs / viewing.totalMs) * 100 : 0;
    $('fragProgressFill').style.width = pct.toFixed(1) + '%';
    $('fragTimerText').textContent = (viewing.isPeek ? 'Підглядаєш ще: ' : 'Запам\'ятовуй: ') + Math.ceil(leftMs / 1000) + ' с — потім уламок заховається';
  }

  $('openFragmentBtn').addEventListener('click', function () { startViewing(fragIndex, false); });
  $('hideNowBtn').addEventListener('click', function () { stopViewing(); renderPlayer(); });
  $('peekBtn').addEventListener('click', function () { startViewing(fragIndex, true); });
  $('openAgainBtn').addEventListener('click', function () { startViewing(fragIndex, true); });
  $('editNickInput').addEventListener('change', function () {
    var nick = cleanNick($('editNickInput').value);
    $('identityMsg').textContent = '';
    if (nick.length < 2) {
      $('identityMsg').textContent = 'Нік занадто короткий — треба щонайменше 2 символи.';
      return;
    }
    if (nick === player.nick || !playerSyncClient) return;
    playerSyncClient.publishRaw({ type: 'nick', nick: nick });
  });
  $('switchTeamBtn').addEventListener('click', function () {
    if (!playerSyncClient || !player.teamId) return;
    var other = player.teamId === 'B' ? 'A' : 'B';
    playerSyncClient.publishRaw({ type: 'team', team: other });
  });

  $('readyBtn').addEventListener('click', function () {
    var round = playerRound();
    if (!round) return;
    player.readyRound = player.readyRound === round.round ? null : round.round;
    savePlayer();
    renderPlayer();
    publishPlayerSync();
  });

  function commanderOptionClick(event, isPrediction) {
    var btn = event.target.closest('.option-btn');
    if (!btn) return;
    var draft = isPrediction ? player.predictionDraft : player.answerDraft;
    draft[btn.dataset.slot] = btn.dataset.value;
    savePlayer();
    renderPlayer();
  }
  $('commanderAnswers').addEventListener('click', function (e) { commanderOptionClick(e, false); });
  $('commanderPrediction').addEventListener('click', function (e) { commanderOptionClick(e, true); });
  $('submitAnswersBtn').addEventListener('click', function () {
    var missing = CORE.SLOT_ORDER.filter(function (slot) { return !(player.answerDraft || {})[slot]; });
    if (missing.length) {
      $('answerStatus').textContent = 'Обери відповідь для кожного місця: ' + missing.map(function (s) { return CORE.SLOT_LABELS[s]; }).join(', ') + '.';
      return;
    }
    if (!playerSyncClient) return;
    player.submittedLocal = {
      round: player.round,
      answers: Object.assign({}, player.answerDraft),
      prediction: Object.assign({}, player.predictionDraft || {}),
    };
    savePlayer();
    playerSyncClient.publishRaw({
      type: 'answers',
      round: player.round,
      answers: Object.assign({}, player.answerDraft),
      prediction: Object.assign({}, player.predictionDraft || {}),
    });
    $('answerStatus').textContent = 'Надсилаємо…';
  });

  function renderCommanderForm(round) {
    function groupsHTML(draft) {
      return CORE.SLOT_ORDER.map(function (slot) {
        var options = round.options[slot].map(function (opt) {
          var selected = draft[slot] === opt;
          return '<button type="button" class="option-btn' + (selected ? ' is-selected' : '') + '" data-slot="' + slot +
            '" data-value="' + escapeHtml(opt) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' + escapeHtml(opt) + '</button>';
        }).join('');
        return '<div class="commander-group"><h4>' + escapeHtml(CORE.SLOT_LABELS[slot]) + '</h4><div class="option-list">' + options + '</div></div>';
      }).join('');
    }
    $('commanderAnswers').innerHTML = groupsHTML(player.answerDraft || {});
    $('commanderPrediction').innerHTML = groupsHTML(player.predictionDraft || {});
    var submitted = player.submittedLocal && player.submittedLocal.round === round.round;
    $('submitAnswersBtn').textContent = submitted ? 'Оновити відповіді команди' : 'Надіслати відповіді команди';
  }

  function renderReveal() {
    var round = playerRound();
    if (!round) return;
    player.revealedRound = round.round;
    savePlayer();
    var correctAnswers = (player.result && player.result.answers) || {
      who: round.answer.who.label,
      where: round.answer.where.label,
      what: round.answer.what.label,
    };
    $('revealAnswers').innerHTML = CORE.SLOT_ORDER.map(function (slot) {
      return '<figure><figcaption>' + escapeHtml(CORE.SLOT_LABELS[slot]) + '</figcaption><strong>' +
        escapeHtml(correctAnswers[slot] || '') + '</strong></figure>';
    }).join('');
    var breakdownEl = $('revealBreakdown');
    if (breakdownEl) {
      if (player.result && Array.isArray(player.result.breakdown)) {
        breakdownEl.textContent = player.result.breakdown.map(function (row) {
          var label = CORE.SLOT_LABELS[row.slot] || row.slot;
          return label + ': «' + (row.aAnswer || '—') + '» +' + row.aPoints + ' · «' + (row.bAnswer || '—') + '» +' + row.bPoints;
        }).join('  |  ');
      } else {
        breakdownEl.textContent = '';
      }
    }
    var fragments = myFragments(round);
    $('revealFragments').innerHTML = fragments.length
      ? fragments.map(function (frag, i) {
          return '<figure><figcaption>Уламок ' + (i + 1) + ' · ' + escapeHtml(frag.slotLabel) + '</figcaption>' + escapeHtml(frag.text) + '</figure>';
        }).join('')
      : '<figure>У цьому раунді тобі уламок не діставався — ти слухав і ловив перехоплення.</figure>';
    $('revealPanel').hidden = false;
  }


  function leaveRoom() {
    if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
    joinRequested = false;
    if (playerSyncClient) {
      playerSyncClient.publishRaw({ type: 'leave' });
      var closing = playerSyncClient;
      setTimeout(function () { closing.close(); }, 150);
      playerSyncClient = null;
    }
    playerSyncLive = false;
    playerWelcomed = false;
    forceJoinView = false;
    pendingRoomToken = urlRoomToken;
    pendingPlayerToken = urlPlayerToken;
    pendingInviteCodeObj = urlInviteCodeObj;
    pendingInviteCodeStr = urlInviteCodeObj ? CORE.makeCode(urlInviteCodeObj) : null;
    pendingInviteNames = urlInviteNames;
    pendingInvitePhase = urlInvitePhase;
    clearPlayerSession();
    player.phase = 'distribute';
    viewing = null;
    fragIndex = 0;
    $('identityMsg').textContent = '';
    savePlayer();
    if (pendingRoomToken && pendingPlayerToken) showLiveJoinFields();
    else showLiveJoinFields();
    $('inviteLinkInput').value = (pendingRoomToken && pendingPlayerToken) ? location.href : '';
    renderTeamChoice();
    renderPlayer();
    renderTeamChoice();
    connectPlayerSync();
  }
  $('exitPlayerBtn').addEventListener('click', leaveRoom);
  $('resumeBtn').addEventListener('click', function () {
    forceJoinView = false;
    connectPlayerSync();
    renderPlayer();
  });
  $('forgetResumeBtn').addEventListener('click', forgetCurrentSession);
  $('forgetSessionBtn').addEventListener('click', forgetCurrentSession);

  /* ---------------- спільний тікер ---------------- */
  window.setInterval(function () {
    if (timer.running) {
      if (Date.now() >= timer.endAt) {
        timer.remaining = 0;
        timer.running = false;
      }
      renderTimer();
    }
    if (viewing) {
      if (Date.now() >= viewing.until) {
        stopViewing();
        renderPlayer();
      } else {
        updateFragTimer();
      }
    }
  }, 200);

  /* ---------------- ініціалізація ---------------- */
  $('teamNameA').value = host.teamNames.A;
  $('teamNameB').value = host.teamNames.B;
  $('targetScore').value = String(host.target || 12);
  var checkedDiff = document.querySelector('input[name="difficulty"][value="' + (host.difficulty || 'M') + '"]');
  if (checkedDiff) checkedDiff.checked = true;
  setupPlayers = host.codeObj ? host.codeObj.players : setupPlayers;

  var params = new URLSearchParams(location.search);
  var invite = CORE.parsePlayerLink(location.search);
  if (invite.teamNames.A) player.teamNames.A = invite.teamNames.A;
  if (invite.teamNames.B) player.teamNames.B = invite.teamNames.B;
  if (invite.teamNames.A || invite.teamNames.B) savePlayer();
  pendingInvitePhase = invite.phase || null;
  urlRoomToken = invite.room || null;
  urlRoomCode = invite.roomCode || null;
  if (invite.roomCode) pendingRoomCode = invite.roomCode;
  urlPlayerToken = invite.playerToken || null;
  urlInviteCodeObj = invite.codeObj || null;
  urlInvitePhase = invite.phase || null;
  if (invite.teamNames.A || invite.teamNames.B) {
    urlInviteNames = {
      A: invite.teamNames.A || player.teamNames.A,
      B: invite.teamNames.B || player.teamNames.B,
    };
  }
  if (invite.room && player.roomToken && invite.room !== player.roomToken) {
    clearPlayerSession();
    player.codeObj = null;
    player.codeStr = '';
  }
  if (invite.codeObj && (invite.teamNames.A || invite.teamNames.B)) {
    pendingInviteCodeStr = CORE.makeCode(invite.codeObj);
    pendingInviteNames = {
      A: invite.teamNames.A || 'Команда А',
      B: invite.teamNames.B || 'Команда Б',
    };
  }
  if (invite.room && invite.playerToken) {
    pendingRoomToken = invite.room;
    pendingPlayerToken = invite.playerToken;
    if (invite.codeObj) pendingInviteCodeObj = invite.codeObj;
    if (invite.codeObj && !pendingInviteCodeStr) pendingInviteCodeStr = CORE.makeCode(invite.codeObj);
  }
  if (invite.codeObj) {
    pendingInviteCodeObj = invite.codeObj;
    if (!pendingInviteCodeStr) pendingInviteCodeStr = CORE.makeCode(invite.codeObj);
  }
  if (pendingRoomToken && pendingPlayerToken) {
    $('liveJoinFields').hidden = false;
    $('joinSubmitBtn').textContent = 'Зайняти місце в грі';
  }
  var savedNick = player.nick || loadProfileNick();
  if (savedNick) {
    $('playerNickInput').value = savedNick;
  }
  if (invite.codeObj) {
    $('inviteLinkInput').value = location.href;
    player.selectedSeat = invite.seat || player.selectedSeat;
    showView('player');
  } else if (params.get('code')) {
    $('inviteLinkInput').value = params.get('code') || '';
    showView('player');
  } else if (params.get('role') === 'player') {
    showView('player');
  } else if (params.get('role') === 'host') {
    showView('host');
  } else if (player.codeObj && player.seat) {
    // Лишаємось на головній; гравець повернеться одним тапом.
  }
  renderTeamChoice();
  renderPlayer();
  renderHost();
  if (host.codeObj) connectHostSync();
  if ((player.codeObj && player.seat && player.roomToken && player.playerToken) ||
      (pendingRoomToken && pendingPlayerToken)) connectPlayerSync();
})();
