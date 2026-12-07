/**
 * The post that makes its room late, for e2e/settled.spec.ts (deterministic end-to-end plan, Task 5): post #41 of the boards fixture at the Main board's moment,
 * wearing a play of Hype Up whose effect is replaced by `LateRoom` (e2e/late-room.tsx). The story is the end-to-end build's alone: web/src/data/fixtures/stories.tsx adds
 * `e2e/*.board.stories.tsx` to its globs, and Storybook's own catalogue (`.storybook/main.ts`) never reads this folder.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { Frame } from '../engine/ui/frame/Frame.tsx';
import { KayfaProvider, useKayfa } from '../engine/ui/context.tsx';
import type { Fake } from '../engine/ui/data/fake.ts';
import { useLocation } from '../engine/ui/router.tsx';
import { LoadedThread } from '../engine/ui/loaded.tsx';
import { LateRoom } from './late-room.tsx';

/** The card whose effect `LateRoom` stands in for: any card that reaches a post and folds no row. */
const CARD = 'hype-up';

function Late() {
  const kayfa = useKayfa();
  const { api, ui } = kayfa;
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  const [seeded, setSeeded] = useState<string | null>(null);
  const late = useMemo(() => ({ ...kayfa, ui: { ...ui, cards: ui.cards.map((c) => (c.key === CARD ? { ...c, Effect: LateRoom } : c)) } }), [kayfa, ui]);
  useEffect(() => {
    if (thread === null) return;
    let live = true;
    void (async () => {
      const [[target], [caster]] = await Promise.all([api.acts(thread, 41, 41), api.acts(thread, 42, 42)]);
      if (!target || !caster?.character) return;
      (api as Fake).seed.card(caster.character, target.id, CARD, { layer: 1, live: true, config: {}, message: 'Late room' });
      if (live) setSeeded(thread);
    })();
    return () => { live = false; };
  }, [api, thread]);
  return <KayfaProvider value={late}><Frame>{thread && seeded === thread ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}</Frame></KayfaProvider>;
}

const meta: Meta<typeof Late> = {
  title: 'E2E/Late Room',
  component: Late,
  parameters: { moment: '01-main', layout: 'fullscreen' },
};
export default meta;

export const Grows: StoryObj<typeof Late> = {};
