/**
 * The end-to-end build's story route: the board match's stories (`engine/ui/**\/*.board.stories.tsx`, and an instance's own beside its art, `instances/*\/ui/**\/*.board.stories.tsx`),
 * each found by the id Storybook gives it and composed with the preview's decorators, as Storybook
 * renders it, so a story that asks for a world gets the fake with the app's providers around it.
 * The board match opens one at `?fixture=boards&story=<id>` (address.ts; e2e/boards.spec.ts), at the
 * board's size, and reads it by role and name as it reads the app.
 *
 * Only web/src/main.tsx's end-to-end branch loads this module, and it is the composition root's,
 * like the fixture beside it: the preview it imports names an instance. The preview carries the
 * fake (engine/ui/data/fake.ts) and with it the marker tools/check-web-bundle.mjs looks for, so a
 * production bundle that carried the route would fail the check.
 */
import { composeStories, setProjectAnnotations } from '@storybook/react-vite';
import type { ComponentType } from 'react';
import { setSoundPreference } from '../../../../engine/ui/audio/sound.ts';
import { DEFAULT_PREFERENCES } from '../../../../engine/ui/data/api.ts';
import type { WorldParameters } from '../../../../engine/ui/story.tsx';
import * as preview from '../../../../.storybook/preview.tsx';

setProjectAnnotations(preview as never);

const modules = import.meta.glob<Record<string, unknown>>(['../../../../engine/ui/**/*.board.stories.tsx', '../../../../instances/*/ui/**/*.board.stories.tsx', '../../../../e2e/**/*.board.stories.tsx'], { eager: true });

type Composed = ComponentType & { readonly id: string; readonly parameters?: WorldParameters };
const STORIES: ReadonlyMap<string, Composed> = new Map(
  Object.values(modules).flatMap((mod) => Object.values(composeStories(mod as never) as Record<string, Composed>).map((s) => [s.id, s] as const)),
);

/** Every board story's id, sorted. */
export const BOARD_STORY_IDS: readonly string[] = [...STORIES.keys()].sort();

/** The story an id names, ready to render; throws naming the id and every one there is. */
export function boardStory(id: string): ComponentType {
  const story = STORIES.get(id);
  if (!story) throw new Error(`There is no board story with the id "${id}". The board stories are: ${BOARD_STORY_IDS.join(', ')}.`);
  /* The app turns the game bus on from the account's preferences; a story has no account, so it is told the device's defaults with game sound on, and
     a sound story can be listened to. A story that must stay silent says `parameters.silent`. */
  setSoundPreference({ ...DEFAULT_PREFERENCES, gameSound: story.parameters?.silent ? 'off' : 'on' });
  return story;
}
