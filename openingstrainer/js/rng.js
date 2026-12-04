/* Herhaalbaar toeval: dezelfde bordcode geeft altijd hetzelfde bord. */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash() {
    let h = 2166136261 >>> 0;
    for (let a = 0; a < arguments.length; a++) {
      const s = String(arguments[a]);
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      h ^= 124;
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  /* Kiest een item; hogere score = grotere kans. temperature bepaalt hoe streng. */
  function softPick(items, scoreOf, temperature, rand) {
    let top = -Infinity;
    for (const it of items) top = Math.max(top, scoreOf(it));
    const weights = items.map((it) => Math.exp((scoreOf(it) - top) / temperature));
    const total = weights.reduce((s, w) => s + w, 0);
    let r = rand() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  OT.rng = { mulberry32, hash, shuffle, softPick };
})(typeof globalThis !== 'undefined' ? globalThis : window);
