/* «СВІДКИ» — WebSocket-клієнт живої синхронізації.
 *
 * Ведучий публікує стан фази/раунду, гравці шлють присутність і готовність.
 * Без налаштованого сервера (GitHub Pages) клієнт мовчки вимикається,
 * і сайт працює в ручному режимі — як і раніше.
 */
(function (global) {
  'use strict';

  function resolveBase() {
    var configured = String(global.SVIDKY_SYNC_ENDPOINT || '').trim();
    if (configured) {
      var base = configured.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
      return base.replace(/\/ws\/?$/, '').replace(/\/$/, '');
    }
    var loc = global.location;
    if (!loc || !loc.host) return null;
    if (loc.hostname.endsWith('.github.io')) return null;
    var isWorkersDev = loc.hostname.endsWith('.workers.dev');
    var isLocalWrangler = loc.port === '8787';
    var forced = false;
    try { forced = new URLSearchParams(loc.search).get('sync') === '1'; } catch (e) { /* noop */ }
    if (!isWorkersDev && !isLocalWrangler && !forced) return null;
    var proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return proto + '//' + loc.host;
  }

  function connect(opts, onEvent, onStatus) {
    var base = resolveBase();
    if (!base || !opts || !opts.room || !opts.token) {
      if (onStatus) onStatus(false);
      return null;
    }
    var url;
    try {
      url = new URL(base.replace(/^ws/i, 'http').replace(/^wss/i, 'https') + '/ws');
    } catch (e) { return null; }
    if (base.indexOf('wss:') === 0 || base.indexOf('ws:') === 0) {
      url = new URL(base + '/ws');
    }
    url.protocol = base.indexOf('wss:') === 0 ? 'wss:' : 'ws:';
    url.searchParams.set('room', opts.room);
    url.searchParams.set('role', opts.role || 'player');
    url.searchParams.set('token', opts.token);
    if (opts.playerToken) url.searchParams.set('ptok', opts.playerToken);
    if (opts.seat) url.searchParams.set('seat', String(opts.seat));
    if (opts.nick) url.searchParams.set('nick', String(opts.nick).slice(0, 24));
    if (opts.team === 'A' || opts.team === 'B') url.searchParams.set('team', opts.team);
    if (opts.playerId) url.searchParams.set('pid', String(opts.playerId).slice(0, 64));
    if (opts.players) url.searchParams.set('players', String(opts.players));

    var socket = null;
    var closed = false;
    var attempt = 0;
    var retryTimer = null;
    var latestState = null;
    var latestPlayerMsg = null;
    var pendingRaw = [];

    function send(obj) {
      if (socket && socket.readyState === 1) {
        try { socket.send(JSON.stringify(obj)); } catch (e) { /* noop */ }
      }
    }
    function scheduleReconnect() {
      if (closed) return;
      var delay = Math.min(5000, 400 * Math.pow(1.7, attempt));
      attempt += 1;
      retryTimer = setTimeout(open, delay);
    }
    function open() {
      if (closed) return;
      try { socket = new WebSocket(url.toString()); } catch (e) { scheduleReconnect(); return; }
      socket.onopen = function () {
        attempt = 0;
        if (onStatus) onStatus(true);
        if (latestState) send(latestState);
        if (latestPlayerMsg) send(latestPlayerMsg);
        pendingRaw.forEach(send);
        pendingRaw = [];
      };
      socket.onmessage = function (event) {
        try {
          var data = JSON.parse(event.data);
          if (onEvent) onEvent(data);
        } catch (e) { /* noop */ }
      };
      socket.onclose = function (event) {
        if (onStatus) onStatus(false, { code: event ? event.code : 0, reason: event ? event.reason : '' });
        scheduleReconnect();
      };
      socket.onerror = function () {
        try { socket.close(); } catch (e) { /* noop */ }
      };
    }
    open();

    return {
      publishState: function (payload) {
        if (!payload) return;
        latestState = { type: 'state', payload: payload };
        send(latestState);
      },
      publishRaw: function (msg) {
        if (!msg) return;
        if (socket && socket.readyState === 1) send(msg);
        else pendingRaw.push(msg);
      },
      publishPlayer: function (msg) {
        if (!msg) return;
        latestPlayerMsg = msg;
        send(msg);
      },
      close: function () {
        closed = true;
        if (retryTimer) clearTimeout(retryTimer);
        if (socket) { try { socket.close(); } catch (e) { /* noop */ } }
      },
      get connected() { return Boolean(socket && socket.readyState === 1); },
    };
  }

  global.SVIDKY_SYNC = { connect: connect, resolveBase: resolveBase };
})(typeof window !== 'undefined' ? window : globalThis);
