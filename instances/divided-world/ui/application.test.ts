/**
 * Divided World's fighter application form (plan Task 2, and the Task 2 bullet of the amendment of 2026-12-08): the sheet's
 * sections in order, the design's weights and tie points, the balance over every answer set and scale setting, the forum
 * option that starts the Fan Site theme, and the form passing the engine's checks.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applicationProblems, formTheme, place, type Question } from '../../../engine/rules/application.ts';
import { classes } from '../classes/index.ts';
import { application } from './application.ts';

const CLASS_ORDER = classes.map((c) => c.key);
/* The profile fields the instance declares (settings.ts, Task 3). */
const PROFILE_FIELDS = ['bio'];
const CHOICE_KEYS = ['disagree', 'debate', 'spriteSheet', 'mods'] as const;

const questions = application.sections.flatMap((s) => s.questions);
const question = (key: string): Question => {
  const q = questions.find((x) => x.key === key);
  assert.ok(q, `the form asks "${key}"`);
  return q;
};
const choice = (key: string) => {
  const q = question(key);
  assert.equal(q.kind, 'choice', `"${key}" is a choice`);
  return q as Extract<Question, { kind: 'choice' }>;
};

/* The design's table (docs/plans/2026-12-05-fighter-application-design.md, 3.1), options A to D. */
const WEIGHTS = {
  disagree: [{ technician: 2, face: 1 }, { heel: 2, tweener: 1 }, { lurker: 1, technician: 1 }, { jabroni: 2, lurker: 1 }],
  debate: [{ face: 2, technician: 1 }, { heel: 2, jabroni: 1 }, { lurker: 2, tweener: 1 }, { tweener: 2, heel: 1 }],
  spriteSheet: [{ face: 2, technician: 1 }, { heel: 2, technician: 1 }, { jabroni: 2, face: 1 }, { lurker: 2, heel: 1 }],
  mods: [{ lurker: 2, jabroni: 1 }, { technician: 2 }, { face: 2, tweener: 1 }, { jabroni: 2, tweener: 1 }],
};

test('the sheet has its four sections in order, with the questions the owner drafted', () => {
  assert.deepEqual(application.sections.map((s) => s.title), [
    'GENERAL INFORMATION', 'POSTER APTITUDE PORTION', 'CLASS PLACEMENT ANALYSIS', 'PERSONAL AUTONOMY WAIVER',
  ]);
  assert.deepEqual(application.sections[0]!.questions.map((q) => q.key), ['email', 'name', 'pronouns', 'bio', 'forums']);
  assert.deepEqual(application.sections[1]!.questions.map((q) => q.key), ['postingValue', 'popularityNow', 'popularityWanted']);
  assert.deepEqual(application.sections[2]!.questions.map((q) => q.key), [...CHOICE_KEYS]);
  assert.deepEqual(application.sections[3]!.questions.map((q) => q.key), ['waiver']);
  assert.equal(application.placement.section, 'CLASS PLACEMENT ANALYSIS');
});

test('the three changes to the draft are on the sheet', () => {
  assert.equal(question('bio').text, 'Briefly describe your main character (appearance, hobbies, species, temperament, ambitions, allergies, etc.)');
  assert.equal((question('bio') as { hint?: string }).hint, 'Shown on your main character\'s profile.');
  assert.equal((question('email') as { hint?: string }).hint, 'Your code is sent here.');
  assert.equal(question('pronouns').text, 'Main Character Pronouns');
});

test('each placement choice carries the design\'s weights, options A to D in order', () => {
  for (const key of CHOICE_KEYS) assert.deepEqual(choice(key).options.map((o) => o.weights), WEIGHTS[key], key);
});

test('the Mario Fan Games Galaxy box starts the board on the Fan Site theme', () => {
  const forums = question('forums') as Extract<Question, { kind: 'checks' }>;
  assert.deepEqual(forums.options[0], { text: 'Mario Fan Games Galaxy', theme: 'fan-site' });
  assert.equal(formTheme(application, { forums: [0] }), 'fan-site');
  assert.equal(formTheme(application, { forums: [1] }), null);
});

test('fan-site is one of the instance\'s themes', () => {
  /* A node test cannot import index.ts (its ?url and ?preview imports are Vite's), so the theme list is read from its source. */
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const start = source.indexOf('themes: Object.freeze([');
  assert.ok(start >= 0, 'index.ts declares ui.themes');
  const block = source.slice(start, source.indexOf(']),', start));
  assert.match(block, /\{ key: 'fan-site',/u);
});

test('the instance\'s form passes the engine\'s checks', () => {
  assert.deepEqual(applicationProblems(application, CLASS_ORDER, PROFILE_FIELDS), []);
});

test('every class is reachable, and each places between 5% and 30% over all 256 answer sets and 216 scale settings', () => {
  const counts = new Map<string, number>(CLASS_ORDER.map((c) => [c, 0]));
  const scaleSets: Record<string, number>[] = [];
  for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) for (let c = 0; c <= 5; c++) {
    scaleSets.push({ postingValue: a, popularityNow: b, popularityWanted: c });
  }
  assert.equal(scaleSets.length, 216);
  let total = 0;
  for (let i = 0; i < 4 ** CHOICE_KEYS.length; i++) {
    const answers: Record<string, number> = {};
    CHOICE_KEYS.forEach((key, k) => { answers[key] = Math.floor(i / 4 ** k) % 4; });
    for (const scales of scaleSets) {
      const placed = place(application, CLASS_ORDER, answers, scales);
      assert.notEqual(placed, null, 'every answer set places');
      counts.set(placed!, counts.get(placed!)! + 1);
      total++;
    }
  }
  assert.equal(total, 256 * 216);
  /* The design's own figures (lurker 20.7, jabroni 18.7, face 17.9, heel 17.2, technician 16.8, tweener 8.7, 2026-12-05) do not
   * reproduce under the design's tie rules; measured 2026-12-08 with this build: face 18.3, heel 17.9, jabroni 18.9,
   * technician 17.0, tweener 7.3, lurker 20.7. The test asserts only what the design requires, the range. */
  for (const c of CLASS_ORDER) {
    const pct = (counts.get(c)! * 100) / total;
    assert.ok(pct >= 5 && pct <= 30, `${c} places ${pct.toFixed(1)}%, between 5% and 30%`);
  }
});

test('no PLACEHOLDER(Task 12) remains in instances/divided-world/ui', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const dir = new URL('.', import.meta.url).pathname;
  const marker = 'PLACEHOLDER' + '(Task 12)';
  const hits: string[] = [];
  const walk = (d: string): void => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|css|json|md)$/u.test(f) && f !== 'application.test.ts' && readFileSync(p, 'utf8').includes(marker)) hits.push(p);
    }
  };
  walk(dir);
  assert.deepEqual(hits, []);
});
