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
      connected: false, ready: false, readyRound: null, updatedAt: Date.now(),
    };
    await this.ctx.storage.put('presence', presence);
    this.broadcast({ type: 'presence', seats: presence });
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
    if (role === 'player' && nick.length >= 2 && seat >= 1 && seat <= 12) {
      var reconnectPresence = (await this.ctx.storage.get('presence')) || {};
      var existing = reconnectPresence[seat];
      if (existing && existing.nick && existing.nick.toLowerCase() !== nick.toLowerCase()) {
        try { server.send(JSON.stringify({ type: 'error', code: 'nick-taken', message: 'Цей нік уже зайнятий у кімнаті' })); } catch (e) { /* noop */ }
        server.close(4001, 'nick-taken');
        return new Response(null, { status: 101, webSocket: client });
      }
      initialSeat = seat;
      initialNick = nick;
      initialTeam = url.searchParams.get('team') === 'B' ? 'B' : (existing && existing.team === 'B' ? 'B' : 'A');
      reconnectPresence[seat] = {
        nick: nick,
        team: initialTeam,
        connected: true,
        ready: Boolean(existing && existing.ready),
        readyRound: existing ? existing.readyRound || null : null,
        updatedAt: Date.now(),
      };
      await this.ctx.storage.put('presence', reconnectPresence);
    }
    server.serializeAttachment({ role: role, seat: initialSeat, nick: initialNick, team: initialTeam });
    if (role === 'player' && initialSeat) {
      try {
        server.send(JSON.stringify({ type: 'welcome', seat: initialSeat, nick: initialNick, team: initialTeam }));
      } catch (e) { /* noop */ }
    }

    var state = await this.ctx.storage.get('state');
    if (state) {
      try { server.send(JSON.stringify({ type: 'state', payload: state })); } catch (e) { /* noop */ }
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
        if (entry && !entry.connected && nowTs - (entry.updatedAt || 0) > 15 * 60 * 1000) delete presence[key];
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
      if (preferredSeat >= 1 && preferredSeat <= capacity && (!preferredEntry || isReconnect)) {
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
        nick: joinNick, team: teamPref, connected: true,
        ready: isReconnect ? Boolean(preferredEntry.ready) : false,
        readyRound: isReconnect ? preferredEntry.readyRound || null : null,
        updatedAt: nowTs,
      };
      await this.ctx.storage.put('presence', presence);
      try { ws.serializeAttachment({ role: 'player', seat: assigned, nick: joinNick, team: teamPref }); } catch (e) { /* noop */ }
      try { ws.send(JSON.stringify({ type: 'welcome', seat: assigned, nick: joinNick, team: teamPref, capacity: capacity })); } catch (e) { /* noop */ }
      var currentState = await this.ctx.storage.get('state');
      if (currentState) {
        try { ws.send(JSON.stringify({ type: 'state', payload: currentState })); } catch (e) { /* noop */ }
      }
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
        try { ws2.serializeAttachment({ role: 'player', seat: newSeat, nick: a2.nick || '', team: newTeam }); } catch (e) { /* noop */ }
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
