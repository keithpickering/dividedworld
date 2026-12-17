/**
 * Acceptance (the entrance coverage plan, Task 4): `enteredFaults`, the judgment of whether the controls and the words of
 * a glass screen entered. It holds each of the six rules in their order, what each rule leaves unjudged, that every
 * fault names the page and its width, and that the judgment changes nothing.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { enteredFaults, type EnteredFact, type EnteredRead } from '../e2e/glass-entered.ts';

/** The few assertions these cases use, over node's own: the judgment is pure, so the file runs under node:test with the engine's. */
const holds = (v: unknown, x: unknown): boolean => (typeof v === 'string' ? v.includes(String(x)) : (v as readonly unknown[]).includes(x));
const expect = (v: unknown) => ({
  toBe: (x: unknown) => assert.strictEqual(v, x),
  toEqual: (x: unknown) => assert.deepStrictEqual(v, x),
  toHaveLength: (n: number) => assert.strictEqual((v as { length: number }).length, n),
  toContain: (x: unknown) => assert.ok(holds(v, x), `${JSON.stringify(v)} does not hold ${JSON.stringify(x)}`),
  toBeGreaterThan: (n: number) => assert.ok((v as number) > n, `${String(v)} is not above ${n}`),
  not: { toContain: (x: unknown) => assert.ok(!holds(v, x), `${JSON.stringify(v)} holds ${JSON.stringify(x)}`) },
});

const NAME = 'settings/profile';
const SIZE = '390x844';

const fact = (who: string, kind: 'control' | 'text', entered: boolean, out = false): EnteredFact => ({ who, kind, entered, out });
const read = (over: Partial<EnteredRead>): EnteredRead => ({ name: NAME, size: SIZE, screen: true, exempt: null, facts: [], ...over });

/** A clean page: every fact entered. */
const CLEAN: EnteredFact[] = [fact('button.save "Save"', 'control', true), fact('p.intro "Hello"', 'text', true)];

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const namesPage = (faults: readonly string[]) => faults.every((f) => f.includes(NAME) && f.includes(SIZE));

describe('a clean page', () => {
  test('has no fault where every fact entered', () => {
    expect(enteredFaults(read({ facts: CLEAN }))).toEqual([]);
  });
});

describe('rule 1: no glass screen and no exemption', () => {
  test('is one fault holding "no glass screen", the page and the width', () => {
    const faults = enteredFaults(read({ screen: false, exempt: null }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('no glass screen');
    expect(namesPage(faults)).toBe(true);
  });

  test('judges nothing else: facts that did not enter add no fault', () => {
    const faults = enteredFaults(read({ screen: false, exempt: null, facts: [fact('a', 'control', false), fact('b', 'text', false)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('no glass screen');
  });
});

describe('rule 2: no glass screen, and an exemption', () => {
  test('is no fault, whatever facts holds', () => {
    expect(enteredFaults(read({ screen: false, exempt: 'a bare page' }))).toEqual([]);
    expect(enteredFaults(read({ screen: false, exempt: 'a bare page', facts: [fact('a', 'control', false), fact('b', 'text', false)] }))).toEqual([]);
  });

  test('takes an empty string for an exemption', () => {
    expect(enteredFaults(read({ screen: false, exempt: '' }))).toEqual([]);
    expect(enteredFaults(read({ screen: false, exempt: '', facts: [fact('a', 'control', false)] }))).toEqual([]);
  });
});

describe('rule 3: a glass screen on an exempt page', () => {
  test('is one fault holding "exempt", the exemption\'s text, the page and the width', () => {
    const faults = enteredFaults(read({ screen: true, exempt: 'an admin-only tool' }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('exempt');
    expect(faults[0]).toContain('an admin-only tool');
    expect(namesPage(faults)).toBe(true);
  });

  test('judges nothing else, whatever facts holds', () => {
    expect(enteredFaults(read({ screen: true, exempt: 'an admin-only tool', facts: [] }))).toHaveLength(1);
    expect(enteredFaults(read({ screen: true, exempt: 'an admin-only tool', facts: CLEAN }))).toHaveLength(1);
    const bad = enteredFaults(read({ screen: true, exempt: 'an admin-only tool', facts: [fact('a', 'control', false), fact('b', 'text', false)] }));
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('exempt');
  });

  test('is a fault for an empty-string exemption, which is a string', () => {
    const faults = enteredFaults(read({ screen: true, exempt: '', facts: CLEAN }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('exempt');
    expect(namesPage(faults)).toBe(true);
  });
});

describe('rule 4: a glass screen with no fact', () => {
  test('is one fault holding "nothing was read", the page and the width', () => {
    const faults = enteredFaults(read({ screen: true, exempt: null, facts: [] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('nothing was read');
    expect(namesPage(faults)).toBe(true);
  });
});

describe('rule 5: a glass screen where nothing entered', () => {
  test('is one fault holding "nothing entered", the page and the width', () => {
    const faults = enteredFaults(read({ facts: [fact('a', 'control', false), fact('b', 'text', false)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('nothing entered');
    expect(faults[0]).not.toContain('nothing was read');
    expect(namesPage(faults)).toBe(true);
  });

  test('is one fault and not one for each part, however many parts there are', () => {
    const many = Array.from({ length: 12 }, (_, i) => fact(`part-${i}`, i % 2 ? 'control' : 'text', false));
    const faults = enteredFaults(read({ facts: many }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('nothing entered');
  });

  test('is one fault for a single fact that did not enter', () => {
    const faults = enteredFaults(read({ facts: [fact('only', 'text', false)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('nothing entered');
  });

  test('is the fault where every fact is out and none entered', () => {
    const faults = enteredFaults(read({ facts: [fact('a', 'control', false, true), fact('b', 'text', false, true)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('nothing entered');
  });

  test('is not the fault where some fact entered, and the rest are judged by rule 6', () => {
    const faults = enteredFaults(read({ facts: [fact('alpha', 'control', true), fact('beta', 'text', false)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).not.toContain('nothing entered');
    expect(faults[0]).toContain('beta');
  });
});

describe('rule 6: a part that did not enter', () => {
  test('is one fault holding the fact\'s who, its kind, the page and the width: a control', () => {
    const faults = enteredFaults(read({ facts: [fact('button.save "Save"', 'text', true), fact('button.save2 "Save"', 'control', false)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('button.save2 "Save"');
    expect(faults[0]).toContain('control');
    expect(namesPage(faults)).toBe(true);
  });

  test('is one fault holding the fact\'s who, its kind, the page and the width: a text', () => {
    const faults = enteredFaults(read({ facts: [fact('anchor-ok', 'control', true), fact('p.lead "Welcome"', 'text', false)] }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('p.lead "Welcome"');
    expect(faults[0]).toContain('text');
    expect(namesPage(faults)).toBe(true);
  });

  test('is one fault for each such fact, in the facts\' order', () => {
    const facts = [
      fact('ok-one', 'control', true),
      fact('zeta', 'text', false),
      fact('ok-two', 'text', true),
      fact('alpha', 'control', false),
      fact('mid', 'text', false),
    ];
    const faults = enteredFaults(read({ facts }));
    expect(faults).toHaveLength(3);
    expect(faults[0]).toContain('zeta');
    expect(faults[0]).toContain('text');
    expect(faults[1]).toContain('alpha');
    expect(faults[1]).toContain('control');
    expect(faults[2]).toContain('mid');
    expect(faults[2]).toContain('text');
    expect(namesPage(faults)).toBe(true);
  });

  test('is no fault for a fact that is out, whether it entered or not', () => {
    const facts = [fact('anchor-ok', 'control', true), fact('out-did-not', 'control', false, true), fact('out-did', 'text', true, true)];
    expect(enteredFaults(read({ facts }))).toEqual([]);
  });

  test('is a fault only for the fact that is neither out nor entered, among out ones', () => {
    const facts = [fact('out-did-not', 'text', false, true), fact('anchor-ok', 'control', true), fact('real', 'control', false, false), fact('out-too', 'control', false, true)];
    const faults = enteredFaults(read({ facts }));
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain('real');
  });
});

describe('every judgment', () => {
  test('changes nothing in what it is given, and gives equal results for equal arguments', () => {
    const reads: EnteredRead[] = [
      read({ screen: false, exempt: null }),
      read({ screen: false, exempt: 'x' }),
      read({ screen: true, exempt: 'x', facts: CLEAN }),
      read({ facts: [] }),
      read({ facts: [fact('a', 'control', false), fact('b', 'text', false)] }),
      read({ facts: [fact('c', 'control', true), fact('zeta', 'text', false), fact('alpha', 'control', false)] }),
      read({ facts: CLEAN }),
    ];
    for (const r of reads) {
      const before = JSON.stringify(r);
      const frozen = deepFreeze(JSON.parse(before) as EnteredRead);
      const first = enteredFaults(frozen);
      const second = enteredFaults(frozen);
      expect(second).toEqual(first);
      expect(JSON.stringify(frozen)).toBe(before);
      expect(enteredFaults(JSON.parse(before) as EnteredRead)).toEqual(first);
    }
  });

  test('holds the page and the width in every fault over generated reads', () => {
    let seed = 7;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let faultsSeen = 0;
    for (let round = 0; round < 200; round++) {
      const facts: EnteredFact[] = Array.from({ length: Math.floor(rand() * 6) }, (_, i) =>
        fact(`who-${round}-${i}`, rand() < 0.5 ? 'control' : 'text', rand() < 0.5, rand() < 0.3),
      );
      const r = read({
        name: `page-${round}`,
        size: `${300 + round}x800`,
        screen: rand() < 0.8,
        exempt: rand() < 0.25 ? (rand() < 0.3 ? '' : 'a reason') : null,
        facts,
      });
      const faults = enteredFaults(r);
      faultsSeen += faults.length;
      for (const f of faults) {
        expect(f).toContain(r.name);
        expect(f).toContain(r.size);
      }
      // Fault counts the rules fix.
      if (!r.screen) expect(faults).toHaveLength(r.exempt === null ? 1 : 0);
      else if (r.exempt !== null) expect(faults).toHaveLength(1);
      else if (facts.length === 0) expect(faults).toHaveLength(1);
      else if (!facts.some((x) => x.entered)) expect(faults).toHaveLength(1);
      else expect(faults).toHaveLength(facts.filter((x) => !x.entered && !x.out).length);
    }
    expect(faultsSeen).toBeGreaterThan(50);
  });
});
