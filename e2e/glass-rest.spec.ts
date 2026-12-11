import { expect, test, type Page } from '@playwright/test';
import { glassRestFaults, restVerdict, type RestFact } from './glass-rest.ts';
import { FIXTURE_OVERLAYS, OVERLAYS, PAGES, STORIES, open } from './glass-screens.ts';

/**
 * The glass at rest (docs/plans/2026-12-03-glass-screens-plan.md, Task 2; the design's section 8): on every glass screen of
 * e2e/glass-screens.ts, with no pointer on the page and nothing focused, at 1440 wide and on a phone 390 wide, no element blurs (a
 * box-shadow or text-shadow with a blur, a filter or backdrop-filter that blurs) unless it is a pane's face, a calm, a seam's bloom,
 * `.kb-glass-earned`, `.kb-glass-keyline` or `.kb-glass-scrim`, or stands inside a drawn object; and no control has the neon or a lit fill for its
 * background, since a lit fill says the pointer is here. e2e/glass-rest.ts is the judgment (e2e/glass-rest.test.ts drives each defect red on
 * plain data); this spec gathers each element's facts in the page and hands them over, a pseudo-element (`::before`, `::after`) that draws
 * something read as its element's.
 *
 * The screens not yet moved onto the look are named in REST_PENDING until their task converts them (docs/plans/2026-12-03-glass-screens-plan.md,
 * Tasks 3 to 10); a screen in the list that passes fails the run, so the list cannot hold a converted screen, and Task 11 removes it.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

/** The screens that still fail at rest, by name (e2e/glass-screens.ts). */
const REST_PENDING: ReadonlySet<string> = new Set<string>([
  'My characters',
  'Edit profile',
  'Strategy Guide',
  'Welcome',
  'The Vending Machine',
  'The hand, open',
  'Settings',
  'The hand, with a card armed',
  'Settings › The board',
  "The HUD, on the Main board's moment",
  'The HUD, signed out',
  'The HUD, with a wallet past its cap',
  'The React picker, from a post',
  'The Turn modal, from My characters',
  'The Reveal modal, from My characters',
  "The Vending Machine's card info, from a slot",
  "Stick Around's view, taking the reader over on the Hold board's moment",
  "The play form, on the Cards board's moment",
  "The settlement's summary, on the Settlement board's moment",
  'The machine with a Booster picked, in its story',
  'The Lens with five kinds, its tabs one row that scrolls, in its story',
  'The Lens on Whoops!, Who unfolded, in its story',
  'The Lens on Stick Around, Who unfolded, in its story',
  "The author's Lens on Whoops!, in its story",
]);

const SIZES = [['1440', { width: 1440, height: 900 }], ['a phone, 390', { width: 390, height: 844 }]] as const;

/** What stands where the light is drawn on purpose: a pane's face, a calm, a seam's bloom, an earned bloom, a keyline, a scrim. */
const LIGHT = '.kb-glass-pane-face, .kb-smoke-calm, .kb-glass-seam-bloom, .kb-glass-earned, .kb-glass-keyline, .kb-glass-scrim';
/** The roots of the drawn objects (the design's section 11) and what the instance marks as its art. A thing inside one is its own world. */
const OBJECTS = '[data-kb-art], .kb-postcard, .kb-pack, .kb-opening, .kb-orb, .kb-orbs, .kb-mark, .kb-ban-stamp';
/** The glass's own roots, as e2e/glass-hover.spec.ts reads them: a glass page, an overlay, a float, the HUD and the hand's drawer. The board behind an overlay is the board's world and is not read. */
const GLASS = '.kb-glass, .kb-glass-overlay, .kb-float, .kb-hud, .kb-hand-drawer';
/** A button, a link, a tab, a radio's face, a summary. */
const CONTROLS = 'button, a[href], [role="tab"], [role="button"], summary, .kb-glass-tab, .kb-glass-button, label:has(> input[type="radio"])';

/** Every element of the glass on the page, and each pseudo-element that is drawn, that has a shadow, a filter or is a control: its facts at rest. */
async function gather(page: Page): Promise<RestFact[]> {
  /* At rest: the pointer is off the page, nothing is focused, and no transition is still on its way back from a press. */
  await page.mouse.move(-10, -10);
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.evaluate(([light, objects, controls, glass]) => {
    const probe = (name: string) => {
      const el = document.createElement('span');
      el.style.color = `var(${name})`;
      document.body.append(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    };
    const lit = ['--kb-glass-neon', '--kb-glass-lit-hi', '--kb-glass-lit-lo'].map(probe);
    const out: RestFact[] = [];
    for (const el of document.querySelectorAll('body, body *')) {
      if (el.closest(glass) === null) continue;
      const control = el.matches(controls);
      const controlPane = el.matches('.kb-glass-button, .kb-glass-tab, [data-kb-pane]');
      const exempt = el.matches(light) || el.closest(objects) !== null;
      const reading = `${el.localName}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/u).join('.')}` : ''}`;
      const words = (el.textContent ?? '').trim().replace(/\s+/gu, ' ').slice(0, 40);
      for (const pseudo of [undefined, '::before', '::after'] as const) {
        const cs = getComputedStyle(el, pseudo);
        /* A pseudo-element with no content is not drawn, whatever a rule would give it. */
        if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
        const none = (v: string) => v === 'none' || v === '';
        if (!control && none(cs.boxShadow) && none(cs.textShadow) && none(cs.filter) && none(cs.backdropFilter)) continue;
        out.push({
          who: `${reading}${pseudo ?? ''}${words && !pseudo ? ` "${words}"` : ''}`,
          control,
          controlPane,
          exempt,
          background: `${cs.backgroundColor} ${cs.backgroundImage}`,
          boxShadow: cs.boxShadow,
          textShadow: cs.textShadow,
          filter: cs.filter,
          backdropFilter: cs.backdropFilter,
          lit,
        });
      }
    }
    return out;
  }, [LIGHT, OBJECTS, CONTROLS, GLASS] as const);
}

for (const s of [...PAGES, ...OVERLAYS, ...FIXTURE_OVERLAYS, ...STORIES]) {
  test(`${s.name.replace(' › ', ' > ')}: nothing blurs and no control is lit at rest`, async ({ page }) => {
    test.setTimeout(120_000);
    const faults: string[] = [];
    for (const [label, viewport] of SIZES) {
      await page.setViewportSize(viewport);
      await open(page, s);
      faults.push(...glassRestFaults(await gather(page)).map((f) => `at ${label}: ${f}`));
    }
    const verdict = restVerdict(s.name, faults, REST_PENDING);
    expect(verdict, verdict ?? '').toBeNull();
  });
}
