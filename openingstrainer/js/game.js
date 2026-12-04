/* Een ronde (één bord), de bordcode en de reeksmeting. */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});
  const B = OT.board;
  const E = OT.engine;
  const F = OT.feedback;
  const { mulberry32, hash } = OT.rng;

  const BOARD_TYPES = ['official', 'random', 'beginner'];
  const LEVELS = ['easy', 'medium', 'hard'];
  const SEED_SPACE = Math.pow(36, 6);

  const DEFAULTS = {
    players: 4,
    seat: 'random',
    boardType: 'official',
    level: 'medium',
    pips: true,
    feedback: 'each',
    style: 'balanced',
    timer: 0,
    quick: false,
  };

  function cleanSettings(raw) {
    const s = Object.assign({}, DEFAULTS, raw || {});
    if (s.players !== 3 && s.players !== 4) s.players = 4;
    if (s.seat !== 'random' && !(Number.isInteger(s.seat) && s.seat >= 0 && s.seat < s.players)) s.seat = 'random';
    if (!BOARD_TYPES.includes(s.boardType)) s.boardType = 'official';
    if (!LEVELS.includes(s.level)) s.level = 'medium';
    if (!E.STYLES[s.style]) s.style = 'balanced';
    if (![0, 30, 60].includes(s.timer)) s.timer = 0;
    if (s.feedback !== 'end') s.feedback = 'each';
    s.pips = s.pips !== false;
    s.quick = !!s.quick;
    return s;
  }

  /* ---------- bordcode ---------- */

  function encode(cfg) {
    const idx = cfg.players - 3 + 2 * cfg.seat + 8 * BOARD_TYPES.indexOf(cfg.boardType) + 24 * LEVELS.indexOf(cfg.level);
    return (
      cfg.seed.toString(36).padStart(6, '0') + idx.toString(36).padStart(2, '0')
    ).toUpperCase();
  }

  function decode(code) {
    const text = String(code || '').trim().toUpperCase();
    if (!/^[0-9A-Z]{8}$/.test(text)) return null;
    const seed = parseInt(text.slice(0, 6), 36);
    const idx = parseInt(text.slice(6), 36);
    if (idx >= 72) return null;
    const players = 3 + (idx % 2);
    const seat = Math.floor(idx / 2) % 4;
    if (seat >= players) return null;
    return {
      seed,
      players,
      seat,
      boardType: BOARD_TYPES[Math.floor(idx / 8) % 3],
      level: LEVELS[Math.floor(idx / 24)],
    };
  }

  function newConfig(settings, random) {
    const rand = random || Math.random;
    const players = settings.players;
    let seat = settings.seat;
    if (seat === 'random' || seat >= players) seat = Math.floor(rand() * players);
    return {
      seed: Math.floor(rand() * SEED_SPACE),
      players,
      seat,
      boardType: settings.boardType,
      level: settings.level,
    };
  }

  /* ---------- ronde ---------- */

  function createRound(cfg, options) {
    const opts = options || {};
    const board = B.generate(cfg.seed, cfg.boardType);
    const others = ['blue', 'white', 'orange'];
    const colors = [];
    let next = 0;
    for (let p = 0; p < cfg.players; p++) colors.push(p === cfg.seat ? 'red' : others[next++]);
    return {
      id: opts.id || Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      cfg,
      code: encode(cfg),
      board,
      colors,
      state: E.emptyState(),
      order: E.draftOrder(cfg.players),
      turn: 0,
      pending: null,
      style: opts.style || 'balanced',
      quick: !!opts.quick,
      practice: !!opts.practice,
      records: [],
      cache: null,
    };
  }

  function userSettlements(round) {
    return round.records.filter((r) => r.kind === 'settlement').length;
  }

  function isDone(round) {
    if (round.turn >= round.order.length) return true;
    return round.quick && round.records.some((r) => r.kind === 'road');
  }

  function currentPlayer(round) {
    return isDone(round) ? null : round.order[round.turn];
  }

  function isUserTurn(round) {
    return currentPlayer(round) === round.cfg.seat;
  }

  function phase(round) {
    if (isDone(round)) return 'done';
    if (!isUserTurn(round)) return 'bot';
    return round.pending === null ? 'settlement' : 'road';
  }

  /* Eén stuk van een computerspeler: eerst zijn dorp, dan zijn straat. */
  function botStep(round) {
    if (phase(round) !== 'bot') return null;
    const p = round.order[round.turn];
    const { state, board, order, turn, cfg } = round;
    if (round.pending === null) {
      const rand = mulberry32(hash(cfg.seed, 'bot-dorp', turn));
      const v = E.botSettlement(state, board, p, cfg.level, order, turn, rand);
      E.settle(state, p, v);
      round.pending = v;
      return { kind: 'settlement', player: p, v };
    }
    const rand = mulberry32(hash(cfg.seed, 'bot-straat', turn));
    const e = E.botRoad(state, board, p, round.pending, cfg.level, order, turn, rand);
    E.pave(state, p, e);
    round.pending = null;
    round.turn++;
    return { kind: 'road', player: p, e };
  }

  function options(round) {
    const kind = phase(round);
    if (kind !== 'settlement' && kind !== 'road') return null;
    const key = kind + ':' + round.turn;
    if (round.cache && round.cache.key === key) return round.cache.result;
    const { state, board, order, turn, cfg, style } = round;
    const result =
      kind === 'settlement'
        ? E.evaluateSettlements(state, board, cfg.seat, { style, forecast: true, order, turn })
        : E.evaluateRoads(state, board, cfg.seat, round.pending, { style, order, turn });
    round.cache = { key, result };
    return result;
  }

  function timeOutFeedback(feedback, kind) {
    return Object.assign({}, feedback, {
      accuracy: 0,
      grade: F.grade(0),
      isBest: false,
      headline: 'Tijd om',
      mistakes: [
        {
          key: 'time',
          title: 'Tijd om',
          text:
            kind === 'settlement'
              ? 'Je koos niet op tijd. De app heeft de beste plek voor je gezet.'
              : 'Je koos niet op tijd. De app heeft de beste richting voor je gelegd.',
        },
      ],
      goods: [],
      tip: F.MISTAKES.time.tip,
      main: 'time',
    });
  }

  /* choice is een kruispunt (dorp) of zijde (straat). Bij timedOut zet de app zelf. */
  function userMove(round, choice, timedOut) {
    const kind = phase(round);
    const result = options(round);
    if (!result) return null;
    const { state, board, cfg } = round;
    const before = E.cloneState(state);
    let record;
    if (kind === 'settlement') {
      const v = timedOut ? result.best.v : choice;
      if (!result.entries.some((x) => x.v === v)) return null;
      let feedback = F.explainSettlement({ board, result, v });
      if (timedOut) feedback = timeOutFeedback(feedback, kind);
      record = { kind, number: userSettlements(round) + 1, v, turn: round.turn, before, result, feedback, timedOut: !!timedOut };
      E.settle(state, cfg.seat, v);
      round.pending = v;
    } else {
      const e = timedOut ? result.best.e : choice;
      if (!result.options.some((x) => x.e === e)) return null;
      const myVerts = E.settlementsOf(state, cfg.seat);
      let feedback = F.explainRoad({ board, result, e, colors: round.colors, myVerts });
      if (timedOut) feedback = timeOutFeedback(feedback, kind);
      record = { kind, number: userSettlements(round), e, from: round.pending, turn: round.turn, before, result, feedback, timedOut: !!timedOut };
      E.pave(state, cfg.seat, e);
      round.pending = null;
      round.turn++;
    }
    round.cache = null;
    round.records.push(record);
    return record;
  }

  function serialize(round) {
    return {
      id: round.id,
      code: round.code,
      style: round.style,
      quick: round.quick,
      practice: round.practice,
      choices: round.records.map((r) => [r.kind === 'road' ? r.e : r.v, r.timedOut ? 1 : 0]),
    };
  }

  /* Bouwt een opgeslagen ronde opnieuw op door alle zetten te herhalen. */
  function restore(saved) {
    const cfg = saved && decode(saved.code);
    if (!cfg || !Array.isArray(saved.choices)) return null;
    const round = createRound(cfg, {
      id: saved.id,
      style: E.STYLES[saved.style] ? saved.style : 'balanced',
      quick: saved.quick,
      practice: saved.practice,
    });
    let k = 0;
    let guard = 0;
    while (!isDone(round) && guard++ < 100) {
      if (phase(round) === 'bot') {
        if (k >= saved.choices.length) break;
        botStep(round);
        continue;
      }
      if (k >= saved.choices.length) break;
      const [choice, timedOut] = saved.choices[k++];
      if (!userMove(round, choice, !!timedOut)) return null;
    }
    return k === saved.choices.length ? round : null;
  }

  /* ---------- reeks ---------- */

  const BEST_MINIMUM = 12;

  function freshSeries(now) {
    return { startedAt: now || Date.now(), moves: [] };
  }

  function freshData() {
    return { current: freshSeries(), previous: null, best: null, seen: [] };
  }

  function cleanData(raw) {
    const data = freshData();
    if (!raw || typeof raw !== 'object') return data;
    if (raw.current && Array.isArray(raw.current.moves)) {
      data.current = {
        startedAt: raw.current.startedAt || Date.now(),
        moves: raw.current.moves.filter(
          (m) => m && (m.k === 's' || m.k === 'r') && typeof m.a === 'number' && m.a >= 0 && m.a <= 100
        ),
      };
    }
    if (raw.previous && raw.previous.all) data.previous = raw.previous;
    if (raw.best && raw.best.all) data.best = raw.best;
    if (Array.isArray(raw.seen)) data.seen = raw.seen.filter((c) => typeof c === 'string').slice(-300);
    return data;
  }

  function average(moves) {
    return {
      n: moves.length,
      avg: moves.length ? moves.reduce((s, m) => s + m.a, 0) / moves.length : null,
    };
  }

  function stats(moves) {
    return {
      s: average(moves.filter((m) => m.k === 's')),
      r: average(moves.filter((m) => m.k === 'r')),
      all: average(moves),
    };
  }

  function perBoard(moves) {
    const order = [];
    const map = new Map();
    for (const m of moves) {
      if (!map.has(m.id)) {
        map.set(m.id, []);
        order.push(m.id);
      }
      map.get(m.id).push(m);
    }
    return order.map((id) => Object.assign({ id }, stats(map.get(id))));
  }

  function mistakeCounts(moves) {
    const count = {};
    for (const m of moves) if (m.m) count[m.m] = (count[m.m] || 0) + 1;
    return Object.keys(count)
      .map((key) => ({ key, count: count[key] }))
      .sort((a, b) => b.count - a.count);
  }

  function recordMove(data, round, record) {
    if (round.practice) return false;
    data.current.moves.push({
      k: record.kind === 'road' ? 'r' : 's',
      a: record.feedback.accuracy,
      m: record.feedback.main,
      id: round.id,
    });
    if (!data.seen.includes(round.code)) {
      data.seen.push(round.code);
      if (data.seen.length > 300) data.seen.shift();
    }
    return true;
  }

  function resetSeries(data) {
    if (data.current.moves.length) {
      const summary = Object.assign({ endedAt: Date.now() }, stats(data.current.moves));
      data.previous = summary;
      if (summary.all.n >= BEST_MINIMUM && (!data.best || summary.all.avg > data.best.all.avg)) {
        data.best = summary;
      }
    }
    data.current = freshSeries();
    return data;
  }

  OT.game = {
    DEFAULTS,
    BOARD_TYPES,
    LEVELS,
    BEST_MINIMUM,
    cleanSettings,
    encode,
    decode,
    newConfig,
    createRound,
    isDone,
    isUserTurn,
    currentPlayer,
    phase,
    botStep,
    options,
    userMove,
    serialize,
    restore,
    freshData,
    cleanData,
    stats,
    perBoard,
    mistakeCounts,
    recordMove,
    resetSeries,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
