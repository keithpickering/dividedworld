/**
 * A page for e2e/axe.spec.ts, the self-test of e2e/axe.ts's two passes (deterministic end-to-end plan, Task 10; design section 3): the boards fixture's thread, and a 16 px button
 * 2 px beside the first post's permalink. The address (`crowd` for any of it) says which button it is: `mark` puts `data-kb-obstacle` on it, `name` gives it an accessible name, and `push` makes the
 * obstacle push the forum aside instead of overlaying it (a marked in-flow spacer, and a forum button the spacer leaves 2 px from the permalink). The story is the end-to-end build's alone, served as
 * e2e/late-room.board.stories.tsx is.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Frame } from '../engine/ui/frame/Frame.tsx';
import { useLocation } from '../engine/ui/router.tsx';
import { LoadedThread } from '../engine/ui/loaded.tsx';

/** Read once as the module loads: the app rewrites its address once it is up (as e2e/late-room.tsx notes). */
const PARAMS = new URLSearchParams(globalThis.location?.search);
const MARK = PARAMS.has('mark');
const NAME = PARAMS.has('name');
const PUSH = PARAMS.has('push');
/** Without `crowd` the story is the thread alone, which the a11y sweep (e2e/a11y.spec.ts) reads with every board story. */
const CROWD = PARAMS.has('crowd');
const SIZE = 16;
/** Axe judges an undersized target by a 24 px circle on its center: a 16 px button reaches 4 px past its own edge, so a gap of 4 or more is no crowding at all and 2 is. */
const GAP = 2;
const SPACER = 60;
const BOX = { width: SIZE, height: SIZE, padding: 0, border: '1px solid #000', background: '#fff' } as const;

/** Where the first permalink is, once the thread has drawn it. */
function usePermalink(): { rect: DOMRect; host: Element } | null {
  const [at, setAt] = useState<{ rect: DOMRect; host: Element } | null>(null);
  useLayoutEffect(() => {
    let frame = 0;
    const look = () => {
      const link = document.querySelector('a[aria-label^="Permalink to post"]');
      if (link?.parentElement) setAt({ rect: link.getBoundingClientRect(), host: link.parentElement }); else frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, []);
  return at;
}

function Crowd() {
  const found = usePermalink();
  if (!found || !CROWD) return null;
  const { rect: at, host } = found;
  /* Absolute in the permalink's own header, as an ad is in its post: a fixed box in the body is not a neighbor to axe's grid. */
  const parent = (host as HTMLElement).offsetParent ?? document.body;
  const o = parent.getBoundingClientRect();
  const top = at.top + (at.height - SIZE) / 2 - o.top - parent.clientTop + parent.scrollTop;
  const edge = at.right - o.left - parent.clientLeft + parent.scrollLeft;
  if (PUSH) {
    /* The spacer is the obstacle, in flow, and the forum's own button comes after it: the spacer is what leaves the button 2 px from the permalink. */
    return createPortal(
      <div className="e2e-push" style={{ position: 'absolute', top, left: edge + GAP - SPACER, display: 'flex', alignItems: 'center' }}>
        <span data-kb-obstacle="" aria-hidden="true" style={{ display: 'inline-block', width: SPACER, height: SIZE }} />
        <button type="button" className="e2e-pushed" aria-label="Pushed control" style={BOX} />
      </div>, host);
  }
  return createPortal(
    <div className="e2e-crowd" style={{ position: 'absolute', top, left: edge + GAP }}>
      <button type="button" className="e2e-small" {...(MARK ? { 'data-kb-obstacle': '' } : {})} {...(NAME ? { 'aria-label': 'Small control' } : {})} style={BOX} />
    </div>, host);
}

function Page() {
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  return <Frame>{thread ? <><LoadedThread thread={thread} /><Crowd /></> : <div aria-busy="true" />}</Frame>;
}

const meta: Meta<typeof Page> = {
  title: 'E2E/Axe Obstacle',
  component: Page,
  parameters: { moment: '01-main', layout: 'fullscreen' },
};
export default meta;

export const Crowded: StoryObj<typeof Page> = {};
