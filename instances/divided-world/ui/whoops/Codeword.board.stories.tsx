/**
 * Whoops! ink over a post that holds a secret emoji (docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md; docs/plans/2026-11-29-secret-emoji-design.md, section 3): nine short paragraphs, the fifth
 * with the codeword :example: in its middle, drawn as a fixture pool's picture, and a splat cast by a third player's character over the whole post, untouched. Under a cover the picture is one unit over the
 * codeword's offsets (engine/ui/bbcode/render.tsx), judged by the picture's own box and never by its tip's, which stands off it; e2e/obstacles.spec.ts holds that in a browser. Open it at 1280 by 800.
 */
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { KayfaProvider, useKayfa } from '../../../../engine/ui/context.tsx';
import { codewordHash } from '../../../../engine/rules/emoji.ts';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import type { World } from '../../../../engine/ui/story.tsx';
import ART from './codeword-face.svg?url&no-inline';
import { storyWork } from '../../../../engine/ui/story-moves.ts';

const TITLE = 'Ink over a codeword';
const T0 = Date.UTC(2026, 10, 29, 9, 0);
const MIN = 60_000;
/*
 * A made-up codeword and a plain circle for its picture, as the BBCode tags' board has: no real picture is used. It is served as a file (`?url&no-inline`, never a data URI, however small), as a real instance serves its
 * art, so a picture that has not loaded yet is a case e2e/obstacles.spec.ts can make, by holding the file's answer back.
 */
const POOL = [{ hash: codewordHash(':example:'), name: 'a grinning face', art: ART }];
const WORDS = Array.from({ length: 9 }, (_, i) => (i === 4 ? 'line 5 has some words before :example: and some after it' : `line ${i + 1} has some words before the middle and some after it`)).join('\n\n');

function InkedThread() {
  const { api } = useKayfa();
  const [id, setId] = useState<string | null | 'missing'>(null);
  useEffect(() => {
    void storyWork((async () => {
      for (const board of await api.boards()) {
        const found = (await api.threads(board.id, { offset: 0, limit: 50 })).threads.find((t) => t.title === TITLE);
        if (found) { setId(found.id); return; }
      }
      setId('missing');
    })());
  }, [api]);
  if (id === 'missing') return <p role="alert">The story's world has no thread titled "{TITLE}".</p>;
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

const world: World = (fake, instance) => {
  const { seed } = fake;
  const player = seed.account('player');
  const rival = seed.account('rival');
  const caster = seed.character(seed.account('caster', { seasoned: true }), 'Casty', (instance.classes[2] ?? instance.classes[0]!).key, { at: T0 - 60 * MIN });
  const geno = seed.character(rival, 'Geno', (instance.classes[1] ?? instance.classes[0]!).key, { at: T0 - 60 * MIN });
  const board = (instance.boards.find((b) => !b.system) ?? instance.boards[0]!).slug;
  const { thread } = seed.thread(board, geno, TITLE, 'A thread with a codeword in a post under ink.', { at: T0 });
  const post = seed.post(thread, geno, WORDS, { at: T0 + MIN });
  seed.card(caster, post, 'whoops', { layer: 1, live: true, config: { color: '#19e3ff', seed: 2591 }, message: 'Whoops', at: T0 + 2 * MIN });
  fake.signInAs(player);
};

/* The pool the instance would give; the decorator puts it in the context the preview fixed. */
const withPool: Decorator = (Story) => {
  const kayfa = useKayfa();
  return <KayfaProvider value={{ ...kayfa, ui: { ...kayfa.ui, secretEmoji: POOL } }}><Story /></KayfaProvider>;
};

const meta: Meta<typeof InkedThread> = {
  title: 'Boards/01 Whoops codeword',
  component: InkedThread,
  parameters: { world, path: '/t/x', layout: 'fullscreen' },
  decorators: [withPool],
};
export default meta;

type Story = StoryObj<typeof InkedThread>;

/** The post under ink, the picture in the middle of its fifth paragraph. */
export const Inked: Story = {};
