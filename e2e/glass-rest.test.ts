// @vitest-environment node
/**
 * The at-rest rule's self-test: the judgment e2e/glass-rest.spec.ts makes of every element a glass screen draws (e2e/glass-rest.ts),
 * driven red on plain data by each defect it exists to catch. A Vitest file, not a Playwright spec, because the judgment needs no
 * browser: the spec gathers each element's facts in the page and hands them to these same functions. Each poison starts from an
 * element that passes and breaks one thing, so a check that has gone quiet cannot pass the case that breaks it, and the first case
 * asserts the clean element passes.
 *
 * The poisons are the plan's (docs/plans/2026-12-03-glass-screens-plan.md, Task 2): a button whose background is the neon at rest; a
 * heading with a blurred text-shadow; the same heading inside a drawn object passing; the earned bloom passing; and, with the list of screens
 * not yet converted gone (Task 11), a glow at rest failing on any glass screen.
 */
import { describe, expect, test } from 'vitest';
import { glassRestFaults, restVerdict, type RestFact } from './glass-rest.ts';

const NEON = 'rgb(0, 229, 255)';
const LIT_HI = 'rgb(120, 240, 255)';
const LIT = [NEON, LIT_HI] as const;

/** A heading with no shadow and no filter: it passes. */
const heading: RestFact = {
  who: 'h1.kb-glass-title "Rankings"', control: false, controlPane: false, exempt: false, background: 'rgba(0, 0, 0, 0) none',
  boxShadow: 'none', textShadow: 'none', filter: 'none', backdropFilter: 'none', lit: LIT, primary: false, primaryFills: [],
};
/** A button at rest: a face of a gradient over the control's fill, no shadow. */
const button: RestFact = {
  ...heading, who: 'button.kb-glass-button "Save"', control: true, controlPane: true,
  background: 'rgba(0, 0, 0, 0) linear-gradient(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.5)) padding-box, linear-gradient(rgba(255, 255, 255, 0.3), rgba(255, 255, 255, 0.1)) border-box',
};
const faults = (...f: RestFact[]) => glassRestFaults(f);

describe('the at-rest rule: no blur and no lit fill on a screen with nothing under the pointer', () => {
  test('a heading with no shadow and a button with a quiet face pass', () => {
    expect(faults(heading, button)).toEqual([]);
  });

  test('a button whose background is the neon at rest fails, naming the control and the fill', () => {
    const r = faults({ ...button, background: `${NEON} none` });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/button\.kb-glass-button "Save"/);
    expect(r[0]).toMatch(/lit fill|neon/);
  });

  test('a lit fill drawn as a gradient (the lit-hi stop) fails too, and so does a flat lit-hi', () => {
    expect(faults({ ...button, background: `rgba(0, 0, 0, 0) linear-gradient(${LIT_HI}, ${NEON})` })).toHaveLength(1);
    expect(faults({ ...button, background: `${LIT_HI} none` })).toHaveLength(1);
  });

  test('a primary rests on its tone\'s color: the neon (or the gold) is no fault on a primary, and stays one on any other control and on a lit fill', () => {
    const primary = { ...button, primary: true, primaryFills: [NEON, 'rgb(255, 200, 0)'] };
    expect(faults({ ...primary, background: `${NEON} none` })).toEqual([]);
    expect(faults({ ...primary, background: 'rgb(255, 200, 0) none' })).toEqual([]);
    expect(faults({ ...primary, background: `${LIT_HI} none` })).toHaveLength(1);
    expect(faults({ ...button, primaryFills: [NEON], background: `${NEON} none` })).toHaveLength(1);
  });

  test('a Salty fill at rest is not read: a spend is filled', () => {
    expect(faults({ ...button, background: 'rgb(255, 80, 150) none' })).toEqual([]);
  });

  test('the neon on something that is no control (a bar, a mark) is not read', () => {
    expect(faults({ ...heading, background: `${NEON} none` })).toEqual([]);
  });

  test('a heading with a blurred text-shadow fails, naming the heading and the shadow', () => {
    const r = faults({ ...heading, textShadow: 'rgba(0, 229, 255, 0.6) 0px 0px 30px' });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/h1\.kb-glass-title "Rankings"/);
    expect(r[0]).toMatch(/text-shadow/);
  });

  test('the same heading inside a drawn object ([data-kb-art], an object\'s root) passes', () => {
    expect(faults({ ...heading, exempt: true, textShadow: 'rgba(0, 229, 255, 0.6) 0px 0px 30px' })).toEqual([]);
  });

  test('.kb-glass-earned\'s bloom, a pane\'s blurred face, a calm\'s feather and the seam\'s bloom pass (the element says it is exempt)', () => {
    expect(faults({ ...heading, who: 'span.kb-glass-earned::after', exempt: true, filter: 'blur(12px)' })).toEqual([]);
    expect(faults({ ...heading, who: 'span.kb-glass-pane-face', exempt: true, backdropFilter: 'blur(20px) saturate(1) brightness(1)' })).toEqual([]);
  });

  test('a control\'s own backdrop blur is the control pane\'s face and passes; the same blur on a heading, or a control\'s filter blur, fails', () => {
    expect(faults({ ...button, backdropFilter: 'blur(16px) saturate(1.3) brightness(0.5)' })).toEqual([]);
    expect(faults({ ...heading, backdropFilter: 'blur(16px) saturate(1.3) brightness(0.5)' })).toHaveLength(1);
    expect(faults({ ...button, filter: 'blur(4px)' })).toHaveLength(1);
  });

  test('a control that is no pane face (a link with a backdrop blur of its own) fails; a pane-bearing control passes', () => {
    const link: RestFact = { ...button, who: 'a.kb-x "Home"', controlPane: false, backdropFilter: 'blur(40px)' };
    const r = faults(link);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/a\.kb-x "Home".*backdrop-filter/);
    expect(faults({ ...link, controlPane: true })).toEqual([]);
  });

  test('a box-shadow glow, a filter blur, a drop-shadow and a backdrop blur each fail', () => {
    expect(faults({ ...heading, boxShadow: 'rgba(0, 229, 255, 0.5) 0px 0px 18px 0px' })).toHaveLength(1);
    expect(faults({ ...heading, filter: 'blur(4px)' })).toHaveLength(1);
    expect(faults({ ...heading, filter: 'drop-shadow(rgba(0, 0, 0, 0.5) 0px 0px 8px)' })).toHaveLength(1);
    expect(faults({ ...heading, backdropFilter: 'blur(5px) saturate(0.7)' })).toHaveLength(1);
  });

  test('a multi-layer shadow fails on its blurred layer alone, and a text-shadow on its third length', () => {
    expect(faults({ ...heading, boxShadow: 'rgb(255, 255, 255) 0px 0px 0px 2px, rgba(0, 229, 255, 0.4) 0px 0px 12px 0px' })).toHaveLength(1);
    expect(faults({ ...heading, boxShadow: 'rgb(255, 255, 255) 0px 0px 0px 2px inset' })).toEqual([]);
  });

  test('a ring, a hard shadow, a blur of zero and a filter that does not blur pass', () => {
    expect(faults({ ...heading, boxShadow: 'rgb(255, 255, 255) 0px 0px 0px 2px' })).toEqual([]);
    expect(faults({ ...heading, boxShadow: 'rgb(0, 0, 0) 2px 2px 0px 0px', textShadow: 'rgb(0, 0, 0) 1px 1px 0px' })).toEqual([]);
    expect(faults({ ...heading, filter: 'blur(0px)', backdropFilter: 'brightness(0.6)' })).toEqual([]);
    expect(faults({ ...heading, filter: 'brightness(0.6)' })).toEqual([]);
  });

  test('every fault names its element and what it holds, and a clean list is empty', () => {
    const r = faults({ ...heading, who: 'a.kb-x "One"', filter: 'blur(4px)' }, { ...heading, who: 'a.kb-y "Two"', boxShadow: 'rgb(0, 0, 0) 0px 0px 9px 0px' });
    expect(r).toHaveLength(2);
    expect(r[0]).toContain('a.kb-x "One"');
    expect(r[1]).toContain('a.kb-y "Two"');
  });
});

describe('no list to hide in (the glass screens plan, Task 11): a glow at rest fails on any glass screen', () => {
  test('a screen with a fault fails, whatever its name, and says what it holds', () => {
    for (const name of ['Settings', 'Alerts', 'The Vending Machine']) {
      expect(restVerdict(name, ['h1 text-shadow blurs'])).toMatch(new RegExp(`${name} at rest:\\n  h1 text-shadow blurs`, 'u'));
    }
  });
  test('a screen with none passes, and is never told to come off a list', () => {
    expect(restVerdict('Alerts', [])).toBeNull();
  });
  test('the judgment of a heading that glows at rest is a fault on a screen that was once pending', () => {
    expect(restVerdict('Alerts', glassRestFaults([{ ...heading, who: 'h1.kb-x "One"', textShadow: 'rgb(0, 0, 0) 0px 0px 9px' }]))).toMatch(/Alerts at rest/u);
  });
});
