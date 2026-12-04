/* Draaien met: node --test openingstrainer/tests/*.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
for (const f of ['rng', 'board', 'engine', 'feedback', 'game']) require(path.join(__dirname, '..', 'js', f + '.js'));
const { board: B, engine: E, game: G, rng: R } = globalThis.OT;

function playRound(cfg, opts, pick) {
  const round = G.createRound(cfg, opts);
  let guard = 0;
  while (!G.isDone(round)) {
    assert.ok(guard++ < 60, 'ronde loopt vast');
    if (G.phase(round) === 'bot') {
      assert.ok(G.botStep(round));
      continue;
    }
    const result = G.options(round);
    const choice = pick(G.phase(round), result);
    assert.ok(G.userMove(round, choice), 'zet geweigerd');
  }
  return round;
}

const randomPick = (rand) => (kind, result) =>
  kind === 'settlement'
    ? result.entries[Math.floor(rand() * result.entries.length)].v
    : result.options[Math.floor(rand() * result.options.length)].e;

const bestPick = (kind, result) => (kind === 'settlement' ? result.best.v : result.best.e);

test('geometrie: 19 tegels, 54 kruispunten, 72 zijden, 30 kustzijden', () => {
  assert.equal(B.HEXES.length, 19);
  assert.equal(B.VERTICES.length, 54);
  assert.equal(B.EDGES.length, 72);
  assert.equal(B.COAST.length, 30);
  for (let i = 0; i < 30; i++) {
    const a = B.EDGES[B.COAST[i]];
    const b = B.EDGES[B.COAST[(i + 1) % 30]];
    assert.ok([a.a, a.b].some((v) => v === b.a || v === b.b), 'kust niet aaneengesloten');
  }
});

test('spiraal bezoekt elke tegel precies een keer, steeds aangrenzend', () => {
  for (let c = 0; c < 6; c++) {
    const order = B.spiralOrder(c);
    assert.equal(new Set(order).size, 19);
    for (let i = 1; i < 19; i++) assert.ok(B.HEXES[order[i - 1]].neighbors.includes(order[i]), `hoek ${c} stap ${i}`);
    assert.equal(order[18], 9, 'eindigt in het midden');
  }
});

test('2000 borden per type voldoen aan de regels', () => {
  const tokens = B.SPIRAL_TOKENS.slice().sort((a, b) => a - b).join();
  for (const type of ['official', 'random', 'beginner']) {
    for (let seed = 0; seed < (type === 'beginner' ? 1 : 2000); seed++) {
      const board = B.generate(seed * 7919, type);
      const count = {};
      for (const h of board.hexes) count[h.terrain] = (count[h.terrain] || 0) + 1;
      assert.deepEqual(count.forest + ',' + count.pasture + ',' + count.fields + ',' + count.hills + ',' + count.mountains + ',' + count.desert, '4,4,4,3,3,1');
      const nums = board.hexes.map((h) => h.number);
      assert.equal(nums.filter(Boolean).sort((a, b) => a - b).join(), tokens);
      assert.equal(nums[board.desert], 0);
      assert.ok(!B.hasAdjacentRed(nums), `6/8 naast elkaar (${type} ${seed})`);
      assert.equal(board.harbors.length, 9);
      assert.equal(board.harbors.filter((h) => h.type === 'any').length, 4);
      assert.equal(new Set(board.harbors.map((h) => h.type)).size, 6);
      const ends = board.harbors.flatMap((h) => [B.EDGES[h.edge].a, B.EDGES[h.edge].b]);
      assert.equal(new Set(ends).size, 18);
      assert.equal(Object.values(B.analyze(board).resPips).reduce((a, b) => a + b), 58);
    }
  }
});

test('zelfde zaad geeft hetzelfde bord', () => {
  for (const type of ['official', 'random']) {
    assert.deepEqual(B.generate(4242, type), B.generate(4242, type));
    assert.notDeepEqual(B.generate(4242, type).hexes, B.generate(4243, type).hexes);
  }
});

test('slangvolgorde voor 3 en 4 spelers', () => {
  assert.deepEqual(E.draftOrder(4), [0, 1, 2, 3, 3, 2, 1, 0]);
  assert.deepEqual(E.draftOrder(3), [0, 1, 2, 2, 1, 0]);
});

test('bordcode: heen en terug voor alle instellingen, onzin wordt geweigerd', () => {
  for (const players of [3, 4])
    for (let seat = 0; seat < players; seat++)
      for (const boardType of G.BOARD_TYPES)
        for (const level of G.LEVELS) {
          const cfg = { seed: 123456789, players, seat, boardType, level };
          assert.deepEqual(G.decode(G.encode(cfg)), cfg);
        }
  for (const bad of ['', 'abc', '!!!!!!!!', 'AAAAAAZZ', null, undefined, 'AAAAAAAAA']) assert.equal(G.decode(bad), null, String(bad));
  /* stoel 4 bestaat niet bij 3 spelers */
  assert.equal(G.decode('000000' + (6).toString(36).padStart(2, '0')), null);
});

test('nauwkeurigheid: beste 100, mediaan 0, voorbeeld uit het plan 80%', () => {
  assert.equal(E.settlementAccuracy(20, 20, 10), 100);
  assert.equal(E.settlementAccuracy(18, 20, 10), 80);
  assert.equal(E.settlementAccuracy(10, 20, 10), 0);
  assert.equal(E.settlementAccuracy(3, 20, 10), 0);
  assert.equal(E.settlementAccuracy(19.97, 20, 10), 100);
  assert.equal(E.settlementAccuracy(19.9, 20, 10), 99);
  assert.equal(E.roadAccuracy(12, 15), 80);
  assert.equal(E.roadAccuracy(0, 0), 100);
  assert.equal(E.roadAccuracy(0, 5), 0);
});

test('reeks: het rekenvoorbeeld uit het plan', () => {
  const data = G.freshData();
  const round = { id: 'x', code: 'AAAA0000', practice: false };
  for (const [kind, a] of [['settlement', 80], ['road', 100], ['settlement', 90], ['road', 70]]) {
    G.recordMove(data, round, { kind, feedback: { accuracy: a, main: null } });
  }
  const s = G.stats(data.current.moves);
  assert.equal(s.s.avg, 85);
  assert.equal(s.r.avg, 85);
  assert.equal(s.all.avg, 85);
  assert.equal(s.all.n, 4);
  G.resetSeries(data);
  assert.equal(data.current.moves.length, 0);
  assert.equal(data.previous.all.avg, 85);
  assert.equal(data.best, null, 'te kort voor beste reeks');
  for (let i = 0; i < 12; i++) G.recordMove(data, round, { kind: 'road', feedback: { accuracy: 90, main: null } });
  G.resetSeries(data);
  assert.equal(data.best.all.avg, 90);
  for (let i = 0; i < 12; i++) G.recordMove(data, round, { kind: 'road', feedback: { accuracy: 50, main: 'road_weak' } });
  G.resetSeries(data);
  assert.equal(data.best.all.avg, 90, 'slechtere reeks vervangt de beste niet');
  assert.equal(data.previous.all.avg, 50);
  G.resetSeries(data);
  assert.equal(data.previous.all.avg, 50, 'lege reset wist de vorige reeks niet');
});

test('oefenrondes tellen niet mee', () => {
  const data = G.freshData();
  assert.equal(G.recordMove(data, { id: 'y', code: 'B', practice: true }, { kind: 'road', feedback: { accuracy: 1, main: null } }), false);
  assert.equal(data.current.moves.length, 0);
});

test('kapotte opslag levert gewoon een lege reeks op', () => {
  for (const raw of [null, 5, 'x', {}, { current: 3 }, { current: { moves: [null, { k: 'q' }, { k: 's', a: 400 }] } }]) {
    assert.equal(G.cleanData(raw).current.moves.length, 0);
  }
  const s = G.cleanSettings({ players: 9, seat: 7, boardType: 'x', level: 'y', style: 'z', timer: 5, feedback: 1 });
  assert.deepEqual(s, G.DEFAULTS);
});

test('600 volledige rondes: regels kloppen, uitleg is altijd compleet', () => {
  const rand = R.mulberry32(99);
  let n = 0;
  const seen = {};
  for (let i = 0; i < 600; i++) {
    const players = 3 + (i % 2);
    const cfg = {
      seed: Math.floor(rand() * 2e9),
      players,
      seat: i % players,
      boardType: G.BOARD_TYPES[i % 3],
      level: G.LEVELS[Math.floor(i / 3) % 3],
    };
    const style = ['balanced', 'cities', 'expand'][i % 3];
    const quick = i % 7 === 0;
    const round = playRound(cfg, { style, quick }, i % 5 === 0 ? bestPick : randomPick(rand));
    const st = round.state;
    for (let v = 0; v < 54; v++) {
      if (st.owner[v] < 0) continue;
      for (const u of B.VERTICES[v].adj) assert.ok(st.owner[u] < 0, 'afstandsregel geschonden');
    }
    if (!quick) {
      for (let p = 0; p < players; p++) {
        assert.equal(E.settlementsOf(st, p).length, 2);
        assert.equal(st.road.filter((x) => x === p).length, 2);
      }
      assert.equal(round.records.length, 4);
    } else {
      assert.equal(round.records.length, 2);
    }
    for (const rec of round.records) {
      const f = rec.feedback;
      n++;
      assert.ok(Number.isInteger(f.accuracy) && f.accuracy >= 0 && f.accuracy <= 100, 'percentage ' + f.accuracy);
      const text = JSON.stringify(f);
      assert.ok(!/undefined|NaN|Infinity|\[object/.test(text), 'kapotte tekst: ' + text);
      assert.ok(f.headline && f.grade.label);
      if (i % 5 === 0) assert.equal(f.accuracy, 100, 'beste zet moet 100 zijn');
      if (f.accuracy < 95 && !(rec.kind === 'road' && !rec.result.best.main)) {
        assert.ok(f.mistakes.length > 0, 'geen uitleg bij ' + f.accuracy + ' ' + rec.kind);
        assert.ok(f.main, 'geen hoofdfout');
        assert.ok(f.tip, 'geen tip');
      }
      if (f.accuracy === 100) assert.equal(f.mistakes.length, 0);
      for (const m of f.mistakes) {
        assert.ok(m.text.length > 20, 'te korte uitleg: ' + m.key + ' ' + m.text);
        assert.ok(!/ {2}|\.\.|\(\)|\b1 stippen|(^|\. )[a-z]/.test(m.text), 'slordige zin: ' + m.text);
        const same = m.text.match(/met (\d+ stippen) op (\d) straten/);
        if (m.key === 'expansion' && same) assert.ok(!m.text.startsWith(`Je beste vervolgplek heeft ${same[1]} en ligt ${same[2]} straten`), 'zelfde vergelijking: ' + m.text);
        seen[m.key] = (seen[m.key] || 0) + 1;
      }
      if (rec.kind === 'settlement') {
        assert.equal(rec.result.entries[0].accuracy, 100);
        for (const row of f.rows) assert.ok(row.you >= 0 && row.you <= 100 && row.best >= 0 && row.best <= 100, JSON.stringify(row));
      }
    }
  }
  assert.ok(n > 2000);
  console.log('foutsoorten:', JSON.stringify(seen));
});

test('opgeslagen ronde herstelt exact, ook halverwege', () => {
  const rand = R.mulberry32(5);
  for (let i = 0; i < 40; i++) {
    const players = 3 + (i % 2);
    const cfg = { seed: 1000 + i, players, seat: i % players, boardType: 'official', level: G.LEVELS[i % 3] };
    const round = G.createRound(cfg, { style: 'cities' });
    const stopAfter = i % 5;
    while (!G.isDone(round) && round.records.length < stopAfter) {
      if (G.phase(round) === 'bot') G.botStep(round);
      else {
        const result = G.options(round);
        G.userMove(round, randomPick(rand)(G.phase(round), result), i % 11 === 0);
      }
    }
    const copy = G.restore(JSON.parse(JSON.stringify(G.serialize(round))));
    assert.ok(copy, 'niet hersteld ' + i);
    assert.deepEqual(
      copy.records.map((r) => [r.kind, r.v, r.e, r.feedback.accuracy]),
      round.records.map((r) => [r.kind, r.v, r.e, r.feedback.accuracy])
    );
    while (!G.isDone(round) && G.phase(round) === 'bot') G.botStep(round);
    while (!G.isDone(copy) && G.phase(copy) === 'bot') G.botStep(copy);
    assert.deepEqual(copy.state.owner, round.state.owner);
    assert.deepEqual(copy.state.road, round.state.road);
  }
});

test('onmogelijke zetten worden geweigerd', () => {
  const round = G.createRound({ seed: 1, players: 4, seat: 0, boardType: 'official', level: 'medium' });
  const r = G.options(round);
  assert.equal(G.userMove(round, 999), null);
  const v = r.best.v;
  G.userMove(round, v);
  const far = B.EDGES.find((e) => e.a !== v && e.b !== v).i;
  assert.equal(G.userMove(round, far), null);
  assert.throws(() => E.settle(round.state, 1, B.VERTICES[v].adj[0]));
});

test('sterke computer plaatst gemiddeld beter dan makkelijke', () => {
  const avg = {};
  for (const level of G.LEVELS) {
    let sum = 0;
    let n = 0;
    for (let seed = 0; seed < 60; seed++) {
      const board = B.generate(seed, 'official');
      const state = E.emptyState();
      const order = E.draftOrder(4);
      const v = E.botSettlement(state, board, 0, level, order, 0, R.mulberry32(seed));
      sum += E.evaluateSettlements(state, board, 0, { forecast: true, order, turn: 0 }).entries.find((x) => x.v === v).accuracy;
      n++;
    }
    avg[level] = sum / n;
  }
  console.log('computerspelers:', JSON.stringify(avg));
  assert.ok(avg.hard > avg.medium && avg.medium > avg.easy, JSON.stringify(avg));
});

test('uitleg beweert niets dat niet uit de cijfers volgt', () => {
  const OT = globalThis.OT;
  const { game: G, engine: E, feedback: F } = OT;
  let checked = 0;
  for (let i = 0; i < 60; i++) {
    let n = 0;
    const rand = () => OT.rng.mulberry32(OT.rng.hash('waar', i, n++))();
    const settings = G.cleanSettings({ players: 3 + (i % 2), level: ['easy', 'medium', 'hard'][i % 3] });
    const round = G.createRound(G.newConfig(settings, rand), { style: ['balanced', 'cities', 'expand'][i % 3] });
    while (!G.isDone(round)) {
      if (G.phase(round) === 'bot') {
        G.botStep(round);
        continue;
      }
      const kind = G.phase(round);
      const result = G.options(round);
      if (kind === 'settlement') {
        for (const entry of result.entries.filter((x, k) => k % 3 === 0)) {
          const fb = F.explainSettlement({ board: round.board, result, v: entry.v });
          for (const m of fb.mistakes) {
            checked++;
            assert.ok(!/\b1 kaarten\b/.test(m.text), m.text);
            if (/Vanaf de beste plek haal je er een met/.test(m.text) && entry.expansion) {
              assert.ok(result.best.expansion.worth > entry.expansion.worth, m.text);
            }
            if (/ingepikt/.test(m.text) && entry.backup) assert.ok(result.best.backup.worth > entry.backup.worth, m.text);
            const pips = m.text.match(/(?:telt|samen) (\d+) stip(?:pen)?, (?:de beste|met de beste plek waren dat er) (\d+)/);
            if (pips) assert.ok(Number(pips[1]) < Number(pips[2]), m.text);
          }
        }
        G.userMove(round, result.entries[Math.floor(rand() * result.entries.length)].v);
      } else {
        for (const option of result.options) {
          const fb = F.explainRoad({ board: round.board, result, e: option.e, colors: round.colors, myVerts: E.settlementsOf(round.state, round.cfg.seat) });
          for (const m of fb.mistakes) {
            checked++;
            if (m.title === 'Je doel is waarschijnlijk weg') assert.ok(option.main.p < 0.5, m.text);
            if (m.key === 'road_contested') assert.ok(!fb.goods.some((x) => /nog vrij/.test(x)), 'tegenspraak: ' + m.text);
            if (/iemand ertussen/.test(m.text)) assert.ok(option.main.p < 0.8, m.text);
            if (/extra straat aan hout/.test(m.text)) assert.ok(option.main.p >= 0.8, m.text);
            if (/net iets sterker/.test(m.text)) assert.ok(result.best.main.value > option.main.value, m.text);
            if (/blijft vaker vrij/.test(m.text)) assert.ok(result.best.main.p > option.main.p, m.text);
          }
        }
        G.userMove(round, result.options[Math.floor(rand() * result.options.length)].e);
      }
    }
  }
  assert.ok(checked > 1500, 'te weinig uitleg gecontroleerd: ' + checked);
});
