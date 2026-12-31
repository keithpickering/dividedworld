/** The test world's own stand-ins, held to what a real instance's are held to. */
import { cleanup } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { applicationProblems, place } from '../rules/application.ts';
import { useKayfa } from './context.tsx';
import { renderInWorld, testInstance } from './test-world.tsx';

afterEach(cleanup);

test('the test world has a sound application form that places both of its classes', () => {
  let ui: ReturnType<typeof useKayfa>['ui'] | undefined;
  function Probe() {
    ui = useKayfa().ui;
    return null;
  }
  renderInWorld(<Probe />);
  const form = ui?.application;
  expect(form).toBeDefined();
  const classes = testInstance.classes.map((c) => c.key);
  expect(applicationProblems(form!, classes)).toEqual([]);
  expect(form!.sections.flatMap((s) => s.questions).map((q) => q.kind)).toEqual(['email', 'name', 'pronouns', 'choice', 'choice', 'waiver']);
  const [a, b] = form!.sections.flatMap((s) => s.questions).filter((q) => q.kind === 'choice');
  expect(place(form!, classes, { [a!.key]: 0, [b!.key]: 0 })).toBe('face');
  expect(place(form!, classes, { [a!.key]: 1, [b!.key]: 1 })).toBe('heel');
});
