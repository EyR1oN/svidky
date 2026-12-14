import {
  action,
  create,
  disconnect,
  expire,
  migrate,
  view,
  boardView,
} from './game.mjs';
import { isAdmin, roomDeadline } from './room-play.mjs';
import { evidenceAt } from './party/hotline.mjs';
import { trapDeadline } from './party/wordtrap.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (n) => alphabet[n % 32],
  ).join('');
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const send = (socket, data) => {
  try {
    socket.send(JSON.stringify(data));
  } catch {
    /* closing */
  }
};
const end = (socket, reason) => {
  socket.serializeAttachment({ closed: true });
  try {
    socket.close(4000, reason);
  } catch {
    /* already closed */
  }
};
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/health') return json({ ok: true, version: 2 });
    if (req.headers.get('Origin') && req.headers.get('Origin') !== url.origin)
      return json({}, 403);
    const room = (name) =>
      env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName('v2:' + name));
    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      if (
        !req.headers.get('Content-Type')?.startsWith('application/json') ||
        +req.headers.get('Content-Length') > 2048
      )
        return json({}, 400);
      const body = await req.text();
      if (body.length > 2048) return json({}, 400);
      for (let i = 0; i < 5; i++) {
        const name = code();
        const response = await room(name).fetch('https://internal/' + name, {
          method: 'POST',
          body,
        });
        if (response.status !== 409) return response;
      }
      return json({ error: 'Спробуй ще раз.' }, 503);
    }
    const name = url.searchParams.get('room');
    if (
      url.pathname === '/ws' &&
      /^[A-HJ-NP-Z2-9]{6}$/.test(name) &&
      req.headers.get('Upgrade') === 'websocket'
    )
      return room(name).fetch(req);
    return json({ error: 'Немає такої сторінки.' }, 404);
  },
};

export class GameRoom {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.blockConcurrencyWhile(async () => {
      this.game = migrate(await ctx.storage.get('game'), Date.now());
    });
  }
  persist() {
    const g = this.game;
    this.ctx.storage.put('game', g);
    this.ctx.storage.setAlarm(
      Math.min(
        g.expires,
        evidenceAt(g),
        trapDeadline(g),
        roomDeadline(g),
        g.emptyUntil || Infinity,
        g.hostAway || Infinity,
        ...g.players.map((p) => p.until || Infinity),
      ),
    );
  }
  close() {
    this.game = null;
    this.ctx.storage.deleteAlarm();
    this.ctx.storage.deleteAll();
    for (const s of this.ctx.getWebSockets()) end(s, 'closed');
  }
  broadcast(minersOnly = false) {
    this.persist();
    for (const s of this.ctx.getWebSockets()) {
      const a = s.deserializeAttachment();
      if (a?.board) {
        if (!minersOnly) send(s, boardView(this.game, Date.now()));
        continue;
      }
      if (!a?.id) continue;
      if (this.game.excluded?.includes(a.id)) {
        end(s, 'removed');
        continue;
      }
      const state = view(this.game, a.id, Date.now());
      if (!minersOnly || state.entries) send(s, state);
    }
  }
  alarm() {
    if (!this.game || expire(this.game, Date.now())) this.close();
    else this.broadcast();
  }
  async fetch(req) {
    if (req.method === 'POST') {
      const text = await req.text();
      if (this.game) return json({}, 409);
      const token = crypto.randomUUID();
      try {
        const config = JSON.parse(text);
        if (typeof config?.nick !== 'string')
          return json({ error: 'Введи нік, щоб створити кімнату.' }, 400);
        this.game = create(config, token, Date.now());
      } catch (e) {
        return json({ error: e.message }, 400);
      }
      this.persist();
      return json({ code: new URL(req.url).pathname.slice(1), token });
    }
    const [client, s] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(s);
    if (!this.game) end(s, 'closed');
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(s, raw) {
    let a = s.deserializeAttachment();
    if (a?.closed) return;
    const g = this.game,
      now = Date.now();
    const before = g?.players.length;
    const turn = g?.turn;
    const admin = g?.admin;
    const evidence = g?.session?.opened;
    if (!g || expire(g, now)) return this.close();
    // Expiry can complete a vote before this message is validated. A stale
    // command or a spectator handshake must not leave that change unpublished.
    if (
      before !== g.players.length ||
      evidence !== g.session?.opened ||
      turn !== g.turn ||
      admin !== g.admin
    )
      this.broadcast();
    // Auth and join may include all 6,000 played IDs (28,891 characters).
    if (a?.board) return;
    const invalid = () => {
      if (a?.id) {
        disconnect(g, a.id, now);
        end(s, 'invalid');
        this.broadcast();
      } else end(s, 'invalid');
    };
    if (typeof raw !== 'string' || raw.length > 32768) return invalid();
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return invalid();
    }
    if (!m || typeof m.type !== 'string') return;
    if (!a) {
      if (m.type === 'auth' && m.board === true) {
        s.serializeAttachment({ board: true });
        return send(s, boardView(g, now));
      }
      if (
        m.type !== 'auth' ||
        typeof m.id !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(m.id)
      )
        return end(s, 'invalid');
      if (m.host && m.id !== g.host) return end(s, 'closed');
      if (g.excluded?.includes(m.id)) return end(s, 'removed');
      a = { id: m.id };
      for (const other of this.ctx.getWebSockets()) {
        if (other.deserializeAttachment()?.id === a.id) end(other, 'replaced');
      }
      s.serializeAttachment(a);
      if (!m.host && !g.players.some((p) => p.id === a.id))
        return send(s, view(g, a.id, now));
      m = { type: 'resume', seen: m.seen };
    } else if (m.type === 'resume' || m.type === 'auth') return;
    if (
      m.type === 'close' &&
      (a.id === g.host || (isAdmin(g, a.id) && m.turn === g.turn))
    )
      return this.close();
    const wasHost = g.host === a.id;
    try {
      action(g, a.id, m, now);
    } catch (e) {
      return send(s, { error: e.message });
    }
    if (m.type === 'leave') end(s, 'left');
    if (wasHost && g.shared) end(s, 'transferred');
    if (m.type === 'react' && g.mode === 'chat') {
      // Reactions stay private until the reveal.
      this.persist();
      return send(s, view(g, a.id, now));
    }
    // A mark must not cause a visible refresh or hint on the pair's screens.
    this.broadcast(g.mode === 'wordtrap' && m.type === 'heard');
  }
  webSocketClose(s, code, reason) {
    // Complete the peer's closing handshake even on runtimes that do not
    // echo it automatically. Otherwise the browser stays in CLOSING.
    try {
      if (code === 1000 || (code >= 3000 && code <= 4999))
        s.close(code, reason);
      else s.close();
    } catch {
      // The network may already be gone.
    }
    const id = s.deserializeAttachment()?.id;
    if (!this.game || !id) return;
    s.serializeAttachment({ closed: true });
    disconnect(this.game, id, Date.now());
    this.broadcast();
  }
  webSocketError(s) {
    this.webSocketClose(s);
  }
}
