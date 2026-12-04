/* Zet het bord op het scherm: vaste laag (eiland) en losse lagen voor stukken en markeringen. */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});
  const B = OT.board;
  const A = OT.art;

  const VIEW = { x: -358, y: -311, w: 716, h: 622 };
  const TONE = {
    good: { ring: '#22a652', ink: '#fff' },
    mid: { ring: '#f0960f', ink: '#241502' },
    bad: { ring: '#e0372b', ink: '#fff' },
    best: { ring: '#ffd43b', ink: '#241502' },
    select: { ring: '#fff3b8', ink: '#241502' },
  };
  const f = (n) => Math.round(n * 100) / 100;

  function createBoard(svg, onPick) {
    svg.setAttribute('viewBox', `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`);
    svg.innerHTML =
      A.defs() +
      '<g data-layer="land"></g><g data-layer="under"></g><g data-layer="pieces"></g><g data-layer="over"></g><g data-layer="hits"></g>';
    const layer = (name) => svg.querySelector(`[data-layer="${name}"]`);
    let hot = null;
    let cursor = null;
    let landKey = '';

    function setBoard(board, showPips) {
      const key = board.seed + ':' + board.type + ':' + showPips;
      if (key === landKey) return;
      landKey = key;
      let out = A.sea() + board.harbors.map(A.harbor).join('') + A.island();
      out += B.HEXES.map((h) => A.tile(board, h.i)).join('');
      for (const h of B.HEXES) {
        const n = board.hexes[h.i].number;
        out += n ? A.token(n, h.x, h.y, showPips) : A.robber(h.x, h.y);
      }
      layer('land').innerHTML = out;
    }

    function tag(x, y, text, tone) {
      const t = TONE[tone] || TONE.select;
      const w = Math.max(46, text.length * 10.4 + 18);
      const cx = Math.max(VIEW.x + w / 2 + 6, Math.min(VIEW.x + VIEW.w - w / 2 - 6, x));
      const cy = Math.max(VIEW.y + 18, Math.min(VIEW.y + VIEW.h - 18, y));
      return (
        `<g class="tag" transform="translate(${f(cx)} ${f(cy)})">` +
        `<rect x="${f(-w / 2)}" y="-14" width="${f(w)}" height="28" rx="14" fill="${t.ring}" stroke="#1c1207" stroke-width="2"/>` +
        `<text y="6" text-anchor="middle" font-size="18" fill="${t.ink}">${text}</text></g>`
      );
    }

    function ring(v, tone, pulse) {
      const p = B.VERTICES[v];
      const t = TONE[tone] || TONE.select;
      let out = `<g transform="translate(${f(p.x)} ${f(p.y)})">`;
      if (pulse) out += `<circle r="27" fill="none" stroke="${t.ring}" stroke-width="4" class="pulse"/>`;
      out +=
        `<circle r="25" fill="${t.ring}" fill-opacity=".22" stroke="#1c1207" stroke-width="7.5"/>` +
        `<circle r="25" fill="none" stroke="${t.ring}" stroke-width="4.4"/>`;
      return out + '</g>';
    }

    function edgeGlow(e, tone) {
      const t = TONE[tone] || TONE.select;
      const d = A.roadLine(e, 0.14, 0.86);
      return (
        `<path d="${d}" stroke="#1c1207" stroke-width="27" stroke-linecap="round" opacity=".85"/>` +
        `<path d="${d}" stroke="${t.ring}" stroke-width="22" stroke-linecap="round"/>`
      );
    }

    function path(edges, tone) {
      const t = TONE[tone] || TONE.select;
      return edges
        .map((e) => {
          const d = A.roadLine(e, 0.08, 0.92);
          return (
            `<path d="${d}" stroke="#1c1207" stroke-width="13" stroke-linecap="round" stroke-dasharray="3 15" opacity=".9"/>` +
            `<path d="${d}" stroke="${t.ring}" stroke-width="8" stroke-linecap="round" stroke-dasharray="3 15"/>`
          );
        })
        .join('');
    }

    /* Doel van een straat: een stippelring met de omtrek van een toekomstig dorp. */
    function target(v, tone) {
      const p = B.VERTICES[v];
      const t = TONE[tone] || TONE.select;
      const shape = 'M-10,9 V-3 L0,-12 L10,-3 V9Z';
      return (
        `<g transform="translate(${f(p.x)} ${f(p.y)})" class="goal">` +
        `<circle r="21" fill="#1c1207" fill-opacity=".38" stroke="#1c1207" stroke-width="8"/>` +
        `<circle r="21" fill="none" stroke="${t.ring}" stroke-width="4.6" stroke-dasharray="9 6"/>` +
        `<path d="${shape}" fill="${t.ring}" stroke="#1c1207" stroke-width="2.2" stroke-linejoin="round"/>` +
        '</g>'
      );
    }

    function scoreDot(x, y, acc) {
      const tone = acc >= 70 ? 'good' : acc >= 50 ? 'mid' : 'bad';
      const t = TONE[acc === 100 ? 'best' : tone];
      return (
        `<g class="heat" transform="translate(${f(x)} ${f(y)})"><circle r="${acc ? 15.5 : 9}" fill="${t.ring}" stroke="#1c1207" stroke-width="1.8" opacity="${acc ? 1 : 0.8}"/>` +
        (acc ? `<text y="5.4" text-anchor="middle" font-size="${acc === 100 ? 13.5 : 15.5}" fill="${t.ink}">${acc}</text>` : '') +
        '</g>'
      );
    }

    function draw(model) {
      const colors = model.colors;
      let roads = '';
      let houses = '';
      model.placements.forEach((p, i) => {
        const fresh = model.fresh === i ? 'class="drop"' : '';
        if (p.kind === 'road') roads += A.road(p.e, colors[p.player], `data-road="${p.e}" data-player="${p.player}" ${fresh}`);
        else {
          const v = B.VERTICES[p.v];
          houses += A.house(v.x, v.y, colors[p.player], `data-house="${p.v}" data-player="${p.player}" ${fresh}`);
        }
      });

      let under = '';
      let over = '';
      const topHouses = [];
      for (const m of model.marks || []) {
        if (m.t === 'ring') under += ring(m.v, m.tone, m.pulse);
        else if (m.t === 'glow') under += edgeGlow(m.e, m.tone);
        else if (m.t === 'path') under += path(m.edges, m.tone);
        else if (m.t === 'target') under += target(m.v, m.tone);
        else if (m.t === 'house') {
          const v = B.VERTICES[m.v];
          topHouses.push(A.house(v.x, v.y, m.color, `data-mark="${m.name || 'house'}" opacity="${m.opacity || 1}"`));
        } else if (m.t === 'road') roads += A.road(m.e, m.color, `data-mark="${m.name || 'road'}" opacity="${m.opacity || 1}"`);
        else if (m.t === 'tag') over += tag(m.x, m.y, m.text, m.tone);
        else if (m.t === 'score') over += scoreDot(m.x, m.y, m.acc);
      }
      layer('under').innerHTML = under;
      layer('pieces').innerHTML = roads + houses + topHouses.join('');
      layer('over').innerHTML = over;
      drawHits(model);
    }

    function drawHits(model) {
      const active = document.activeElement;
      const keep = active && svg.contains(active) ? active.getAttribute('data-id') : null;
      hot = model.hot || null;
      let stop = null;
      if (hot && hot.ids.length) {
        const wanted = [keep === null ? null : Number(keep), model.selected, cursor].find((id) => hot.ids.includes(id));
        stop = wanted === undefined ? hot.ids[0] : wanted;
      }
      let out = '';
      if (hot) {
        for (const id of hot.ids) {
          const label = hot.label ? hot.label(id) : '';
          if (hot.type === 'vertex') {
            const p = B.VERTICES[id];
            out += `<g class="hot${hot.visible ? '' : ' quiet'}" data-id="${id}" tabindex="${id === stop ? 0 : -1}" role="button" aria-label="${label}">`;
            out += `<circle class="focus-ring" cx="${f(p.x)}" cy="${f(p.y)}" r="23"/>`;
            if (hot.visible && id !== model.selected) {
              out += `<circle class="dot" cx="${f(p.x)}" cy="${f(p.y)}" r="9"/>`;
            }
            out += `<circle class="area" cx="${f(p.x)}" cy="${f(p.y)}" r="24"/></g>`;
          } else {
            const e = B.EDGES[id];
            out += `<g class="hot${hot.visible ? '' : ' quiet'}" data-id="${id}" tabindex="${id === stop ? 0 : -1}" role="button" aria-label="${label}">`;
            if (hot.visible && id !== model.selected) {
              /* De stippellijn begint een stukje van je dorp af. */
              const d = e.a === hot.from ? A.roadLine(id, 0.32, 0.86) : A.roadLine(id, 0.14, 0.68);
              out += `<path class="lane-back" d="${d}"/><path class="lane" d="${d}"/>`;
            }
            out += `<circle class="focus-ring" cx="${f(e.x)}" cy="${f(e.y)}" r="24"/>`;
            out += `<circle class="area" cx="${f(e.x)}" cy="${f(e.y)}" r="27"/></g>`;
          }
        }
      }
      layer('hits').innerHTML = out;
      if (keep !== null) {
        const again = layer('hits').querySelector(`[data-id="${keep}"]`);
        if (again) again.focus({ preventScroll: true });
      }
    }

    /* Tikken: kies het dichtstbijzijnde toegestane punt, ook als je er net naast zit. */
    function nearest(x, y) {
      if (!hot) return null;
      let best = null;
      let bestD = hot.type === 'vertex' ? 40 : 52;
      for (const id of hot.ids) {
        let d;
        if (hot.type === 'vertex') {
          const p = B.VERTICES[id];
          d = Math.hypot(p.x - x, p.y - y);
        } else {
          const e = B.EDGES[id];
          const far = B.VERTICES[B.otherEnd(id, hot.from === undefined ? e.a : hot.from)];
          d = Math.min(Math.hypot(e.x - x, e.y - y), Math.hypot(far.x - x, far.y - y) + 6);
        }
        if (d < bestD) {
          bestD = d;
          best = id;
        }
      }
      return best;
    }

    svg.addEventListener('click', (ev) => {
      const matrix = svg.getScreenCTM();
      if (!matrix || (ev.clientX === 0 && ev.clientY === 0)) return;
      const point = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(matrix.inverse());
      const id = nearest(point.x, point.y);
      if (id !== null) onPick(id);
    });
    /* Pijltjes: spring naar het dichtstbijzijnde punt in die richting. */
    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const where = (id) => (hot.type === 'vertex' ? B.VERTICES[id] : B.EDGES[id]);

    function step(from, dir) {
      const a = where(from);
      let best = null;
      let cost = Infinity;
      for (const id of hot.ids) {
        if (id === from) continue;
        const b = where(id);
        const along = (b.x - a.x) * dir[0] + (b.y - a.y) * dir[1];
        const across = Math.abs((b.x - a.x) * dir[1] - (b.y - a.y) * dir[0]);
        if (along <= 4) continue;
        const c = along + across * 2;
        if (c < cost) {
          cost = c;
          best = id;
        }
      }
      return best;
    }

    svg.addEventListener('keydown', (ev) => {
      const node = ev.target.closest && ev.target.closest('[data-id]');
      if (!node || !hot) return;
      const id = Number(node.getAttribute('data-id'));
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        cursor = id;
        onPick(id);
        return;
      }
      if (!ARROWS[ev.key]) return;
      ev.preventDefault();
      const next = step(id, ARROWS[ev.key]);
      if (next === null) return;
      const target = svg.querySelector(`[data-layer="hits"] [data-id="${next}"]`);
      node.setAttribute('tabindex', '-1');
      target.setAttribute('tabindex', '0');
      target.focus({ preventScroll: true });
      cursor = next;
    });

    return { setBoard, draw };
  }

  OT.render = { createBoard, VIEW };
})(typeof globalThis !== 'undefined' ? globalThis : window);
