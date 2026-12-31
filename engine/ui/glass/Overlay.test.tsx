/**
 * The glass's overlay (the web plan's glass amendment to Task 3): it opens over what it was opened
 * from, dims it, holds focus, closes on Esc and returns focus. It is the board's modal underneath
 * (engine/ui/modal.tsx), so the two share one stack: Esc closes only the top one, and an Esc inside
 * an overlay on a glass page closes the overlay and leaves the page.
 */
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useRef, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { Modal } from '../modal.tsx';
import { renderInWorld } from '../test-world.tsx';
import { Overlay, useInDialog } from './Overlay.tsx';
import { Page } from './Page.tsx';
import { Layers } from './layer.tsx';
import { CUE_WORLD, heard } from './cue-recorder.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const signedIn = (fake: Fake) => fake.signInAs(fake.seed.account('me'));

function Opener({ inModal = false }: { readonly inModal?: boolean }) {
  const [open, setOpen] = useState(false);
  const overlay = open && (
    <Overlay title="Turn Pipewrench" surface="turn" onClose={() => setOpen(false)}>
      <button type="button">Confirm the Turn</button>
    </Overlay>
  );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Turn</button>
      {inModal ? <Modal title="A dialog" onClose={() => {}}><button type="button" onClick={() => setOpen(true)}>Open over</button>{overlay}</Modal> : overlay}
    </>
  );
}

afterEach(cleanup);

describe('the overlay', () => {
  test('is a dialog named by its title, over its own smoke, with focus inside', async () => {
    renderInWorld(<Opener />, { path: '/characters', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    const dialog = screen.getByRole('dialog', { name: 'Turn Pipewrench' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.querySelector('.kb-smoke')).toHaveAttribute('data-kb-surface', 'turn');
    expect(screen.getByRole('button', { name: 'Confirm the Turn' })).toHaveFocus();
  });
  test('Esc inside an overlay on a glass page closes the overlay and leaves the page, focus returned', async () => {
    renderInWorld(<Page surface="characters"><Opener /></Page>, { path: '/characters', seed: signedIn });
    const turn = await screen.findByRole('button', { name: 'Turn' });
    await userEvent.click(turn);
    expect(screen.getByRole('dialog', { name: 'Turn Pipewrench' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Turn Pipewrench' })).toBeNull();
    expect(window.location.pathname).toBe('/characters');
    expect(turn).toHaveFocus();
  });
  test('the page behind is inert while it is open, and its Close closes it', async () => {
    const { container } = renderInWorld(<Opener />, { path: '/characters', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    expect(container).toHaveAttribute('inert');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(container).not.toHaveAttribute('inert');
  });
  test('over a board modal, it is the top of the one stack: Esc closes it and leaves the modal', async () => {
    renderInWorld(<Opener inModal />, { path: '/characters', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'Open over' }));
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Turn Pipewrench' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'A dialog' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open over' })).toHaveFocus();
  });
});

/*
 * The box is no scroller (the glass look plan, Task 3): what scrolls is its inner part, so the keys that scroll (PageDown, Space, the arrows)
 * are that part's only where focus stands inside it. Focus that comes to the box (a press on the words, which focuses the nearest thing that
 * takes focus; the layer's own fallback where nothing in it does) is handed to the part, which takes focus without being a Tab stop; the
 * dialog is still what is named, and Tab and Shift+Tab from the part stay inside. e2e/glass-dialogs.spec.ts reads the scrolling itself.
 */
describe('the scroll keys are the part that scrolls', () => {
  const scroller = () => screen.getByRole('dialog').querySelector<HTMLElement>(':scope > .kb-glass-dialog-scroll')!;
  test('focus that comes to the box is handed to the part that scrolls, which is no Tab stop', async () => {
    renderInWorld(<Opener />, { path: '/characters', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    act(() => { screen.getByRole('dialog', { name: 'Turn Pipewrench' }).focus(); });
    expect(scroller()).toHaveFocus();
    expect(scroller()).toHaveAttribute('tabindex', '-1');
    expect(scroller()).not.toHaveAttribute('role');
  });
  test('a press on the words leaves focus on the part that scrolls', async () => {
    renderInWorld(<Overlay title="Words" surface="turn" onClose={() => undefined}><p>Long words</p><button type="button">Go</button></Overlay>, { path: '/characters', seed: signedIn });
    await userEvent.click(screen.getByText('Long words'));
    expect(scroller()).toHaveFocus();
  });
  test('an overlay with nothing in it to focus gives focus to the part that scrolls', () => {
    renderInWorld(<Overlay title="Only words" surface="effect" closeAt="none" onClose={() => undefined}><p>Nothing to press</p></Overlay>, { path: '/characters', seed: signedIn });
    expect(scroller()).toHaveFocus();
  });
  test('from the part that scrolls, Shift+Tab goes round to the last control and Tab to the first', async () => {
    renderInWorld(<Overlay title="Words" surface="turn" onClose={() => undefined}><p>Long words</p><button type="button">First</button><button type="button">Last</button></Overlay>, { path: '/characters', seed: signedIn });
    act(() => { scroller().focus(); });
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
    act(() => { scroller().focus(); });
    await userEvent.keyboard('{Tab}');
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });
});

describe('over a glass page (the web plan\'s 2026-10-30 amendment to Task 9)', () => {
  /* jsdom lays nothing out: the menu bar's box is given, the board's 84px at the top or scrolled away. */
  const boxAt = (top: number) => () => ({ x: 0, y: top, top, left: 0, right: 1440, bottom: top + 84, width: 1440, height: 84, toJSON: () => ({}) });
  const overlayOf = (name: string) => screen.getByRole('dialog', { name }).closest<HTMLElement>('.kb-glass-overlay')!;

  test('leaves the menu bar in view, dimmed and inert, and starts under it; Esc gives the page back as it was', async () => {
    renderInWorld(<Page surface="characters"><Opener /></Page>, { path: '/characters', seed: signedIn });
    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    menu.getBoundingClientRect = boxAt(0);
    const turn = screen.getByRole('button', { name: 'Turn' });
    await userEvent.click(turn);
    expect(overlayOf('Turn Pipewrench').style.getPropertyValue('--kb-glass-overlay-top')).toBe('84px');
    expect(menu.closest('[inert]')).not.toBeNull();
    expect(menu).toHaveAttribute('data-kb-dimmed');
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(menu.closest('[inert]')).toBeNull();
    expect(menu).not.toHaveAttribute('data-kb-dimmed');
    expect(turn).toHaveFocus();
  });
  test('a menu bar scrolled out of view is not made room for: the overlay covers the window', async () => {
    renderInWorld(<Page surface="characters"><Opener /></Page>, { path: '/characters', seed: signedIn });
    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    menu.getBoundingClientRect = boxAt(-400);
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    expect(overlayOf('Turn Pipewrench').style.getPropertyValue('--kb-glass-overlay-top')).toBe('0px');
  });
  test('on the board, with no menu bar, the overlay covers the window', async () => {
    renderInWorld(<Opener />, { path: '/characters', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'Turn' }));
    expect(overlayOf('Turn Pipewrench').style.getPropertyValue('--kb-glass-overlay-top')).toBe('0px');
  });

  test('two stacked: the menu bar stays dimmed and inert until the last one closes', async () => {
    function Stacked() {
      const [open, setOpen] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setOpen(1)}>Open</button>
          {open >= 1 && (
            <Overlay title="First" surface="turn" onClose={() => setOpen(0)}>
              <button type="button" onClick={() => setOpen(2)}>Open the second</button>
              {open >= 2 && <Overlay title="Second" surface="turn" onClose={() => setOpen(1)}><button type="button">Inside</button></Overlay>}
            </Overlay>
          )}
        </>
      );
    }
    renderInWorld(<Page surface="characters"><Stacked /></Page>, { path: '/characters', seed: signedIn });
    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open the second' }));
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Second' })).toBeNull();
    expect(menu).toHaveAttribute('data-kb-dimmed');
    expect(menu.closest('[inert]')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(menu).not.toHaveAttribute('data-kb-dimmed');
    expect(menu.closest('[inert]')).toBeNull();
  });

  test('one that goes without closing (its page moved on under it) leaves the menu bar lit', async () => {
    let hide: () => void = () => {};
    function Gone() {
      const [shown, setShown] = useState(true);
      hide = () => setShown(false);
      return shown ? <Overlay title="Gone" surface="turn" onClose={() => {}}><button type="button">Inside</button></Overlay> : null;
    }
    renderInWorld(<Page surface="characters"><Gone /></Page>, { path: '/characters', seed: signedIn });
    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    expect(menu).toHaveAttribute('data-kb-dimmed');
    act(() => hide());
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(menu).not.toHaveAttribute('data-kb-dimmed');
    expect(menu.closest('[inert]')).toBeNull();
  });
});

/*
 * Task 2.1: the React picker is the first overlay that opens by what it was opened from. Its board
 * names the dialog more fully than its heading, sets its count in the bar, has no Close in the bar,
 * and stands by the post it reacts to.
 */
describe('a popover overlay (the React picker\'s)', () => {
  function Pop({ anchored = true }: { readonly anchored?: boolean }) {
    const [open, setOpen] = useState(false);
    const row = useRef<HTMLDivElement>(null);
    return (
      <>
        <div ref={row} data-testid="row"><button type="button" onClick={() => setOpen(true)}>React</button></div>
        {open && (
          <Overlay
            title="React" label="React to Alex's post" surface="react" describedBy="count"
            aside={<span id="count">2 of 3 left</span>} anchor={anchored ? row : undefined} sheetBelow={572} onClose={() => setOpen(false)}
          >
            <button type="button">Fire</button>
          </Overlay>
        )}
      </>
    );
  }
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  test('is named by its label where that says more than its title, described by what it names, with its aside in the bar', async () => {
    renderInWorld(<Pop />, { path: '/t/1', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'React' }));
    const dialog = screen.getByRole('dialog', { name: 'React to Alex\'s post' });
    expect(dialog).toHaveAccessibleDescription('2 of 3 left');
    expect(within(dialog).getByRole('heading', { name: 'React' })).toBeInTheDocument();
    expect(dialog.querySelector('.kb-glass-dialog-bar')).toHaveTextContent(/^React2 of 3 leftClose$/u);
  });

  test('Close stands in the bar, before the body in the order Tab goes: focus opens on the body, and Tab comes round to Close', async () => {
    renderInWorld(<Pop />, { path: '/t/1', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'React' }));
    const dialog = screen.getByRole('dialog', { name: 'React to Alex\'s post' });
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['Close', 'Fire']);
    expect(screen.getByRole('button', { name: 'Fire' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Fire' })).toHaveFocus();
  });

  test('opened by an anchor, it stands below it, its left edge at the anchor\'s, inside the window', async () => {
    renderInWorld(<Pop />, { path: '/t/1', seed: signedIn });
    vi.spyOn(screen.getByTestId('row'), 'getBoundingClientRect').mockReturnValue(rect(224, 160, 300, 24));
    await userEvent.click(screen.getByRole('button', { name: 'React' }));
    const dialog = screen.getByRole('dialog', { name: 'React to Alex\'s post' });
    expect(dialog).toHaveAttribute('data-kb-place', 'below');
    expect(dialog.style.position).toBe('absolute');
    expect(parseFloat(dialog.style.left)).toBe(224);
    expect(parseFloat(dialog.style.top)).toBeGreaterThan(184);
  });

  test('in a window narrower than the room its popover needs, it is a sheet above the HUD instead', async () => {
    vi.stubGlobal('innerWidth', 571);
    renderInWorld(<Pop />, { path: '/t/1', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'React' }));
    const dialog = screen.getByRole('dialog', { name: 'React to Alex\'s post' });
    expect(dialog).toHaveAttribute('data-kb-place', 'sheet');
    expect(dialog.style.top).toBe('');
  });

  test('in a window just as wide as that room, and below the boards\' switch, it is still the popover', async () => {
    vi.stubGlobal('innerWidth', 572);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
    renderInWorld(<Pop />, { path: '/t/1', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'React' }));
    expect(screen.getByRole('dialog', { name: 'React to Alex\'s post' })).toHaveAttribute('data-kb-place', 'below');
  });

  test('with no anchor, it stands where every overlay does', async () => {
    renderInWorld(<Pop anchored={false} />, { path: '/t/1', seed: signedIn });
    await userEvent.click(screen.getByRole('button', { name: 'React' }));
    expect(screen.getByRole('dialog', { name: 'React to Alex\'s post' })).not.toHaveAttribute('data-kb-place');
  });
});

/*
 * Where an anchored overlay stands, with the page's geometry stubbed (jsdom lays nothing out): the
 * anchor's box, the HUD's, the dialog's own size, and the window. The dialog is 540 by 452 as a
 * popover and the window's width as a sheet, as the React picker is.
 */
describe('placing a popover overlay', () => {
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
  const geo: { anchor: DOMRect; hud: DOMRect | null; height: number; entering: number; bar: number } = { anchor: rect(0, 0, 0, 0), hud: null, height: 452, entering: 1, bar: 0 };
  const observers: { cb: ResizeObserverCallback }[] = [];
  /* What each observer watches. */
  const observed: Element[][] = [];
  let anchorReads = 0;

  function Placed({ onPlace }: { readonly onPlace?: (at: 'below' | 'above' | 'sheet') => void }) {
    const [open, setOpen] = useState(false);
    const row = useRef<HTMLDivElement>(null);
    return (
      <>
        <div ref={row} data-testid="row"><button type="button" onClick={() => setOpen(true)}>React</button></div>
        <div className="kb-hud" />
        {open && <Overlay title="React" label="React to Alex's post" surface="react" anchor={row} sheetBelow={572} onPlace={onPlace} onClose={() => setOpen(false)}><button type="button">Fire</button></Overlay>}
      </>
    );
  }
  function windowOf(width: number, height: number) {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
  }
  beforeEach(() => {
    geo.anchor = rect(224, 160, 300, 24);
    geo.hud = null;
    geo.height = 452;
    geo.entering = 1;
    geo.bar = 0;
    anchorReads = 0;
    observers.length = 0;
    observed.length = 0;
    windowOf(900, 700);
    vi.stubGlobal('ResizeObserver', class {
      readonly mine: Element[] = [];
      constructor(cb: ResizeObserverCallback) { observers.push({ cb }); observed.push(this.mine); }
      observe(el: Element) { this.mine.push(el); }
      unobserve() {}
      disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === 'row') { anchorReads += 1; return geo.anchor; }
      if (this.classList.contains('kb-hud')) return geo.hud ?? rect(0, 0, 0, 0);
      if (this.getAttribute('role') === 'dialog') {
        /* An entrance that a style cannot undo (Motion runs it as an animation) leaves the rect scaled whatever the box's own transform says. */
        const s = geo.entering;
        return this.getAttribute('data-kb-place') === 'sheet' ? rect(0, 0, window.innerWidth * s, (geo.height + 200) * s) : rect(0, 0, 540 * s, geo.height * s);
      }
      return rect(0, 0, 0, 0);
    });
    /* The box's layout size, which no transform changes (jsdom has no layout). */
    const layout = (get: (sheet: boolean) => number, bar = () => 0) => function (this: HTMLElement) { return this.getAttribute('role') === 'dialog' ? get(this.getAttribute('data-kb-place') === 'sheet') : this.classList.contains('kb-glass-dialog-bar') ? bar() : 0; };
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(layout((sheet) => (sheet ? window.innerWidth : 540)));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(layout((sheet) => (sheet ? geo.height + 200 : geo.height), () => geo.bar));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const dialog = () => screen.getByRole('dialog', { name: 'React to Alex\'s post' });
  const openIt = async () => { renderInWorld(<Placed />, { path: '/t/1', seed: signedIn }); await userEvent.click(screen.getByRole('button', { name: 'React' })); return dialog(); };
  const frame = () => act(() => new Promise<void>((r) => { requestAnimationFrame(() => r()); }));
  const px = (v: string) => parseFloat(v);

  describe('with a foot', () => {
    /* The part that scrolls is `room` px tall; the stylesheet (not jsdom's to apply) keeps 80 of them for the title row and 24 for the fade. */
    let room = 400;
    let tall = 500;
    const scrolls = vi.fn();
    const Footed = ({ keys }: { readonly keys: boolean }) => {
      const row = useRef<HTMLDivElement>(null);
      return (
        <>
          <div ref={row} data-testid="row" />
          <Overlay title="React" label="React to Alex's post" surface="react" anchor={row} onClose={() => {}} foot={keys ? <p>The keys</p> : null}><button type="button">Fire</button></Overlay>
        </>
      );
    };
    beforeEach(() => {
      room = 400;
      tall = 500;
      scrolls.mockClear();
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
        if (this.classList.contains('kb-glass-dialog-scroll')) return room;
        return this.getAttribute('role') === 'dialog' ? tall : 0;
      });
      Element.prototype.scrollIntoView = scrolls;
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => (el.classList.contains('kb-glass-dialog-scroll')
        ? { scrollPaddingTop: '80px', scrollPaddingBottom: '24px', paddingTop: '0px', getPropertyValue: () => '' } as unknown as CSSStyleDeclaration
        : computed(el, pseudo)));
    });
    afterEach(() => { delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView; });
    const shown = (keys = true) => { renderInWorld(<Footed keys={keys} />, { path: '/t/1', seed: signedIn }); return dialog(); };
    const replace = async () => { window.dispatchEvent(new Event('resize')); await frame(); };

    test('keeps it where there is a row left to scroll, and lets it give way where there is less', async () => {
      room = 80 + 24 + 64;
      const d = shown();
      expect(d).not.toHaveAttribute('data-kb-foot');
      room -= 1;
      await replace();
      expect(d).toHaveAttribute('data-kb-foot', 'yield');
      room += 100;
      await replace();
      expect(d).not.toHaveAttribute('data-kb-foot');
    });
    test('is left as it is in a box of no height, which is one nothing has laid out', () => {
      tall = 0;
      room = 0;
      expect(shown()).not.toHaveAttribute('data-kb-foot');
    });
    test('says how wide a scrollbar that takes room of its own is, so the fade at the foot leaves it whole', async () => {
      let bar = 15;
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(540);
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => 540 - bar);
      const d = shown();
      expect(d.style.getPropertyValue('--kb-dialog-scrollbar')).toBe('15px');
      bar = 0;
      await replace();
      expect(d.style.getPropertyValue('--kb-dialog-scrollbar')).toBe('0px');
    });
    test('is watched for by the size of the part that scrolls, since a capped box keeps its own as a foot comes into it', () => {
      const d = shown();
      /* The placing's own observer, the one that watches the box (the smoke's calm watches its regions' ancestors, the box not among them alone). */
      const part = d.querySelector(':scope > .kb-glass-dialog-scroll')!;
      expect(observed.some((mine) => mine.length === 2 && mine.includes(d) && mine.includes(part))).toBe(true);
    });
    test('has nothing to give way where the foot draws nothing', () => {
      room = 100;
      expect(shown(false)).not.toHaveAttribute('data-kb-foot');
    });
    test('brings what has focus in the part that scrolls into view as it opens and when that part loses room, and only then', async () => {
      shown();
      /* As it opens: focus was given before it was placed, when nothing was cut short. */
      expect(scrolls).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
      expect(scrolls.mock.contexts).toEqual([screen.getByRole('button', { name: 'Fire' })]);
      scrolls.mockClear();
      await replace();
      room = 500;
      await replace();
      expect(scrolls).not.toHaveBeenCalled();
      room = 300;
      await replace();
      expect(scrolls).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    });
  });

  /* The side HUD's layout (the landscape phone plan, Task 5): the root is marked, and an anchored overlay is a sheet before any other rule. */
  describe('where the HUD is a rail at the side', () => {
    const mark = () => document.documentElement.setAttribute('data-kb-hud', 'side');
    const unmark = () => document.documentElement.removeAttribute('data-kb-hud');
    afterEach(() => { unmark(); document.documentElement.style.removeProperty('--kb-room-top'); document.documentElement.style.removeProperty('--kb-room-foot'); });
    /* The observer that watches the mark tells after a microtask; the placement waits for a frame. */
    const settle = async () => { await act(async () => {}); await frame(); };

    test('is a sheet in a window wide enough for the popover, on the window\'s foot with 4px left above', async () => {
      mark();
      windowOf(1200, 700);
      const d = await openIt();
      expect(d).toHaveAttribute('data-kb-place', 'sheet');
      expect([d.style.top, d.style.left, d.style.bottom, d.style.maxHeight]).toEqual(['', '', '0px', '696px']);
    });
    test('stands on the window\'s foot whatever a late settlement\'s note reaches to', async () => {
      mark();
      windowOf(844, 390);
      const note = document.createElement('div');
      note.className = 'kb-hud-late';
      const hud = document.createElement('div');
      hud.className = 'kb-hud';
      hud.append(note);
      document.body.prepend(hud);
      vi.spyOn(note, 'getBoundingClientRect').mockReturnValue(rect(0, 300, 130, 40));
      const d = await openIt();
      expect([d.style.bottom, d.style.maxHeight]).toEqual(['0px', '386px']);
      hud.remove();
    });
    test('stands clear of the height a keyboard covers', async () => {
      mark();
      windowOf(844, 390);
      document.documentElement.style.setProperty('--kb-room-foot', '150px');
      const d = await openIt();
      expect([d.style.bottom, d.style.maxHeight]).toEqual(['150px', '236px']);
    });
    test('keeps its top in view where the visual viewport has moved down the window', async () => {
      mark();
      windowOf(844, 390);
      document.documentElement.style.setProperty('--kb-room-top', '100px');
      document.documentElement.style.setProperty('--kb-room-foot', '90px');
      const d = await openIt();
      expect([d.style.bottom, d.style.maxHeight]).toEqual(['90px', '196px']);
    });
    test('is placed again when the window leaves the layout or enters it while open, with no resize', async () => {
      const d = await openIt();
      expect(d).toHaveAttribute('data-kb-place', 'below');
      mark();
      await settle();
      expect(d).toHaveAttribute('data-kb-place', 'sheet');
      expect(d.style.bottom).toBe('0px');
      unmark();
      await settle();
      expect(d).toHaveAttribute('data-kb-place', 'below');
      expect(d.style.bottom).toBe('');
    });
    test.each(['resize', 'scroll'])('is placed again at the visual viewport\'s %s, in this layout alone', async (moved) => {
      const view = new EventTarget();
      vi.stubGlobal('visualViewport', view);
      windowOf(900, 700);
      const d = await openIt();
      anchorReads = 0;
      view.dispatchEvent(new Event(moved));
      await frame();
      expect(anchorReads).toBe(0);
      mark();
      await settle();
      await frame(); // the change to a sheet places it once more by itself
      document.documentElement.style.setProperty('--kb-room-foot', '200px');
      view.dispatchEvent(new Event(moved));
      await frame();
      expect([d.style.bottom, d.style.maxHeight]).toEqual(['200px', '496px']);
    });

    test('tells what it holds that it is a sheet', async () => {
      mark();
      const told = vi.fn();
      renderInWorld(<Placed onPlace={told} />, { path: '/t/1', seed: signedIn });
      await userEvent.click(screen.getByRole('button', { name: 'React' }));
      expect(told.mock.calls[0]).toEqual(['sheet']);
    });
    test('hears nothing of the visual viewport once it is closed', async () => {
      const view = new EventTarget();
      vi.stubGlobal('visualViewport', view);
      mark();
      await openIt();
      await userEvent.keyboard('{Escape}');
      await settle();
      const placed = vi.fn();
      window.addEventListener('kb-field-placed', placed);
      view.dispatchEvent(new Event('resize'));
      view.dispatchEvent(new Event('scroll'));
      await frame();
      window.removeEventListener('kb-field-placed', placed);
      expect(placed).not.toHaveBeenCalled();
    });

    describe('with a foot', () => {
      let scroll = 300;
      beforeEach(() => {
        scroll = 300;
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
          return this.classList.contains('kb-glass-dialog-scroll') ? 300 : this.getAttribute('role') === 'dialog' ? 340 : 0;
        });
        vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
          return this.classList.contains('kb-glass-dialog-scroll') ? scroll : 0;
        });
      });
      const Footed = () => {
        const row = useRef<HTMLDivElement>(null);
        return <><div ref={row} data-testid="row" /><Overlay title="React" label="React to Alex's post" surface="react" anchor={row} onClose={() => {}} foot={<p>The keys</p>}><button type="button">Fire</button></Overlay></>;
      };
      const shown = () => { renderInWorld(<Footed />, { path: '/t/1', seed: signedIn }); return dialog(); };
      const replace = async () => { window.dispatchEvent(new Event('resize')); await frame(); };

      test('lets it give way where the content would scroll, however much room is left, and keeps it where all is in view', async () => {
        mark();
        const d = shown();
        expect(d).not.toHaveAttribute('data-kb-foot');
        scroll = 301;
        await replace();
        expect(d).toHaveAttribute('data-kb-foot', 'yield');
        scroll = 300;
        await replace();
        expect(d).not.toHaveAttribute('data-kb-foot');
      });
      test('outside the layout keeps it over scrolling content, while there is a row to scroll', () => {
        scroll = 900;
        expect(shown()).not.toHaveAttribute('data-kb-foot');
      });
    });
  });

  test('tells the windows that it has placed itself, so its smoke reads where the box now stands (the field\'s windows)', async () => {
    const told = vi.fn();
    window.addEventListener('kb-field-placed', told);
    await openIt();
    window.removeEventListener('kb-field-placed', told);
    expect(told).toHaveBeenCalled();
  });

  test('stands 30px below its anchor, its left edge at the anchor\'s', async () => {
    const d = await openIt();
    expect(d).toHaveAttribute('data-kb-place', 'below');
    expect(px(d.style.top)).toBe(184 + 30);
    expect(px(d.style.left)).toBe(224);
  });

  /* The picker was left past the window's right edge by up to its entrance's shrink: it was measured while the entrance's scale was on it, and no later placement came. */
  test('is pulled back inside the window\'s right edge by its layout width, whatever its entrance has scaled it to', async () => {
    geo.entering = 0.985;
    geo.anchor = rect(600, 160, 100, 24);
    const d = await openIt();
    expect(px(d.style.left)).toBe(900 - 4 - 540);
  });

  test('is pulled back inside the window\'s right edge', async () => {
    geo.anchor = rect(600, 160, 100, 24);
    const d = await openIt();
    expect(px(d.style.left)).toBe(900 - 4 - 540);
  });

  test('stands above its anchor where below would run under the HUD', async () => {
    windowOf(900, 800);
    geo.hud = rect(0, 700, 900, 100);
    geo.anchor = rect(100, 600, 300, 20);
    const d = await openIt();
    expect(d).toHaveAttribute('data-kb-place', 'above');
    expect(px(d.style.top)).toBe(600 - 30 - 452);
    expect(d.style.maxHeight).toBe('');
  });

  test('is capped to the roomier side\'s height where neither side holds it', async () => {
    geo.hud = rect(0, 500, 900, 200);
    geo.anchor = rect(100, 200, 300, 20);
    const d = await openIt();
    expect(d).toHaveAttribute('data-kb-place', 'below');
    expect(px(d.style.top)).toBe(220 + 30);
    expect(px(d.style.maxHeight)).toBe(500 - 220 - 30 - 4);
  });

  /* The box holds the title row (67px, stuck 5px down) and the part that scrolls, 40px of its height going to the edges and the foot's cut, as the browser lays it. */
  describe('where the room is short (#2689)', () => {
    beforeEach(() => {
      geo.bar = 67;
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) { return this.getAttribute('role') === 'dialog' ? geo.height : this.classList.contains('kb-glass-dialog-scroll') ? Math.max(geo.height - 40, this.clientHeight) : 0; });
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
        const box = this.closest<HTMLElement>('[role="dialog"]');
        if (!box) return 0;
        const tall = Math.min(geo.height, box.style.maxHeight === '' ? Infinity : parseFloat(box.style.maxHeight));
        return this === box ? tall : this.classList.contains('kb-glass-dialog-scroll') ? Math.max(36, tall - 40 - (box.querySelector('.kb-glass-dialog-foot')?.hasChildNodes() && box.getAttribute('data-kb-foot') !== 'yield' ? 16 : 0)) : 0;
      });
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => (el.classList.contains('kb-glass-dialog-bar') ? { top: '5px', paddingTop: '0px', getPropertyValue: () => '' } as unknown as CSSStyleDeclaration : computed(el, pseudo)));
    });
    /* The popover's height is what is over its anchor: the anchor's top less the 30px gap and the 4px margin. */
    const popoverOf = (height: number) => { geo.anchor = rect(224, height + 34, 300, 24); };

    test('a popover too short to show one whole reaction is the sheet, however wide the window', async () => {
      windowOf(900, 700);
      geo.hud = rect(0, 500, 900, 200);
      popoverOf(40 + 72 + 94);
      const d = await openIt();
      expect(d).toHaveAttribute('data-kb-place', 'above');
      popoverOf(40 + 72 + 93);
      window.dispatchEvent(new Event('resize'));
      await frame();
      expect(d).toHaveAttribute('data-kb-place', 'sheet');
      expect([d.style.top, d.style.left, d.style.bottom, d.style.maxHeight]).toEqual(['', '', '200px', '496px']);
      /* Room again: it is the popover again, measured from no trace of the sheet. */
      popoverOf(300);
      window.dispatchEvent(new Event('resize'));
      await frame();
      expect(d).toHaveAttribute('data-kb-place', 'above');
      expect([px(d.style.top), px(d.style.maxHeight), d.style.bottom]).toEqual([4, 300, '']);
    });
    test('a sheet with no more room than that above the HUD stands on the window\'s foot, over the HUD, which is dimmed and inert', async () => {
      windowOf(844, 390);
      popoverOf(0);
      geo.hud = rect(0, 210, 844, 180);
      const d = await openIt();
      expect(d).toHaveAttribute('data-kb-place', 'sheet');
      expect([px(d.style.bottom), px(d.style.maxHeight)]).toEqual([180, 206]);
      geo.hud = rect(0, 209, 844, 181);
      window.dispatchEvent(new Event('resize'));
      await frame();
      expect(d).toHaveAttribute('data-kb-place', 'sheet');
      expect([px(d.style.bottom), px(d.style.maxHeight)]).toEqual([0, 386]);
    });
    test('a sheet as tall as what it holds stands on the HUD, however little that is; holding more than the room, it does not (#2981)', async () => {
      windowOf(390, 390);
      geo.hud = rect(0, 200, 390, 190);
      geo.height = 170;
      const d = await openIt();
      expect(d).toHaveAttribute('data-kb-place', 'sheet');
      expect([px(d.style.bottom), px(d.style.maxHeight)]).toEqual([190, 196]);
      geo.height = 452;
      window.dispatchEvent(new Event('resize'));
      await frame();
      expect([px(d.style.bottom), px(d.style.maxHeight)]).toEqual([0, 386]);
    });
    test('is judged with the foot given way, which then has its room back: hints never turn a popover into a sheet', () => {
      windowOf(900, 700);
      geo.hud = rect(0, 500, 900, 200);
      popoverOf(40 + 72 + 94);
      const Hinted = () => {
        const row = useRef<HTMLDivElement>(null);
        return <><div ref={row} data-testid="row" /><div className="kb-hud" /><Overlay title="React" label="React to Alex's post" surface="react" anchor={row} sheetBelow={572} onClose={() => {}} foot={<p>The keys</p>}><button type="button">Fire</button></Overlay></>;
      };
      renderInWorld(<Hinted />, { path: '/t/1', seed: signedIn });
      expect(dialog()).toHaveAttribute('data-kb-place', 'above');
      expect(dialog()).not.toHaveAttribute('data-kb-foot');
    });
    test('a popover as tall as what it holds is never short, however little that is', async () => {
      windowOf(900, 700);
      geo.anchor = rect(224, 160, 300, 24);
      geo.height = 60;
      expect(await openIt()).toHaveAttribute('data-kb-place', 'below');
    });
  });
  test('as a sheet, its bottom edge is the HUD\'s top edge', async () => {
    windowOf(400, 844);
    geo.hud = rect(0, 700, 400, 144);
    const d = await openIt();
    expect(d).toHaveAttribute('data-kb-place', 'sheet');
    expect(d.style.bottom).toBe('144px');
    expect(d.style.maxHeight).toBe(`${700 - 4}px`);
  });

  test('a HUD that grows under an open sheet (a settlement becomes late) moves the sheet up on its own, with no scroll or resize', async () => {
    windowOf(400, 844);
    geo.hud = rect(0, 700, 400, 144);
    const d = await openIt();
    geo.hud = rect(0, 630, 400, 214);
    document.documentElement.style.setProperty('--kb-hud-measured', '214px');
    await frame();
    await frame();
    document.documentElement.style.removeProperty('--kb-hud-measured');
    expect(d.style.bottom).toBe('214px');
  });

  test('once closed it no longer listens for the HUD: a HUD that grows then asks for no placement', async () => {
    windowOf(400, 844);
    geo.hud = rect(0, 700, 400, 144);
    await openIt();
    cleanup();
    const asked = vi.spyOn(window, 'requestAnimationFrame');
    document.documentElement.style.setProperty('--kb-hud-measured', '321px');
    await Promise.resolve();
    await new Promise((done) => { setTimeout(done, 0); });
    document.documentElement.style.removeProperty('--kb-hud-measured');
    const calls = asked.mock.calls.length;
    asked.mockRestore();
    expect(calls).toBe(0);
  });

  test('a HUD that is not laid out (no height) is no HUD: the sheet stands on the window\'s foot', async () => {
    windowOf(400, 844);
    geo.hud = rect(0, 0, 0, 0);
    const d = await openIt();
    expect(d.style.bottom).toBe('0px');
    expect(d.style.maxHeight).toBe(`${844 - 4}px`);
  });

  test('one resize from a sheet\'s width to a popover\'s is measured as a popover, not the sheet it was', async () => {
    windowOf(500, 700);
    geo.anchor = rect(100, 160, 300, 24);
    const d = await openIt();
    expect(d).toHaveAttribute('data-kb-place', 'sheet');
    windowOf(700, 700);
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(d).toHaveAttribute('data-kb-place', 'below');
    expect(px(d.style.left)).toBe(100);
    expect(d.style.bottom).toBe('');
  });

  test('the page\'s scrolling places it again, once a frame however many scroll events the frame brings', async () => {
    const d = await openIt();
    const reads = anchorReads;
    geo.anchor = rect(224, 100, 300, 24);
    for (let i = 0; i < 5; i++) document.dispatchEvent(new Event('scroll'));
    expect(anchorReads).toBe(reads);
    await frame();
    expect(anchorReads).toBe(reads + 1);
    expect(px(d.style.top)).toBe(124 + 30);
  });

  test('a height-capped popover keeps where it was scrolled to when it is placed again', async () => {
    geo.hud = rect(0, 500, 900, 200);
    geo.anchor = rect(100, 200, 300, 20);
    const d = await openIt();
    expect(d.style.maxHeight).not.toBe('');
    /* As a browser does: the box's inner part loses its scroll when it stops being a scroller, which it does while the box has no placement (shell.css's overflow is the placement's). */
    const sc = d.querySelector<HTMLElement>(':scope > .kb-glass-dialog-scroll')!;
    let scrolled = 0;
    Object.defineProperty(sc, 'scrollTop', { configurable: true, get: () => scrolled, set: (v: number) => { scrolled = v; } });
    const remove = d.removeAttribute.bind(d);
    d.removeAttribute = (name: string) => { if (name === 'data-kb-place') scrolled = 0; remove(name); };
    sc.scrollTop = 120;
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(d).toHaveAttribute('data-kb-place', 'below');
    expect(sc.scrollTop).toBe(120);
  });

  test('its own content growing or shrinking places it again', async () => {
    windowOf(900, 800);
    geo.hud = rect(0, 700, 900, 100);
    geo.anchor = rect(100, 600, 300, 20);
    const d = await openIt();
    expect(px(d.style.top)).toBe(600 - 30 - 452);
    geo.height = 300;
    expect(observers.length).toBeGreaterThan(0);
    act(() => { for (const o of observers) o.cb([], {} as ResizeObserver); });
    await frame();
    expect(px(d.style.top)).toBe(600 - 30 - 300);
  });
});

describe('from the Task 1.4 reviews', () => {
  function Twice() {
    const [open, setOpen] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setOpen(1)}>Open</button>
        {open >= 1 && (
          <Overlay title="First" surface="turn" onClose={() => setOpen(0)}>
            <button type="button" onClick={() => setOpen(2)}>Open the second</button>
            {open >= 2 && <Overlay title="Second" surface="effect" onClose={() => setOpen(1)}><button type="button">Inside</button></Overlay>}
          </Overlay>
        )}
      </>
    );
  }
  test('an overlay over an overlay: Esc closes the top one, then the next, and the page is clean after', async () => {
    const { container } = renderInWorld(<Twice />, { path: '/characters', seed: signedIn });
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole('button', { name: 'Open the second' }));
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
    expect(screen.getByRole('dialog', { name: 'First' }).closest('.kb-glass-overlay')).toHaveAttribute('inert');
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Second' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'First' }).closest('.kb-glass-overlay')).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Open the second' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(container).not.toHaveAttribute('inert');
    expect([...document.body.children].filter((el) => el.hasAttribute('inert'))).toEqual([]);
    expect(document.body.style.overflow).toBe('');
    expect(opener).toHaveFocus();
  });
  test('an overlay that is not to be dismissed (closeAt none) has no Close, and Esc asks its owner, who decides', async () => {
    const asked = vi.fn();
    renderInWorld(
      <Overlay title="Held" surface="effect" closeAt="none" onClose={asked}><button type="button">Only way out</button></Overlay>,
      { path: '/characters', seed: signedIn },
    );
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Only way out' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Held' })).toBeInTheDocument();
  });
});

/* The dialog's notes (the glass sounds plan, Task 6): one on opening, one as it starts to leave, whichever way it was closed. */
describe('the overlay\'s sounds', () => {
  beforeEach(() => { heard(); document.documentElement.setAttribute('data-kb-motion', 'full'); });
  /* A removed overlay sounds its close a tick later, and a test's teardown removes it: let that one pass before the next test listens. */
  afterEach(async () => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); await new Promise((r) => setTimeout(r, 20)); heard(); });
  function Held({ sounds }: { readonly sounds?: 'dialog' | 'pane' } = {}) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Turn</button>
        <Layers>{open && <Overlay title="Turn Pipewrench" surface="turn" onClose={() => setOpen(false)} {...(sounds ? { sounds } : {})}><button type="button">Confirm the Turn</button></Overlay>}</Layers>
      </>
    );
  }
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const opened = async () => {
    renderInWorld(<Held />, { path: '/characters', seed: signedIn, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('button', { name: 'Turn' }));
    await settle();
    expect(heard()).toEqual(['dialog.open:smooth']);
  };

  test('it sounds dialog.open once, with the feel', async () => { await opened(); });
  test('closed by Esc it sounds dialog.close once', async () => {
    await opened();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual(['dialog.close:smooth']);
  });
  test('closed by a press on the backdrop it sounds dialog.close once', async () => {
    await opened();
    await userEvent.pointer([{ keys: '[MouseLeft>]', target: document.querySelector('.kb-glass-overlay')! }, { keys: '[/MouseLeft]' }]);
    await settle();
    expect(heard()).toEqual(['dialog.close:smooth']);
  });
  test('closed by its cross it sounds dialog.close once', async () => {
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await settle();
    expect(heard()).toEqual(['dialog.close:smooth']);
  });
  test('under StrictMode it sounds open once, and a close once', async () => {
    renderInWorld(<StrictMode><Held /></StrictMode>, { path: '/characters', seed: signedIn, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('button', { name: 'Turn' }));
    await settle();
    expect(heard()).toEqual(['dialog.open:smooth']);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual(['dialog.close:smooth']);
  });
  /* A pane's notes (the pane sounds plan, Task 3): `sounds="pane"` asks for pane.open and pane.close, in the feel, and never a dialog's. */
  test.each([[false], [true]])('with sounds="pane" it sounds pane.open once, then pane.close once on Esc, and no dialog cue (StrictMode %s)', async (strict) => {
    const el = <Held sounds="pane" />;
    renderInWorld(strict ? <StrictMode>{el}</StrictMode> : el, { path: '/characters', seed: signedIn, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('button', { name: 'Turn' }));
    await settle();
    expect(heard()).toEqual(['pane.open:smooth']);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual(['pane.close:smooth']);
  });
  test('with sounds="pane" and a map that names only the dialog\'s cues, nothing sounds and nothing throws', async () => {
    const dialogOnly = { 'dialog.open:smooth': 'dialog.open:smooth', 'dialog.close:smooth': 'dialog.close:smooth' };
    renderInWorld(<Held sounds="pane" />, { path: '/characters', seed: signedIn, sounds: CUE_WORLD.sounds, glassSounds: { cues: dialogOnly } });
    await userEvent.click(await screen.findByRole('button', { name: 'Turn' }));
    await settle();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual([]);
  });
  test('it says a button inside it is in a dialog, and one outside is not', async () => {
    function Probe() { return <output>{useInDialog() ? 'in' : 'out'}</output>; }
    renderInWorld(<><Probe /><Overlay title="T" surface="turn" onClose={() => {}}><Probe /></Overlay></>, { path: '/characters', seed: signedIn });
    expect(screen.getAllByRole('status').map((o) => o.textContent)).toEqual(['out', 'in']);
  });
});

/*
 * A dialog's foot (Overlay's `foot`): what stands at the foot of the frame, outside what scrolls. That an empty one takes no room is the
 * stylesheet's (`:empty`), and how much room it has in a browser is e2e/reactions.spec.ts's.
 */
describe('the foot', () => {
  const withFoot = (foot?: ReactNode) => (
    <Overlay title="React" surface="react" onClose={() => {}} foot={foot}><button type="button">A kind</button></Overlay>
  );
  const scroller = () => screen.getByRole('dialog').querySelector(':scope > .kb-glass-dialog-scroll')!;

  test('stands in the frame after the part that scrolls, never in it', () => {
    renderInWorld(withFoot(<p>The keys</p>), { path: '/characters', seed: signedIn });
    const foot = screen.getByText('The keys').parentElement!;
    expect(foot).toHaveClass('kb-glass-dialog-foot');
    expect(foot.parentElement).toBe(screen.getByRole('dialog'));
    expect(scroller().nextElementSibling).toBe(foot);
  });
  test('holding nothing that is drawn, is an empty element', () => {
    function Hidden() { return null; }
    renderInWorld(withFoot(<Hidden />), { path: '/characters', seed: signedIn });
    expect(screen.getByRole('dialog').querySelector(':scope > .kb-glass-dialog-foot')!.matches(':empty')).toBe(true);
  });
  test('is not there when none is given', () => {
    renderInWorld(withFoot(), { path: '/characters', seed: signedIn });
    expect(screen.getByRole('dialog').querySelector('.kb-glass-dialog-foot')).toBeNull();
  });
});
