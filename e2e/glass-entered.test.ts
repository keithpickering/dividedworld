// @vitest-environment node
/**
 * The entrance rule's self-test: the judgment of whether a glass screen's parts entered (e2e/glass-entered.ts), driven red on plain data
 * by each defect it exists to catch. A Vitest file because the judgment needs no browser. Each poison starts from a page that passes and
 * breaks one thing, and the first case asserts the clean page passes.
 *
 * The poisons are the plan's (docs/plans/2026-12-15-entrance-coverage-plan.md, Task 4): a control that did not enter; a text that did not
 * enter; the same two taken out, passing; a glass screen with no fact; a glass screen where nothing entered; a page with no glass screen
 * and no exemption; an exempt page that has a glass screen.
 */
import { describe, expect, test } from 'vitest';
import { enteredFaults, type EnteredFact, type EnteredRead } from './glass-entered.ts';

const control: EnteredFact = { who: 'button.kb-glass-button "Save"', kind: 'control', entered: true, out: false };
const text: EnteredFact = { who: 'p.kb-glass-lede "Welcome"', kind: 'text', entered: true, out: false };
/** A glass screen whose parts all entered: it passes. */
const clean: EnteredRead = { name: 'rankings', size: '390x844', screen: true, exempt: null, facts: [control, text] };
const faults = (over: Partial<EnteredRead>) => enteredFaults({ ...clean, ...over });

describe('the entrance rule: every control and text on a glass screen entered, or is taken out', () => {
  test('a glass screen whose parts all entered passes', () => {
    expect(enteredFaults(clean)).toEqual([]);
  });

  test('a control that did not enter fails, naming the page, the width, the control and its kind', () => {
    const r = faults({ facts: [{ ...control, entered: false }, text] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('rankings');
    expect(r[0]).toContain('390x844');
    expect(r[0]).toContain('button.kb-glass-button "Save"');
    expect(r[0]).toContain('control');
  });

  test('a text that did not enter fails, naming its kind', () => {
    const r = faults({ facts: [control, { ...text, entered: false }] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('p.kb-glass-lede "Welcome"');
    expect(r[0]).toContain('text');
  });

  test('one fault for each part that did not enter, in the facts\' order', () => {
    const r = faults({ facts: [{ ...text, entered: false }, control, { ...control, who: 'a "Go"', entered: false }] });
    expect(r).toHaveLength(2);
    expect(r[0]).toContain('p.kb-glass-lede');
    expect(r[1]).toContain('a "Go"');
  });

  test('the same two taken out pass, whether they entered or not', () => {
    expect(faults({ facts: [{ ...control, entered: false, out: true }, { ...text, entered: false, out: true }, control] })).toEqual([]);
    expect(faults({ facts: [{ ...control, out: true }, text] })).toEqual([]);
  });

  test('a glass screen with no fact fails: nothing was read', () => {
    const r = faults({ facts: [] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('nothing was read');
    expect(r[0]).toContain('rankings');
    expect(r[0]).toContain('390x844');
  });

  test('a glass screen where nothing entered is one fault, not one for each part', () => {
    const r = faults({ facts: [{ ...control, entered: false }, { ...text, entered: false }] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('nothing entered');
    expect(r[0]).toContain('rankings');
    expect(r[0]).toContain('390x844');
  });

  test('a screen whose facts are all taken out and none entered is nothing entered', () => {
    const r = faults({ facts: [{ ...control, entered: false, out: true }, { ...text, entered: false, out: true }] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('nothing entered');
  });

  test('a fact that entered counts even when it is taken out', () => {
    expect(faults({ facts: [{ ...control, entered: true, out: true }, { ...text, entered: false, out: false }] })).toHaveLength(1);
    expect(faults({ facts: [{ ...control, entered: true, out: true }, { ...text, entered: false, out: true }] })).toEqual([]);
  });

  test('a page with no glass screen and no exemption fails: no glass screen, and nothing else is judged', () => {
    const r = faults({ screen: false, facts: [{ ...control, entered: false }] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('no glass screen');
    expect(r[0]).toContain('rankings');
    expect(r[0]).toContain('390x844');
  });

  test('a page with no glass screen and an exemption passes, whatever its facts hold', () => {
    expect(faults({ screen: false, exempt: 'the front door', facts: [{ ...control, entered: false }] })).toEqual([]);
    expect(faults({ screen: false, exempt: '', facts: [] })).toEqual([]);
  });

  test('an exempt page that has a glass screen fails, naming the exemption, and nothing else is judged', () => {
    const r = faults({ exempt: 'the front door', facts: [{ ...control, entered: false }] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('exempt');
    expect(r[0]).toContain('the front door');
    expect(r[0]).toContain('rankings');
    expect(r[0]).toContain('390x844');
  });

  test('an empty exemption is an exemption', () => {
    expect(faults({ screen: false, exempt: '' })).toEqual([]);
    const r = faults({ exempt: '' });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('exempt');
  });

  test('an empty name or size is judged as any other', () => {
    expect(faults({ name: '', size: '' })).toEqual([]);
    const r = faults({ name: '', size: '', facts: [{ ...control, entered: false }, text] });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('button.kb-glass-button "Save"');
  });

  test('it changes nothing and gives equal results for equal arguments', () => {
    const read: EnteredRead = { ...clean, facts: [{ ...control, entered: false }, text] };
    const before = JSON.stringify(read);
    expect(enteredFaults(read)).toEqual(enteredFaults(read));
    expect(JSON.stringify(read)).toBe(before);
  });
});
