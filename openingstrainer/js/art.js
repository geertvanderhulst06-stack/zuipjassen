/* Alle tekeningen, zelf gemaakt als SVG: landschappen, fiches, havens en houten stukken. */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});
  const B = OT.board;
  const { mulberry32, hash } = OT.rng;

  const PLAYER = {
    red: { fill: '#c9362c', dark: '#8a1d16', light: '#ee7a6e', name: 'rood' },
    blue: { fill: '#2b63c0', dark: '#163a7a', light: '#6f9ae6', name: 'blauw' },
    white: { fill: '#f3eee2', dark: '#b3aa95', light: '#ffffff', name: 'wit' },
    orange: { fill: '#ee8a1f', dark: '#a65506', light: '#ffb766', name: 'oranje' },
  };
  const OUTLINE = '#20150b';

  const f = (n) => Math.round(n * 100) / 100;

  function hexPoints(scale, x, y) {
    return B.CORNER.map((c) => `${f((x || 0) + c[0] * scale)},${f((y || 0) + c[1] * scale)}`).join(' ');
  }

  /* ---------- losse onderdelen van het landschap ---------- */

  function tree(x, y, s, tone) {
    const p = (dx, dy) => `${f(x + dx * s)},${f(y + dy * s)}`;
    return (
      `<ellipse cx="${f(x + 4 * s)}" cy="${f(y + 2)}" rx="${f(9 * s)}" ry="${f(3 * s)}" fill="#0b2410" opacity=".35"/>` +
      `<rect x="${f(x - 1.6 * s)}" y="${f(y - 5 * s)}" width="${f(3.2 * s)}" height="${f(7 * s)}" fill="#4a2e17"/>` +
      `<path d="M${p(-9.5, -3)} L${p(0, -15)} L${p(9.5, -3)}Z M${p(-8, -9)} L${p(0, -21)} L${p(8, -9)}Z M${p(-6.2, -15)} L${p(0, -26)} L${p(6.2, -15)}Z" fill="${tone}" stroke="#12331a" stroke-width=".7" stroke-linejoin="round"/>` +
      `<path d="M${p(0, -14)} L${p(9, -3.4)} L${p(0, -3.4)}Z M${p(0, -20)} L${p(7.6, -9.3)} L${p(0, -9.3)}Z M${p(0, -25)} L${p(5.8, -15.3)} L${p(0, -15.3)}Z" fill="#06170b" opacity=".28"/>` +
      `<path d="M${p(-1, -23)} L${p(-4.6, -16.8)} M${p(-2.5, -17)} L${p(-6, -11)} M${p(-3, -11)} L${p(-7, -5)}" stroke="#b9e59a" stroke-width=".9" opacity=".45" fill="none"/>`
    );
  }

  function forest(rand) {
    const tones = ['#1f5129', '#2b6b36', '#397d41', '#1a4524'];
    const spots = [
      [-31, -14, 1], [-17, -27, 0.95], [0, -31, 1.05], [19, -25, 0.9], [35, -9, 1], [-43, 11, 0.85],
      [-30, 27, 1], [-13, 46, 1.1], [8, 52, 0.9], [27, 40, 1.1], [43, 22, 0.9], [-3, -49, 0.75],
      [-46, -12, 0.7], [46, -24, 0.65], [17, -43, 0.65], [-22, -45, 0.6], [-25, 6, 0.7], [27, 9, 0.7],
    ];
    let out =
      '<path d="M-60,14 C-34,-2 -14,26 8,18 C30,8 44,20 60,12 L60,60 L-60,60Z" fill="#1d4a28" opacity=".55"/>' +
      '<path d="M-60,-24 C-40,-40 -8,-16 14,-30 C34,-42 46,-26 60,-30 L60,-60 L-60,-60Z" fill="#5c9c57" opacity=".4"/>';
    return (
      out +
      spots
        .map((s) => [s[0] + (rand() - 0.5) * 5, s[1] + (rand() - 0.5) * 4, s[2] * (0.92 + rand() * 0.16)])
        .sort((a, b) => a[1] - b[1])
        .map((s) => tree(s[0], s[1], s[2], tones[Math.floor(rand() * tones.length)]))
        .join('')
    );
  }

  function sheep(x, y, s, flip) {
    const body = [[-5, 0, 5.2], [0, -3, 6.2], [5, -1, 5.6], [1, 2.4, 6], [-3, 3, 4.6]];
    return (
      `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * flip)} ${f(s)})">` +
      '<ellipse cx="2" cy="9.5" rx="13" ry="3.2" fill="#23440f" opacity=".3"/>' +
      '<path d="M-6,3V10 M-2,4V10.5 M4,4V10 M7,3V9.5" stroke="#332b25" stroke-width="1.9" stroke-linecap="round"/>' +
      body.map((c) => `<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}" fill="#b9b29c" stroke="#b9b29c" stroke-width="1.8"/>`).join('') +
      body.map((c) => `<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}" fill="#fbf8ee"/>`).join('') +
      '<ellipse cx="10.6" cy="-2.6" rx="4.1" ry="5" transform="rotate(-24 10.6 -2.6)" fill="#3a302a"/>' +
      '<ellipse cx="7.4" cy="-6.4" rx="2.9" ry="1.4" transform="rotate(-18 7.4 -6.4)" fill="#3a302a"/>' +
      '<circle cx="11.8" cy="-4" r=".9" fill="#fff"/></g>'
    );
  }

  function pasture(rand) {
    let out =
      '<path d="M-60,-6 C-36,-32 -12,-26 6,-14 C24,-30 45,-26 60,-12 L60,-60 L-60,-60Z" fill="#c3e87e" opacity=".75"/>' +
      '<path d="M-60,30 C-32,8 -2,18 18,32 C34,22 50,20 60,26 L60,60 L-60,60Z" fill="#62992f" opacity=".55"/>' +
      '<path d="M-46,-17 L-17,-36" stroke="#8a6234" stroke-width="1.6"/><path d="M-46,-12 L-17,-31" stroke="#8a6234" stroke-width="1.6"/>';
    for (let i = 0; i < 5; i++) {
      const x = -46 + i * 7.25;
      const y = -17 - i * 4.75;
      out += `<rect x="${f(x - 1.2)}" y="${f(y - 4)}" width="2.4" height="10" rx="1" fill="#a87b45" stroke="#5b3d1c" stroke-width=".6"/>`;
    }
    for (let i = 0; i < 26; i++) {
      const x = (rand() - 0.5) * 96;
      const y = (rand() - 0.5) * 106;
      out += `<path d="M${f(x)},${f(y)}l-2.2,-4.5 M${f(x)},${f(y)}v-5.5 M${f(x)},${f(y)}l2.2,-4.5" stroke="#4f8226" stroke-width="1" fill="none" opacity=".75"/>`;
    }
    for (let i = 0; i < 7; i++) {
      out += `<circle cx="${f((rand() - 0.5) * 90)}" cy="${f((rand() - 0.5) * 96)}" r="1.3" fill="#fff6a8"/>`;
    }
    const flock = [[-28, -22, 0.95, 1], [19, -35, 0.8, -1], [-34, 16, 0.85, 1], [28, 23, 1, -1], [-5, 40, 0.85, 1], [37, -8, 0.7, -1]];
    return (
      out +
      flock
        .map((s) => [s[0] + (rand() - 0.5) * 5, s[1] + (rand() - 0.5) * 4, s[2], s[3]])
        .sort((a, b) => a[1] - b[1])
        .map((s) => sheep(s[0], s[1], s[2], s[3]))
        .join('')
    );
  }

  function ears(x, y, s) {
    let out = `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><ellipse cx="2" cy="11" rx="11" ry="3" fill="#7a5206" opacity=".28"/>`;
    for (const angle of [-24, 24, 0]) {
      out += `<g transform="rotate(${angle} 0 10)"><path d="M0,10 V-9" stroke="#8d600c" stroke-width="1.4"/>`;
      for (let k = 0; k < 3; k++) {
        const yy = -4 - k * 4;
        out +=
          `<ellipse cx="-2.5" cy="${yy}" rx="1.9" ry="3.2" transform="rotate(-32 -2.5 ${yy})" fill="#ffe48c" stroke="#946509" stroke-width=".7"/>` +
          `<ellipse cx="2.5" cy="${yy}" rx="1.9" ry="3.2" transform="rotate(32 2.5 ${yy})" fill="#f6cd55" stroke="#946509" stroke-width=".7"/>`;
      }
      out += '<ellipse cx="0" cy="-16.5" rx="1.9" ry="3.4" fill="#ffe48c" stroke="#946509" stroke-width=".7"/></g>';
    }
    return out + '<path d="M-5,8 Q0,6 5,8" stroke="#a5491f" stroke-width="2" fill="none"/></g>';
  }

  function fields(rand) {
    let out = `<g transform="rotate(${f(-24 + (rand() - 0.5) * 14)})">`;
    for (let i = -76, k = 0; i <= 76; i += 8.5, k++) {
      out += `<path d="M-80,${i} Q0,${i - 7} 80,${i}" stroke="${k % 2 ? '#bd8418' : '#fbe590'}" stroke-width="${k % 2 ? 2.6 : 1.8}" fill="none" opacity=".62"/>`;
    }
    out += '</g>';
    const spots = [[-30, -16, 1], [27, -22, 1], [-33, 25, 0.95], [31, 23, 1], [1, 44, 1.05], [-3, -36, 0.95], [-46, 3, 0.7], [46, 2, 0.7]];
    return (
      out +
      spots
        .map((s) => [s[0] + (rand() - 0.5) * 5, s[1] + (rand() - 0.5) * 4, s[2]])
        .sort((a, b) => a[1] - b[1])
        .map((s) => ears(s[0], s[1], s[2]))
        .join('')
    );
  }

  function mound(x, y, w, h, tone) {
    const top = (k) => `M${f(x - w * k)},${f(y - h * (1 - k) * 0.9)} Q${f(x)},${f(y - h * (1.28 - k * 0.9))} ${f(x + w * k)},${f(y - h * (1 - k) * 0.9)}`;
    return (
      `<ellipse cx="${f(x + 5)}" cy="${f(y + 1)}" rx="${f(w * 1.05)}" ry="5" fill="#4c1a0a" opacity=".3"/>` +
      `<path d="M${f(x - w)},${f(y)} C${f(x - w * 0.72)},${f(y - h * 0.2)} ${f(x - w * 0.62)},${f(y - h)} ${f(x - w * 0.08)},${f(y - h)} C${f(x + w * 0.62)},${f(y - h)} ${f(x + w * 0.66)},${f(y - h * 0.24)} ${f(x + w)},${f(y)}Z" fill="${tone}" stroke="#6f2c16" stroke-width="1"/>` +
      `<path d="${top(0.62)} ${top(0.42)}" stroke="#7c321a" stroke-width="1.4" fill="none" opacity=".75"/>` +
      `<path d="M${f(x - w * 0.55)},${f(y - h * 0.5)} Q${f(x - w * 0.35)},${f(y - h * 0.93)} ${f(x)},${f(y - h * 0.95)}" stroke="#f4b684" stroke-width="2.2" fill="none" opacity=".7" stroke-linecap="round"/>`
    );
  }

  function bricks(x, y) {
    let out = '';
    const rows = [[-13, 0], [-4.2, 0], [4.6, 0], [-8.6, -5], [0.2, -5], [-4.2, -10]];
    for (const r of rows) {
      out += `<rect x="${f(x + r[0])}" y="${f(y + r[1])}" width="8.4" height="4.8" rx=".8" fill="#d2613a" stroke="#5c1f0e" stroke-width=".9"/>`;
      out += `<path d="M${f(x + r[0] + 1)},${f(y + r[1] + 1.2)}h6" stroke="#f3a176" stroke-width=".8"/>`;
    }
    return `<ellipse cx="${f(x + 1)}" cy="${f(y + 5.5)}" rx="16" ry="3" fill="#4c1a0a" opacity=".35"/>` + out;
  }

  function hills(rand) {
    const j = () => (rand() - 0.5) * 5;
    let out = '<path d="M-60,-2 C-36,-24 -10,6 14,-8 C34,-20 46,-6 60,-10 L60,60 L-60,60Z" fill="#8f3c22" opacity=".35"/>';
    out += mound(-24 + j(), -15 + j(), 27, 25, '#c06236');
    out += mound(23 + j(), -17 + j(), 25, 30, '#b4552e');
    out += mound(1 + j(), -33, 17, 15, '#cf7443');
    out += mound(-35 + j(), 29 + j(), 23, 18, '#b9592f');
    out += mound(32 + j(), 34 + j(), 24, 21, '#c46a3a');
    out += bricks(-2 + j(), 41);
    out += bricks(40 + j(), 4);
    out += bricks(-41 + j(), 2);
    for (let i = 0; i < 14; i++) {
      out += `<circle cx="${f((rand() - 0.5) * 92)}" cy="${f((rand() - 0.5) * 100)}" r="${f(0.8 + rand() * 1.4)}" fill="#6e2a15" opacity=".5"/>`;
    }
    return out;
  }

  function peak(x, y, w, h) {
    const p = (dx, dy) => `${f(x + dx * w)},${f(y - dy * h)}`;
    return (
      `<ellipse cx="${f(x + 6)}" cy="${f(y + 1)}" rx="${f(w * 1.08)}" ry="5" fill="#161b22" opacity=".28"/>` +
      `<path d="M${p(-1, 0)} L${p(-0.42, 0.6)} L${p(-0.22, 0.56)} L${p(0, 1)} L${p(0.34, 0.54)} L${p(0.5, 0.57)} L${p(1, 0)}Z" fill="#a9b1bb" stroke="#3b424d" stroke-width="1" stroke-linejoin="round"/>` +
      `<path d="M${p(0, 1)} L${p(0.34, 0.54)} L${p(0.5, 0.57)} L${p(1, 0)} L${p(0.2, 0)} L${p(0.28, 0.3)} L${p(0.02, 0.58)}Z" fill="#59616d"/>` +
      `<path d="M${p(0, 1)} L${p(-0.25, 0.65)} L${p(-0.11, 0.7)} L${p(-0.02, 0.6)} L${p(0.1, 0.73)} L${p(0.23, 0.68)}Z" fill="#fbfdff" stroke="#c4cfdb" stroke-width=".6" stroke-linejoin="round"/>` +
      `<path d="M${p(-0.45, 0.35)} L${p(-0.3, 0.12)} M${p(-0.18, 0.42)} L${p(-0.06, 0.2)}" stroke="#7d8590" stroke-width="1.2" fill="none"/>`
    );
  }

  function mountains(rand) {
    const j = () => (rand() - 0.5) * 5;
    let out = '<path d="M-60,6 C-34,-8 -8,20 18,6 C36,-4 50,8 60,2 L60,60 L-60,60Z" fill="#3f4651" opacity=".35"/>';
    out += peak(-1 + j(), -26, 19, 28);
    out += peak(-27 + j(), -3 + j(), 25, 37);
    out += peak(26 + j(), -6 + j(), 27, 43);
    out += peak(-34 + j(), 36 + j(), 23, 27);
    out += peak(32 + j(), 37 + j(), 25, 30);
    out += peak(-1 + j(), 55, 19, 23);
    for (const r of [[-47, 14], [47, 13], [-15, 31], [17, 32]]) {
      const x = r[0] + j();
      const y = r[1] + j();
      out += `<path d="M${f(x - 6)},${f(y + 3)} L${f(x - 3)},${f(y - 3)} L${f(x + 3)},${f(y - 4)} L${f(x + 7)},${f(y + 3)}Z" fill="#8e97a3" stroke="#3b424d" stroke-width=".8"/>`;
    }
    return out;
  }

  function cactus(x, y, s) {
    return (
      `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><ellipse cx="4" cy="12" rx="11" ry="3" fill="#8b6d2f" opacity=".35"/>` +
      '<path d="M0,11 V-12 M0,1 H-7 V-7 M0,-3 H7 V-10" stroke="#3f6128" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M0,11 V-12 M0,1 H-7 V-7 M0,-3 H7 V-10" stroke="#6f9a45" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>'
    );
  }

  function desert(rand) {
    let out =
      '<path d="M-60,-14 C-34,-34 -8,-8 20,-22 C38,-31 52,-24 60,-20 L60,-60 L-60,-60Z" fill="#f8eabd" opacity=".8"/>' +
      '<path d="M-60,28 C-30,8 -6,34 22,22 C40,15 52,22 60,20 L60,60 L-60,60Z" fill="#cba95f" opacity=".5"/>';
    for (const d of ['M-52,-6 C-36,-18 -22,-4 -6,-13', 'M10,40 C22,31 34,43 48,33', 'M-36,42 C-26,35 -16,44 -6,39', 'M18,-36 C28,-43 36,-33 46,-39']) {
      out += `<path d="${d}" stroke="#b89448" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>`;
    }
    out += cactus(-33, 18, 1) + cactus(32, -12, 0.82) + cactus(24, 30, 0.6);
    for (let i = 0; i < 12; i++) {
      out += `<ellipse cx="${f((rand() - 0.5) * 90)}" cy="${f((rand() - 0.5) * 98)}" rx="${f(1.2 + rand() * 2)}" ry="1.3" fill="#a88a4a" opacity=".65"/>`;
    }
    return out;
  }

  const LANDSCAPE = { forest, pasture, fields, hills, mountains, desert };

  function defs() {
    const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
    return (
      '<defs>' +
      grad('g-forest', '#4b8d4d', '#235330') +
      grad('g-pasture', '#acd966', '#72ab3b') +
      grad('g-fields', '#f4d15f', '#d39a29') +
      grad('g-hills', '#d58450', '#a2472a') +
      grad('g-mountains', '#9ca4ae', '#636b77') +
      grad('g-desert', '#f0e0aa', '#d3b775') +
      '<radialGradient id="g-sea" cx=".5" cy=".48" r=".6"><stop offset="0" stop-color="#4a9ac8"/><stop offset=".62" stop-color="#307aab"/><stop offset="1" stop-color="#1f557d"/></radialGradient>' +
      '<radialGradient id="g-light" cx=".35" cy=".25" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></radialGradient>' +
      `<clipPath id="hexclip"><polygon points="${hexPoints(0.975)}"/></clipPath>` +
      '</defs>'
    );
  }

  const FRAME = [[350, 0], [175, 303.1], [-175, 303.1], [-350, 0], [-175, -303.1], [175, -303.1]];

  function sea() {
    const pts = (k) => FRAME.map((p) => `${f(p[0] * k)},${f(p[1] * k)}`).join(' ');
    let out =
      `<polygon points="${pts(1)}" fill="url(#g-sea)" stroke="#0b2539" stroke-width="7" stroke-linejoin="round"/>` +
      `<polygon points="${pts(0.972)}" fill="none" stroke="#a6d8ee" stroke-width="1.4" opacity=".4"/>`;
    /* naden van de zes kaderdelen, met een puzzelnok */
    for (const p of FRAME) {
      const x = p[0];
      const y = p[1];
      out += `<path d="M${f(x * 0.99)},${f(y * 0.99)} L${f(x * 0.935)},${f(y * 0.935)}" stroke="#103a58" stroke-width="2.2" opacity=".75"/>`;
      out += `<circle cx="${f(x * 0.925)}" cy="${f(y * 0.925)}" r="3.6" fill="#2a6d9c" stroke="#103a58" stroke-width="1.6" opacity=".85"/>`;
    }
    const rand = mulberry32(77);
    let placed = 0;
    for (let i = 0; i < 700 && placed < 46; i++) {
      const x = (rand() - 0.5) * 640;
      const y = (rand() - 0.5) * 560;
      const inFrame = Math.abs(y) < 280 && Math.abs(x) * 0.866 + Math.abs(y) * 0.5 < 280;
      const onLand = B.HEXES.some((h) => Math.hypot(h.x - x, h.y - y) < 78);
      if (!inFrame || onLand) continue;
      placed++;
      out += `<path d="M${f(x - 9)},${f(y)}q4.5,-4.5 9,0t9,0" stroke="#cdeaf8" stroke-width="1.6" fill="none" opacity="${f(0.18 + rand() * 0.22)}" stroke-linecap="round"/>`;
    }
    return out;
  }

  function island() {
    const layer = (k, fill, dx, dy, op) =>
      B.HEXES.map((h) => `<polygon points="${hexPoints(k, h.x + dx, h.y + dy)}" fill="${fill}"${op ? ` opacity="${op}"` : ''}/>`).join('');
    return (
      `<g opacity=".32">${layer(1.17, '#04192a', 4, 8)}</g>` +
      layer(1.15, '#7fc4da', 0, 0) +
      layer(1.11, '#c9ac6c', 0, 0) +
      layer(1.075, '#ecd9a6', 0, 0)
    );
  }

  function tile(board, i) {
    const hex = B.HEXES[i];
    const terrain = board.hexes[i].terrain;
    const rand = mulberry32(hash(board.seed, 'tegel', i));
    const mirror = terrain !== 'desert' && rand() < 0.5 ? ' scale(-1 1)' : '';
    return (
      `<g transform="translate(${f(hex.x)} ${f(hex.y)})" data-terrain="${terrain}">` +
      `<g clip-path="url(#hexclip)"><polygon points="${hexPoints(1)}" fill="url(#g-${terrain})"/>` +
      `<g${mirror ? ` transform="${mirror.trim()}"` : ''}>${LANDSCAPE[terrain](rand)}</g>` +
      `<polygon points="${hexPoints(1)}" fill="url(#g-light)"/></g>` +
      `<polygon points="${hexPoints(0.975)}" fill="none" stroke="#2b1c0c" stroke-width="1.6" opacity=".55" stroke-linejoin="round"/>` +
      `<polygon points="${hexPoints(0.935)}" fill="none" stroke="#fff7dc" stroke-width="1" opacity=".22" stroke-linejoin="round"/>` +
      '</g>'
    );
  }

  function token(number, x, y, showPips) {
    const red = number === 6 || number === 8;
    const color = red ? '#b4231b' : '#2c2114';
    let out =
      `<g transform="translate(${f(x)} ${f(y)})" class="token">` +
      '<circle cx="1.6" cy="3" r="22" fill="#1b0f04" opacity=".38"/>' +
      '<circle r="22" fill="#f8eac4" stroke="#9c8049" stroke-width="1.6"/>' +
      '<circle r="18.6" fill="none" stroke="#dcc58b" stroke-width="1"/>' +
      `<text y="${showPips ? 5 : 9}" text-anchor="middle" class="token-num" font-size="${showPips ? (red ? 26 : 24) : red ? 29 : 27}" fill="${color}">${number}</text>`;
    if (showPips) {
      const n = B.PIPS[number];
      for (let i = 0; i < n; i++) out += `<circle cx="${f((i - (n - 1) / 2) * 5.4)}" cy="12.6" r="2.2" fill="${color}"/>`;
    }
    return out + '</g>';
  }

  function robber(x, y) {
    return (
      `<g transform="translate(${f(x)} ${f(y - 1)}) scale(1.25)" class="robber">` +
      '<ellipse cx="5" cy="17.5" rx="15" ry="4.6" fill="#241a07" opacity=".38"/>' +
      '<path d="M-12,15 C-11,6 -4.5,3 -4.2,-5 L4.2,-5 C4.5,3 11,6 12,15 C8,19.5 -8,19.5 -12,15Z" fill="#555c66" stroke="#171a1f" stroke-width="1.3"/>' +
      '<ellipse cx="0" cy="-5" rx="6.6" ry="2.4" fill="#474d56" stroke="#171a1f" stroke-width="1.1"/>' +
      '<circle cx="0" cy="-12.4" r="7.4" fill="#626a75" stroke="#171a1f" stroke-width="1.3"/>' +
      '<path d="M-4.2,-15.5 Q-2.8,-18 .4,-18.4 M-7.6,12.8 C-6.6,8 -3.2,5 -2.4,.5" stroke="#cdd4dd" stroke-width="1.6" fill="none" opacity=".65" stroke-linecap="round"/>' +
      '</g>'
    );
  }

  /* ---------- grondstoficonen (24x24, midden op 0,0) ---------- */

  function iconShapes(res) {
    switch (res) {
      case 'wood': {
        const log = (x, y) =>
          `<rect x="${x}" y="${y}" width="16" height="7.4" rx="3.2" fill="#8d5c30" stroke="#41250d" stroke-width="1"/>` +
          `<ellipse cx="${x + 15.4}" cy="${y + 3.7}" rx="3.1" ry="3.7" fill="#e8bd84" stroke="#41250d" stroke-width="1"/>` +
          `<ellipse cx="${x + 15.4}" cy="${y + 3.7}" rx="1.2" ry="1.6" fill="none" stroke="#9a6a38" stroke-width=".8"/>`;
        return log(-8, -7.8) + log(-10.8, 0.8);
      }
      case 'brick': {
        const b = (x, y) =>
          `<rect x="${x}" y="${y}" width="10" height="6.6" rx="1" fill="#cc5833" stroke="#521b0b" stroke-width="1"/><path d="M${x + 1.4},${y + 1.6}h7" stroke="#f29a72" stroke-width="1"/>`;
        return b(-5, -7.6) + b(-10.4, 0) + b(0.4, 0);
      }
      case 'wool':
        return `<g transform="translate(-2 0) scale(.82)">${sheep(0, 0, 1, 1)}</g>`;
      case 'grain':
        return `<g transform="translate(0 2.4) scale(.68)">${ears(0, 0, 1)}</g>`;
      case 'ore':
        return (
          '<path d="M-10.5,7.5 L-8,-3 L-1.5,-9 L6,-6 L10.8,2.6 L7.4,8 Z" fill="#8c96a3" stroke="#2f353e" stroke-width="1.1" stroke-linejoin="round"/>' +
          '<path d="M-8,-3 L-1.5,-9 L.5,-1.5 Z" fill="#d3dbe4"/><path d="M.5,-1.5 L6,-6 L10.8,2.6 L7.4,8 Z" fill="#5d6672"/>' +
          '<path d="M-8,-3 L.5,-1.5 L-2,7.6 M.5,-1.5 L7.4,8" stroke="#2f353e" stroke-width=".8" fill="none"/>'
        );
      default:
        return '<circle r="6" fill="#f3cf62" stroke="#8b6414"/><path d="M-10,8 Q-3,2 3,7 T11,7" stroke="#8b6414" stroke-width="1.4" fill="none"/>';
    }
  }

  function icon(res, size) {
    const s = size || 22;
    return `<svg class="res-icon" viewBox="-12 -12 24 24" width="${s}" height="${s}" aria-hidden="true" focusable="false">${iconShapes(res)}</svg>`;
  }

  /* ---------- havens ---------- */

  function harborPoint(edge) {
    const e = B.EDGES[edge];
    const hex = B.HEXES[e.hexes[0]];
    const dx = e.x - hex.x;
    const dy = e.y - hex.y;
    const len = Math.hypot(dx, dy);
    return { x: e.x + (dx / len) * 43, y: e.y + (dy / len) * 43 };
  }

  function harbor(h) {
    const e = B.EDGES[h.edge];
    const at = harborPoint(h.edge);
    let out = `<g class="harbor" data-harbor="${h.type}">`;
    for (const v of [e.a, e.b]) {
      const p = B.VERTICES[v];
      const d = `M${f(p.x)},${f(p.y)} L${f(at.x)},${f(at.y)}`;
      out +=
        `<path d="${d}" stroke="#2f1d0c" stroke-width="9" stroke-linecap="round"/>` +
        `<path d="${d}" stroke="#bd8a54" stroke-width="5.6" stroke-linecap="round"/>` +
        `<path d="${d}" stroke="#6d4724" stroke-width="5.6" stroke-dasharray="1.3 4.6" fill="none"/>`;
    }
    out +=
      `<circle cx="${f(at.x + 1.6)}" cy="${f(at.y + 3)}" r="22" fill="#07202f" opacity=".38"/>` +
      `<circle cx="${f(at.x)}" cy="${f(at.y)}" r="22" fill="#f8ecca" stroke="#6b4a24" stroke-width="2.6"/>`;
    if (h.type === 'any') {
      out +=
        `<text x="${f(at.x)}" y="${f(at.y - 3)}" text-anchor="middle" class="harbor-q" font-size="17">?</text>` +
        `<text x="${f(at.x)}" y="${f(at.y + 14)}" text-anchor="middle" class="harbor-rate" font-size="15">3:1</text>`;
    } else {
      out +=
        `<g transform="translate(${f(at.x)} ${f(at.y - 5)}) scale(1.05)">${iconShapes(h.type)}</g>` +
        `<text x="${f(at.x)}" y="${f(at.y + 17)}" text-anchor="middle" class="harbor-rate" font-size="13">2:1</text>`;
    }
    return out + '</g>';
  }

  /* ---------- houten stukken ---------- */

  function house(x, y, color, extra) {
    const c = PLAYER[color];
    return (
      `<g transform="translate(${f(x)} ${f(y)})" ${extra || ''}><g class="piece">` +
      '<ellipse cx="4" cy="14" rx="17" ry="5.4" fill="#150b02" opacity=".42"/>' +
      `<path d="M-14,13 V-3 L0,-16.5 L14,-3 V13Z" fill="${c.fill}" stroke="${OUTLINE}" stroke-width="2.2" stroke-linejoin="round"/>` +
      '<path d="M4.5,-12 L14,-3 V13 H4.5Z" fill="#000" opacity=".2"/>' +
      `<path d="M-17,-1.4 L0,-18.6 L17,-1.4 L13.8,1.8 L0,-12 L-13.8,1.8Z" fill="${c.dark}" stroke="${OUTLINE}" stroke-width="1.5" stroke-linejoin="round"/>` +
      '<rect x="-7" y="1.5" width="7" height="11.5" rx="1" fill="#1b0e04" opacity=".42"/>' +
      `<path d="M-11.2,-1.5 V10.5" stroke="${c.light}" stroke-width="2" stroke-linecap="round" opacity=".9"/>` +
      '</g></g>'
    );
  }

  function roadLine(e, from, to) {
    const edge = B.EDGES[e];
    const a = B.VERTICES[edge.a];
    const b = B.VERTICES[edge.b];
    const p = (t) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
    const s = p(from);
    const t = p(to);
    return `M${f(s[0])},${f(s[1])} L${f(t[0])},${f(t[1])}`;
  }

  function road(e, color, extra) {
    const c = PLAYER[color];
    const d = roadLine(e, 0.18, 0.82);
    return (
      `<g ${extra || ''}><g class="piece">` +
      `<path d="${d}" transform="translate(2.5 4)" stroke="#150b02" stroke-width="14" stroke-linecap="round" opacity=".38"/>` +
      `<path d="${d}" stroke="${OUTLINE}" stroke-width="14" stroke-linecap="round"/>` +
      `<path d="${d}" stroke="${c.fill}" stroke-width="9.8" stroke-linecap="round"/>` +
      `<path d="${d}" transform="translate(-1.2 -1.9)" stroke="${c.light}" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>` +
      '</g></g>'
    );
  }

  OT.art = {
    PLAYER,
    hexPoints,
    defs,
    sea,
    island,
    tile,
    token,
    robber,
    icon,
    iconShapes,
    harbor,
    harborPoint,
    house,
    road,
    roadLine,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
