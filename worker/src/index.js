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

    if (role === 'player') {
      if (nick.length < 2) {
        try { server.send(JSON.stringify({ type: 'error', code: 'nick-required', message: 'Введи свій нік' })); } catch (e) { /* noop */ }
        server.close(4003, 'nick-required');
        return new Response(null, { status: 101, webSocket: client });
      }
      var capacity = Math.min(12, Math.max(4, Math.trunc(Number(config.capacity) || 12)));
      var presence = (await this.ctx.storage.get('presence')) || {};
      var now = Date.now();
      var changed = false;
      Object.keys(presence).forEach(function (key) {
        var entry = presence[key];
        if (entry && !entry.connected && now - (entry.updatedAt || 0) > 15 * 60 * 1000) {
          delete presence[key];
          changed = true;
        }
      });
      var nickLower = nick.toLowerCase();
      var duplicate = Object.keys(presence).some(function (key) {
        return Number(key) !== seat && presence[key] && (presence[key].nick || '').toLowerCase() === nickLower;
      });
      if (duplicate) {
        try { server.send(JSON.stringify({ type: 'error', code: 'nick-taken', message: 'Цей нік уже зайнятий у кімнаті' })); } catch (e) { /* noop */ }
        server.close(4001, 'nick-taken');
        return new Response(null, { status: 101, webSocket: client });
      }
      var assigned = 0;
      if (seat >= 1 && seat <= capacity) {
        var preferred = presence[seat];
        if (!preferred || !preferred.connected || (preferred.nick || '').toLowerCase() === nickLower) assigned = seat;
      }
      if (!assigned) {
        for (var candidate = 1; candidate <= capacity; candidate += 1) {
          if (!presence[candidate]) { assigned = candidate; break; }
        }
      }
      if (!assigned) {
        try { server.send(JSON.stringify({ type: 'error', code: 'room-full', message: 'У кімнаті більше немає вільних місць' })); } catch (e) { /* noop */ }
        server.close(4002, 'room-full');
        return new Response(null, { status: 101, webSocket: client });
      }
      seat = assigned;
      presence[seat] = { nick: nick, connected: true, ready: false, readyRound: null, updatedAt: now };
      await this.ctx.storage.put('presence', presence);
      void changed;
    }

    server.serializeAttachment({ role: role, seat: role === 'player' ? seat : 0, nick: nick });
    if (role === 'player') {
      try {
        server.send(JSON.stringify({ type: 'welcome', seat: seat, nick: nick, capacity: config.capacity || 12 }));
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

    if (data.type === 'hello' || data.type === 'ready') {
      if (att.role !== 'player' || !att.seat) return;
      var presence = (await this.ctx.storage.get('presence')) || {};
      var prev = presence[att.seat] || {};
      var ready = data.type === 'ready' ? Boolean(data.ready) : Boolean(prev.ready);
      var readyRound = ready ? Math.trunc(Number(data.round)) : null;
      if (ready && (!Number.isFinite(readyRound) || readyRound < 1)) ready = false;
      presence[att.seat] = {
        nick: prev.nick || att.nick || '',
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
