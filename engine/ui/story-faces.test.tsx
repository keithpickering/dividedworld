/** The stories' stand-in faces: each a drawn square picture in a data URL, so no story asks the network for one, and no two alike, so a row's face can be told from its neighbor's. */
import { expect, test } from 'vitest';
import { STORY_FACES } from './story-faces.ts';

test('every stand-in is its own drawing, in a data URL a picture can load', () => {
  const faces = Object.values(STORY_FACES);
  for (const f of faces) {
    expect(f).toMatch(/^data:image\/svg\+xml;utf8,<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100">.*<\/svg>$/u);
    expect(f).not.toMatch(/undefined|#/u);
  }
  expect(new Set(faces).size).toBe(faces.length);
  expect(STORY_FACES.red).toContain('fill="firebrick"');
});
