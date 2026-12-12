/* «СВІДКИ» — Cloudflare Worker: статика сайту + WebSocket-кімнати гра.
 *
 * Один Durable Object на кімнату. Ведучий публікує публічний стан
 * (раунд, фаза, таймер, назви команд, рахунок) — жодних відповідей
 * і текстів уламків тут нема, їх кожен телефон рахує сам із коду.
 * Гравці шлють тільки присутність і готовність свого місця.
 */

const PHASES = ['lobby', 'distribute', 'interrogate', 'guessing', 'result'];
const ROOM_RE = /^[a-f0-9]{8,64}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function cleanText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max || 32);
}

function sanitizeRoster(roster) {
  if (!roster || !Array.isArray(roster.A) || !Array.isArray(roster.B)) return null;
  var seen = new Set();
  var out = {};
  var ids = ['A', 'B'];
  for (var i = 0; i < ids.length; i += 1) {
    var list = roster[ids[i]];
    if (list.length < 1) return null;
    var clean = [];
    for (var j = 0; j < list.length; j += 1) {
      var seat = Math.trunc(Number(list[j]));
      if (!Number.isFinite(seat) || seat < 1 || seat > 12 || seen.has(seat)) return null;
      seen.add(seat);
      clean.push(seat);
    }
    out[ids[i]] = clean.sort(function (a, b) { return a - b; });
  }
  return out;
}

function sanitizeState(payload) {
  if (!payload || typeof payload !== 'object') return null;
  var phase = PHASES.indexOf(payload.phase) !== -1 ? payload.phase : 'distribute';
  var round = Math.trunc(Number(payload.round));
  if (!Number.isFinite(round) || round < 1 || round > 999) return null;
  var scores = { A: 0, B: 0 };
  if (payload.scores && typeof payload.scores === 'object') {
    scores.A = Math.max(0, Math.trunc(Number(payload.scores.A) || 0));
    scores.B = Math.max(0, Math.trunc(Number(payload.scores.B) || 0));
  }
  var timer = { running: false, endsAt: null, remaining: 0 };
  if (payload.timer && typeof payload.timer === 'object') {
    timer.running = Boolean(payload.timer.running);
    timer.endsAt = Number.isFinite(Number(payload.timer.endsAt)) ? Number(payload.timer.endsAt) : null;
    timer.remaining = Math.max(0, Number(payload.timer.remaining) || 0);
  }
  return {
    v: 1,
    code: cleanText(payload.code, 16),
    round: round,
    phase: phase,
    teamNames: {
      A: cleanText(payload.teamNames && payload.teamNames.A, 32) || 'Команда А',
      B: cleanText(payload.teamNames && payload.teamNames.B, 32) || 'Команда Б',
    },
    players: Math.min(12, Math.max(4, Math.trunc(Number(payload.players) || 6))),
    finished: Boolean(payload.finished),
    started: Boolean(payload.started),
    rosterTeams: sanitizeRoster(payload.rosterTeams),
    scores: scores,
    timer: timer,
    updatedAt: Date.now(),
  };
}

function sanitizePlayerId(value) {
  var s = String(value || '');
  return /^[A-Za-z0-9-]{8,64}$/.test(s) ? s : '';
}

function normalizeNick(value) {
  return String(value == null ? '' : value)
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  broadcast(message) {
    var raw = JSON.stringify(message);
    var sockets = this.ctx.getWebSockets();
    for (var i = 0; i < sockets.length; i += 1) {
      try { sockets[i].send(raw); } catch (e) { /* сокет уже мертвий */ }
    }
  }

  async sendDeal(ws, seat) {
    var deal = await this.ctx.storage.get('deal');
    var state = await this.ctx.storage.get('state');
    if (!deal || !state || deal.round !== state.round) return;
    var fragments = deal.deals && deal.deals[String(seat)];
    if (!fragments || !fragments.length) return;
    try {
      ws.send(JSON.stringify({ type: 'deal', round: deal.round, code: deal.code, fragments: fragments }));
    } catch (e) { /* noop */ }
  }

  closeSuperseded(currentWs, playerId) {
    if (!playerId) return;
    var sockets = this.ctx.getWebSockets();
    for (var i = 0; i < sockets.length; i += 1) {
      if (sockets[i] === currentWs) continue;
      var att = {};
      try { att = sockets[i].deserializeAttachment() || {}; } catch (e) { att = {}; }
      if (att.role === 'player' && att.playerId === playerId) {
        try { sockets[i].close(4000, 'superseded'); } catch (e) { /* noop */ }
      }
    }
  }

  async broadcastPresence() {
    var presence = (await this.ctx.storage.get('presence')) || {};
    this.broadcast({ type: 'presence', seats: presence });
  }

  async markDisconnected(seat) {
    if (!seat) return;
    var presence = (await this.ctx.storage.get('presence')) || {};
    if (!presence[seat]) return;
    presence[seat] = {
      nick: presence[seat].nick || '',
      team: presence[seat].team || 'A',
      playerId: presence[seat].playerId || '',
      connected: false, ready: false, readyRound: null, updatedAt: Date.now(),
    };
    await this.ctx.storage.put('presence', presence);
    this.broadcast({ type: 'presence', seats: presence });
  }

  async scheduleCleanup() {
    if (this.ctx.getWebSockets().length) return;
    var presence = (await this.ctx.storage.get('presence')) || {};
    var now = Date.now();
    var graceMs = 5 * 60 * 1000;
    var nextExpiry = Infinity;
    var keys = Object.keys(presence);
    for (var i = 0; i < keys.length; i += 1) {
      var entry = presence[keys[i]];
      if (entry && entry.connected) return;
      nextExpiry = Math.min(nextExpiry, (entry.updatedAt || 0) + graceMs);
    }
    if (!keys.length || nextExpiry <= now) {
      await this.ctx.storage.delete(['config', 'state', 'presence', 'deal']);
      return;
    }
    await this.ctx.storage.setAlarm(nextExpiry);
  }

  async alarm() {
    if (this.ctx.getWebSockets().length) return;
    var presence = (await this.ctx.storage.get('presence')) || {};
    var now = Date.now();
    var graceMs = 5 * 60 * 1000;
    Object.keys(presence).forEach(function (key) {
      var entry = presence[key];
      if (entry && !entry.connected && now - (entry.updatedAt || 0) >= graceMs) delete presence[key];
    });
    if (!Object.keys(presence).length) {
      await this.ctx.storage.delete(['config', 'state', 'presence', 'deal']);
      return;
    }
    await this.ctx.storage.put('presence', presence);
    await this.scheduleCleanup();
  }

  async fetch(request) {
    var url = new URL(request.url);
    var role = url.searchParams.get('role') || '';
    var token = url.searchParams.get('token') || '';
    var playerToken = url.searchParams.get('ptok') || '';
    var seat = Math.trunc(Number(url.searchParams.get('seat') || 0));
    var nick = normalizeNick(url.searchParams.get('nick'));
    var capacityParam = Math.trunc(Number(url.searchParams.get('players') || 0));

    if (request.headers.get('Upgrade') !== 'websocket') {
      return jsonResponse({ ok: false, error: 'websocket upgrade required' }, 426);
    }
    if ((role !== 'host' && role !== 'player') || !TOKEN_RE.test(token)) {
      return jsonResponse({ ok: false, error: 'bad role or token' }, 400);
    }

    var config = await this.ctx.storage.get('config');
    if (!config && role === 'player') {
      var deadPair = new WebSocketPair();
      var deadClient = deadPair[0];
      var deadServer = deadPair[1];
      this.ctx.acceptWebSocket(deadServer);
      deadServer.serializeAttachment({ role: 'player', seat: 0, nick: '', team: '', playerId: sanitizePlayerId(url.searchParams.get('pid')) });
      try {
        deadServer.send(JSON.stringify({ type: 'error', code: 'room-not-found', message: 'Цієї кімнати вже немає або її закрив ведучий' }));
      } catch (e) { /* noop */ }
      deadServer.close(4004, 'room-not-found');
      return new Response(null, { status: 101, webSocket: deadClient });
    }
    if (!config) {
      if (role !== 'host' || !TOKEN_RE.test(playerToken)) {
        return jsonResponse({ ok: false, error: 'room is not created yet' }, 403);
      }
      config = {
        hostToken: token,
        playerToken: playerToken,
        capacity: capacityParam >= 4 && capacityParam <= 12 ? capacityParam : 12,
      };
      await this.ctx.storage.put('config', config);
    }
    var expected = role === 'host' ? config.hostToken : config.playerToken;
    if (token !== expected) return jsonResponse({ ok: false, error: 'forbidden' }, 403);

    var pair = new WebSocketPair();
    var client = pair[0];
    var server = pair[1];
    this.ctx.acceptWebSocket(server);

    // Гравець спочатку підключається спостерігачем (місце 0) і займає
    // місце повідомленням join уже після вибору ніка й команди в UI.
    var initialSeat = 0;
    var initialNick = '';
    var initialTeam = '';
    var playerId = sanitizePlayerId(url.searchParams.get('pid'));
    if (role === 'player' && playerId) {
      var fetchPresence = (await this.ctx.storage.get('presence')) || {};
      var foundKey = Object.keys(fetchPresence).find(function (key) {
        return fetchPresence[key] && fetchPresence[key].playerId === playerId;
      });
      if (foundKey) {
        var found = fetchPresence[foundKey];
        if (!nick || nick.toLowerCase() === (found.nick || '').toLowerCase()) {
          initialSeat = Number(foundKey);
          initialNick = found.nick || nick;
          initialTeam = found.team === 'B' ? 'B' : 'A';
          fetchPresence[foundKey] = Object.assign({}, found, { connected: true, updatedAt: Date.now() });
          await this.ctx.storage.put('presence', fetchPresence);
        }
      }
    }
    server.serializeAttachment({ role: role, seat: initialSeat, nick: initialNick, team: initialTeam, playerId: playerId });
    if (role === 'player' && initialSeat) {
      try {
        server.send(JSON.stringify({ type: 'welcome', seat: initialSeat, nick: initialNick, team: initialTeam }));
      } catch (e) { /* noop */ }
    }

    var state = await this.ctx.storage.get('state');
    if (state) {
      try { server.send(JSON.stringify({ type: 'state', payload: state })); } catch (e) { /* noop */ }
    }
    if (role === 'player' && initialSeat) {
      await this.sendDeal(server, initialSeat);
      this.closeSuperseded(server, playerId);
    }
    await this.broadcastPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    var data;
    try { data = JSON.parse(message); } catch (e) { return; }
    var att = {};
    try { att = ws.deserializeAttachment() || {}; } catch (e) { att = {}; }

    if (data.type === 'state') {
      if (att.role !== 'host') return;
      var payload = sanitizeState(data.payload);
      if (!payload) return;
      await this.ctx.storage.put('state', payload);
      this.broadcast({ type: 'state', payload: payload });
      return;
    }

    if (data.type === 'join' && att.role === 'player') {
      var joinNick = normalizeNick(data.nick);
      if (joinNick.length < 2) {
        try { ws.send(JSON.stringify({ type: 'error', code: 'nick-required', message: 'Введи свій нік' })); } catch (e) { /* noop */ }
        return;
      }
      var config = (await this.ctx.storage.get('config')) || {};
      var capacity = Math.min(12, Math.max(4, Math.trunc(Number(config.capacity) || 12)));
      var split = Math.ceil(capacity / 2);
      var teamPref = data.team === 'B' ? 'B' : 'A';
      var teamCapacity = teamPref === 'A' ? split : capacity - split;
      var preferredSeat = Math.trunc(Number(data.preferredSeat) || 0);
      var presence = (await this.ctx.storage.get('presence')) || {};
      var nowTs = Date.now();
      Object.keys(presence).forEach(function (key) {
        var entry = presence[key];
        if (entry && !entry.connected && nowTs - (entry.updatedAt || 0) > 5 * 60 * 1000) delete presence[key];
      });
      var nickLower = joinNick.toLowerCase();
      var duplicate = Object.keys(presence).some(function (key) {
        return Number(key) !== preferredSeat && presence[key] &&
          (presence[key].nick || '').toLowerCase() === nickLower;
      });
      if (duplicate) {
        try { ws.send(JSON.stringify({ type: 'error', code: 'nick-taken', message: 'Цей нік уже зайнятий у кімнаті' })); } catch (e) { /* noop */ }
        return;
      }
      var teamCount = Object.keys(presence).filter(function (key) {
        return presence[key] && presence[key].team === teamPref && Number(key) !== preferredSeat;
      }).length;
      var preferredEntry = preferredSeat >= 1 ? presence[preferredSeat] : null;
      var isReconnect = Boolean(preferredEntry && (preferredEntry.nick || '').toLowerCase() === nickLower);
      if (teamCount >= teamCapacity && !isReconnect) {
        try { ws.send(JSON.stringify({ type: 'error', code: 'team-full', message: 'Ця команда вже повна — обери іншу' })); } catch (e) { /* noop */ }
        return;
      }
      var assigned = 0;
      var existingSeat = 0;
      if (att.playerId) {
        Object.keys(presence).forEach(function (key) {
          if (presence[key] && presence[key].playerId === att.playerId) existingSeat = Number(key);
        });
      }
      if (existingSeat) {
        assigned = existingSeat;
      } else if (preferredSeat >= 1 && preferredSeat <= capacity && (!preferredEntry || isReconnect)) {
        assigned = preferredSeat;
      }
      if (!assigned) {
        for (var c = 1; c <= capacity; c += 1) {
          if (!presence[c]) { assigned = c; break; }
        }
      }
      if (!assigned) {
        try { ws.send(JSON.stringify({ type: 'error', code: 'room-full', message: 'У кімнаті більше немає вільних місць' })); } catch (e) { /* noop */ }
        return;
      }
      presence[assigned] = {
        nick: joinNick, team: teamPref, playerId: att.playerId || '', connected: true,
        ready: isReconnect ? Boolean(preferredEntry.ready) : false,
        readyRound: isReconnect ? preferredEntry.readyRound || null : null,
        updatedAt: nowTs,
      };
      await this.ctx.storage.put('presence', presence);
      try { ws.serializeAttachment({ role: 'player', seat: assigned, nick: joinNick, team: teamPref, playerId: att.playerId || '' }); } catch (e) { /* noop */ }
      try { ws.send(JSON.stringify({ type: 'welcome', seat: assigned, nick: joinNick, team: teamPref, capacity: capacity })); } catch (e) { /* noop */ }
      var currentState = await this.ctx.storage.get('state');
      if (currentState) {
        try { ws.send(JSON.stringify({ type: 'state', payload: currentState })); } catch (e) { /* noop */ }
      }
      await this.sendDeal(ws, assigned);
      this.closeSuperseded(ws, att.playerId);
      this.broadcast({ type: 'presence', seats: presence });
      return;
    }

    if ((data.type === 'move' || data.type === 'swap') && att.role === 'host') {
      var presenceNow = (await this.ctx.storage.get('presence')) || {};
      var sockets = this.ctx.getWebSockets();
      function socketsAt(seatNo) {
        return sockets.filter(function (s) {
          try {
            var a = s.deserializeAttachment() || {};
            return a.role === 'player' && a.seat === seatNo;
          } catch (e) { return false; }
        });
      }
      function retarget(ws2, newSeat, newTeam) {
        var a2 = {};
        try { a2 = ws2.deserializeAttachment() || {}; } catch (e) { a2 = {}; }
        try { ws2.serializeAttachment({ role: 'player', seat: newSeat, nick: a2.nick || '', team: newTeam, playerId: a2.playerId || '' }); } catch (e) { /* noop */ }
        try { ws2.send(JSON.stringify({ type: 'seat', seat: newSeat, team: newTeam })); } catch (e) { /* noop */ }
      }
      if (data.type === 'swap') {
        var seatA = Math.trunc(Number(data.a));
        var seatB = Math.trunc(Number(data.b));
        var entryA = presenceNow[seatA];
        var entryB = presenceNow[seatB];
        if (!entryA || !entryB || seatA === seatB) return;
        var teamA = entryA.team;
        var teamB = entryB.team;
        presenceNow[seatA] = Object.assign({}, entryB, { team: teamA, updatedAt: Date.now() });
        presenceNow[seatB] = Object.assign({}, entryA, { team: teamB, updatedAt: Date.now() });
        await this.ctx.storage.put('presence', presenceNow);
        var socketsA = socketsAt(seatA);
        var socketsB = socketsAt(seatB);
        socketsA.forEach(function (s) { retarget(s, seatB, teamB); });
        socketsB.forEach(function (s) { retarget(s, seatA, teamA); });
      } else {
        var fromSeat = Math.trunc(Number(data.fromSeat));
        var toTeam = data.toTeam === 'B' ? 'B' : 'A';
        var moving = presenceNow[fromSeat];
        if (!moving) return;
        delete presenceNow[fromSeat];
        var capNow = Math.min(12, Math.max(4, Math.trunc(Number(((await this.ctx.storage.get('config')) || {}).capacity) || 12)));
        var dest = 0;
        for (var sc = 1; sc <= capNow; sc += 1) {
          if (!presenceNow[sc]) { dest = sc; break; }
        }
        if (!dest) {
          presenceNow[fromSeat] = moving;
          await this.ctx.storage.put('presence', presenceNow);
          return;
        }
        presenceNow[dest] = Object.assign({}, moving, { team: toTeam, updatedAt: Date.now() });
        await this.ctx.storage.put('presence', presenceNow);
        socketsAt(fromSeat).forEach(function (s) { retarget(s, dest, toTeam); });
      }
      this.broadcast({ type: 'presence', seats: presenceNow });
      return;
    }

    if (data.type === 'close-room' && att.role === 'host') {
      await this.ctx.storage.delete(['config', 'state', 'presence', 'deal']);
      this.broadcast({ type: 'closed' });
      var roomSockets = this.ctx.getWebSockets();
      for (var ci = 0; ci < roomSockets.length; ci += 1) {
        try { roomSockets[ci].close(4000, 'room-closed'); } catch (e) { /* noop */ }
      }
      return;
    }

    if (att.role === 'player' && att.seat && (data.type === 'leave' || data.type === 'nick' || data.type === 'team')) {
      var presenceNow2 = (await this.ctx.storage.get('presence')) || {};
      var own = presenceNow2[att.seat];
      if (!own || (att.playerId && own.playerId && own.playerId !== att.playerId)) return;
      if (data.type === 'leave') {
        delete presenceNow2[att.seat];
        await this.ctx.storage.put('presence', presenceNow2);
        try { ws.send(JSON.stringify({ type: 'left' })); } catch (e) { /* noop */ }
        this.broadcast({ type: 'presence', seats: presenceNow2 });
        try { ws.close(4000, 'left'); } catch (e) { /* noop */ }
        return;
      }
      if (data.type === 'nick') {
        var newNick = normalizeNick(data.nick);
        if (newNick.length < 2) {
          try { ws.send(JSON.stringify({ type: 'error', code: 'nick-required', message: 'Нік занадто короткий' })); } catch (e) { /* noop */ }
          return;
        }
        var lower = newNick.toLowerCase();
        var clash = Object.keys(presenceNow2).some(function (key) {
          return Number(key) !== att.seat && presenceNow2[key] && (presenceNow2[key].nick || '').toLowerCase() === lower;
        });
        if (clash) {
          try { ws.send(JSON.stringify({ type: 'error', code: 'nick-taken', message: 'Цей нік уже зайнятий у кімнаті' })); } catch (e) { /* noop */ }
          return;
        }
        own.nick = newNick;
        own.updatedAt = Date.now();
        await this.ctx.storage.put('presence', presenceNow2);
        try { ws.serializeAttachment({ role: 'player', seat: att.seat, nick: newNick, team: own.team || 'A', playerId: att.playerId || own.playerId || '' }); } catch (e) { /* noop */ }
        this.broadcast({ type: 'presence', seats: presenceNow2 });
        return;
      }
      if (data.type === 'team') {
        var roomState = await this.ctx.storage.get('state');
        if (roomState && roomState.started) {
          try { ws.send(JSON.stringify({ type: 'error', code: 'game-started', message: 'Гру вже почато — команди зафіксовано' })); } catch (e) { /* noop */ }
          return;
        }
        var targetTeam = data.team === 'B' ? 'B' : 'A';
        var cfg = (await this.ctx.storage.get('config')) || {};
        var capAll = Math.min(12, Math.max(4, Math.trunc(Number(cfg.capacity) || 12)));
        var splitAt = Math.ceil(capAll / 2);
        var teamCap = targetTeam === 'A' ? splitAt : capAll - splitAt;
        var teamCount = Object.keys(presenceNow2).filter(function (key) {
          return Number(key) !== att.seat && presenceNow2[key] && presenceNow2[key].team === targetTeam;
        }).length;
        if (teamCount >= teamCap) {
          try { ws.send(JSON.stringify({ type: 'error', code: 'team-full', message: 'Ця команда вже повна' })); } catch (e) { /* noop */ }
          return;
        }
        own.team = targetTeam;
        own.updatedAt = Date.now();
        await this.ctx.storage.put('presence', presenceNow2);
        try { ws.serializeAttachment({ role: 'player', seat: att.seat, nick: own.nick || '', team: targetTeam, playerId: att.playerId || own.playerId || '' }); } catch (e) { /* noop */ }
        this.broadcast({ type: 'presence', seats: presenceNow2 });
        return;
      }
    }

    if (data.type === 'deal' && att.role === 'host') {
      var dealRound = Math.trunc(Number(data.round));
      if (!Number.isFinite(dealRound) || dealRound < 1 || dealRound > 999) return;
      var cleanDeals = {};
      var rawDeals = data.deals && typeof data.deals === 'object' ? data.deals : {};
      Object.keys(rawDeals).forEach(function (key) {
        var seatNo = Math.trunc(Number(key));
        if (seatNo < 1 || seatNo > 12 || !Array.isArray(rawDeals[key])) return;
        cleanDeals[String(seatNo)] = rawDeals[key].slice(0, 3).map(function (fr) {
          return {
            text: String((fr && fr.text) || '').slice(0, 300),
            slotLabel: String((fr && fr.slotLabel) || '').slice(0, 24),
            kind: String((fr && fr.kind) || '').slice(0, 16),
          };
        }).filter(function (fr) { return fr.text.length > 0; });
      });
      var dealRecord = { round: dealRound, code: String(data.code || '').slice(0, 16), deals: cleanDeals, updatedAt: Date.now() };
      await this.ctx.storage.put('deal', dealRecord);
      var dealSockets = this.ctx.getWebSockets();
      dealSockets.forEach(function (s) {
        var sAtt = {};
        try { sAtt = s.deserializeAttachment() || {}; } catch (e) { sAtt = {}; }
        if (sAtt.role !== 'player' || !sAtt.seat) return;
        var own = cleanDeals[String(sAtt.seat)];
        if (!own || !own.length) return;
        try {
          s.send(JSON.stringify({ type: 'deal', round: dealRound, code: dealRecord.code, fragments: own }));
        } catch (e) { /* noop */ }
      });
      return;
    }

    if (data.type === 'hello' || data.type === 'ready') {
      if (att.role !== 'player' || !att.seat) return;
      var presence = (await this.ctx.storage.get('presence')) || {};
      var prev = presence[att.seat] || {};
      var ready = data.type === 'ready' ? Boolean(data.ready) : Boolean(prev.ready);
      var readyRound = ready ? Math.trunc(Number(data.round)) : null;
      if (ready && (!Number.isFinite(readyRound) || readyRound < 1)) ready = false;
      presence[att.seat] = {
        nick: prev.nick || att.nick || '',
        team: prev.team || att.team || 'A',
        playerId: prev.playerId || att.playerId || '',
        connected: true,
        ready: ready,
        readyRound: ready ? readyRound : null,
        updatedAt: Date.now(),
      };
      await this.ctx.storage.put('presence', presence);
      this.broadcast({ type: 'presence', seats: presence });
    }
  }

  async webSocketClose(ws) {
    var att = {};
    try { att = ws.deserializeAttachment() || {}; } catch (e) { att = {}; }
    try { ws.close(); } catch (e) { /* noop */ }
    if (att.role === 'player') await this.markDisconnected(att.seat);
    await this.scheduleCleanup();
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}

export default {
  async fetch(request, env) {
    var url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return jsonResponse({ ok: true, service: 'svidky' });
    }
    if (url.pathname === '/ws') {
      var room = url.searchParams.get('room') || '';
      if (!ROOM_RE.test(room)) return jsonResponse({ ok: false, error: 'bad room' }, 400);
      var id = env.GAME_ROOMS.idFromName(room);
      return env.GAME_ROOMS.get(id).fetch(request);
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return jsonResponse({ ok: false, error: 'not found' }, 404);
  },
};
