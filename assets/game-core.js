/* «СВІДКИ» — чиста логіка без DOM.
 *
 * Синхронізація без сервера: код кімнати + місце гравця + номер раунду
 * однаково обчислюються на кожному телефоні, тому всі отримують
 * однакові уламки, не обмінюючись жодними даними.
 */
(function (global) {
  'use strict';

  var DIFFICULTIES = {
    L: {
      key: 'L', id: 'easy', label: 'Прості', facts: 3,
      viewSeconds: 15, peekSeconds: 6, peeks: 2, timeSeconds: 105,
      blurb: 'Прямі підказки, багато часу, уламок видно довго.',
    },
    M: {
      key: 'M', id: 'medium', label: 'Середні', facts: 5,
      viewSeconds: 10, peekSeconds: 5, peeks: 1, timeSeconds: 90,
      blurb: 'Частина підказок — лише запахи, звуки та деталі.',
    },
    S: {
      key: 'S', id: 'hard', label: 'Складні', facts: 7,
      viewSeconds: 8, peekSeconds: 4, peeks: 1, timeSeconds: 75,
      blurb: 'Лише непрямі підказки, заборонені очевидні слова.',
    },
    X: {
      key: 'X', id: 'chaos', label: 'Хаос', facts: 8,
      viewSeconds: 6, peekSeconds: 3, peeks: 1, timeSeconds: 60,
      blurb: 'Максимум заплутаності, перехресні уламки, найменше часу.',
    },
  };

  var SLOT_LABELS = { who: 'Хто це?', where: 'Де це?', what: 'Що трапилось?' };
  var SLOT_ORDER = ['who', 'where', 'what'];

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function rand() {
      a = (a + 0x6d2b79f5) | 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFor(parts) { return mulberry32(hashString(parts.join('|'))); }

  function checksum(body) {
    var sum = 0;
    for (var i = 0; i < body.length; i += 1) sum += body.charCodeAt(i);
    return String(sum % 10);
  }

  function makeCode(input) {
    var seed = Math.abs(Math.trunc(Number(input.seed)));
    var players = Math.trunc(Number(input.players));
    var difficulty = String(input.difficulty || 'M').toUpperCase();
    if (!Number.isFinite(seed)) throw new Error('seed must be a number');
    if (players < 4 || players > 12) throw new Error('players must be between 4 and 12');
    if (!DIFFICULTIES[difficulty]) throw new Error('unknown difficulty: ' + difficulty);
    var seedPart = String(seed % 10000).padStart(4, '0');
    var body = seedPart + String(players) + difficulty;
    return seedPart + '-' + String(players) + difficulty + checksum(body);
  }

  function parseCode(raw) {
    if (typeof raw !== 'string') throw new Error('code must be text');
    var compact = raw.toUpperCase().replace(/[\s-]/g, '');
    if (!/^[0-9]{4}[0-9]{1,2}[A-Z][0-9]$/.test(compact)) {
      throw new Error('code format: 4 digits, players, difficulty letter, check digit');
    }
    var check = compact.slice(-1);
    var difficulty = compact.slice(-2, -1);
    var body = compact.slice(0, -1);
    if (checksum(body) !== check) throw new Error('checksum mismatch — код введено з помилкою');
    if (!DIFFICULTIES[difficulty]) throw new Error('unknown difficulty in code');
    var seed = Number(body.slice(0, 4));
    var players = Number(body.slice(4, -1));
    if (players < 4 || players > 12) throw new Error('players must be between 4 and 12');
    return { seed: seed, players: players, difficulty: difficulty };
  }

  function effectiveFacts(difficultyKey, teamSize) {
    var base = (DIFFICULTIES[difficultyKey] || DIFFICULTIES.M).facts;
    var size = Math.max(1, Math.trunc(Number(teamSize) || 1));
    return Math.min(9, Math.max(base, size));
  }

  function teamsFor(players) {
    var split = Math.ceil(players / 2);
    var a = [];
    var b = [];
    for (var seat = 1; seat <= players; seat += 1) {
      (seat <= split ? a : b).push(seat);
    }
    return { A: a, B: b };
  }

  function teamForSeat(seat, players) {
    var split = Math.ceil(Number(players) / 2);
    return Number(seat) <= split
      ? { id: 'A', label: 'Команда А' }
      : { id: 'B', label: 'Команда Б' };
  }

  function activeTeamForRound(round) {
    return Number(round) % 2 === 1
      ? { id: 'A', label: 'Команда А' }
      : { id: 'B', label: 'Команда Б' };
  }

  function pick(rng, list) {
    return list[Math.floor(rng() * list.length) % list.length];
  }

  function shuffled(rng, list) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function byIds(pool, ids) {
    return pool.filter(function (entry) { return ids.indexOf(entry.id) !== -1; });
  }

  function optionsFor(rng, pool, correct) {
    var decoys = shuffled(rng, pool.filter(function (e) { return e.id !== correct.id; })).slice(0, 3);
    var labels = decoys.map(function (e) { return e.label; });
    labels.splice(Math.floor(rng() * 4), 0, correct.label);
    return labels;
  }

  function lowerFirst(text) {
    return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
  }

  function buildFragments(rng, parts, difficultyKey, wanted) {
    var tk = { who: 0, where: 1, what: 2 };
    function clue(slot, kindIndex) {
      return { slot: slot, kind: ['direct', 'sensory', 'detail'][kindIndex], text: parts[slot].clues[kindIndex] };
    }
    function cross(a, b) {
      return {
        slot: a, kind: 'cross',
        text: parts[a].clues[2] + '; а ще ' + lowerFirst(parts[b].clues[1]),
      };
    }

    var presets = {
      L: [clue('who', 0), clue('where', 0), clue('what', 0)],
      M: [clue('who', 0), clue('where', 1), clue('who', 1), clue('what', 0), clue('where', 2)],
      S: [
        clue('who', 1), clue('where', 2), clue('what', 1),
        clue('who', 2), clue('where', 1), clue('what', 2),
        cross('who', 'where'),
      ],
      X: [
        clue('who', 1), clue('where', 1), clue('what', 1),
        clue('who', 2), clue('where', 2), clue('what', 2),
        cross('who', 'what'), cross('where', 'who'),
      ],
    };

    var list = presets[difficultyKey].slice();
    var used = new Set(list.map(function (f) { return f.slot + ':' + f.kind; }));

    // If the active team is larger than the preset, deal the remaining
    // own clues next, then every remaining cross-clue.
    var singles = [];
    SLOT_ORDER.forEach(function (slot) {
      [0, 1, 2].forEach(function (k) {
        var key = slot + ':' + ['direct', 'sensory', 'detail'][k];
        if (!used.has(key)) singles.push(clue(slot, k));
      });
    });
    shuffled(rng, singles).forEach(function (f) { if (list.length < wanted) list.push(f); });

    var crosses = [cross('who', 'where'), cross('who', 'what'), cross('where', 'who'), cross('where', 'what'), cross('what', 'who'), cross('what', 'where')];
    shuffled(rng, crosses).forEach(function (f) { if (list.length < wanted) list.push(f); });

    return list.slice(0, wanted).map(function (f, index) {
      return {
        id: 'f' + (index + 1),
        slot: f.slot,
        slotLabel: SLOT_LABELS[f.slot],
        kind: f.kind,
        text: f.text,
      };
    });
  }

  function validRoster(roster) {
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

  function generateRound(codeLike, round, data, rosterOverride) {
    var codeObj = typeof codeLike === 'string' ? parseCode(codeLike) : codeLike;
    var roundNo = Math.max(1, Math.trunc(Number(round) || 1));
    var difficultyKey = codeObj.difficulty;
    var teams = validRoster(rosterOverride) || teamsFor(codeObj.players);
    var activeTeam = activeTeamForRound(roundNo);
    var activeSeats = teams[activeTeam.id];

    var rng = rngFor([codeObj.seed, codeObj.players, difficultyKey, 'case', roundNo]);
    var character = pick(rng, data.characters);
    var placePool = byIds(data.places, character.refs) ;
    var places = placePool.length ? placePool : data.places;
    var place = pick(rng, places);
    var events = byIds(data.events, character.eventRefs || character.refs);
    var event = pick(rng, events.length ? events : data.events);

    var parts = { who: character, where: place, what: event };
    var wanted = effectiveFacts(difficultyKey, activeSeats.length);
    var fragments = buildFragments(rngFor([codeObj.seed, 'frag', roundNo]), parts, difficultyKey, wanted);

    var rngAssign = rngFor([codeObj.seed, codeObj.players, 'assign', roundNo]);
    var dealt = shuffled(rngAssign, fragments);
    var fragmentsBySeat = {};
    dealt.forEach(function (fragment, index) {
      var seat = activeSeats[index % activeSeats.length];
      if (!fragmentsBySeat[seat]) fragmentsBySeat[seat] = [];
      fragmentsBySeat[seat].push(fragment);
    });

    var forbiddenWords = [];
    if (difficultyKey === 'S' || difficultyKey === 'X') {
      SLOT_ORDER.forEach(function (slot) {
        (parts[slot].ban || []).forEach(function (w) { forbiddenWords.push(w); });
      });
    }

    return {
      code: makeCode(codeObj),
      codeObj: { seed: codeObj.seed, players: codeObj.players, difficulty: difficultyKey },
      round: roundNo,
      difficulty: difficultyKey,
      settings: Object.assign({}, DIFFICULTIES[difficultyKey]),
      factsWanted: wanted,
      teams: teams,
      activeTeam: activeTeam,
      answer: {
        who: { id: character.id, label: character.label },
        where: { id: place.id, label: place.label },
        what: { id: event.id, label: event.label },
      },
      options: {
        who: optionsFor(rng, data.characters, character),
        where: optionsFor(rng, data.places, place),
        what: optionsFor(rng, data.events, event),
      },
      fragmentsBySeat: fragmentsBySeat,
      forbiddenWords: Array.from(new Set(forbiddenWords)),
    };
  }

  var SESSION_PHASES = ['lobby', 'distribute', 'interrogate', 'guessing', 'result'];

  function cleanTeamName(value) {
    return String(value == null ? '' : value).trim().slice(0, 32);
  }

  function buildPlayerLink(baseUrl, codeObj, teamNames, seat, options) {
    var url = new URL(baseUrl);
    url.search = '';
    url.hash = '';
    url.searchParams.set('role', 'player');
    url.searchParams.set('code', makeCode(codeObj));
    if (teamNames && cleanTeamName(teamNames.A)) url.searchParams.set('a', cleanTeamName(teamNames.A));
    if (teamNames && cleanTeamName(teamNames.B)) url.searchParams.set('b', cleanTeamName(teamNames.B));
    if (seat) url.searchParams.set('seat', String(Math.trunc(Number(seat))));
    var phase = options && options.phase;
    if (SESSION_PHASES.indexOf(phase) !== -1) url.searchParams.set('phase', phase);
    if (options && /^[a-f0-9]{8,64}$/i.test(String(options.room || ''))) {
      url.searchParams.set('room', String(options.room).toLowerCase());
    }
    if (options && /^[A-Za-z0-9_-]{8,128}$/.test(String(options.playerToken || ''))) {
      url.searchParams.set('ptok', String(options.playerToken));
    }
    return url.toString();
  }

  function parsePlayerLink(search) {
    var params = new URLSearchParams(search || '');
    var codeObj = null;
    var rawCode = params.get('code');
    if (rawCode) {
      try { codeObj = parseCode(rawCode); } catch (e) { codeObj = null; }
    }
    var seat = Number(params.get('seat'));
    var phase = params.get('phase');
    return {
      codeObj: codeObj,
      teamNames: {
        A: cleanTeamName(params.get('a')),
        B: cleanTeamName(params.get('b')),
      },
      seat: Number.isInteger(seat) && seat >= 1 && seat <= 12 ? seat : null,
      phase: SESSION_PHASES.indexOf(phase) !== -1 ? phase : null,
      room: /^[a-f0-9]{8,64}$/i.test(params.get('room') || '') ? params.get('room').toLowerCase() : null,
      playerToken: /^[A-Za-z0-9_-]{8,128}$/.test(params.get('ptok') || '') ? params.get('ptok') : null,
    };
  }

  var api = {
    DIFFICULTIES: DIFFICULTIES,
    SLOT_LABELS: SLOT_LABELS,
    SLOT_ORDER: SLOT_ORDER,
    hashString: hashString,
    mulberry32: mulberry32,
    makeCode: makeCode,
    parseCode: parseCode,
    effectiveFacts: effectiveFacts,
    teamsFor: teamsFor,
    teamForSeat: teamForSeat,
    activeTeamForRound: activeTeamForRound,
    generateRound: generateRound,
    buildPlayerLink: buildPlayerLink,
    parsePlayerLink: parsePlayerLink,
    SESSION_PHASES: SESSION_PHASES,
  };

  global.SVIDKY_CORE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
