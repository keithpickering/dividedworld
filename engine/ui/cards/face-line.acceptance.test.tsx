import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import { instanceUiProblems } from '../tips/problems.ts';
import { faceLineOf, faceOf, FACE_LINE_MOST, FACE_LINE_ROOMY } from './faces.ts';
import { defaultView } from './plays.ts';
import { Postcard } from './Postcard.tsx';
import type { CardPlay, CardUi } from './types.ts';
import { testInstance } from '../test-world.tsx';

const settings: Settings = testInstance.settings;
const ok = { ok: true as const, value: undefined };
const rulesOf = (over: Record<string, unknown> = {}): CardRules => ({
  key: 'zz-probe', name: 'Probe', alignment: 'sweet', rarity: 'common', lasts: { unit: 'day', count: 7 },
  playPrice: () => 0, canApply: () => ok, validateConfig: (c: unknown) => ({ ok: true, value: c }), ...over,
}) as unknown as CardRules;
/** A card's words with no `describe` read by anything here; a later task removes it, so a test that reached for it would throw. */
const uiOf = (over: Record<string, unknown> = {}): CardUi => ({
  key: 'zz-probe', art: { color: '#f00', ink: '#000' }, status: 'Ink on this post', summary: 'Does a thing.', effect: () => 'Does a thing for a while.',
  describe: () => { throw new Error('describe was read'); }, ...over,
}) as unknown as CardUi;
const line = (n: number): string => 'x'.repeat(n);

describe('the face line is measured', () => {
  test('the limits are 120 and, for a roomy face, 85', () => {
    expect(FACE_LINE_MOST).toBe(120);
    expect(FACE_LINE_ROOMY).toBe(85);
  });

  test('faceLineOf is the summary, called with the settings where it is a function', () => {
    expect(faceLineOf({ summary: 'Folds a post.' }, settings)).toBe('Folds a post.');
    const seen: Settings[] = [];
    expect(faceLineOf({ summary: (s: Settings) => { seen.push(s); return 'Folds a post for 7 days.'; } }, settings)).toBe('Folds a post for 7 days.');
    expect(seen).toEqual([settings]);
    expect(seen[0]).toBe(settings);
  });
});

describe('the sheet sizes a long face line down', () => {
  const sheet = (summary: string, size: 'sheet' | 'fan' | 'slot' | 'phone' = 'sheet') => {
    const face = { ...faceOf(rulesOf(), undefined, settings), summary };
    const { container } = render(<Postcard face={face} size={size} as="article" />);
    return container.firstElementChild as HTMLElement;
  };

  test('a line of more than 85 characters marks the sheet long', () => {
    expect(sheet(line(86)).getAttribute('data-kb-line')).toBe('long');
    expect(sheet(line(120)).getAttribute('data-kb-line')).toBe('long');
  });

  test('[holds] a line of 85 characters or fewer marks nothing', () => {
    expect(sheet(line(85)).hasAttribute('data-kb-line')).toBe(false);
    expect(sheet('Short.').hasAttribute('data-kb-line')).toBe(false);
  });

  test('the length is counted in code points, not in UTF-16 units', () => {
    const roomy = '😀'.repeat(85);
    expect(roomy.length).toBe(170);
    expect(sheet(roomy).hasAttribute('data-kb-line')).toBe(false);
    expect(sheet('😀'.repeat(86)).getAttribute('data-kb-line')).toBe('long');
  });

  test('[holds] at any other size there is never a mark', () => {
    for (const size of ['fan', 'slot', 'phone'] as const) expect(sheet(line(120), size).hasAttribute('data-kb-line')).toBe(false);
  });
});

describe('a card with no live view says its face line', () => {
  const rules = { name: 'Probe' };
  const view = (ui: object | undefined, s?: Settings, plays: readonly CardPlay[] = []) => defaultView(rules, ui as never, s, undefined, plays).state;

  test('the status comes first, a string or a function of the plays', () => {
    expect(view(uiOf({ summary: 'Face line.' }), settings)).toBe('Ink on this post');
    expect(view(uiOf({ status: () => '2 of 3 stacked' }), settings)).toBe('2 of 3 stacked');
  });

  test('with no status, a string summary is the state', () => {
    expect(view(uiOf({ status: undefined, summary: 'Face line.' }), settings)).toBe('Face line.');
    expect(view(uiOf({ status: undefined, summary: 'Face line.' }))).toBe('Face line.');
  });

  test('with no status, a function summary is called with the settings', () => {
    const seen: Settings[] = [];
    expect(view(uiOf({ status: undefined, summary: (s: Settings) => { seen.push(s); return 'Face line for 7 days.'; } }), settings)).toBe('Face line for 7 days.');
    expect(seen[0]).toBe(settings);
  });

  test('a function summary with no settings is skipped, and so is a missing one: the card\'s name is the state', () => {
    expect(view(uiOf({ status: undefined, summary: () => 'Face line.' }))).toBe('Probe');
    expect(view(uiOf({ status: undefined, summary: undefined }), settings)).toBe('Probe');
    expect(view(undefined, settings)).toBe('Probe');
  });

  test('describe is never read, so its first sentence is never the state', () => {
    expect(view(uiOf({ status: undefined, summary: undefined, describe: () => 'It is described. At length.' }), settings)).toBe('Probe');
  });
});

describe('instanceUiProblems holds each card\'s words', () => {
  const door = {
    title: 'T', label: 'Made up', note: 'N', prompt: { title: 'P', line: 'L' },
    cast: [{ key: 'a', name: 'Ann', rank: 0, posts: 1 }, { key: 'b', name: 'Bo', rank: 2, posts: 9 }],
    posts: [{ by: 'a', body: 'Hi', reactions: { fire: 1 } }, { by: 'b', body: 'Yo', reactions: { tea: 2 } }],
  };
  const looks = { face: { description: () => 'Earns.', hurtsBy: () => 'Hurt.' }, heel: { description: () => 'Earns.', hurtsBy: () => 'Hurt.' } };
  const run = (ui: Record<string, unknown>, rules: Record<string, unknown> = {}): string[] => {
    const instance = { reactions: [{ key: 'fire' }, { key: 'tea' }], ranks: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], classes: [{ key: 'face' }, { key: 'heel' }], cards: [rulesOf(rules)], settings };
    const all = instanceUiProblems({
      onboarding: { tips: {}, letter: 'Hi.' }, conduct: { version: 1, sections: [{ key: 'a', title: 'A.', text: 'x' }] }, licensing: { source: 'https://example.com/source', terms: 'Terms.', credits: [] },
      frontDoor: door, cards: [uiOf(ui)], classLooks: looks,
      copy: { roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff', stickyPrefix: 'Sticky:', adminStaffPins: 'Pins', adminUnpin: 'Unpin', adminUnpinRefused: 'No.', marketName: 'Market', tradingPostName: 'Trading Post' },
    } as never, instance as never);
    return all.filter((p) => p.includes('zz-probe'));
  };

  test('[holds] a card whose words are all in order raises nothing', () => {
    expect(run({})).toEqual([]);
  });

  test('an empty face line is a problem naming the card', () => {
    for (const summary of ['', () => '']) {
      const problems = run({ summary });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('face line');
    }
  });

  test('a face line over the most is a problem with its length, and one of exactly the most is not', () => {
    const problems = run({ summary: line(FACE_LINE_MOST + 1) });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('face line');
    expect(problems[0]).toContain('121');
    expect(run({ summary: line(120) })).toEqual([]);
    expect(run({ summary: '😀'.repeat(120) })).toEqual([]);
    expect(run({ summary: () => line(121) })).toHaveLength(1);
  });

  test('an effect that is empty under the settings is a problem', () => {
    const problems = run({ effect: () => '' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('effect');
  });

  test('a card with no span, that is not set or instant, and gives no words for one, is a problem', () => {
    const problems = run({}, { lasts: undefined });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('lasts');
  });

  test('[holds] a card with no span is fine when it is set, instant, or says its own lasts', () => {
    expect(run({}, { lasts: undefined, play: 'set' })).toEqual([]);
    expect(run({}, { lasts: undefined, cuts: { upTo: 'common' } })).toEqual([]);
    expect(run({ lasts: () => 'No limit' }, { lasts: undefined })).toEqual([]);
    expect(run({}, { lasts: { unit: 'day', count: 3 } })).toEqual([]);
  });

  test('a card that costs more on a very long post and says nothing of it is a problem, and is not once it does', () => {
    const dearer = { playPrice: (_s: Settings, t: { reach: string; length: number }) => Math.min(200, t.reach === 'post' ? t.length : 0) };
    const problems = run({}, dearer);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('extra');
    expect(run({ extra: () => '+0.25 per 50 characters it covers, 2.00 at most' }, dearer)).toEqual([]);
    expect(run({}, { playPrice: () => 0 })).toEqual([]);
  });

  test('each defect is its own string', () => {
    const problems = run({ summary: '', effect: () => '' }, { lasts: undefined });
    expect(problems).toHaveLength(3);
    expect(problems.some((p) => p.includes('face line'))).toBe(true);
    expect(problems.some((p) => p.includes('effect'))).toBe(true);
    expect(problems.some((p) => p.includes('lasts'))).toBe(true);
  });
});
