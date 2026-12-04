/* De app zelf: beurten, schermen, reeks en bewaren. */
(function () {
  'use strict';
  const OT = window.OT;
  const B = OT.board;
  const E = OT.engine;
  const F = OT.feedback;
  const G = OT.game;
  const A = OT.art;

  const KEY = 'openingstrainer.v1';
  const BOT_DELAY = 440;
  const $ = (id) => document.getElementById(id);
  const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPE[c]);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const pct = (n) => (n === null || n === undefined ? '–' : Math.round(n) + '%');
  const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  const store = {
    load() {
      try {
        return JSON.parse(window.localStorage.getItem(KEY)) || {};
      } catch (e) {
        return {};
      }
    },
    save(value) {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(value));
      } catch (e) {
        /* privévenster of volle opslag: de app werkt gewoon door */
      }
    },
  };

  const saved = store.load();
  const app = {
    settings: G.cleanSettings(saved.settings),
    data: G.cleanData(saved.data),
    round: null,
    ack: 0,
    selected: null,
    compare: null,
    heat: false,
    review: null,
    fresh: -1,
    run: 0,
    botTimer: null,
    skip: false,
    clock: null,
    changed: false,
    sheet: null,
  };

  let boardView = null;

  /* ---------- toestand ---------- */

  function view() {
    const round = app.round;
    if (app.review !== null) return 'review';
    if (app.settings.feedback === 'each' && round.records.length > app.ack) return 'feedback';
    return G.phase(round);
  }

  function currentRecord() {
    const v = view();
    if (v === 'review') return app.round.records[app.review];
    if (v === 'feedback') return app.round.records[app.ack];
    return null;
  }

  function save() {
    store.save({
      settings: app.settings,
      data: app.data,
      round: app.round ? G.serialize(app.round) : null,
      ack: app.ack,
    });
  }

  function mySettlements() {
    return E.settlementsOf(app.round.state, app.round.cfg.seat);
  }

  /* ---------- verloop van een ronde ---------- */

  function start(round) {
    clearTimeout(app.botTimer);
    app.run++;
    app.round = round;
    app.ack = 0;
    app.selected = null;
    app.compare = null;
    app.heat = false;
    app.review = null;
    app.fresh = -1;
    app.skip = false;
    app.clock = null;
    app.changed = false;
    save();
    render();
    toTop();
    schedule(true);
  }

  function roundOptions(extra) {
    return Object.assign({ style: app.settings.style, quick: app.settings.quick }, extra);
  }

  function newBoard() {
    start(G.createRound(G.newConfig(app.settings), roundOptions()));
  }

  function sameBoard() {
    start(G.createRound(app.round.cfg, roundOptions({ practice: true })));
    toast('Zelfde bord. Dit is oefenen en telt niet mee.');
  }

  function openCode(code) {
    const cfg = G.decode(code);
    if (!cfg) {
      toast('Die bordcode klopt niet. Een code heeft 8 letters en cijfers.');
      return false;
    }
    const probe = G.encode(cfg);
    const practice = app.data.seen.includes(probe);
    start(G.createRound(cfg, roundOptions({ practice })));
    toast(practice ? 'Dit bord speelde je al, dus het telt niet mee.' : 'Bord ' + probe + ' geopend.');
    return true;
  }

  /* Zet de volgende stap in gang: computerspelers, vooruitrekenen of de klok. */
  function schedule(first) {
    clearTimeout(app.botTimer);
    const v = view();
    if (v === 'bot') {
      const run = app.run;
      const wait = app.skip || calm.matches ? 0 : first ? 900 : BOT_DELAY;
      app.botTimer = setTimeout(() => {
        if (run === app.run) botTick();
      }, wait);
    } else if (v === 'settlement' || v === 'road') {
      const run = app.run;
      const round = app.round;
      /* alvast uitrekenen, zodat de feedback straks direct verschijnt */
      app.botTimer = setTimeout(() => {
        if (run === app.run && view() === v) G.options(round);
      }, 60);
    }
  }

  function botTick() {
    if (view() !== 'bot') return;
    const instant = app.skip || calm.matches;
    do {
      G.botStep(app.round);
    } while (instant && view() === 'bot');
    app.fresh = instant ? -1 : app.round.state.placements.length - 1;
    if (view() !== 'bot') app.skip = false;
    save();
    render();
    schedule();
  }

  function select(id) {
    const v = view();
    if (v === 'settlement' || v === 'road') {
      app.selected = id;
      render();
      return;
    }
    if (v === 'feedback' || v === 'review') {
      const record = currentRecord();
      const own = record.kind === 'road' ? record.e : record.v;
      app.compare = id === own || id === app.compare ? null : id;
      render();
      if (app.compare !== null) $('panel').scrollTop = 0;
    }
  }

  function confirmChoice() {
    const v = view();
    if ((v !== 'settlement' && v !== 'road') || app.selected === null) return;
    const record = G.userMove(app.round, app.selected);
    if (record) afterMove(record);
  }

  function afterMove(record) {
    G.recordMove(app.data, app.round, record);
    app.selected = null;
    app.compare = null;
    app.heat = false;
    app.clock = null;
    app.fresh = app.round.state.placements.length - 1;
    if (app.settings.feedback === 'end') {
      app.ack = app.round.records.length;
      if (!record.timedOut) toast(record.kind === 'road' ? 'Straat gelegd.' : 'Dorp gezet.');
    }
    save();
    render();
    if (view() === 'feedback') toTop();
    schedule();
  }

  function next() {
    app.ack = app.round.records.length;
    app.compare = null;
    app.heat = false;
    save();
    render();
    toTop();
    schedule();
  }

  function openReview(index) {
    app.review = index;
    app.compare = null;
    app.heat = false;
    render();
    toTop();
  }

  function closeReview() {
    app.review = null;
    app.compare = null;
    app.heat = false;
    render();
    toTop();
  }

  function toTop() {
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
    const panel = $('panel');
    if (panel) panel.scrollTop = 0;
  }

  /* ---------- bedenktijd ---------- */

  function clockKey() {
    return app.round.id + ':' + app.round.records.length + ':' + app.settings.timer;
  }

  function syncClock() {
    const v = view();
    const active = app.settings.timer > 0 && (v === 'settlement' || v === 'road');
    if (!active) {
      app.clock = null;
    } else if (!app.clock || app.clock.key !== clockKey()) {
      app.clock = { key: clockKey(), total: app.settings.timer * 1000, left: app.settings.timer * 1000, at: Date.now() };
    }
    drawClock();
  }

  function drawClock() {
    const el = $('clock');
    el.hidden = !app.clock;
    if (!app.clock) return;
    const seconds = Math.max(0, Math.ceil(app.clock.left / 1000));
    el.classList.toggle('urgent', seconds <= 5);
    $('clock-text').textContent = '0:' + String(seconds).padStart(2, '0');
    if (seconds >= 60) $('clock-text').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    $('clock-fill').style.width = (100 * app.clock.left) / app.clock.total + '%';
  }

  function tickClock() {
    const clock = app.clock;
    if (!clock) return;
    const now = Date.now();
    const paused = document.hidden || !!document.querySelector('dialog[open]');
    if (!paused) clock.left -= now - clock.at;
    clock.at = now;
    drawClock();
    if (clock.left > 0) return;
    app.clock = null;
    const chosen = app.selected;
    const record = G.userMove(app.round, chosen === null ? undefined : chosen, chosen === null);
    if (record) {
      toast(chosen === null ? 'Tijd om.' : 'Tijd om, je gekozen plek is bevestigd.');
      afterMove(record);
    }
  }

  /* ---------- bord ---------- */

  function labelVertex(v) {
    return 'Kruispunt met ' + F.describe(app.round.board, v);
  }

  function labelEdge(e, from) {
    return 'Straat naar ' + F.direction(from, B.otherEnd(e, from));
  }

  function placeTags(tags) {
    const marks = [];
    const used = [];
    for (const tag of tags) {
      const p = B.VERTICES[tag.v];
      const side = tag.below ? 1 : -1;
      let y = p.y + side * 43;
      const clash = (yy) => used.some((u) => Math.abs(u.x - p.x) < 112 && Math.abs(u.y - yy) < 31);
      if (clash(y) || y < -292 || y > 292) y = p.y - side * 43;
      if (clash(y)) y += y > p.y ? 31 : -31;
      used.push({ x: p.x, y });
      marks.push({ t: 'tag', x: p.x, y, text: tag.text, tone: tag.tone });
    }
    return marks;
  }

  function pathEdges(option, target) {
    if (target.d === 2) return [option.e, B.edgeBetween(target.via, target.v)];
    return [option.e, B.edgeBetween(option.to, target.via), B.edgeBetween(target.via, target.v)];
  }

  function comesFromAbove(target) {
    return B.VERTICES[target.via].y < B.VERTICES[target.v].y - 1;
  }

  function reviewModel(record) {
    const round = app.round;
    const seat = round.cfg.seat;
    const mine = record.kind === 'road' ? { kind: 'road', player: seat, e: record.e } : { kind: 'settlement', player: seat, v: record.v };
    const model = {
      colors: round.colors,
      placements: record.before.placements.concat(mine),
      fresh: -1,
      marks: [],
      selected: null,
    };
    const fb = record.feedback;
    /* Bij tijd om zette de app zelf de beste keuze. */
    const top = fb.isBest || record.timedOut;
    const tone = top ? 'best' : fb.grade.tone;
    const tags = [];

    if (record.kind === 'settlement') {
      const result = record.result;
      const best = result.best;
      model.hot = {
        type: 'vertex',
        ids: result.entries.map((x) => x.v),
        visible: false,
        label: (v) => `${labelVertex(v)}. Scoort ${result.entries.find((x) => x.v === v).accuracy} procent.`,
      };
      if (app.heat) {
        for (const entry of result.entries) {
          if (entry.v === record.v || entry.v === best.v || entry.v === app.compare) continue;
          const p = B.VERTICES[entry.v];
          model.marks.push({ t: 'score', x: p.x, y: p.y, acc: entry.accuracy });
        }
      }
      model.marks.push({ t: 'ring', v: record.v, tone });
      if (!top) {
        model.marks.push({ t: 'ring', v: best.v, tone: 'best', pulse: true });
        model.marks.push({ t: 'house', v: best.v, color: round.colors[seat], opacity: 0.8, name: 'best' });
        tags.push({ v: best.v, text: 'Beste', tone: 'best' });
      }
      tags.push({ v: record.v, text: record.timedOut ? 'Door de app' : fb.isBest ? 'Jij, top' : 'Jij ' + fb.accuracy + '%', tone });
      if (app.compare !== null && app.compare !== best.v) {
        const entry = result.entries.find((x) => x.v === app.compare);
        if (entry) {
          model.marks.push({ t: 'ring', v: entry.v, tone: 'select' });
          model.marks.push({ t: 'house', v: entry.v, color: round.colors[seat], opacity: 0.8, name: 'compare' });
          tags.push({ v: entry.v, text: entry.accuracy + '%', tone: 'select' });
        }
      }
    } else {
      const result = record.result;
      const best = result.best;
      const chosen = result.options.find((o) => o.e === record.e);
      model.hot = {
        type: 'edge',
        ids: result.options.map((o) => o.e),
        from: record.from,
        visible: false,
        label: (e) => `${labelEdge(e, record.from)}. Scoort ${result.options.find((o) => o.e === e).accuracy} procent.`,
      };
      const looked = app.compare === null ? null : result.options.find((o) => o.e === app.compare);
      const sameGoal = chosen.main && best.main && chosen.main.v === best.main.v;
      if (!top && best.main) {
        model.marks.push({ t: 'glow', e: best.e, tone: 'best' });
        model.marks.push({ t: 'road', e: best.e, color: round.colors[seat], opacity: 0.6, name: 'best' });
        model.marks.push({ t: 'path', edges: pathEdges(best, best.main), tone: 'best' });
        model.marks.push({ t: 'target', v: best.main.v, tone: 'best' });
      }
      if (chosen.main && !(looked && looked !== chosen)) {
        model.marks.push({ t: 'path', edges: pathEdges(chosen, chosen.main), tone });
        if (!sameGoal || top) {
          model.marks.push({ t: 'target', v: chosen.main.v, tone });
          tags.push({ v: chosen.main.v, text: record.timedOut ? 'Doel' : 'Jouw doel', tone, below: comesFromAbove(chosen.main) });
        }
      }
      if (!top && best.main) tags.push({ v: best.main.v, text: sameGoal ? 'Zelfde doel' : 'Beter doel', tone: 'best', below: comesFromAbove(best.main) });
      if (looked && looked !== chosen && looked.main && looked.e !== best.e) {
        model.marks.push({ t: 'glow', e: looked.e, tone: 'select' });
        model.marks.push({ t: 'path', edges: pathEdges(looked, looked.main), tone: 'select' });
        model.marks.push({ t: 'target', v: looked.main.v, tone: 'select' });
        tags.push({ v: looked.main.v, text: looked.accuracy + '%', tone: 'select', below: comesFromAbove(looked.main) });
      }
    }
    model.marks.push(...placeTags(tags));
    return model;
  }

  function boardModel() {
    const round = app.round;
    const v = view();
    if (v === 'feedback' || v === 'review') return reviewModel(currentRecord());
    const model = { colors: round.colors, placements: round.state.placements, fresh: app.fresh, marks: [], hot: null, selected: app.selected };
    const color = round.colors[round.cfg.seat];
    if (v === 'settlement') {
      model.hot = { type: 'vertex', ids: E.buildableList(round.state), visible: true, label: labelVertex };
      if (app.selected !== null) {
        model.marks.push({ t: 'ring', v: app.selected, tone: 'select', pulse: true });
        model.marks.push({ t: 'house', v: app.selected, color, opacity: 0.92, name: 'preview' });
      }
    } else if (v === 'road') {
      const from = round.pending;
      model.hot = { type: 'edge', ids: E.legalRoads(round.state, from), from, visible: true, label: (e) => labelEdge(e, from) };
      model.marks.push({ t: 'ring', v: from, tone: 'select' });
      if (app.selected !== null) {
        model.marks.push({ t: 'glow', e: app.selected, tone: 'select' });
        model.marks.push({ t: 'road', e: app.selected, color, opacity: 0.95, name: 'preview' });
      }
    }
    return model;
  }

  /* ---------- paneel ---------- */

  function dots(n) {
    return '<span class="dots" aria-hidden="true">' + '<i></i>'.repeat(n) + '</span>';
  }

  function resChip(res, extra) {
    return `<li class="chip">${A.icon(res)}<span>${res ? B.RES_NAME[res] : 'woestijn'}</span>${extra || ''}</li>`;
  }

  function spotChips(board, v) {
    const info = B.analyze(board).vertices[v];
    let out = '<ul class="chips">';
    for (const t of info.tiles) {
      if (!t.res) {
        out += resChip(null);
        continue;
      }
      const red = t.number === 6 || t.number === 8;
      out += resChip(t.res, `<b${red ? ' class="red"' : ''}>${t.number}</b>${app.settings.pips ? dots(t.pips) : ''}`);
    }
    if (info.harbor) out += `<li class="chip harbor">${esc(F.harborName(info.harbor))}</li>`;
    return out + '</ul>';
  }

  function recordName(record) {
    const which = record.number === 1 ? 'eerste' : 'tweede';
    return cap(which) + (record.kind === 'road' ? ' straat' : ' dorp');
  }

  function scoreBlock(record) {
    const fb = record.feedback;
    return (
      `<div class="score ${fb.grade.tone}">` +
      `<p class="score-num">${fb.accuracy}<span>%</span></p>` +
      `<div><p class="score-grade">${recordName(record)}: ${fb.grade.label.toLowerCase()}</p><h2>${esc(fb.headline)}</h2></div>` +
      '</div>'
    );
  }

  function compareCard(record) {
    if (app.compare === null) return '';
    const board = app.round.board;
    if (record.kind === 'settlement') {
      const entry = record.result.entries.find((x) => x.v === app.compare);
      if (!entry) return '';
      const alt = F.explainSettlement({ board, result: record.result, v: entry.v });
      const why = alt.isBest
        ? 'Dit is de beste plek.'
        : alt.mistakes.length
          ? `${alt.mistakes[0].title}. ${alt.mistakes[0].text.replace(/^Jouw plek/, 'Deze plek')}`
          : 'Bijna even goed als de beste plek.';
      return (
        `<section class="what-if"><h3>Deze plek zou ${entry.accuracy}% scoren</h3>` +
        spotChips(board, entry.v) +
        `<p>${esc(why)}</p><button type="button" class="link" data-action="clear-compare">Sluit vergelijking</button></section>`
      );
    }
    const option = record.feedback.options.find((o) => o.e === app.compare);
    if (!option) return '';
    return (
      `<section class="what-if"><h3>${cap(option.direction)} zou ${option.accuracy}% scoren</h3>` +
      (option.target === null ? '<p>Deze richting loopt dood.</p>' : `<p>Het doel daar:</p>${spotChips(board, option.target)}`) +
      '<button type="button" class="link" data-action="clear-compare">Sluit vergelijking</button></section>'
    );
  }

  function issues(fb) {
    let out = '';
    if (fb.mistakes.length) {
      out += `<section><h3>${fb.accuracy >= 95 ? 'Het kleine verschil' : 'Wat ging mis'}</h3><ul class="issues">`;
      for (const m of fb.mistakes) out += `<li><strong>${esc(m.title)}</strong><p>${esc(m.text)}</p></li>`;
      out += '</ul></section>';
    }
    if (fb.goods.length) {
      out += `<section><h3>${fb.isBest ? 'Waarom dit zo sterk is' : 'Wat wel goed was'}</h3><ul class="goods">`;
      for (const g of fb.goods) out += `<li>${esc(g)}</li>`;
      out += '</ul></section>';
    }
    return out;
  }

  function bar(kind, value, text) {
    return (
      `<div class="bar ${kind}"><span class="track"><span class="fill" style="width:${Math.max(0, Math.min(100, value))}%"></span></span>` +
      `<span class="val"><span class="sr">${kind === 'you' ? 'Jij' : 'Beste'}: </span>${esc(text)}</span></div>`
    );
  }

  function bars(fb) {
    const solo = fb.isBest;
    let out = `<section class="compare"><h3>${solo ? 'Zo scoort je plek' : 'Jouw plek naast de beste'}</h3>`;
    if (!solo) out += '<p class="legend" aria-hidden="true"><span class="key you"></span>Jij<span class="key best"></span>Beste</p>';
    out += '<dl>';
    for (const r of fb.rows) {
      out += `<div class="bar-row"><dt>${r.label}</dt><dd>${bar('you', r.you, r.youText)}${solo ? '' : bar('best', r.best, r.bestText)}</dd></div>`;
    }
    out += '</dl>';
    if (fb.rows.some((r) => r.key === 'F')) out += '<p class="note">Vooruitzicht: hoe sterk je tweede dorp waarschijnlijk nog kan worden.</p>';
    return out + '</section>';
  }

  function directions(record) {
    const fb = record.feedback;
    let out = '<section><h3>Alle richtingen</h3><ul class="directions">';
    for (const o of fb.options) {
      const mine = o.e === record.e && !record.timedOut;
      const best = o.e === record.result.best.e;
      const goal =
        o.target === null
          ? 'Loopt dood, hier kun je niet meer bouwen.'
          : `Naar ${F.describe(app.round.board, o.target)}. ${count(o.distance, 'straat', 'straten')} ver, ${Math.round(o.chance * 100)}% kans dat het vrij blijft.`;
      const who = [mine ? '<em class="you">jij</em>' : '', best ? '<em class="best">beste</em>' : ''].join('');
      out +=
        `<li><button type="button" data-action="look" data-id="${o.e}" aria-pressed="${app.compare === o.e}" class="${mine ? 'mine' : ''}">` +
        `<span class="dir-name">${cap(o.direction)}${who}</span><b>${o.accuracy}%</b><span class="dir-goal">${esc(goal)}</span></button></li>`;
    }
    return out + '</ul></section>';
  }

  function feedbackDetail(record) {
    const fb = record.feedback;
    let out = compareCard(record) + issues(fb);
    if (record.kind === 'settlement') {
      if (record.timedOut) {
        out += `<section class="best-spot"><h3>Deze plek koos de app</h3>${spotChips(app.round.board, record.v)}</section>`;
      } else if (!fb.isBest) {
        out += `<section class="best-spot"><h3>De beste plek</h3>${spotChips(app.round.board, record.result.best.v)}<p>${esc(fb.bestWhy)}</p></section>`;
      }
      if (!record.timedOut) out += bars(fb);
    } else {
      out += directions(record);
    }
    if (fb.tip) out += `<p class="tip"><strong>Tip.</strong> ${esc(fb.tip)}</p>`;
    out += `<p class="note">Tik op ${record.kind === 'road' ? 'een andere richting' : 'een ander kruispunt'} om te vergelijken.</p>`;
    return out;
  }

  function production(verts) {
    const hold = E.holdings(app.round.board, verts);
    let out = '<ul class="chips">';
    for (const r of B.RESOURCES) if (hold.byRes[r]) out += resChip(r, `<b>${hold.byRes[r]}</b>`);
    out += '</ul>';
    const missing = B.RESOURCES.filter((r) => !hold.byRes[r]);
    out += `<p>${missing.length ? 'Je mist ' + F.list(missing.map((r) => B.RES_NAME[r])) + '.' : 'Je hebt alle vijf de grondstoffen.'}</p>`;
    return out;
  }

  function statTiles(stats, labels) {
    const tile = (label, s) =>
      `<div class="tile"><span>${label}</span><b>${pct(s.avg)}</b><small>${count(s.n, 'zet', 'zetten')}</small></div>`;
    return `<div class="tiles">${tile(labels[0], stats.s)}${tile(labels[1], stats.r)}${tile(labels[2], stats.all)}</div>`;
  }

  function doneDetail() {
    const round = app.round;
    const moves = round.records.map((r) => ({ k: r.kind === 'road' ? 'r' : 's', a: r.feedback.accuracy }));
    let out = statTiles(G.stats(moves), ['Dorpen', 'Straten', 'Dit bord']);
    out += '<section><h3>Je zetten</h3><ul class="moves">';
    round.records.forEach((r, i) => {
      const fb = r.feedback;
      out +=
        `<li><button type="button" data-action="review" data-i="${i}"><span class="move-name">${recordName(r)}</span>` +
        `<span class="move-note">${esc(fb.main ? F.MISTAKES[fb.main].title : fb.headline)}</span><b class="${fb.grade.tone}">${fb.accuracy}%</b></button></li>`;
    });
    out += '</ul></section>';
    const mine = mySettlements();
    if (mine.length > 1) {
      const cards = E.startCards(round.board, mine[1]);
      out += `<section><h3>Je startkaarten</h3><ul class="chips">${cards.map((c) => resChip(c)).join('') || '<li class="chip">geen</li>'}</ul></section>`;
    }
    if (mine.length) {
      out += `<section><h3>${mine.length > 1 ? 'Dit produceren je twee dorpen' : 'Dit produceert je dorp'}</h3><p class="note">Het getal is het aantal stippen, dus de kaarten per 36 worpen.</p>${production(mine)}</section>`;
    }
    return out;
  }

  /* Wat is schaars? Handig om te bekijken voordat je kiest. */
  function supply() {
    if (!app.settings.pips) return '';
    const info = B.analyze(app.round.board);
    const sorted = B.RESOURCES.slice().sort((a, b) => info.resPips[a] - info.resPips[b]);
    return (
      '<section class="supply"><h3>Stippen op dit bord</h3><ul class="chips">' +
      sorted.map((r) => resChip(r, `<b>${info.resPips[r]}</b>`)).join('') +
      '</ul><p class="note">Van schaars naar ruim. Wat weinig voorkomt, is meer waard.</p></section>'
    );
  }

  function panelContent() {
    const round = app.round;
    const v = view();
    const seat = round.cfg.seat;
    const practice = round.practice ? '<p class="badge">Oefenbord: telt niet mee voor je reeks</p>' : '';
    if (v === 'bot') {
      const p = G.currentPlayer(round);
      const color = A.PLAYER[round.colors[p]].name;
      const doing = round.pending === null ? 'zet een dorp' : 'legt een straat';
      const mine = mySettlements().length;
      return {
        prompt: `${practice}<h2>${cap(color)} ${doing}</h2><p>${mine ? 'De computerspelers zijn weer aan de beurt.' : `Jij bent speler ${seat + 1} van ${round.cfg.players}. Kijk alvast welke plekken jij wilt.`}</p>`,
        detail: supply(),
      };
    }
    if (v === 'settlement') {
      const mine = mySettlements();
      const second = mine.length > 0;
      let detail = '';
      if (app.selected !== null) {
        const pips = B.analyze(round.board).vertices[app.selected].pips;
        detail += `<section class="preview"><h3>Gekozen plek${app.settings.pips ? `, ${F.stips(pips)}` : ''}</h3>${spotChips(round.board, app.selected)}</section>`;
      }
      if (second) detail += `<section><h3>Dit heb je al</h3>${spotChips(round.board, mine[0])}</section>`;
      detail += supply();
      return {
        prompt: `${practice}<h2>${second ? 'Zet je tweede dorp' : 'Zet je eerste dorp'}</h2><p>${second ? 'Van dit dorp krijg je ook je startkaarten.' : `Jij bent speler ${seat + 1} van ${round.cfg.players}. Tik op een kruispunt.`}</p>`,
        detail,
      };
    }
    if (v === 'road') {
      const chosen = app.selected === null ? '' : `<p class="picked">Richting ${F.direction(round.pending, B.otherEnd(app.selected, round.pending))}.</p>`;
      return {
        prompt: `${practice}<h2>Leg je straat</h2><p>Kies de kant waar je later wilt bouwen.</p>${chosen}`,
        detail: `<section><h3>Dit heb je nu</h3>${production(mySettlements())}</section>`,
      };
    }
    if (v === 'feedback' || v === 'review') {
      const record = currentRecord();
      return { prompt: practice + scoreBlock(record), detail: feedbackDetail(record) };
    }
    return {
      prompt: `${practice}<h2>Opening klaar</h2><p>Tik op een zet om hem terug te kijken.</p>`,
      detail: doneDetail(),
    };
  }

  function button(action, label, kind, extra) {
    return `<button type="button" class="btn ${kind || ''}" data-action="${action}"${extra || ''}>${label}</button>`;
  }

  function actionButtons() {
    const round = app.round;
    const v = view();
    if (v === 'bot') return button('skip', 'Sla over', 'wide');
    if (v === 'settlement' || v === 'road') {
      const ready = app.selected !== null;
      const label = v === 'settlement' ? (ready ? 'Zet dorp hier' : 'Kies een kruispunt') : ready ? 'Leg straat hier' : 'Kies een richting';
      return button('confirm', label, 'primary wide', ready ? '' : ' disabled');
    }
    if (v === 'feedback' || v === 'review') {
      const record = currentRecord();
      const heat = record.kind === 'settlement' ? button('heat', 'Alle scores', '', ` aria-pressed="${app.heat}"`) : '';
      if (v === 'feedback') {
        const last = G.isDone(round) && app.ack >= round.records.length - 1;
        return heat + button('next', last ? 'Naar overzicht' : 'Verder', 'primary');
      }
      const more = app.review < round.records.length - 1;
      return heat + button('close-review', 'Overzicht', '') + (more ? button('review-next', 'Volgende', 'primary') : button('new', 'Volgend bord', 'primary'));
    }
    return button('again', 'Zelfde bord opnieuw', '') + button('new', 'Volgend bord', 'primary');
  }

  /* Alleen vervangen als er echt iets verandert, zodat focus en tikken niet verloren gaan. */
  const cache = new WeakMap();
  function fill(el, html) {
    if (cache.get(el) === html) return;
    const active = document.activeElement;
    const had = active && el.contains(active) ? { action: active.dataset.action, id: active.dataset.id, i: active.dataset.i } : null;
    cache.set(el, html);
    el.innerHTML = html;
    if (!had) return;
    let again = null;
    if (had.action) {
      let query = `[data-action="${had.action}"]`;
      if (had.id !== undefined) query += `[data-id="${had.id}"]`;
      if (had.i !== undefined) query += `[data-i="${had.i}"]`;
      again = el.querySelector(query);
    }
    if (!again || again.disabled) again = $('actions').querySelector('.btn.primary:not([disabled])') || $('actions').querySelector('.btn:not([disabled])');
    /* Is er niets te klikken, dan ben je aan zet: ga naar het bord. */
    if (!again) again = $('board').querySelector('[data-id][tabindex="0"]');
    if (again) again.focus({ preventScroll: true });
  }

  function renderSeries() {
    const s = G.stats(app.data.current.moves);
    $('stat-s').textContent = pct(s.s.avg);
    $('stat-r').textContent = pct(s.r.avg);
    $('stat-all').textContent = pct(s.all.avg);
    $('stat-n').textContent = s.all.n ? count(s.all.n, 'zet', 'zetten') : 'nog geen zetten';
  }

  function miniHouse(color) {
    return `<svg viewBox="-20 -22 40 40" aria-hidden="true" focusable="false">${A.house(0, 0, color)}</svg>`;
  }

  function renderTurns() {
    const round = app.round;
    const live = app.review === null && !G.isDone(round);
    let now = live ? round.turn : -1;
    if (view() === 'feedback') now = currentRecord().turn;
    if (app.review !== null) now = currentRecord().turn;
    const html = round.order
      .map((p, i) => {
        const mine = p === round.cfg.seat;
        const color = A.PLAYER[round.colors[p]].name;
        const cls = [mine ? 'me' : '', i === now ? 'now' : '', now >= 0 ? (i < now ? 'past' : '') : 'past'].join(' ').trim();
        return `<li class="${cls}"${i === now ? ' aria-current="step"' : ''}>${miniHouse(round.colors[p])}<span aria-hidden="true">${mine ? 'jij' : ''}</span><span class="sr">${mine ? 'jij' : color}</span></li>`;
      })
      .join('');
    fill($('turns'), html);
  }

  function render() {
    renderSeries();
    renderTurns();
    boardView.setBoard(app.round.board, app.settings.pips);
    boardView.draw(boardModel());
    app.fresh = -1;
    const content = panelContent();
    document.body.dataset.view = view();
    fill($('actions'), actionButtons());
    fill($('prompt'), content.prompt);
    fill($('detail'), content.detail);
    $('code').textContent = app.round.code;
    syncClock();
    reachable($('panel'));
  }

  /* Een gebied dat kan scrollen moet ook met het toetsenbord te bereiken zijn. */
  function reachable(el) {
    if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY === 'auto') el.setAttribute('tabindex', '0');
    else el.removeAttribute('tabindex');
  }

  /* ---------- meldingen en vensters ---------- */

  let toastTimer = null;
  function toast(message) {
    const el = $('toast');
    /* Een open venster ligt bovenop alles, dus de melding moet daar binnen. */
    const host = document.querySelector('dialog[open]') || document.body;
    if (el.parentNode !== host) host.appendChild(el);
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function openSheet(name) {
    app.sheet = name;
    const dialog = $('sheet');
    $('sheet-title').textContent = { settings: 'Instellingen', stats: 'Jouw reeks', help: 'Zo werkt het' }[name];
    drawSheet();
    if (!dialog.open) dialog.showModal();
    $('sheet-body').scrollTop = 0;
    reachable($('sheet-body'));
  }

  function drawSheet() {
    const body = $('sheet-body');
    if (app.sheet === 'settings') body.innerHTML = settingsSheet();
    else if (app.sheet === 'stats') body.innerHTML = statsSheet();
    else body.innerHTML = helpSheet();
    if (app.sheet === 'stats') wireChart(body);
  }

  function closedSheet() {
    const name = app.sheet;
    app.sheet = null;
    document.body.appendChild($('toast'));
    if (name !== 'settings') return;
    if (app.changed) {
      const untouched = !app.round.records.length;
      if (untouched) {
        newBoard();
        return;
      }
      if (!G.isDone(app.round)) toast('Je nieuwe keuzes gelden vanaf het volgende bord.');
    }
    render();
    schedule();
  }

  const SETTINGS = [
    { key: 'players', label: 'Spelers', choices: [[3, '3'], [4, '4']], fresh: true },
    { key: 'seat', label: 'Jouw plek aan tafel', choices: [['random', 'Willekeurig'], [0, '1e'], [1, '2e'], [2, '3e'], [3, '4e']], fresh: true },
    { key: 'boardType', label: 'Bord', choices: [['official', 'Officieel'], ['random', 'Willekeurig'], ['beginner', 'Beginners']], fresh: true,
      hint: { official: 'Tegels geschud, fiches in de volgorde A tot en met R.', random: 'Alles geschud. Wel nooit een 6 of 8 naast elkaar.', beginner: 'De vaste opstelling uit de spelregels.' } },
    { key: 'level', label: 'Tegenstanders', choices: [['easy', 'Makkelijk'], ['medium', 'Gemiddeld'], ['hard', 'Sterk']], fresh: true },
    { key: 'feedback', label: 'Feedback', choices: [['each', 'Na elke zet'], ['end', 'Na de opening']] },
    { key: 'pips', label: 'Stippen op de fiches', choices: [[true, 'Aan'], [false, 'Uit']], hint: { false: 'Zwaarder: zelf onthouden hoe vaak een getal valt.' } },
    { key: 'style', label: 'Speelstijl', choices: [['balanced', 'Gebalanceerd'], ['cities', 'Steden'], ['expand', 'Uitbreiden']], fresh: true,
      hint: { balanced: 'De standaard maatstaf.', cities: 'Erts en graan tellen zwaarder.', expand: 'Hout, baksteen en bouwruimte tellen zwaarder.' } },
    { key: 'timer', label: 'Bedenktijd per zet', choices: [[0, 'Uit'], [60, '60 sec'], [30, '30 sec']] },
    { key: 'quick', label: 'Snelvuur', choices: [[false, 'Uit'], [true, 'Aan']], fresh: true, hint: { true: 'Alleen je eerste dorp en straat, daarna direct een nieuw bord.' } },
  ];

  function settingsSheet() {
    const s = app.settings;
    let out = '<form class="settings" onsubmit="return false">';
    for (const item of SETTINGS) {
      out += `<fieldset><legend>${item.label}</legend><div class="segmented">`;
      for (const [value, label] of item.choices) {
        const off = item.key === 'seat' && value === 3 && s.players === 3;
        out += `<label><input type="radio" name="${item.key}" value="${value}"${s[item.key] === value ? ' checked' : ''}${off ? ' disabled' : ''}><span>${label}</span></label>`;
      }
      out += '</div>';
      const hint = item.hint && item.hint[String(s[item.key])];
      if (hint) out += `<p class="hint">${hint}</p>`;
      out += '</fieldset>';
    }
    out += '</form>';
    if (app.changed && app.round.records.length && !G.isDone(app.round)) {
      out += `<div class="notice"><p>Je lopende bord houdt de oude keuzes.</p>${button('new-now', 'Nu een nieuw bord', 'primary')}</div>`;
    }
    out +=
      '<section class="share"><h3>Bord delen</h3>' +
      `<p>Bordcode <b class="code">${app.round.code}</b>. Wie de code opent krijgt hetzelfde bord en dezelfde tegenstanders.</p>` +
      `<div class="row">${button('copy', 'Kopieer link', '')}</div>` +
      '<form class="row" id="code-form"><label class="sr" for="code-input">Bordcode openen</label>' +
      '<input id="code-input" name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Code van een ander">' +
      '<button type="submit" class="btn">Open</button></form></section>';
    return out;
  }

  function changeSetting(input) {
    const item = SETTINGS.find((x) => x.key === input.name);
    if (!item) return;
    const choice = item.choices.find((c) => String(c[0]) === input.value);
    app.settings[item.key] = choice[0];
    app.settings = G.cleanSettings(app.settings);
    if (item.fresh) app.changed = true;
    if (item.key === 'feedback') app.ack = app.round.records.length;
    save();
    render();
    const focus = `input[name="${input.name}"][value="${input.value}"]`;
    const top = $('sheet-body').scrollTop;
    drawSheet();
    $('sheet-body').scrollTop = top;
    const again = $('sheet-body').querySelector(focus);
    if (again) again.focus({ preventScroll: true });
  }

  function shareLink() {
    return location.origin + location.pathname + '#bord=' + app.round.code;
  }

  function copyLink() {
    const link = shareLink();
    const fallback = () => {
      const input = $('code-input');
      input.value = link;
      input.removeAttribute('maxlength');
      input.select();
      toast('Kopiëren lukte niet vanzelf. De link staat in het invulveld.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(() => toast('Link gekopieerd.'), fallback);
    } else fallback();
  }

  /* ---------- reeks ---------- */

  function summaryLine(s) {
    return `<b>${pct(s.all.avg)}</b> over ${count(s.all.n, 'zet', 'zetten')}. Dorpen ${pct(s.s.avg)}, straten ${pct(s.r.avg)}.`;
  }

  function chart(boards) {
    const shown = boards.slice(-20);
    const first = boards.length - shown.length;
    let out = `<section><h3>Per bord</h3><p class="note">${boards.length > 20 ? 'De laatste 20 borden.' : 'Gemiddelde van alle zetten op dat bord.'}</p>`;
    out += '<div class="chart"><div class="grid" aria-hidden="true"><span style="bottom:100%">100</span><span style="bottom:50%">50</span><span style="bottom:0">0</span></div><div class="columns">';
    shown.forEach((b, i) => {
      const n = first + i + 1;
      const value = Math.round(b.all.avg);
      const tip = `Bord ${n}: ${value}% (dorpen ${pct(b.s.avg)}, straten ${pct(b.r.avg)})`;
      out +=
        `<button type="button" class="column" data-tip="${tip}" aria-label="${tip}"><span class="stem" style="height:${value}%">` +
        `${i === shown.length - 1 ? `<em>${value}</em>` : ''}</span></button>`;
    });
    out += '</div></div><p class="chart-tip" id="chart-tip" aria-live="polite"> </p>';
    out += '<details><summary>Toon als tabel</summary><table><thead><tr><th scope="col">Bord</th><th scope="col">Dorpen</th><th scope="col">Straten</th><th scope="col">Totaal</th></tr></thead><tbody>';
    shown.forEach((b, i) => {
      out += `<tr><th scope="row">${first + i + 1}</th><td>${pct(b.s.avg)}</td><td>${pct(b.r.avg)}</td><td>${pct(b.all.avg)}</td></tr>`;
    });
    return out + '</tbody></table></details></section>';
  }

  function wireChart(root) {
    const tip = root.querySelector('#chart-tip');
    if (!tip) return;
    const show = (ev) => {
      const column = ev.target.closest && ev.target.closest('.column');
      if (column) tip.textContent = column.dataset.tip;
    };
    for (const type of ['pointerover', 'focusin', 'click']) root.querySelector('.columns').addEventListener(type, show);
  }

  function statsSheet() {
    const moves = app.data.current.moves;
    const since = new Date(app.data.current.startedAt).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });
    let out = `<p class="since">Gestart op ${since}.</p>` + statTiles(G.stats(moves), ['Dorpen', 'Straten', 'Totaal']);
    if (!moves.length) {
      out += '<p class="empty">Nog geen zetten in deze reeks. Zet een dorp, dan begint de meting.</p>';
    } else {
      out += chart(G.perBoard(moves));
      const mistakes = G.mistakeCounts(moves).slice(0, 3);
      out += '<section><h3>Hier gaat het het vaakst mis</h3>';
      if (!mistakes.length) out += '<p>Nog geen duidelijke fouten. Netjes.</p>';
      else {
        out += '<ul class="common">';
        for (const m of mistakes) {
          out += `<li><strong>${F.MISTAKES[m.key] ? F.MISTAKES[m.key].title : m.key}</strong><b>${m.count}×</b><p>${F.MISTAKES[m.key] ? F.MISTAKES[m.key].tip : ''}</p></li>`;
        }
        out += '</ul>';
      }
      out += '</section>';
    }
    if (app.data.previous) out += `<section><h3>Vorige reeks</h3><p>${summaryLine(app.data.previous)}</p></section>`;
    if (app.data.best) out += `<section><h3>Beste reeks</h3><p>${summaryLine(app.data.best)}</p></section>`;
    else if (app.data.previous) out += `<p class="note">Een beste reeks telt vanaf ${G.BEST_MINIMUM} zetten.</p>`;
    out += `<div class="row end">${button('reset', 'Reset reeks', 'danger')}</div>`;
    return out;
  }

  function askReset() {
    const s = G.stats(app.data.current.moves);
    if (!s.all.n) {
      toast('Je reeks is nog leeg. Er valt niets te resetten.');
      return;
    }
    $('confirm-text').textContent = `Je huidige reeks (${count(s.all.n, 'zet', 'zetten')}, gemiddeld ${pct(s.all.avg)}) wordt bewaard als vorige reeks. Daarna begint de meting op nul.`;
    $('confirm').showModal();
  }

  function doReset() {
    G.resetSeries(app.data);
    save();
    renderSeries();
    if ($('sheet').open && app.sheet === 'stats') drawSheet();
    toast('Nieuwe reeks gestart.');
  }

  /* ---------- uitleg ---------- */

  function helpSheet() {
    const style = E.STYLES[app.settings.style];
    const w = style.weights;
    const part = (label, value, text) => `<tr><th scope="row">${label}</th><td>${Math.round(value * 100)}%</td><td>${text}</td></tr>`;
    return (
      '<p>Je krijgt een bord en een plek aan tafel. De computerspelers zetten om je heen, eerst heen en dan terug. Jij zet twee dorpen met elk een straat en ziet meteen hoe sterk dat was.</p>' +
      '<section><h3>Je percentage</h3>' +
      '<p><strong>Dorp.</strong> De beste vrije plek is 100%. De middelste van alle vrije plekken, of slechter, is 0%. Bij je tweede dorp telt het paar samen.</p>' +
      '<p><strong>Straat.</strong> Per richting rekent de app uit welke plek je daar kunt halen en hoe groot de kans is dat die dan nog vrij is. De beste richting is 100%.</p>' +
      '<p><strong>Reeks.</strong> Het gemiddelde van al je zetten sinds de laatste reset. Herspeelde borden tellen niet mee.</p></section>' +
      `<section><h3>Waar een dorp op wordt beoordeeld</h3><p class="note">Speelstijl: ${style.name.toLowerCase()}.</p><table class="weights"><tbody>` +
      part('Productie', w.P, 'Stippen onder je dorp.') +
      part('Waarde', w.V, 'Welke grondstoffen, en hoe schaars op dit bord.') +
      part('Combinatie', w.C, 'Soorten die elkaar aanvullen.') +
      part('Uitbreiden', w.U, 'Goede plekken binnen drie straten.') +
      part('Getallen', w.N, 'Verschillende getallen geven vaker iets.') +
      part('Haven', w.H, 'Alleen waardevol als hij bij je productie past.') +
      '</tbody></table><p class="note">Bij je eerste dorp telt daarbovenop voor 35% mee wat je waarschijnlijk overhoudt voor je tweede (50% als je direct weer mag).</p></section>' +
      '<section><h3>Zo pakken sterke spelers het aan</h3><ul class="tips">' +
      '<li>Tel stippen. Een 6 of 8 valt vijf keer per 36 worpen, een 2 of 12 maar één keer.</li>' +
      '<li>Kijk wat schaars is op dit bord. Wat weinig voorkomt, wil iedereen ruilen.</li>' +
      '<li>Graan en erts maken steden, hout en baksteen maken straten en dorpen.</li>' +
      '<li>Beoordeel je twee dorpen als één geheel en spreid je getallen.</li>' +
      '<li>Leg je straat naar je derde dorp, niet naar waar het al druk is.</li>' +
      '<li>Neem een haven alleen als je die grondstof echt veel produceert.</li></ul></section>' +
      '<section><h3>Bediening</h3><p>Tik op het bord en bevestig met de knop. Op een toetsenbord ga je met Tab naar het bord, met de pijltjes langs de punten en kies je met Enter.</p></section>' +
      '<p class="note">De score is een consequente maatstaf, geen absolute waarheid: aan een echte tafel wordt ook geruild en onderhandeld.</p>' +
      '<p class="credit">Gemaakt door Geert van der Hulst. Eigen tekeningen, niet verbonden aan de makers van Catan.</p>'
    );
  }

  /* ---------- invoer ---------- */

  const ACTIONS = {
    help: () => openSheet('help'),
    settings: () => openSheet('settings'),
    stats: () => openSheet('stats'),
    close: () => $('sheet').close(),
    reset: askReset,
    'reset-yes': () => {
      $('confirm').close();
      doReset();
    },
    'reset-no': () => $('confirm').close(),
    skip: () => {
      app.skip = true;
      botTick();
    },
    confirm: confirmChoice,
    next,
    heat: () => {
      app.heat = !app.heat;
      render();
    },
    'clear-compare': () => {
      app.compare = null;
      render();
    },
    look: (el) => {
      select(Number(el.dataset.id));
    },
    review: (el) => openReview(Number(el.dataset.i)),
    'review-next': () => openReview(app.review + 1),
    'close-review': closeReview,
    new: newBoard,
    again: sameBoard,
    'new-now': () => {
      app.changed = false;
      $('sheet').close();
      newBoard();
    },
    copy: copyLink,
  };

  function init() {
    boardView = OT.render.createBoard($('board'), select);

    document.addEventListener('click', (ev) => {
      const el = ev.target.closest && ev.target.closest('[data-action]');
      if (!el || el.disabled) return;
      const run = ACTIONS[el.dataset.action];
      if (run) run(el);
    });
    document.addEventListener('change', (ev) => {
      if (ev.target.matches && ev.target.matches('.settings input[type="radio"]')) changeSetting(ev.target);
    });
    document.addEventListener('submit', (ev) => {
      if (ev.target.id !== 'code-form') return;
      ev.preventDefault();
      const raw = $('code-input').value.trim();
      const found = raw.match(/bord=([0-9a-z]{8})/i);
      const code = found ? found[1] : raw;
      if (!G.decode(code)) {
        toast('Die bordcode klopt niet. Een code heeft 8 letters en cijfers.');
        return;
      }
      app.changed = false;
      $('sheet').close();
      openCode(code);
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !document.querySelector('dialog[open]') && app.selected !== null) {
        app.selected = null;
        render();
      }
    });
    $('sheet').addEventListener('close', closedSheet);
    for (const id of ['sheet', 'confirm']) {
      $(id).addEventListener('click', (ev) => {
        if (ev.target === $(id)) $(id).close();
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (app.clock) app.clock.at = Date.now();
    });
    window.setInterval(tickClock, 200);
    window.addEventListener('hashchange', () => {
      const code = codeFromHash();
      if (code) openCode(code);
    });

    boot();
  }

  function codeFromHash() {
    const found = location.hash.match(/bord=([0-9a-z]{8})/i);
    if (!found) return null;
    history.replaceState(null, '', location.pathname + location.search);
    return found[1].toUpperCase();
  }

  function boot() {
    const code = codeFromHash();
    let restored = null;
    try {
      restored = saved.round ? G.restore(saved.round) : null;
    } catch (e) {
      restored = null;
    }
    if (restored) {
      app.round = restored;
      app.ack = Math.max(0, Math.min(restored.records.length, Number(saved.ack) || 0));
      if (app.settings.feedback === 'end') app.ack = restored.records.length;
    }
    if (code && !(restored && restored.code === code)) {
      if (openCode(code)) return;
    }
    if (!restored) {
      newBoard();
      return;
    }
    render();
    schedule(true);
  }

  OT.app = { state: app, view };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
