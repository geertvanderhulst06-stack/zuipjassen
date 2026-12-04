/*
 * Het scoremodel. Geen absolute waarheid, wel een consequente maatstaf:
 * elke toegestane plek krijgt punten en jouw keuze wordt daarmee vergeleken.
 */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});
  const B = OT.board;
  const { mulberry32, hash, softPick } = OT.rng;

  const STYLES = {
    balanced: {
      name: 'Gebalanceerd',
      value: { grain: 1, ore: 0.95, brick: 0.9, wood: 0.86, wool: 0.68 },
      weights: { P: 0.45, V: 0.15, C: 0.15, U: 0.1, N: 0.1, H: 0.05 },
      road: 0.5,
      city: 0.5,
    },
    cities: {
      name: 'Steden',
      value: { grain: 1.12, ore: 1.15, brick: 0.62, wood: 0.58, wool: 0.86 },
      weights: { P: 0.45, V: 0.2, C: 0.15, U: 0.05, N: 0.1, H: 0.05 },
      road: 0.2,
      city: 0.8,
    },
    expand: {
      name: 'Uitbreiden',
      value: { grain: 0.95, ore: 0.6, brick: 1.15, wood: 1.12, wool: 0.76 },
      weights: { P: 0.42, V: 0.15, C: 0.15, U: 0.15, N: 0.08, H: 0.05 },
      road: 0.8,
      city: 0.2,
    },
  };

  /* ---------- toestand en regels ---------- */

  function emptyState() {
    return {
      owner: new Array(B.VERTICES.length).fill(-1),
      road: new Array(B.EDGES.length).fill(-1),
      placements: [],
    };
  }

  function cloneState(s) {
    return { owner: s.owner.slice(), road: s.road.slice(), placements: s.placements.slice() };
  }

  function buildable(state, v) {
    if (state.owner[v] >= 0) return false;
    for (const n of B.VERTICES[v].adj) if (state.owner[n] >= 0) return false;
    return true;
  }

  function buildableList(state) {
    const out = [];
    for (let v = 0; v < B.VERTICES.length; v++) if (buildable(state, v)) out.push(v);
    return out;
  }

  function settle(state, player, v) {
    if (!buildable(state, v)) throw new Error('Hier mag geen dorp staan: ' + v);
    state.owner[v] = player;
    state.placements.push({ kind: 'settlement', player, v });
  }

  function legalRoads(state, v) {
    return B.VERTICES[v].edges.filter((e) => state.road[e] < 0);
  }

  function pave(state, player, e) {
    if (state.road[e] >= 0) throw new Error('Hier ligt al een straat: ' + e);
    state.road[e] = player;
    state.placements.push({ kind: 'road', player, e });
  }

  function settlementsOf(state, player) {
    return state.placements.filter((p) => p.kind === 'settlement' && p.player === player).map((p) => p.v);
  }

  function draftOrder(players) {
    const first = [];
    for (let i = 0; i < players; i++) first.push(i);
    return first.concat(first.slice().reverse());
  }

  /* ---------- opbrengst ---------- */

  function holdings(board, verts) {
    const info = B.analyze(board);
    const byRes = { grain: 0, ore: 0, brick: 0, wood: 0, wool: 0 };
    const numbers = {};
    const tiles = [];
    let pips = 0;
    for (const v of verts) {
      for (const t of info.vertices[v].tiles) {
        tiles.push(t);
        if (!t.res) continue;
        byRes[t.res] += t.pips;
        pips += t.pips;
        numbers[t.number] = (numbers[t.number] || 0) + 1;
      }
    }
    const distinct = Object.keys(numbers).map(Number);
    return {
      pips,
      byRes,
      numbers,
      tiles,
      distinct: distinct.length,
      cover: distinct.reduce((s, n) => s + B.PIPS[n], 0),
      kinds: B.RESOURCES.filter((r) => byRes[r] > 0).length,
    };
  }

  function weighted(board, hold, style) {
    const info = B.analyze(board);
    let sum = 0;
    for (const r of B.RESOURCES) sum += hold.byRes[r] * style.value[r] * info.scarcity[r];
    return sum;
  }

  function startCards(board, v) {
    return B.analyze(board).vertices[v].tiles.filter((t) => t.res).map((t) => t.res);
  }

  function startCardValue(board, v) {
    const set = new Set(startCards(board, v));
    if (set.has('wood') && set.has('brick')) return 1;
    if (set.has('ore') && set.has('grain') && set.has('wool')) return 1;
    const village = ['wood', 'brick', 'grain', 'wool'].filter((r) => set.has(r)).length / 4;
    const card = ['ore', 'grain', 'wool'].filter((r) => set.has(r)).length / 3;
    return Math.max(village * 0.8, card * 0.7);
  }

  /* Vrije plekken die je vanaf een kruispunt met 2 of 3 straten haalt. */
  function expansionTargets(state, player, start, firstEdge) {
    const found = new Map();
    const seen = new Set([start]);
    (function walk(v, depth) {
      for (const e of B.VERTICES[v].edges) {
        if (depth === 0 && firstEdge !== undefined && firstEdge !== null && e !== firstEdge) continue;
        if (state.road[e] >= 0 && state.road[e] !== player) continue;
        const u = B.otherEnd(e, v);
        if (seen.has(u)) continue;
        if (state.owner[u] >= 0 && state.owner[u] !== player) continue;
        const d = depth + 1;
        if (d >= 2 && buildable(state, u)) {
          const prev = found.get(u);
          if (!prev || prev.d > d) found.set(u, { v: u, d, via: v });
        }
        if (d < 3) {
          seen.add(u);
          walk(u, d);
          seen.delete(u);
        }
      }
    })(start, 0);
    return Array.from(found.values());
  }

  function expansionOf(state, board, player, verts) {
    const info = B.analyze(board);
    const best = new Map();
    for (const v of verts) {
      for (const t of expansionTargets(state, player, v)) {
        const worth = info.vertices[t.v].pips * (t.d === 2 ? 1 : 0.6);
        const prev = best.get(t.v);
        if (!prev || prev.worth < worth) best.set(t.v, { v: t.v, d: t.d, worth, pips: info.vertices[t.v].pips });
      }
    }
    const list = Array.from(best.values()).sort((a, b) => b.worth - a.worth || a.v - b.v);
    const value = list.length ? Math.min(1, (list[0].worth + 0.5 * (list[1] ? list[1].worth : 0)) / 17) : 0;
    return { value, top: list[0] || null, next: list[1] || null };
  }

  function harborOf(state, board, player, verts, hold, newV) {
    const info = B.analyze(board);
    const rate = (type) => (type === 'any' ? 0.65 : 0.15 + 0.85 * Math.min(1, hold.byRes[type] / 7));
    const owned = verts
      .map((v) => info.vertices[v].harbor)
      .filter(Boolean)
      .map(rate)
      .sort((a, b) => b - a);
    if (owned.length) return Math.min(1, owned[0] + 0.15 * (owned[1] || 0));
    for (const t of expansionTargets(state, player, newV)) {
      const type = info.vertices[t.v].harbor;
      if (t.d === 2 && type && type !== 'any' && hold.byRes[type] >= 5) return 0.2;
    }
    return 0;
  }

  /* ---------- score van een dorp ---------- */

  function scoreSettlement(state, board, player, prevVerts, v, styleKey, quick) {
    const style = STYLES[styleKey] || STYLES.balanced;
    const verts = prevVerts.concat(v);
    const pair = verts.length >= 2;
    const hold = holdings(board, verts);
    const norm = pair ? 24 : 13;
    const parts = {};

    parts.P = Math.min(1, hold.pips / norm);
    parts.V = Math.min(1, weighted(board, hold, style) / (norm * 1.05));

    const has = (r) => hold.byRes[r] > 0;
    if (!pair) {
      const diversity = [0, 0.3, 0.65, 1][Math.min(3, hold.kinds)];
      const combo = Math.max(
        has('grain') && has('ore') ? Math.min(1, 0.5 + style.city) : 0,
        has('wood') && has('brick') ? Math.min(1, 0.4 + style.road) : 0,
        has('grain') && has('wool') ? 0.55 : 0,
        has('grain') ? 0.35 : 0
      );
      parts.C = 0.65 * diversity + 0.35 * combo;
    } else {
      const diversity = [0, 0.05, 0.2, 0.45, 0.75, 1][hold.kinds];
      const roadPair = Math.min(1, Math.min(hold.byRes.wood, hold.byRes.brick) / 4);
      const cityPair = Math.min(1, Math.min(hold.byRes.ore, hold.byRes.grain) / 4);
      parts.C = 0.55 * diversity + 0.3 * (style.road * roadPair + style.city * cityPair) + 0.15 * startCardValue(board, v);
    }

    if (!pair) {
      const numbered = hold.tiles.filter((t) => t.number).length;
      parts.N = 0.5 * Math.min(1, hold.cover / 13) + 0.5 * (numbered ? hold.distinct / 3 : 0);
    } else {
      const table = [0, 0.05, 0.15, 0.35, 0.6, 0.85, 1][Math.min(6, hold.distinct)];
      parts.N = 0.5 * table + 0.5 * Math.min(1, hold.cover / 20);
    }

    let top = null;
    let next = null;
    if (quick) {
      parts.U = 0;
      const type = B.analyze(board).vertices[v].harbor;
      parts.H = !type ? 0 : type === 'any' ? 0.65 : 0.15 + 0.85 * Math.min(1, hold.byRes[type] / 7);
    } else {
      const before = state.owner[v];
      state.owner[v] = player;
      const exp = expansionOf(state, board, player, verts);
      parts.U = exp.value;
      top = exp.top;
      next = exp.next;
      parts.H = harborOf(state, board, player, verts, hold, v);
      state.owner[v] = before;
    }

    let total = 0;
    for (const k of Object.keys(style.weights)) total += style.weights[k] * parts[k];
    return { total: total * 100, parts, expansion: top, backup: next };
  }

  /* Snelle schatting zonder uitbreidruimte, voor voorspellingen. */
  function quickScore(state, board, player, prevVerts, v, styleKey) {
    return scoreSettlement(state, board, player, prevVerts, v, styleKey, true).total;
  }

  function quickSingles(board) {
    const info = B.analyze(board);
    if (!info.quick) {
      const blank = emptyState();
      info.quick = B.VERTICES.map((v) => quickScore(blank, board, 0, [], v.i, 'balanced'));
      info.quickOrder = info.quick.map((q, v) => v).sort((a, b) => info.quick[b] - info.quick[a] || a - b);
    }
    return info;
  }

  /* Wat blijft er waarschijnlijk over voor je tweede dorp? */
  function forecast(state, board, player, v, order, turn, styleKey) {
    const sim = cloneState(state);
    settle(sim, player, v);
    const info = quickSingles(board);
    let t = turn + 1;
    const taken = [];
    for (; t < order.length && order[t] !== player; t++) {
      const p = order[t];
      const prev = settlementsOf(sim, p);
      let pick = -1;
      let top = -Infinity;
      for (let u = 0; u < B.VERTICES.length; u++) {
        if (!buildable(sim, u)) continue;
        const s = prev.length ? quickScore(sim, board, p, prev, u, 'balanced') : info.quick[u];
        if (s > top) {
          top = s;
          pick = u;
        }
      }
      if (pick < 0) break;
      settle(sim, p, pick);
      taken.push(pick);
    }
    if (t >= order.length) return null;
    const short = buildableList(sim)
      .map((u) => ({ u, q: quickScore(sim, board, player, [v], u, styleKey) }))
      .sort((a, b) => b.q - a.q || a.u - b.u)
      .slice(0, 10);
    let best = null;
    for (const c of short) {
      const s = scoreSettlement(sim, board, player, [v], c.u, styleKey).total;
      if (!best || s > best.score) best = { v: c.u, score: s };
    }
    if (best) best.taken = taken;
    return best;
  }

  function median(sortedDesc) {
    const n = sortedDesc.length;
    if (!n) return 0;
    return n % 2 ? sortedDesc[(n - 1) / 2] : (sortedDesc[n / 2 - 1] + sortedDesc[n / 2]) / 2;
  }

  function evaluateSettlements(state, board, player, options) {
    const styleKey = options.style || 'balanced';
    const prev = options.prev || settlementsOf(state, player);
    const useForecast = !!options.forecast && prev.length === 0 && !!options.order;
    const consecutive = useForecast && options.order[options.turn + 1] === player;
    const lambda = useForecast ? (consecutive ? 0.5 : 0.35) : 0;
    const entries = buildableList(state).map((v) => {
      const r = scoreSettlement(state, board, player, prev, v, styleKey);
      const entry = { v, base: r.total, score: r.total, parts: r.parts, expansion: r.expansion, backup: r.backup, forecast: null };
      if (useForecast) {
        const f = forecast(state, board, player, v, options.order, options.turn, styleKey);
        if (f) {
          entry.forecast = f;
          entry.score = (1 - lambda) * r.total + lambda * f.score;
        }
      }
      return entry;
    });
    entries.sort((a, b) => b.score - a.score || a.v - b.v);
    const mid = median(entries.map((e) => e.score));
    const best = entries[0] ? entries[0].score : 0;
    for (const e of entries) e.accuracy = settlementAccuracy(e.score, best, mid);
    return { entries, best: entries[0] || null, median: mid, lambda, style: styleKey, prev };
  }

  function settlementAccuracy(score, best, mid) {
    if (score >= best - 0.05) return 100;
    if (best - mid < 0.05) return 0;
    return Math.max(0, Math.min(99, Math.round((100 * (score - mid)) / (best - mid))));
  }

  /* ---------- straten ---------- */

  /* Kans dat een plek na de rest van de opening nog vrij is. */
  function survival(state, board, order, turn, player) {
    const info = quickSingles(board);
    const picks = order.slice(turn + 1).filter((p) => p !== player).length;
    const rand = mulberry32(hash('kans', board.seed, turn, state.owner.join(',')));
    const free = B.VERTICES.map((v) => buildable(state, v.i));
    const count = new Array(B.VERTICES.length).fill(0);
    const rounds = picks ? 160 : 1;
    for (let s = 0; s < rounds; s++) {
      const open = free.slice();
      for (let k = 0; k < picks; k++) {
        const options = [];
        for (const v of info.quickOrder) {
          if (open[v]) options.push(v);
          if (options.length === 7) break;
        }
        if (!options.length) break;
        const u = softPick(options, (v) => info.quick[v], 3, rand);
        open[u] = false;
        for (const n of B.VERTICES[u].adj) open[n] = false;
      }
      for (let v = 0; v < open.length; v++) if (open[v]) count[v]++;
    }
    const chance = count.map((c) => c / rounds);

    /* Tegenstanders die er met een straat al naartoe wijzen. */
    const rival = new Array(B.VERTICES.length).fill(null);
    for (let e = 0; e < B.EDGES.length; e++) {
      const p = state.road[e];
      if (p < 0 || p === player) continue;
      for (const end of [B.EDGES[e].a, B.EDGES[e].b]) {
        if (state.owner[end] === p) continue;
        const near = [{ v: end, d: 0 }];
        for (const f of B.VERTICES[end].edges) {
          if (state.road[f] >= 0) continue;
          near.push({ v: B.otherEnd(f, end), d: 1 });
        }
        for (const step of near.slice()) {
          if (step.d !== 1 || state.owner[step.v] >= 0) continue;
          for (const f of B.VERTICES[step.v].edges) {
            const u = B.otherEnd(f, step.v);
            if (state.road[f] < 0 && u !== end) near.push({ v: u, d: 2 });
          }
        }
        for (const step of near) {
          if (!rival[step.v] || rival[step.v].d > step.d) rival[step.v] = { player: p, d: step.d };
        }
      }
    }
    for (let v = 0; v < chance.length; v++) {
      if (!rival[v]) continue;
      chance[v] *= rival[v].d <= 1 ? 0.6 : 0.85;
    }
    return { chance, rival };
  }

  function targetValue(board, myVerts, t, styleKey) {
    const style = STYLES[styleKey] || STYLES.balanced;
    const mine = holdings(board, myVerts);
    const there = holdings(board, [t]);
    let fresh = 0;
    for (const r of B.RESOURCES) if (!mine.byRes[r]) fresh += there.byRes[r];
    const type = B.analyze(board).vertices[t].harbor;
    const harbor = !type ? 0 : type === 'any' ? 0.6 : 0.2 + 0.8 * Math.min(1, (mine.byRes[type] + there.byRes[type]) / 7);
    return (
      100 *
      (0.45 * Math.min(1, there.pips / 12) +
        0.2 * Math.min(1, weighted(board, there, style) / 12) +
        0.25 * Math.min(1, fresh / 8) +
        0.1 * harbor)
    );
  }

  function evaluateRoads(state, board, player, from, options) {
    const styleKey = options.style || 'balanced';
    const odds = survival(state, board, options.order, options.turn, player);
    const mine = settlementsOf(state, player);
    const list = legalRoads(state, from).map((e) => {
      const targets = expansionTargets(state, player, from, e).map((t) => {
        const value = targetValue(board, mine, t.v, styleKey);
        const p = odds.chance[t.v];
        return { v: t.v, d: t.d, via: t.via, value, p, rival: odds.rival[t.v], worth: value * p * (t.d === 2 ? 1 : 0.6) };
      });
      targets.sort((a, b) => b.worth - a.worth || a.v - b.v);
      const score = (targets[0] ? targets[0].worth : 0) + 0.2 * (targets[1] ? targets[1].worth : 0);
      return { e, to: B.otherEnd(e, from), from, targets, main: targets[0] || null, score };
    });
    list.sort((a, b) => b.score - a.score || a.e - b.e);
    const top = list[0] ? list[0].score : 0;
    for (const o of list) o.accuracy = roadAccuracy(o.score, top);
    return { options: list, best: list[0] || null };
  }

  function roadAccuracy(score, best) {
    if (best <= 0.001 || score >= best - 0.05) return 100;
    return Math.max(0, Math.min(99, Math.round((100 * score) / best)));
  }

  /* ---------- computerspelers ---------- */

  const LEVELS = {
    easy: { pool: 24, heat: 14, road: 40 },
    medium: { pool: 8, heat: 4, road: 7 },
    hard: { pool: 3, heat: 1, road: 1.5 },
  };

  function botSettlement(state, board, player, level, order, turn, rand) {
    const cfg = LEVELS[level] || LEVELS.medium;
    const result = evaluateSettlements(state, board, player, {
      style: 'balanced',
      forecast: level === 'hard',
      order,
      turn,
    });
    return softPick(result.entries.slice(0, cfg.pool), (e) => e.score, cfg.heat, rand).v;
  }

  function botRoad(state, board, player, from, level, order, turn, rand) {
    const cfg = LEVELS[level] || LEVELS.medium;
    const result = evaluateRoads(state, board, player, from, { style: 'balanced', order, turn });
    return softPick(result.options, (o) => o.score, cfg.road, rand).e;
  }

  OT.engine = {
    STYLES,
    emptyState,
    cloneState,
    buildable,
    buildableList,
    settle,
    pave,
    legalRoads,
    settlementsOf,
    draftOrder,
    holdings,
    weighted,
    startCards,
    startCardValue,
    expansionTargets,
    scoreSettlement,
    forecast,
    evaluateSettlements,
    settlementAccuracy,
    survival,
    targetValue,
    evaluateRoads,
    roadAccuracy,
    botSettlement,
    botRoad,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
