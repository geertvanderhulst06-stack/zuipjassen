/* Vertaalt verschillen in score naar gewone taal: wat ging mis en waarom. */
(function (g) {
  'use strict';
  const OT = g.OT || (g.OT = {});
  const B = OT.board;
  const E = OT.engine;

  const NAME = B.RES_NAME;
  const COLOR_NAME = { red: 'rood', blue: 'blauw', white: 'wit', orange: 'oranje' };

  const MISTAKES = {
    production: {
      title: 'Te weinig productie',
      tip: 'Tel eerst de stippen van de drie tegels. Rond de 10 is degelijk, 12 of 13 is top.',
    },
    value: {
      title: 'Minder waardevolle grondstoffen',
      tip: 'Kijk per grondstof hoeveel stippen er op het hele bord liggen. Wat schaars is, is meer waard.',
    },
    mix: {
      title: 'Zwakke combinatie',
      tip: 'Mik op paren: hout met baksteen voor straten, graan met erts voor steden.',
    },
    missing: {
      title: 'Je mist grondstoffen',
      tip: 'Beoordeel je twee dorpen samen. Vul bij je tweede dorp eerst aan wat je nog niet hebt.',
    },
    numbers: {
      title: 'Slechte getalspreiding',
      tip: 'Verschillende getallen geven vaker iets. Twee keer hetzelfde getal is alles of niets.',
    },
    expansion: {
      title: 'Te weinig ruimte om te groeien',
      tip: 'Kijk twee straten vooruit: waar komt je derde dorp?',
    },
    harbor: {
      title: 'Haven niet goed benut',
      tip: 'Een 2:1-haven is alleen iets waard als je veel van die grondstof produceert.',
    },
    outlook: {
      title: 'Minder goed vooruitzicht voor dorp twee',
      tip: 'Voorspel welke plekken weg zijn voordat je weer aan de beurt bent.',
    },
    startcards: {
      title: 'Zwakke startkaarten',
      tip: 'Je startkaarten komen van je tweede dorp. Hout en baksteen betekent meteen een straat.',
    },
    road_dead: {
      title: 'Doodlopende straat',
      tip: 'Je straat moet ergens heen: kijk eerst waar nog een dorp kan komen.',
    },
    road_contested: {
      title: 'Je doel kan worden ingepikt',
      tip: 'Wijs niet naar de drukte. Kies de richting waar anderen minder snel komen.',
    },
    road_weak: {
      title: 'Zwakker doel gekozen',
      tip: 'Richt op een plek die iets toevoegt: stippen, een grondstof die je mist of een bruikbare haven.',
    },
    road_far: {
      title: 'Je doel ligt te ver',
      tip: 'Een plek op twee straten haal je veel eerder dan een plek op drie.',
    },
    time: {
      title: 'Tijd om',
      tip: 'Begin met stippen tellen, dan grondstoffen, dan ruimte. Zo beslis je sneller.',
    },
  };

  function list(words) {
    if (!words.length) return '';
    if (words.length === 1) return words[0];
    return words.slice(0, -1).join(', ') + ' en ' + words[words.length - 1];
  }

  function describe(board, v) {
    const info = B.analyze(board).vertices[v];
    const parts = info.tiles.filter((t) => t.res).map((t) => NAME[t.res] + ' (' + t.number + ')');
    if (info.tiles.some((t) => !t.res)) parts.push('de woestijn');
    const text = list(parts);
    return info.harbor ? text + ' met een ' + harborName(info.harbor) : text;
  }

  function stips(n) {
    return n === 1 ? '1 stip' : n + ' stippen';
  }

  function harborName(type) {
    return type === 'any' ? '3:1-haven' : '2:1-haven voor ' + NAME[type];
  }

  function cardList(cards) {
    const count = {};
    for (const c of cards) count[c] = (count[c] || 0) + 1;
    const words = Object.keys(count).map((c) => (count[c] > 1 ? count[c] + '× ' : '') + NAME[c]);
    return words.length ? list(words) : 'niets';
  }

  function cardUse(cards) {
    const set = new Set(cards);
    if (set.has('wood') && set.has('brick')) return 'meteen een straat';
    if (set.has('ore') && set.has('grain') && set.has('wool')) return 'meteen een ontwikkelkaart';
    return '';
  }

  function missingOf(hold) {
    return B.RESOURCES.filter((r) => !hold.byRes[r]);
  }

  function consequence(missing) {
    const notes = [];
    if (missing.includes('grain')) notes.push('zonder graan bouw je geen dorp of stad');
    if (missing.includes('ore')) notes.push('zonder erts geen stad');
    if (missing.includes('brick') || missing.includes('wood')) {
      const m = ['brick', 'wood'].filter((r) => missing.includes(r)).map((r) => NAME[r]);
      notes.push('zonder ' + list(m) + ' geen straten');
    }
    if (missing.includes('wool') && notes.length < 2) notes.push('zonder wol geen dorp of ontwikkelkaart');
    if (!notes.length) return '';
    const text = notes.join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1) + '.';
  }

  /* ---------- dorp ---------- */

  function reasonText(key, c) {
    const { board, info, chosen, best, hc, hb, pair } = c;
    const cInfo = info.vertices[chosen.v];
    const bInfo = info.vertices[best.v];

    if (key === 'production') {
      let text = pair
        ? `Je twee dorpen tellen samen ${stips(hc.pips)}, met de beste plek waren dat er ${hb.pips}.`
        : `Jouw plek telt ${stips(hc.pips)}, de beste ${hb.pips}.`;
      text += ` Per 36 worpen is dat gemiddeld ${hc.pips} ${hc.pips === 1 ? 'kaart' : 'kaarten'} in plaats van ${hb.pips}.`;
      if (cInfo.tiles.length < 3) {
        text += ` Je zit aan de kust en raakt maar ${cInfo.tiles.length === 1 ? 'één tegel' : cInfo.tiles.length + ' tegels'}.`;
      }
      if (cInfo.tiles.some((t) => !t.res)) text += ' Eén van je tegels is de woestijn, die levert nooit iets op.';
      const rare = cInfo.tiles.filter((t) => t.pips && t.pips <= 2);
      if (rare.length) text += ` De ${list(rare.map((t) => String(t.number)))} ${rare.length > 1 ? 'vallen' : 'valt'} zelden.`;
      return text;
    }

    if (key === 'value') {
      const style = c.style;
      const worth = (h, r) => h.byRes[r] * style.value[r] * info.scarcity[r];
      const gain = B.RESOURCES.slice().sort((a, b) => worth(hb, b) - worth(hc, b) - (worth(hb, a) - worth(hc, a)))[0];
      const main = B.RESOURCES.slice().sort((a, b) => hc.byRes[b] - hc.byRes[a])[0];
      let text = `De beste plek levert meer ${NAME[gain]}: ${stips(hb.byRes[gain])} tegenover ${hc.byRes[gain]} bij jou.`;
      if (info.scarcity[gain] > 1.07) text += ` ${cap(NAME[gain])} is schaars op dit bord, met ${stips(info.resPips[gain])} in totaal.`;
      const soFar = text.length;
      if (main !== gain && hc.byRes[main]) {
        if (info.scarcity[main] < 0.97) {
          text += ` Jij leunt op ${NAME[main]}. Daar ligt veel van (${stips(info.resPips[main])}), dus die ruil je lastig.`;
        } else if (style.value[main] < style.value[gain]) {
          text += ` ${cap(NAME[main])} is in de opening minder waard dan ${NAME[gain]}.`;
        }
      }
      if (text.length === soFar && info.scarcity[gain] <= 1.07 && style.value[gain] >= 0.86) text += ` ${cap(NAME[gain])} heb je in de opening hard nodig.`;
      return text;
    }

    if (key === 'mix') {
      const mine = B.RESOURCES.filter((r) => hc.byRes[r]);
      const theirs = B.RESOURCES.filter((r) => hb.byRes[r]);
      let text;
      if (mine.length < 3) {
        text = mine.length
          ? `Je raakt maar ${mine.length === 1 ? 'één soort' : 'twee soorten'}: ${list(mine.map((r) => NAME[r]))}.`
          : 'Hier produceer je niets.';
      } else {
        text = `${cap(list(mine.map((r) => NAME[r])))} vullen elkaar minder goed aan.`;
      }
      const both = (h, a, b) => h.byRes[a] && h.byRes[b];
      if (both(hb, 'grain', 'ore') && !both(hc, 'grain', 'ore')) {
        text += ' De beste plek combineert graan en erts, de basis voor steden.';
      } else if (both(hb, 'wood', 'brick') && !both(hc, 'wood', 'brick')) {
        text += ' De beste plek combineert hout en baksteen, daarmee leg je straten.';
      } else if (mine.join() !== theirs.join()) {
        text += ` De beste plek geeft ${list(theirs.map((r) => NAME[r]))}.`;
      } else {
        text += ' De beste plek geeft dezelfde soorten, maar op betere getallen.';
      }
      return text;
    }

    if (key === 'missing') {
      const mine = missingOf(hc);
      const theirs = missingOf(hb);
      if (mine.length) {
        let text = `Na twee dorpen heb je geen ${list(mine.map((r) => NAME[r]))}. ${consequence(mine)}`;
        text += theirs.length
          ? ` Met de beste plek miste je alleen ${list(theirs.map((r) => NAME[r]))}.`
          : ' Met de beste plek had je alle vijf.';
        return text;
      }
      const weak = [['wood', 'brick'], ['grain', 'ore']].find(
        (p) => Math.min(hb.byRes[p[0]], hb.byRes[p[1]]) > Math.min(hc.byRes[p[0]], hc.byRes[p[1]])
      );
      if (weak) {
        return `Met ${stips(hc.byRes[weak[0]])} ${NAME[weak[0]]} en ${stips(hc.byRes[weak[1]])} ${NAME[weak[1]]} heb je dat paar zwakker dan bij de beste plek (${hb.byRes[weak[0]]} en ${hb.byRes[weak[1]]}).`;
      }
      return 'De beste plek verdeelt je grondstoffen beter over je twee dorpen.';
    }

    if (key === 'startcards') {
      const mine = E.startCards(board, chosen.v);
      const theirs = E.startCards(board, best.v);
      const use = cardUse(theirs);
      return `Je begint met ${cardList(mine)}${cardUse(mine) ? '' : ', daar kun je niet direct mee bouwen'}. Op de beste plek had je ${cardList(theirs)} gekregen${use ? ': ' + use : ', waarmee je sneller iets kunt bouwen'}.`;
    }

    if (key === 'numbers') {
      const doubles = Object.keys(hc.numbers).filter((n) => hc.numbers[n] > 1);
      let text = '';
      if (doubles.length) {
        const n = doubles[0];
        text = `Je hebt ${hc.numbers[n]}× de ${n}. Valt die niet, dan krijg je daar niets. `;
      }
      const what = pair ? 'je opening' : 'je dorp';
      if (hb.cover > hc.cover) {
        text += `Bij ${hc.cover} van de 36 worpen levert ${what} iets op, met de beste plek bij ${hb.cover}.`;
      } else {
        text += `Je hebt ${hc.distinct} verschillende getallen, de beste plek ${hb.distinct}. Met meer verschillende getallen sta je minder vaak lang droog.`;
      }
      return text;
    }

    if (key === 'expansion') {
      const mine = chosen.expansion;
      const theirs = best.expansion;
      if (!mine) {
        let text = 'Binnen drie straten is hier geen vrije plek meer: je zit vast.';
        if (theirs) text += ` Vanaf de beste plek haal je er een met ${stips(theirs.pips)} op ${theirs.d} straten.`;
        return text;
      }
      if (theirs && theirs.worth > mine.worth) {
        return `Je beste vervolgplek heeft ${stips(mine.pips)} en ligt ${mine.d} straten ver. Vanaf de beste plek haal je er een met ${stips(theirs.pips)} op ${theirs.d} straten.`;
      }
      const a = chosen.backup;
      const b = best.backup;
      if (b && (!a || b.worth > a.worth)) {
        const have = a ? `heeft je uitwijkplek ${stips(a.pips)} op ${a.d} straten` : 'heb je geen uitwijkplek';
        return `Wordt je eerste vervolgplek ingepikt, dan ${have}. Bij de beste plek is dat ${stips(b.pips)} op ${b.d} straten.`;
      }
      return 'Vanaf de beste plek kun je net wat vrijer doorbouwen.';
    }

    if (key === 'harbor') {
      const type = cInfo.harbor;
      if (type && type !== 'any' && hc.byRes[type] < 4) {
        return `Je staat aan de ${harborName(type)}, maar je produceert daar weinig van (${stips(hc.byRes[type])}). De kust kost je wel tegels.`;
      }
      if (bInfo.harbor) {
        const t = bInfo.harbor;
        const extra = t !== 'any' && hb.byRes[t] ? ` en je produceert daar ${stips(hb.byRes[t])} ${NAME[t]}` : '';
        return `De beste plek ligt aan een ${harborName(t)}${extra}. Zo ruil je overschotten goedkoper.`;
      }
      if (pair) {
        const owned = c.prev.map((v) => info.vertices[v].harbor).find((t) => t && t !== 'any' && hb.byRes[t] > hc.byRes[t]);
        if (owned) {
          return `Je eerste dorp heeft al een ${harborName(owned)}. Met de beste plek produceer je daar meer voor: ${stips(hb.byRes[owned])} ${NAME[owned]} in plaats van ${hc.byRes[owned]}.`;
        }
      }
      return 'Vanaf de beste plek heb je een haven binnen bereik die beter bij je productie past.';
    }

    if (key === 'outlook') {
      const mine = chosen.forecast;
      const theirs = best.forecast;
      if (mine.v === theirs.v) {
        return `In beide gevallen blijft voor je tweede dorp waarschijnlijk deze plek over: ${describe(board, mine.v)}. Die vult de beste plek beter aan dan jouw dorp.`;
      }
      return `Na jouw dorp is voor je tweede dorp waarschijnlijk dit het beste dat overblijft: ${describe(board, mine.v)}. Na de beste keuze is dat: ${describe(board, theirs.v)}. Dat laatste vormt met de beste plek een sterker paar.`;
    }
    return '';
  }

  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function goodsFor(c, limit) {
    const { info, chosen, hc, pair } = c;
    const goods = [];
    const p = chosen.parts;
    if (p.P >= (pair ? 0.8 : 0.78)) goods.push(`Sterke productie: ${stips(hc.pips)}${pair ? ' over twee dorpen' : ''}.`);
    if (pair && hc.kinds === 5) goods.push('Je hebt alle vijf grondstoffen in huis.');
    if (!pair && hc.kinds === 3) goods.push(`Drie verschillende grondstoffen: ${list(B.RESOURCES.filter((r) => hc.byRes[r]).map((r) => NAME[r]))}.`);
    if (hc.byRes.grain >= 3 && hc.byRes.ore >= 3) goods.push('Graan en erts samen, goed voor steden.');
    if (hc.byRes.wood >= 3 && hc.byRes.brick >= 3) goods.push('Hout en baksteen samen, goed voor straten.');
    if (pair && cardUse(E.startCards(c.board, chosen.v))) goods.push(`Je startkaarten geven je ${cardUse(E.startCards(c.board, chosen.v))}.`);
    if (p.N >= 0.9) goods.push(`Mooie getalspreiding: raak bij ${hc.cover} van de 36 worpen.`);
    if (info.vertices[chosen.v].harbor && p.H >= 0.6) goods.push(`Handige ${harborName(info.vertices[chosen.v].harbor)}.`);
    if (p.U >= 0.9) goods.push('Genoeg ruimte om verder te bouwen.');
    return goods.slice(0, limit);
  }

  function breakdown(c, lambda) {
    const { info, chosen, best, hc, hb, pair } = c;
    const harbor = (v, parts) => {
      const types = c.prev.concat(v).map((u) => info.vertices[u].harbor).filter(Boolean);
      if (!types.length) return parts.H > 0 ? 'in de buurt' : 'geen';
      return types.map((t) => (t === 'any' ? '3:1' : '2:1 ' + NAME[t])).join(', ');
    };
    const kinds = (h) => {
      const have = B.RESOURCES.filter((r) => h.byRes[r]).map((r) => NAME[r]);
      if (!pair) return have.join(', ') || 'niets';
      const miss = missingOf(h).map((r) => NAME[r]);
      if (!miss.length) return 'alle vijf';
      return miss.length <= 2 ? 'mist ' + miss.join(', ') : have.join(', ');
    };
    const row = (key, label, you, top, youText, bestText) => ({
      key,
      label,
      you: Math.round(you * 100),
      best: Math.round(top * 100),
      youText,
      bestText,
    });
    const a = chosen.parts;
    const b = best.parts;
    const exp = (e) => (e.expansion ? 'plek met ' + e.expansion.pips : 'geen plek');
    const rows = [
      row('P', 'Productie', a.P, b.P, stips(hc.pips), stips(hb.pips)),
      row('V', 'Waarde', a.V, b.V, Math.round(a.V * 100) + ' punten', Math.round(b.V * 100) + ' punten'),
      row('C', pair ? 'Aanvulling' : 'Combinatie', a.C, b.C, kinds(hc), kinds(hb)),
      row('U', 'Uitbreiden', a.U, b.U, exp(chosen), exp(best)),
      row('N', 'Getallen', a.N, b.N, hc.cover + ' van 36', hb.cover + ' van 36'),
      row('H', 'Haven', a.H, b.H, harbor(chosen.v, a), harbor(best.v, b)),
    ];
    if (lambda && chosen.forecast && best.forecast) {
      rows.push(
        row('F', 'Vooruitzicht', chosen.forecast.score / 100, best.forecast.score / 100, Math.round(chosen.forecast.score) + ' punten', Math.round(best.forecast.score) + ' punten')
      );
    }
    return rows;
  }

  function grade(acc) {
    if (acc >= 95) return { label: 'Topzet', tone: 'good' };
    if (acc >= 85) return { label: 'Sterk', tone: 'good' };
    if (acc >= 70) return { label: 'Goed', tone: 'good' };
    if (acc >= 50) return { label: 'Kan beter', tone: 'mid' };
    if (acc >= 25) return { label: 'Zwak', tone: 'bad' };
    return { label: 'Misser', tone: 'bad' };
  }

  function verdict(acc, thing) {
    if (acc >= 95) return `Vrijwel even goed als de beste ${thing}`;
    if (acc >= 85) return `Heel dicht bij de beste ${thing}`;
    if (acc >= 70) return 'Goed, maar er zat meer in';
    if (acc >= 50) return `Er was een betere ${thing}`;
    if (acc >= 25) return `Er was een duidelijk betere ${thing}`;
    return 'Hier liet je veel liggen';
  }

  function explainSettlement(args) {
    const { board, result, v } = args;
    const chosen = result.entries.find((e) => e.v === v);
    const best = result.best;
    const info = B.analyze(board);
    const style = E.STYLES[result.style];
    const prev = result.prev;
    const pair = prev.length > 0;
    const c = {
      board,
      info,
      style,
      chosen,
      best,
      pair,
      prev,
      hc: E.holdings(board, prev.concat(chosen.v)),
      hb: E.holdings(board, prev.concat(best.v)),
    };
    const accuracy = chosen.accuracy;
    const isBest = chosen.v === best.v || accuracy === 100;
    const lambda = result.lambda;
    const w = style.weights;
    const keep = chosen.forecast ? 1 - lambda : 1;
    const gap = (k) => w[k] * (best.parts[k] - chosen.parts[k]) * 100 * keep;

    const candidates = [
      { key: 'production', gap: gap('P') },
      { key: 'value', gap: gap('V') },
      { key: pair ? 'missing' : 'mix', gap: gap('C') },
      { key: 'expansion', gap: gap('U') },
      { key: 'numbers', gap: gap('N') },
      { key: 'harbor', gap: gap('H') },
    ];
    if (lambda && chosen.forecast && best.forecast) {
      candidates.push({ key: 'outlook', gap: lambda * (best.forecast.score - chosen.forecast.score) });
    }
    if (pair && E.startCardValue(board, best.v) - E.startCardValue(board, chosen.v) > 0.25) {
      const mixGap = candidates.find((x) => x.key === 'missing');
      const own = w.C * 0.15 * (E.startCardValue(board, best.v) - E.startCardValue(board, chosen.v)) * 100;
      mixGap.gap -= own;
      candidates.push({ key: 'startcards', gap: own });
    }
    candidates.sort((a, b) => b.gap - a.gap);

    let reasons = [];
    if (!isBest) {
      const limit = accuracy >= 95 ? 1 : accuracy >= 80 ? 2 : 3;
      reasons = candidates.filter((x) => x.gap >= 0.8).slice(0, limit);
      if (!reasons.length && candidates[0].gap > 0) reasons = candidates.slice(0, 1);
    }
    const shown = reasons.map((x) => ({ key: x.key, title: MISTAKES[x.key].title, text: reasonText(x.key, c) }));

    let headline;
    if (isBest) headline = chosen.v === best.v ? 'Dit is de beste plek op het bord' : 'Even sterk als de beste plek';
    else headline = verdict(accuracy, 'plek');

    const main = !isBest && accuracy < 95 && shown.length ? shown[0].key : null;
    const sure = goodsFor(c, isBest ? 3 : 2);

    return {
      kind: 'settlement',
      accuracy,
      grade: grade(accuracy),
      isBest,
      headline,
      mistakes: shown,
      goods: sure,
      tip: main ? MISTAKES[main].tip : null,
      main,
      rows: breakdown(c, lambda),
      bestWhy: isBest ? '' : bestSummary(c),
    };
  }

  function bestSummary(c) {
    const { hc, hb } = c;
    const plus = [];
    if (hb.pips > hc.pips) plus.push(`${stips(hb.pips - hc.pips)} meer`);
    if (hb.kinds > hc.kinds) plus.push(`${hb.kinds - hc.kinds === 1 ? 'een extra grondstof' : hb.kinds - hc.kinds + ' extra grondstoffen'}`);
    if (hb.cover > hc.cover + 1) plus.push('vaker opbrengst');
    if (!plus.length) return 'Net iets sterker over het geheel.';
    return cap(list(plus)) + '.';
  }

  /* ---------- straat ---------- */

  function direction(from, to) {
    const a = B.VERTICES[from];
    const b = B.VERTICES[to];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dx) < 5) return dy < 0 ? 'omhoog' : 'omlaag';
    if (dy < 0) return dx > 0 ? 'rechtsboven' : 'linksboven';
    return dx > 0 ? 'rechtsonder' : 'linksonder';
  }

  const pct = (p) => Math.round(p * 100) + '%';

  /* Twee richtingen die dicht bij elkaar liggen: noem wat echt het verschil maakt. */
  function smallDifference(board, best, chosen) {
    const a = chosen.main;
    const b = best.main;
    const there = direction(best.from, best.to);
    const second = best.targets[1];
    const mySecond = chosen.targets[1];
    const gains = [
      {
        size: (b.worth - a.worth),
        text:
          b.value > a.value + 0.5
            ? `Het scheelt weinig, maar het doel ${there} is net iets sterker: ${describe(board, b.v)}. Dat van jou is ${describe(board, a.v)}.`
            : b.p > a.p + 0.005
              ? `Het scheelt weinig, maar het doel ${there} blijft vaker vrij: ${pct(b.p)} tegen ${pct(a.p)}.`
              : `Het scheelt weinig, maar het doel ${there} haal je net iets makkelijker.`,
      },
      {
        size: 0.2 * ((second ? second.worth : 0) - (mySecond ? mySecond.worth : 0)),
        text: second
          ? `Je doelen zijn ongeveer even goed, maar ${there} heb je een betere uitwijkplek: ${describe(board, second.v)}.`
          : '',
      },
    ].filter((x) => x.text);
    gains.sort((x, y) => y.size - x.size);
    return gains[0].text;
  }

  function explainRoad(args) {
    const { board, result, e, colors, myVerts } = args;
    const chosen = result.options.find((o) => o.e === e);
    const best = result.best;
    const info = B.analyze(board);
    const accuracy = chosen.accuracy;
    const isBest = chosen.e === best.e || accuracy === 100;
    const a = chosen.main;
    const b = best.main;
    const mine = E.holdings(board, myVerts);
    const fresh = (v) => {
      const h = E.holdings(board, [v]);
      return B.RESOURCES.filter((r) => h.byRes[r] && !mine.byRes[r]);
    };
    const reasons = [];
    const add = (key, gap, text, title) => reasons.push({ key, gap, title: title || MISTAKES[key].title, text });

    if (!isBest) {
      if (!a) {
        add('road_dead', 100, 'In deze richting kun je geen dorp meer bouwen: elke plek binnen drie straten is bezet of te dicht bij een ander dorp.');
      } else if (b) {
        if (b.p - a.p > 0.12) {
          let text = `Je doel in deze richting is ${describe(board, a.v)}. De kans dat die plek na de opening nog vrij is, schat de app op ${pct(a.p)}. Voor het doel ${direction(best.from, best.to)} is dat ${pct(b.p)}.`;
          if (a.rival) text += ` ${cap(COLOR_NAME[colors[a.rival.player]])} zit er met een straat dichtbij.`;
          add('road_contested', (b.p - a.p) * b.value, text, a.p < 0.5 ? 'Je doel is waarschijnlijk weg' : undefined);
        }
        if (b.value - a.value > 4) {
          const have = E.holdings(board, [a.v]).pips;
          const could = E.holdings(board, [b.v]).pips;
          let text = `Hier werk je toe naar ${describe(board, a.v)}: ${stips(have)}. ${cap(direction(best.from, best.to))} kun je naar ${describe(board, b.v)}: ${stips(could)}.`;
          const extra = fresh(b.v).filter((r) => !fresh(a.v).includes(r));
          if (extra.length) text += ` Daar haal je ${list(extra.map((r) => NAME[r]))} bij, dat je nog niet hebt.`;
          else if (info.vertices[b.v].harbor && !info.vertices[a.v].harbor) text += ` Je krijgt daar ook een ${harborName(info.vertices[b.v].harbor)}.`;
          else if (could <= have) text += ' Die grondstoffen zijn op dit bord meer waard.';
          add('road_weak', (b.value - a.value) * b.p, text);
        }
        if (a.d > b.d) {
          const why = a.p < 0.8 ? 'Tot die tijd kan iemand ertussen komen.' : 'Dat kost je een extra straat aan hout en baksteen, dus ook tijd.';
          add('road_far', 0.4 * a.value * a.p, `Je doel ligt ${a.d} straten ver, in de beste richting maar ${b.d}. ${why}`);
        }
        if (!reasons.length) add('road_weak', 1, smallDifference(board, best, chosen));
      }
    }
    reasons.sort((x, y) => y.gap - x.gap);
    const shown = reasons.slice(0, accuracy >= 95 ? 1 : 2);

    const goods = [];
    if (a) {
      if (a.p >= 0.8 && !shown.some((r) => r.key === 'road_contested')) goods.push(`Je doel is waarschijnlijk nog vrij als je er aankomt (${pct(a.p)}).`);
      const f = fresh(a.v);
      if (f.length) goods.push(`Je werkt toe naar ${list(f.map((r) => NAME[r]))}, dat je nog niet hebt.`);
      const t = info.vertices[a.v].harbor;
      if (t && (t === 'any' || mine.byRes[t] >= 4)) goods.push(`Je loopt naar een ${harborName(t)} die je kunt gebruiken.`);
    }

    let headline;
    if (!best.main) headline = 'Hier valt niets te winnen: alle richtingen lopen dood';
    else if (isBest) headline = 'Dit is de beste richting';
    else headline = verdict(accuracy, 'richting');

    const main = !isBest && accuracy < 95 && shown.length ? shown[0].key : null;
    return {
      kind: 'road',
      accuracy,
      grade: grade(accuracy),
      isBest,
      headline,
      mistakes: shown.map((r) => ({ key: r.key, title: r.title, text: r.text })),
      goods: goods.slice(0, 2),
      tip: main ? MISTAKES[main].tip : null,
      main,
      options: result.options.map((o) => ({
        e: o.e,
        direction: direction(o.from, o.to),
        accuracy: o.accuracy,
        target: o.main ? o.main.v : null,
        chance: o.main ? o.main.p : 0,
        distance: o.main ? o.main.d : 0,
      })),
    };
  }

  OT.feedback = { MISTAKES, explainSettlement, explainRoad, describe, harborName, direction, grade, list, stips };
})(typeof globalThis !== 'undefined' ? globalThis : window);
