/* Geometrie van het eiland en het opbouwen van een bord volgens de basisregels. */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});
  const { mulberry32, hash, shuffle } = OT.rng;

  const SIZE = 60;
  const WIDTH = Math.sqrt(3) * SIZE;

  const RESOURCES = ['grain', 'ore', 'brick', 'wood', 'wool'];
  const RES_NAME = { grain: 'graan', ore: 'erts', brick: 'baksteen', wood: 'hout', wool: 'wol' };
  const TERRAIN_RES = {
    fields: 'grain',
    mountains: 'ore',
    hills: 'brick',
    forest: 'wood',
    pasture: 'wool',
    desert: null,
  };
  const TERRAIN_NAME = {
    fields: 'Akker',
    mountains: 'Bergen',
    hills: 'Heuvels',
    forest: 'Bos',
    pasture: 'Weide',
    desert: 'Woestijn',
  };
  const TERRAIN_COUNT = { forest: 4, pasture: 4, fields: 4, hills: 3, mountains: 3, desert: 1 };
  const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  /* Volgorde van de fiches A t/m R uit de doos. */
  const SPIRAL_TOKENS = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
  const HARBOR_TYPES = ['any', 'any', 'any', 'any', 'grain', 'ore', 'brick', 'wood', 'wool'];
  /* Posities van de 9 havens langs de 30 kustzijden, zoals op het zeekader. */
  const HARBOR_SLOTS = [0, 3, 7, 10, 13, 17, 20, 23, 27];

  const BEGINNER = {
    terrain: [
      'mountains', 'pasture', 'forest',
      'fields', 'hills', 'pasture', 'hills',
      'fields', 'forest', 'desert', 'forest', 'mountains',
      'forest', 'mountains', 'fields', 'pasture',
      'hills', 'fields', 'pasture',
    ],
    numbers: [10, 2, 9, 12, 6, 4, 10, 9, 11, 0, 3, 8, 8, 3, 4, 5, 5, 6, 11],
    harbors: ['any', 'grain', 'ore', 'any', 'wool', 'any', 'any', 'brick', 'wood'],
  };

  /* ---------- vaste geometrie ---------- */

  const HEXES = [];
  for (let r = -2; r <= 2; r++) {
    for (let q = Math.max(-2, -r - 2); q <= Math.min(2, -r + 2); q++) {
      HEXES.push({
        i: HEXES.length,
        q,
        r,
        x: WIDTH * (q + r / 2),
        y: 1.5 * SIZE * r,
        corners: [],
        neighbors: [],
      });
    }
  }

  const CORNER = [-90, -30, 30, 90, 150, 210].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return [SIZE * Math.cos(rad), SIZE * Math.sin(rad)];
  });

  const VERTICES = [];
  const EDGES = [];
  const vertexKey = new Map();
  const edgeKey = new Map();

  for (const hex of HEXES) {
    for (let k = 0; k < 6; k++) {
      const x = hex.x + CORNER[k][0];
      const y = hex.y + CORNER[k][1];
      const key = Math.round(x) + ',' + Math.round(y);
      let v = vertexKey.get(key);
      if (v === undefined) {
        v = VERTICES.length;
        vertexKey.set(key, v);
        VERTICES.push({ i: v, x, y, hexes: [], adj: [], edges: [] });
      }
      VERTICES[v].hexes.push(hex.i);
      hex.corners.push(v);
    }
    for (let k = 0; k < 6; k++) {
      const a = hex.corners[k];
      const b = hex.corners[(k + 1) % 6];
      const key = Math.min(a, b) + '-' + Math.max(a, b);
      let e = edgeKey.get(key);
      if (e === undefined) {
        e = EDGES.length;
        edgeKey.set(key, e);
        EDGES.push({
          i: e,
          a,
          b,
          hexes: [],
          x: (VERTICES[a].x + VERTICES[b].x) / 2,
          y: (VERTICES[a].y + VERTICES[b].y) / 2,
        });
        VERTICES[a].adj.push(b);
        VERTICES[a].edges.push(e);
        VERTICES[b].adj.push(a);
        VERTICES[b].edges.push(e);
      }
      EDGES[e].hexes.push(hex.i);
    }
  }

  for (const hex of HEXES) {
    for (const other of HEXES) {
      if (other === hex) continue;
      const d = Math.hypot(other.x - hex.x, other.y - hex.y);
      if (d < WIDTH * 1.1) hex.neighbors.push(other.i);
    }
  }

  function edgeBetween(a, b) {
    const e = edgeKey.get(Math.min(a, b) + '-' + Math.max(a, b));
    return e === undefined ? -1 : e;
  }

  function otherEnd(e, v) {
    return EDGES[e].a === v ? EDGES[e].b : EDGES[e].a;
  }

  /* Kustzijden met de klok mee, beginnend linksboven op de eerste tegel. */
  const COAST = (function () {
    const list = EDGES.filter((e) => e.hexes.length === 1).sort(
      (p, q) => Math.atan2(p.y, p.x) - Math.atan2(q.y, q.x)
    );
    const first = edgeBetween(HEXES[0].corners[5], HEXES[0].corners[0]);
    const at = list.findIndex((e) => e.i === first);
    return list.slice(at).concat(list.slice(0, at)).map((e) => e.i);
  })();

  /* Spiraal tegen de klok in vanaf een van de zes hoeken, naar het midden. */
  function spiralOrder(corner) {
    const ring = (radius) =>
      HEXES.filter((h) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r)) === radius);
    const startAngle = -120 - corner * 60;
    const sortRing = (hexes) =>
      hexes
        .map((h) => {
          const angle = (Math.atan2(h.y, h.x) * 180) / Math.PI;
          let delta = (startAngle - angle) % 360;
          if (delta < -0.5) delta += 360;
          if (delta > 359.5) delta = 0;
          return { h, delta };
        })
        .sort((p, q) => p.delta - q.delta)
        .map((p) => p.h.i);
    return sortRing(ring(2)).concat(sortRing(ring(1)), ring(0).map((h) => h.i));
  }

  function hasAdjacentRed(numbers) {
    for (const hex of HEXES) {
      if (numbers[hex.i] !== 6 && numbers[hex.i] !== 8) continue;
      for (const n of hex.neighbors) {
        if (numbers[n] === 6 || numbers[n] === 8) return true;
      }
    }
    return false;
  }

  function terrainBag() {
    const bag = [];
    for (const t of Object.keys(TERRAIN_COUNT)) {
      for (let i = 0; i < TERRAIN_COUNT[t]; i++) bag.push(t);
    }
    return bag;
  }

  function generate(seed, type) {
    const rand = mulberry32(hash('bord', seed, type));
    let terrain;
    let numbers;
    let harborTypes;

    if (type === 'beginner') {
      terrain = BEGINNER.terrain.slice();
      numbers = BEGINNER.numbers.slice();
      harborTypes = BEGINNER.harbors.slice();
    } else if (type === 'random') {
      terrain = shuffle(terrainBag(), rand);
      do {
        const tokens = shuffle(SPIRAL_TOKENS, rand);
        let k = 0;
        numbers = terrain.map((t) => (t === 'desert' ? 0 : tokens[k++]));
      } while (hasAdjacentRed(numbers));
      harborTypes = shuffle(HARBOR_TYPES, rand);
    } else {
      /* Officiële opbouw. Raken een 6 en 8 elkaar, dan schudden we opnieuw. */
      let tries = 0;
      do {
        terrain = shuffle(terrainBag(), rand);
        const order = spiralOrder(Math.floor(rand() * 6));
        numbers = new Array(19).fill(0);
        let k = 0;
        for (const h of order) {
          if (terrain[h] !== 'desert') numbers[h] = SPIRAL_TOKENS[k++];
        }
        tries++;
      } while (hasAdjacentRed(numbers) && tries < 200);
      harborTypes = shuffle(HARBOR_TYPES, rand);
    }

    const harbors = HARBOR_SLOTS.map((slot, i) => ({ edge: COAST[slot], type: harborTypes[i] }));

    return {
      seed,
      type,
      hexes: terrain.map((t, i) => ({ terrain: t, number: numbers[i] })),
      harbors,
      desert: terrain.indexOf('desert'),
    };
  }

  /* Per kruispunt: welke tegels en eventueel welke haven. Wordt per bord onthouden. */
  function analyze(board) {
    if (board.info) return board.info;
    const resPips = { grain: 0, ore: 0, brick: 0, wood: 0, wool: 0 };
    for (const hex of board.hexes) {
      const res = TERRAIN_RES[hex.terrain];
      if (res) resPips[res] += PIPS[hex.number];
    }
    const harborAt = new Array(VERTICES.length).fill(null);
    for (const h of board.harbors) {
      harborAt[EDGES[h.edge].a] = h.type;
      harborAt[EDGES[h.edge].b] = h.type;
    }
    const vertices = VERTICES.map((v) => {
      const tiles = v.hexes.map((i) => {
        const hex = board.hexes[i];
        return {
          hex: i,
          terrain: hex.terrain,
          res: TERRAIN_RES[hex.terrain],
          number: hex.number,
          pips: hex.number ? PIPS[hex.number] : 0,
        };
      });
      return { tiles, harbor: harborAt[v.i], pips: tiles.reduce((s, t) => s + t.pips, 0) };
    });
    const scarcity = {};
    for (const r of RESOURCES) {
      const s = Math.sqrt(11.6 / Math.max(1, resPips[r]));
      scarcity[r] = Math.min(1.35, Math.max(0.8, s));
    }
    Object.defineProperty(board, 'info', {
      value: { vertices, resPips, scarcity },
      enumerable: false,
      writable: true,
    });
    return board.info;
  }

  OT.board = {
    SIZE,
    WIDTH,
    HEXES,
    VERTICES,
    EDGES,
    COAST,
    CORNER,
    RESOURCES,
    RES_NAME,
    TERRAIN_RES,
    TERRAIN_NAME,
    TERRAIN_COUNT,
    PIPS,
    SPIRAL_TOKENS,
    HARBOR_SLOTS,
    edgeBetween,
    otherEnd,
    spiralOrder,
    hasAdjacentRed,
    generate,
    analyze,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
