"""
Schermtest met Playwright: klikt door de app zoals een gebruiker en controleert wat er gebeurt.

Draaien vanuit de hoofdmap van de repo:
    python3 -m http.server 8765 &
    python3 openingstrainer/tests/schermtest.py

Optioneel: AXE=/pad/naar/axe.min.js voor een toegankelijkheidscontrole.
"""
import json
import os
import random
import re

from playwright.sync_api import sync_playwright

URL = os.environ.get('URL', 'http://localhost:8765/openingstrainer/')
SHOTS = os.environ.get('SHOTS', '/tmp/openingstrainer-shots')
AXE = os.environ.get('AXE', '')
KEY = 'openingstrainer.v1'
os.makedirs(SHOTS, exist_ok=True)

fails = []
count = [0]


def check(name, cond, extra=''):
    count[0] += 1
    if not cond:
        fails.append(name)
        print('FOUT ', name, extra)


def new_page(browser, w=390, h=844, touch=True, motion='reduce', stored=None, clock=False, init=None):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, has_touch=touch,
                              is_mobile=touch and w < 700, locale='nl-NL', reduced_motion=motion)
    if stored is not None:
        raw = stored if isinstance(stored, str) else json.dumps(stored)
        ctx.add_init_script(
            "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded','1');"
            f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(raw)}); }}")
    if init:
        ctx.add_init_script(init)
    page = ctx.new_page()
    if clock:
        page.clock.install()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') else None)
    page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
    return ctx, page, errors


def view(page):
    return page.evaluate('document.body.dataset.view')


def wait_view(page, *names, timeout=15000):
    page.wait_for_function('v => v.includes(document.body.dataset.view)', arg=list(names), timeout=timeout)


def state(page, expr):
    return page.evaluate('() => { const s = OT.app.state; return ' + expr + '; }')


def stored(page):
    return page.evaluate(f'JSON.parse(localStorage.getItem({json.dumps(KEY)}))')


def hot_ids(page):
    return page.eval_on_selector_all('#board [data-layer=hits] [data-id]', 'els => els.map(e => +e.dataset.id)')


def tap_hot(page, spot, touch):
    box = page.locator(f'#board [data-layer=hits] [data-id="{spot}"] circle.area').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    if touch:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.click(x, y)


def click(page, action):
    page.locator(f'[data-action="{action}"]:visible').first.click()


def to_my_turn(page):
    wait_view(page, 'bot', 'settlement', 'road', 'feedback', 'done')
    if view(page) == 'bot':
        wait_view(page, 'settlement', 'road', 'done')


def play_move(page, rng, touch):
    spot = rng.choice(hot_ids(page))
    page.evaluate('window.scrollTo(0, 0)')
    tap_hot(page, spot, touch)
    check('tik kiest het bedoelde punt', state(page, 's.selected') == spot, (spot, state(page, 's.selected')))
    check('bevestigknop wordt actief', page.locator('[data-action=confirm]').is_enabled())
    click(page, 'confirm')


def play_round(page, rng, touch=True, shots=None):
    moves = 0
    for _ in range(40):
        v = view(page)
        if v == 'done':
            return moves
        if v == 'bot':
            to_my_turn(page)
        elif v in ('settlement', 'road'):
            if shots and v == 'settlement' and moves >= 2:
                page.screenshot(path=f'{SHOTS}/{shots}-tweede-dorp.png')
            play_move(page, rng, touch)
            moves += 1
        elif v == 'feedback':
            score = page.locator('.score-num').inner_text()
            check('feedback toont een percentage', re.match(r'^\d{1,3}\s*%$', score.strip()) is not None, score)
            head = page.locator('.score h2').inner_text()
            check('feedback heeft een kop', len(head) > 5, head)
            rec = state(page, 's.round.records[s.ack].feedback')
            if rec['accuracy'] < 95:
                check('bij een mindere zet staat uitgelegd wat misging',
                      len(rec['mistakes']) >= 1 and page.locator('.issues li').count() >= 1, rec)
                check('bij een mindere zet staat er een tip', page.locator('.tip').count() == 1)
            if shots:
                kind = state(page, 's.round.records[s.ack].kind')
                page.screenshot(path=f'{SHOTS}/{shots}-feedback-{kind}-{moves}.png')
            click(page, 'next')
    check('ronde komt tot een einde', False, view(page))
    return moves


def overflow(page):
    return page.evaluate('''() => {
      const w = document.documentElement.clientWidth;
      const bad = [];
      for (const el of document.querySelectorAll('.app *, dialog[open] *')) {
        if (el.closest('svg') || el.closest('.sr') || el.classList.contains('sr')) continue;
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > w + 1 || r.left < -1)) bad.push(el.tagName + '.' + el.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
      }
      return { scroll: document.documentElement.scrollWidth, w, bad: bad.slice(0, 5) };
    }''')


def small_targets(page):
    return page.evaluate('''() => {
      const root = document.querySelector('dialog[open]') || document.querySelector('.app');
      return [...root.querySelectorAll('button, summary, input')].filter((el) => {
        if (el.type === 'radio') return false;
        const r = el.getBoundingClientRect();
        if (!r.width) return false;
        if (el.classList.contains('column')) return false;
        return r.height < 38 || r.width < 38;
      }).map((el) => el.outerHTML.slice(0, 90));
    }''')


def clipped_text(page):
    return page.evaluate('''() => {
      const root = document.querySelector('dialog[open]') || document.querySelector('.app');
      return [...root.querySelectorAll('h1, h2, h3, button, .chip, .val, .segmented span, .tile, dt, .btn')].filter((el) => {
        if (el.closest('svg') || !el.getBoundingClientRect().width) return false;
        return el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible';
      }).map((el) => el.tagName + ' ' + el.textContent.trim().slice(0, 40));
    }''')


def axe(page, label):
    if not AXE:
        return
    if not page.evaluate('!!window.axe'):
        page.add_script_tag(path=AXE)
    result = page.evaluate('''async () => (await axe.run(document, { rules: { region: { enabled: false } } })).violations
        .map(v => v.id + ' (' + v.impact + '): ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | '))''')
    check('toegankelijkheid ' + label, not result, result)


with sync_playwright() as p:
    browser = p.chromium.launch()

    # ---------- 1. volledige rondes op telefoon, reeks en reset ----------
    rng = random.Random(7)
    ctx, page, errors = new_page(browser)
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    check('titel', page.title() == 'Openingstrainer')
    check('lege reeks toont streepjes', page.locator('#stat-all').inner_text() == '–')
    click(page, 'reset')
    check('lege reeks resetten opent geen venster', not page.locator('#confirm').evaluate('d => d.open'))
    to_my_turn(page)
    axe(page, 'plaatsen')
    total = play_round(page, rng, shots='tel')
    check('vier zetten in een ronde', total == 4, total)
    page.screenshot(path=f'{SHOTS}/tel-klaar.png', full_page=True)
    axe(page, 'overzicht')
    data = stored(page)['data']['current']['moves']
    check('vier zetten in de reeks', len(data) == 4, data)
    want = lambda ms: f"{int(sum(m['a'] for m in ms) / len(ms) + 0.5)}%"
    check('totaal klopt', page.locator('#stat-all').inner_text() == want(data), (page.locator('#stat-all').inner_text(), data))
    check('dorpen klopt', page.locator('#stat-s').inner_text() == want([m for m in data if m['k'] == 's']))
    check('straten klopt', page.locator('#stat-r').inner_text() == want([m for m in data if m['k'] == 'r']))
    check('overzicht toont vier zetten', page.locator('.moves button').count() == 4)

    # terugkijken
    page.locator('.moves button').nth(0).click()
    check('terugkijken opent feedback', view(page) == 'review')
    page.screenshot(path=f'{SHOTS}/tel-terugkijken.png')
    click(page, 'heat')
    check('alle scores verschijnen', page.locator('#board .heat').count() > 20, page.locator('#board .heat').count())
    page.screenshot(path=f'{SHOTS}/tel-alle-scores.png')
    other = [i for i in hot_ids(page) if i != state(page, 's.round.records[0].v')][5]
    page.evaluate('window.scrollTo(0, 0)')
    tap_hot(page, other, True)
    check('ander punt aantikken vergelijkt', page.locator('.what-if').count() == 1)
    page.screenshot(path=f'{SHOTS}/tel-vergelijken.png', full_page=True)
    axe(page, 'vergelijken')
    click(page, 'clear-compare')
    check('vergelijking sluit', page.locator('.what-if').count() == 0)
    click(page, 'review-next')
    check('volgende zet is de straat', page.locator('.directions li').count() >= 2)
    page.locator('.directions button').nth(1).click()
    page.screenshot(path=f'{SHOTS}/tel-straat-vergelijken.png', full_page=True)
    click(page, 'close-review')
    check('terug naar overzicht', view(page) == 'done')

    # zelfde bord telt niet mee
    code = state(page, 's.round.code')
    click(page, 'again')
    to_my_turn(page)
    check('zelfde bord houdt de code', state(page, 's.round.code') == code)
    check('oefenbord is gemarkeerd', page.locator('.badge').count() == 1)
    play_round(page, rng)
    check('oefenbord telt niet mee', len(stored(page)['data']['current']['moves']) == 4)

    click(page, 'new')
    to_my_turn(page)
    check('nieuw bord is anders', state(page, 's.round.code') != code)
    play_round(page, rng)
    check('tweede bord telt mee', len(stored(page)['data']['current']['moves']) == 8)

    # statistiek
    click(page, 'stats')
    check('statistiek opent', page.locator('#sheet').evaluate('d => d.open'))
    check('grafiek heeft twee borden', page.locator('.column').count() == 2)
    page.locator('.column').nth(0).click()
    check('kolom geeft uitleg', page.locator('#chart-tip').inner_text().startswith('Bord 1:'))
    page.locator('details summary').click()
    check('tabel toont borden', page.locator('details tbody tr').count() == 2)
    page.screenshot(path=f'{SHOTS}/tel-reeks.png')
    axe(page, 'reeks')
    check('niets loopt buiten beeld in reeks', not overflow(page)['bad'], overflow(page))
    page.locator('#sheet [data-action=close]').click()

    # reset
    before = stored(page)['data']['current']['moves']
    click(page, 'reset')
    check('reset vraagt bevestiging', page.locator('#confirm').evaluate('d => d.open'))
    page.screenshot(path=f'{SHOTS}/tel-reset-vraag.png')
    axe(page, 'bevestigen')
    click(page, 'reset-no')
    check('annuleren bewaart de reeks', stored(page)['data']['current']['moves'] == before)
    click(page, 'reset')
    page.keyboard.press('Escape')
    check('escape annuleert ook', stored(page)['data']['current']['moves'] == before)
    click(page, 'reset')
    click(page, 'reset-yes')
    after = stored(page)['data']
    check('reset leegt de reeks', after['current']['moves'] == [] and page.locator('#stat-all').inner_text() == '–')
    check('vorige reeks bewaard', after['previous']['all']['n'] == 8, after['previous'])
    check('beste reeks pas vanaf twaalf zetten', after['best'] is None)
    click(page, 'stats')
    check('vorige reeks zichtbaar', 'Vorige reeks' in page.locator('#sheet-body').inner_text())
    check('lege reeks heeft uitleg', page.locator('.empty').count() == 1)
    page.locator('#sheet [data-action=close]').click()
    check('geen fouten in ronde 1', not errors, errors)
    ctx.close()

    # ---------- 2. instellingen ----------
    ctx, page, errors = new_page(browser)
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    to_my_turn(page)
    click(page, 'settings')
    page.screenshot(path=f'{SHOTS}/tel-instellingen.png')
    axe(page, 'instellingen')
    check('niets loopt buiten beeld in instellingen', not overflow(page)['bad'], overflow(page))

    def choose(name, value):
        page.locator(f'input[name="{name}"][value="{value}"]').check(force=True)

    choose('seat', '3')
    choose('players', '3')
    check('vierde plek uit bij drie spelers', page.locator('input[name=seat][value="3"]').is_disabled())
    check('plek valt terug op willekeurig', page.locator('input[name=seat][value=random]').is_checked())
    choose('boardType', 'beginner')
    choose('level', 'hard')
    choose('feedback', 'end')
    choose('pips', 'false')
    choose('style', 'cities')
    page.locator('#sheet [data-action=close]').click()
    to_my_turn(page)
    check('nieuwe instellingen gelden direct zonder zetten',
          state(page, 's.round.cfg.players') == 3 and state(page, 's.round.cfg.boardType') == 'beginner'
          and state(page, 's.round.cfg.level') == 'hard' and state(page, 's.round.style') == 'cities')
    check('zes beurten bij drie spelers', page.locator('#turns li').count() == 6)
    check('stippen uit', page.locator('#board .token circle[r="2.2"]').count() == 0)
    total = play_round(page, rng)
    check('na de opening: vier zetten zonder tussenfeedback', total == 4 and view(page) == 'done', (total, view(page)))
    page.screenshot(path=f'{SHOTS}/tel-klaar-einde.png', full_page=True)
    check('instellingen onthouden', stored(page)['settings']['players'] == 3)

    # snelvuur
    click(page, 'settings')
    choose('quick', 'true')
    choose('feedback', 'each')
    choose('pips', 'true')
    page.locator('#sheet [data-action=close]').click()
    click(page, 'new')
    to_my_turn(page)
    total = play_round(page, rng)
    check('snelvuur: een dorp en een straat', total == 2, total)
    check('snelvuur toont geen startkaarten', 'startkaarten' not in page.locator('#detail').inner_text().lower())

    # wijzigen tijdens een bord: melding en knop
    click(page, 'new')
    to_my_turn(page)
    play_move(page, rng, True)
    old = state(page, 's.round.code')
    click(page, 'settings')
    choose('boardType', 'random')
    check('melding dat het lopende bord oud blijft', page.locator('.notice').count() == 1)
    click(page, 'new-now')
    check('nu een nieuw bord', state(page, 's.round.code') != old and state(page, 's.round.cfg.boardType') == 'random')

    # bordcode
    click(page, 'settings')
    page.locator('#code-input').fill('zzz')
    page.locator('#code-form button').click()
    check('foute code geeft melding', 'klopt niet' in page.locator('#toast').inner_text())
    check('venster blijft open bij foute code', page.locator('#sheet').evaluate('d => d.open'))
    page.locator('#code-input').fill(old.lower())
    page.locator('#code-form button').click()
    check('code openen geeft hetzelfde bord', state(page, 's.round.code') == old, (state(page, 's.round.code'), old))
    check('gespeeld bord is oefenen', state(page, 's.round.practice') is True)

    # uitleg
    click(page, 'help')
    page.screenshot(path=f'{SHOTS}/tel-uitleg.png')
    axe(page, 'uitleg')
    check('niets loopt buiten beeld in uitleg', not overflow(page)['bad'], overflow(page))
    check('maker vermeld', 'Geert van der Hulst' in page.locator('#sheet-body').inner_text())
    page.keyboard.press('Escape')
    check('escape sluit uitleg', not page.locator('#sheet').evaluate('d => d.open'))
    check('geen fouten bij instellingen', not errors, errors)
    ctx.close()

    # ---------- 3. herladen, deellink, kapotte of geblokkeerde opslag ----------
    ctx, page, errors = new_page(browser, stored={'settings': {'seat': 2}})
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    to_my_turn(page)
    play_move(page, rng, True)
    snap = state(page, '[s.round.code, s.round.records.length, s.ack, JSON.stringify(s.round.state.placements), document.body.dataset.view]')
    page.reload()
    page.wait_for_load_state('networkidle')
    again = state(page, '[s.round.code, s.round.records.length, s.ack, JSON.stringify(s.round.state.placements), document.body.dataset.view]')
    check('herladen houdt ronde en feedback', snap == again, (snap, again))
    check('herladen telt niet dubbel', len(stored(page)['data']['current']['moves']) == 1)
    code = snap[0]
    check('geen fouten bij herladen', not errors, errors)
    ctx.close()

    ctx, page, errors = new_page(browser)
    page.goto(URL + '#bord=' + code)
    page.wait_for_load_state('networkidle')
    check('deellink opent hetzelfde bord', state(page, 's.round.code') == code)
    check('code verdwijnt uit de adresbalk', '#' not in page.url, page.url)
    page.goto(URL + '#bord=00000000')
    page.wait_for_timeout(400)
    check('tweede link in zelfde tab werkt', state(page, 's.round.code') == '00000000', state(page, 's.round.code'))
    ctx.close()

    for label, junk in [('onzin', '{{{niet geldig'), ('vreemd', {'settings': {'players': 99, 'timer': 'x', 'seat': -4}, 'data': {'current': {'moves': [{'k': 'q'}, None]}}, 'round': {'code': '!!!', 'choices': 5}, 'ack': 'a'}),
                        ('verkeerde zetten', {'round': {'code': '00000000', 'choices': [[9999, 0]]}})]:
        ctx, page, errors = new_page(browser, stored=junk)
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        to_my_turn(page)
        check(f'start ondanks {label} in opslag', view(page) in ('settlement', 'road') and not errors, errors)
        ctx.close()

    ctx, page, errors = new_page(browser, init="Storage.prototype.getItem = Storage.prototype.setItem = function () { throw new Error('geblokkeerd'); };")
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    to_my_turn(page)
    play_round(page, rng)
    check('werkt zonder opslag', view(page) == 'done' and not errors, errors)
    ctx.close()

    # ---------- 4. bedenktijd ----------
    ctx, page, errors = new_page(browser, stored={'settings': {'seat': 0, 'timer': 30}}, clock=True)
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    check('klok zichtbaar', page.locator('#clock').is_visible())
    page.clock.run_for(5000)
    check('klok loopt', page.locator('#clock-text').inner_text() in ('0:25', '0:24'), page.locator('#clock-text').inner_text())
    click(page, 'help')
    page.clock.run_for(40000)
    page.locator('#sheet [data-action=close]').click()
    check('klok pauzeert in een venster', view(page) == 'settlement', view(page))
    page.clock.run_for(20500)
    page.screenshot(path=f'{SHOTS}/tel-klok.png')
    page.clock.run_for(8000)
    check('tijd om geeft feedback', view(page) == 'feedback' and page.locator('.score h2').inner_text() == 'Tijd om', view(page))
    check('tijd om scoort nul', stored(page)['data']['current']['moves'][0]['a'] == 0)
    page.screenshot(path=f'{SHOTS}/tel-tijd-om.png', full_page=True)
    click(page, 'next')
    spot = hot_ids(page)[0]
    tap_hot(page, spot, True)
    page.clock.run_for(31000)
    check('gekozen straat wordt bij tijd om bevestigd', view(page) == 'feedback' and state(page, 's.round.records[1].e') == spot and state(page, 's.round.records[1].timedOut') is False)
    check('geen fouten met klok', not errors, errors)
    ctx.close()

    # ---------- 5. animatie, overslaan ----------
    ctx, page, errors = new_page(browser, motion='no-preference', stored={'settings': {'seat': 3}})
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    check('computer is aan zet', view(page) == 'bot')
    page.wait_for_timeout(1700)
    placed = state(page, 's.round.state.placements.length')
    check('stukken verschijnen een voor een', 1 <= placed < 6, placed)
    page.screenshot(path=f'{SHOTS}/tel-computer.png')
    click(page, 'skip')
    check('overslaan zet jou aan zet', view(page) == 'settlement' and state(page, 's.round.state.placements.length') == 6)
    play_round(page, rng)
    check('ronde met animatie lukt', view(page) == 'done' and not errors, errors)
    ctx.close()

    # ---------- 6. alleen toetsenbord ----------
    ctx, page, errors = new_page(browser, 1280, 800, touch=False, stored={'settings': {'seat': 0}})
    page.goto(URL)
    page.wait_for_load_state('networkidle')
    for _ in range(30):
        page.keyboard.press('Tab')
        if page.evaluate('!!document.activeElement.closest("#board")'):
            break
    check('met Tab op het bord', page.evaluate('!!document.activeElement.closest("#board")'))
    check('het bord is een enkele tabstop', page.locator('#board [tabindex="0"]').count() == 1)
    start = page.evaluate('document.activeElement.dataset.id')
    page.keyboard.press('ArrowRight')
    page.keyboard.press('ArrowDown')
    here = page.evaluate('document.activeElement.dataset.id')
    check('pijltjes verplaatsen', here != start, (start, here))
    page.screenshot(path=f'{SHOTS}/pc-toetsenbord.png')
    page.keyboard.press('Enter')
    check('enter kiest', str(state(page, 's.selected')) == here)
    check('focus blijft op het punt', page.evaluate('document.activeElement.dataset.id') == here)
    for _ in range(10):
        page.keyboard.press('Tab')
        if page.evaluate('document.activeElement.dataset.action') == 'confirm':
            break
    page.keyboard.press('Enter')
    check('na bevestigen staat de focus op Verder', page.evaluate('document.activeElement.dataset.action') == 'next', page.evaluate('document.activeElement.outerHTML.slice(0,80)'))
    page.keyboard.press('Enter')
    check('daarna ben je op het bord voor je straat', page.evaluate('!!document.activeElement.closest("#board")') and view(page) == 'road', page.evaluate('document.activeElement.outerHTML.slice(0,80)'))
    page.keyboard.press('Enter')
    page.keyboard.press('Escape')
    check('escape maakt de keuze ongedaan', state(page, 's.selected') is None)
    check('geen fouten met toetsenbord', not errors, errors)
    ctx.close()

    # ---------- 7. schermmaten ----------
    sizes = [(320, 568, True), (360, 740, True), (390, 844, True), (430, 932, True), (768, 1024, True),
             (844, 390, True), (667, 375, True), (1024, 768, False), (1280, 720, False), (1440, 900, False), (1920, 1080, False)]
    for w, h, touch in sizes:
        label = f'{w}x{h}'
        ctx, page, errors = new_page(browser, w, h, touch=touch, stored={'settings': {'seat': 1}})
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        to_my_turn(page)
        page.screenshot(path=f'{SHOTS}/maat-{label}-plaatsen.png')
        o = overflow(page)
        check(f'{label} plaatsen binnen beeld', o['scroll'] <= o['w'] and not o['bad'], o)
        check(f'{label} knoppen groot genoeg', not small_targets(page), small_targets(page))
        check(f'{label} niets afgekapt', not clipped_text(page), clipped_text(page))
        board = page.locator('#board').bounding_box()
        act = page.locator('#actions').bounding_box()
        side = act['x'] > board['x'] + board['width'] - 20
        check(f'{label} bord boven de knoppen of ernaast', side or board['y'] + board['height'] <= act['y'] + 2, (board, act))
        check(f'{label} bord groot genoeg', min(board['width'], board['height']) >= min(250, h * 0.6), board)
        if w >= 920 or (w > h and h <= 560):
            sh = page.evaluate('[document.documentElement.scrollHeight, innerHeight]')
            check(f'{label} past zonder scrollen', sh[0] <= sh[1] + 1, sh)
        play_move(page, rng, touch)
        wait_view(page, 'feedback')
        page.screenshot(path=f'{SHOTS}/maat-{label}-feedback.png')
        o = overflow(page)
        check(f'{label} feedback binnen beeld', o['scroll'] <= o['w'] and not o['bad'], o)
        check(f'{label} feedback niets afgekapt', not clipped_text(page), clipped_text(page))
        play_round(page, rng, touch)
        o = overflow(page)
        check(f'{label} overzicht binnen beeld', o['scroll'] <= o['w'] and not o['bad'], o)
        page.screenshot(path=f'{SHOTS}/maat-{label}-klaar.png')
        for name in ('settings', 'stats', 'help'):
            page.evaluate('window.scrollTo(0, 0)')
            click(page, name)
            o = overflow(page)
            check(f'{label} venster {name} binnen beeld', not o['bad'], o)
            check(f'{label} venster {name} knoppen groot genoeg', not small_targets(page), small_targets(page))
            check(f'{label} venster {name} niets afgekapt', not clipped_text(page), clipped_text(page))
            page.screenshot(path=f'{SHOTS}/maat-{label}-{name}.png')
            page.locator('#sheet [data-action=close]').click()
        check(f'{label} geen fouten', not errors, errors)
        ctx.close()

    # ---------- 8. willekeurig rondklikken ----------
    for seed, (w, h, touch) in enumerate([(360, 640, True), (390, 844, True), (1280, 800, False), (844, 390, True)]):
        monkey = random.Random(100 + seed)
        ctx, page, errors = new_page(browser, w, h, touch=touch)
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        done = 0
        for step in range(450):
            if errors:
                break
            roll = monkey.random()
            try:
                if roll < 0.28:
                    ids = hot_ids(page)
                    if ids and not page.evaluate('!!document.querySelector("dialog[open]")'):
                        page.locator(f'#board [data-layer=hits] [data-id="{monkey.choice(ids)}"] circle.area').click(timeout=600, force=True)
                elif roll < 0.9:
                    root = 'dialog[open]' if page.evaluate('!!document.querySelector("dialog[open]")') else '.app'
                    if root == 'dialog[open]' and page.locator('#confirm[open]').count():
                        root = '#confirm'
                    options = page.locator(f'{root} button:visible:not([disabled]), {root} .segmented label:visible, {root} summary:visible')
                    n = options.count()
                    if n:
                        options.nth(monkey.randrange(n)).click(timeout=600)
                elif roll < 0.96:
                    page.keyboard.press(monkey.choice(['Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowUp', ' ', 'Shift+Tab']))
                elif roll < 0.975:
                    page.reload()
                    page.wait_for_load_state('networkidle')
                else:
                    page.mouse.click(monkey.randrange(w), monkey.randrange(h))
                done += 1
            except Exception as exc:  # een knop die net verdween is geen fout van de app
                if 'Timeout' not in str(exc):
                    raise
        check(f'rondklikken {w}x{h} zonder fouten', not errors, errors[:5])
        check(f'rondklikken {w}x{h} app reageert nog', view(page) in ('bot', 'settlement', 'road', 'feedback', 'done', 'review'))
        if page.evaluate('!!document.querySelector("dialog[open]")'):
            page.keyboard.press('Escape')
            page.keyboard.press('Escape')
        page.locator('[data-action=settings]').click()
        page.locator('input[name=feedback][value=each]').check(force=True)
        page.locator('#sheet [data-action=close]').click()
        for _ in range(3):
            if view(page) == 'done':
                break
            if view(page) == 'review':
                click(page, 'close-review')
            else:
                to_my_turn(page) if view(page) == 'bot' else None
                play_round(page, monkey, touch)
        if view(page) == 'review':
            click(page, 'close-review')
        check(f'rondklikken {w}x{h} ronde is af te maken', view(page) == 'done', view(page))
        ctx.close()

    browser.close()

print(f'\n{count[0] - len(fails)} van {count[0]} controles goed')
if fails:
    print('Mislukt:', sorted(set(fails)))
    raise SystemExit(1)
