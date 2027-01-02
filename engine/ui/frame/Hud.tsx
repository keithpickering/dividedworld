/**
 * The Game HUD, docked at the bottom of every board page, in the glass (the web plan's glass
 * amendment to Task 3; the glass plan, sections 5, 7 and 8). Three groups: the character plate
 * (the avatar, which opens the account menu; the name; the class tag only its player sees; the swap),
 * the aura (the orbs, which open My log, and the clock to the next settlement), and Menu beside the
 * hand. Its top edge is a tab over the aura, cut by the shapes' HUD tab polygon from four points
 * the aura's own position sets (`--tab-a` to `--tab-d`), with the seam (Seam.tsx, parked on the aura tab's middle) drawn along the same points.
 * The Phone board's HUD takes the same tab, unscaled (the phone HUD tab design, section 3): the aura is the bar's first row, centered, as wide as what it holds, so the points
 * (measured from its box at every width) cut the glass there, and the controls stand in the row under it. The orbs' link draws no past-the-cap line of its own on the phone: it
 * keeps the way out in its name (visually hidden), and the line is drawn in a row of its own after the controls, hidden from the accessibility tree.
 * The hand's sheet is a region of its own, beside the HUD and drawn above it (the Phone board).
 * Where the window is wide and short (engine/ui/glass/side.ts) the Phone board's HUD is a rail at the window's left: the same
 * elements, restyled (frame.css, the side HUD), and measured down its right edge.
 * Menu shows its key cap, ESC, for the eye and hides it from the accessibility tree, so the button's
 * name is its word alone, Menu, taken from its content and not set over it; the key is
 * aria-keyshortcuts'.
 *
 * The avatar is a menu button, "Account menu" (AccountMenu.tsx; docs/plans/2026-12-28-account-menu-design.md): My characters, Settings and
 * Sign out, the two pages real links, so My characters is also Menu's and Esc's. A banned mask's name goes on to say until when. With no
 * character yet, or where the characters could not be read, a blank avatar (a plain figure, no letter) stands beside what the plate shows,
 * and its menu holds Settings and Sign out. Signed out there is none. Opening the hand closes the menu, and Esc while it is open closes it
 * alone.
 *
 * It is the player's alone: what it shows is their own rows, and changing the character sends
 * nothing anywhere (player.tsx). Menu and Esc anywhere on the board open the glass at My characters;
 * an Esc another control handled, or one typed in a text field, is that control's, and a held Esc's
 * repeats and the Esc that ends an IME composition open nothing (engine/ui/glass/keys.ts). While the
 * hand is open, Esc closes the hand. No control here keeps the board's place for Back: the router's
 * move from a board route into the glass does (keepBoardPlace, engine/ui/glass/back.ts), so every
 * way into the glass keeps it, these and any link elsewhere on the page alike. A modified or middle
 * click on the orbs or on a link in the account menu opens its page as the browser would and leaves this
 * one alone. Menu navigates rather than opening a menu, so it claims no popup.
 *
 * Alerts (the alerts plan, Task 10; the alerts design, section 8) is a link to the Alerts page with a bell and a gold count of what is new
 * (`alertsUnread`: 1 to 9, "9+" at the bound, nothing at none), above Hand beside the clock on the Main board's layout and a bell between "Posting
 * as" and Menu on the Phone board's. The count is read on each page and on each alert that arrives; what arrives live also toasts above the seam
 * (engine/ui/alerts/Toasts.tsx), which wait while the hand is open. On the Phone board Menu is always its glyph, its word kept for a screen
 * reader.
 *
 * The bar is parked from the light (`data-kb-parked`, engine/ui/glass/light.ts): it is on screen the whole time the board is read, so nothing in it follows the
 * pointer and nothing in it blurs (the glass screens plan, Task 8). Its controls are lit by a rule: Menu and Alerts (`.kb-glass-lit`, a cyan fill), the orbs' link
 * (the ready tone, gold), the Turn's opener (a lit host: the class's Tag inside it is the lit plate) and Hand, a spend, filled Salty at rest and lit as a Salty plate. The hand's drawer is
 * a live Pane, solid and uncut: only the Phone board's sheet draws it.
 *
 * What the hand holds is the cards' (engine/ui/cards/Hand.tsx): a sheet above the bar on the Phone
 * board's layout, and on the Main board's the cards themselves, on the arc through the seam over the
 * hand button. The two are opened alike and kept apart only in how they look and where the cards deal.
 *
 * On both layouts the hand is a modal dialog, "Your hand" (the hand-arc design, sections 3 and 4; the phone-hand design, section 3): while
 * it is open the plate, the aura, Alerts and Menu are inert and fade to 40% (frame.css; the HUD root
 * carries data-kb-hand-open), and the hand button stays live as the way to close it. Opening puts
 * focus on the armed card, else the first (on `Show every card` where the hand's chips leave none). A press anywhere else lands on the backdrop, a
 * transparent div between the board and the cards (on the phone, the sheet), or on the HUD's own faded parts, which are inert and sit above it: either closes the hand on the press, and the click
 * that ends the press is swallowed, since by then the backdrop is gone and the click would land on
 * whatever lay beneath it, a link or a post's button the player only meant to dismiss the hand from.
 * Every close (that press, Esc, the Close the hand button, the hand button, arming a card) returns focus to the hand button. On the phone Tab and Shift+Tab
 * wrap inside the dialog (the Close button, the chips, the cards and the Vending Machine button), since the Hand leaves Tab alone there.
 * Arming a card closes the hand and, on the Main board, leaves the armed card's postcard peeking from behind
 * the HUD above the hand button (the peek: its top 90px and its tag above the seam), so the player can see what is in hand while they pick a post; the peek is
 * a button, and a press on it puts the card back and focuses the hand button; the phone
 * draws no peek, since a post's + mark stands there, and its hand button carries the armed card's name instead. Pressing
 * the armed card in the hand puts it back and leaves the hand open, on both.
 *
 * The Hand stays mounted while the drawer is hidden (`hidden` is the drawer's own, and nothing in it has a layout), so the drawer passes it `open`: the Phone board's
 * row is measured, centered on the armed card and posed in a layout effect of the commit that takes `hidden` off, which is when the drawer first has a layout.
 *
 * The hand opens calmly (the phone-hand design, section 1): a card lifts for a keyboard's focus, a hover or the arming, and never for the focus the
 * script gives the first card after a mouse press (frame.css, the lift). Hover lifts nothing from the opening until the pointer moves more than 4px
 * from the press that opened the hand (the drawer carries data-kb-hover-waits), since the last card lands under that pointer; and nothing lifts while
 * the cards deal or gather (data-kb-dealing), so the end of the deal is not followed by a second movement. The armed card stands lifted throughout.
 *
 * The swap is named "Swap mask" on the Main board's layout and "Posting as" on the Phone board's.
 * Which layout it is comes from useBoard (engine/ui/glass/useBoard.ts): the Main board's from the
 * width worked out from the instance's sizes (engine/ui/glass/board.ts), drawn
 * at the window's scale below 1440px, and the Phone board's below that width. The glass pages
 * switch at the same width.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { useKayfa } from '../context.tsx';
import { playIn, playOut, type Stop } from '../glass/play.ts';
import { SecretLock } from '../glass/SecretLock.tsx';
import { fanDeal, overlay as overlayPreset, recast, stagger, useFeel } from '../glass/motion.ts';
import { usePlayer } from '../player.tsx';
import { registerHref, signInHref } from '../account/next.ts';
import { isLeaving } from '../glass/Held.tsx';
import { Avatar } from '../glass/Avatar.tsx';
import { BanStamp } from '../glass/BanStamp.tsx';
import { useAhead } from '../composer/until.ts';
import { publishHudTab } from './hud-tab.ts';
import { dayAndTime } from '../characters/format.ts';
import { useBoot } from '../boot.tsx';
import { useOwnFaces } from '../own-faces.ts';
import { Link, searchOf, useLocation, useNavigation, useRouterInternals } from '../router.tsx';
import { usePendingControl } from '../glass/claims.tsx';
import { Spinner } from '../glass/Spinner.tsx';
import { Hand } from '../cards/Hand.tsx';
import { useSealedPacks } from '../cards/sealed.ts';
import { Postcard } from '../cards/Postcard.tsx';
import { facesOf, withCardEconomy } from '../cards/faces.ts';
import { usePlay } from '../cards/play.tsx';
import { Orbs, OrbsNote } from '../orbs/Orbs.tsx';
import { cascade, CASCADE_BEAT_MS, orbFills, pastTheCap, WAY_OUT } from '../orbs/fill.ts';
import { motionReduced, useTextSize } from '../appearance.ts';
import { ALERTS_UNREAD_BOUND } from '../data/api.ts';
import { useClaimNotices } from '../account/providers/Claim.tsx';
import { Toasts } from '../alerts/Toasts.tsx';
import { useWordNotices } from '../data/once-page.tsx';
import { readBack } from '../characters/readBack.ts';
import { GlassWaits, useSwapShown, waitsLit } from '../wait.ts';
import { useAlertFeed } from '../alerts/useAlertFeed.ts';
import { HUD_CLASS } from '../glass/place.ts';
import { Seam } from '../glass/Seam.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Tag } from '../glass/Tag.tsx';
import { Smoke, useSurfaceStyle } from '../glass/Smoke.tsx';
import { holdSmoke } from '../glass/smoke-hold.ts';
import { useCue, useFill, useWarmCues } from '../glass/useCue.ts';
import { playFills } from '../glass/fills.ts';
import { handTicks } from './hand-ticks.ts';
import { pageEscape } from '../glass/keys.ts';
import { GLASS_NAV } from '../glass/nav.ts';
import { useBoard } from '../glass/useBoard.ts';
import { useSideHud } from '../glass/side.ts';
import { useTour } from '../tips/tour.ts';
import { useTip, useTipsStore } from '../tips/Tips.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { RevealOverlay } from '../characters/RevealOverlay.tsx';
import { TurnDialog } from '../characters/TurnDialog.tsx';
import { useOpenThread } from '../thread/open.tsx';
import { useOpenMenu } from './open-menu.ts';
import { AccountMenu } from './AccountMenu.tsx';
import { LateNote } from '../jobs/LateNote.tsx';
import '../glass/wait.css';

/** The tab's slopes: 28px across, 24px tall, its top 20px wider than the aura each side, as the Main board draws them. */
const SLOPE = 28;
const TAB = 24;
const TAB_OUT = 20;
/** The room the picker's own chevron takes at the name's right, in the phone's px (the name is drawn by the HUD, and stops short of it). */
const PICKER_CHEVRON = 16;
/** How many tenths the picked name may step down to fit its lines in its box (0.9^20 is under a fifth, far below frame.css's floor). */
const FIT_STEPS = 20;

/** Everything the sheet's `overlay` preset (glass/motion.ts) can write inline on the drawer, fade, scale, blur or the Skew feel's mask and clip, and its origin: a stopped run leaves them where they stood. */
const SHEET_INLINE = ['opacity', 'transform', 'transform-origin', 'filter', 'clip-path', 'mask-image', '-webkit-mask-image'] as const;
const unposeSheet = (el: HTMLElement) => { for (const p of SHEET_INLINE) el.style.removeProperty(p); };

/**
 * Where the seam's line stands on a band with no tab: 1px down, so its 2px stroke lies wholly on the glass along its top edge, which is where the ground's
 * top is (the seam's svg and the ground share their top). The tab's own line is 6px in, as the tab draws it.
 */
const FLAT_SEAM = 1;

/** The rail's tab (frame.css, the side HUD): how far past the orbs' box it runs, above and below, and how far it bulges. */
const RAIL_TAB_OUT = 14;
const RAIL_TAB_DEPTH = 12;

/**
 * The seam's polyline. On the rail (side.ts) it runs down the right edge, `edge` px wide, and out along the tab's points, which are
 * then heights down the rail; its 2px stroke lies on the glass, 1px in.
 *
 * Along the foot, with a tab it is drawn along the tab's four points. With none, on the Phone board (no aura to stand a tab on, so the HUD is a plain
 * band, the owner's decision on #1669) it is flat along the glass's top edge; on the Main board's, whose aura always has its legend, a tab not measured yet
 * keeps the line at the tab's foot.
 */
export function seamPoints(tab: readonly [number, number, number, number] | null, wide: boolean, edge: number | null = null): string {
  if (edge !== null) {
    const x = edge - 1;
    const out = tab ? ` ${x},${tab[0]} ${x + RAIL_TAB_DEPTH},${tab[1]} ${x + RAIL_TAB_DEPTH},${tab[2]} ${x},${tab[3]}` : '';
    return `${x},0${out} ${x},10000`;
  }
  if (tab) return `0,${TAB + 6} ${tab[0]},${TAB + 6} ${tab[1]},6 ${tab[2]},6 ${tab[3]},${TAB + 6} 10000,${TAB + 6}`;
  const y = wide ? TAB + 6 : FLAT_SEAM;
  return `0,${y} 10000,${y}`;
}

/** The count as the HUD says it: nothing at none, the number to 9, "9+" at the bound. */
export const unreadText = (n: number | null): string | null => (n === null || n <= 0 ? null : n >= ALERTS_UNREAD_BOUND ? `${ALERTS_UNREAD_BOUND - 1}+` : String(n));

/** One mask's option in the picker: "(banned)" drops at the ban's end by itself (`useAhead`), with no read, for a mask that is not the HUD's own. */
function HudOption({ id, name, bannedUntil }: { readonly id: string; readonly name: string; readonly bannedUntil: string | null | undefined }) {
  const banned = useAhead(bannedUntil);
  return <option value={id}>{name}{banned ? ' (banned)' : ''}</option>;
}

export function Hud() {
  const { api, instance, settings, ui } = useKayfa();
  const player = usePlayer();
  const location = useLocation();
  /* A load out when Esc is pressed is the router's to stop (router.tsx); this Esc does not start another. */
  const loadOut = useRef(false);
  const { pending: loading } = useNavigation();
  loadOut.current = loading !== null && !loading.silent;
  /*
   * The links and Menu each name their load, so the control pressed shows the wait (the HUD sits on the board, outside any page's claims, so the claim is a no-op here).
   * The orbs are marked by their own link; Alerts and Menu swap for the meter, which waits a moment before it is shown.
   */
  const orbsWait = usePendingControl();
  const alertsWait = usePendingControl();
  const menuWait = usePendingControl();
  const alertsShown = useSwapShown(alertsWait.pending);
  const menuShown = useSwapShown(menuWait.pending);
  const { board, scale } = useBoard();
  const wide = board === 'main';
  /* The HUD is a rail at the side (side.ts): the Phone board's, restyled (frame.css), with nothing mounted again. */
  const side = useSideHud();
  const [readNext, setNext] = useState<string | null>(null);
  const [tab, setTab] = useState<readonly [number, number, number, number] | null>(null);
  /* The HUD's width in its own pixels, which the seam's hot spot (on the aura tab's middle) is a share of. */
  const [across, setAcross] = useState(0);
  const handButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const aura = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLSelectElement>(null);
  const wordProbe = useRef<HTMLSpanElement>(null);
  const picked = useRef<HTMLSpanElement>(null);
  /* How much of the phone's name size the picker's name keeps so its widest word fits its room, from 0 to 1 (frame.css floors the size, then wraps inside a word). */
  const [fit, setFit] = useState(1);
  /* On the Phone board Menu is always its glyph, with the word kept for a screen reader: a Menu that measured the row and chose between its word and its glyph flipped between them from one visit to the next. */
  const compact = !wide;
  const drawerId = useId();
  /* Read with the economy as the server holds it now (withCardEconomy); a card in the hand has no buy price. */
  const faces = useMemo(() => facesOf(instance.cards, ui.cards, withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds), [instance, ui.cards, ui.copy.cardKinds, settings.cardEconomy]);
  const selectId = useId();
  /* Each of the two surfaces here draws its own recipe's calm under its text (useSurfaceStyle, engine/ui/glass/Smoke.tsx). */
  const hudCalm = useSurfaceStyle('hud');
  const handCalm = useSurfaceStyle('hand');
  const hud = player.hudCharacter;
  /* The thread the player is reading (thread/open.tsx), read from the hook and never from the route: it goes to the Reveal, and with the way to My characters, so the Reveal there can start on it. */
  const openThread = useOpenThread();
  const { open: openMenu, toCharacters } = useOpenMenu(menuWait);
  const [revealing, setRevealing] = useState(false);
  const [turning, setTurning] = useState(false);
  const turnButton = useRef<HTMLButtonElement>(null);
  const [done, setDone] = useState('');
  const secret = useRef<HTMLButtonElement>(null);
  /* A reveal replaces the button with the Revealed line before the overlay closes, so focus returns to the line. */
  const revealedLine = useRef<HTMLSpanElement>(null);
  /* A Turn written takes the Turn button away (it is My characters' to show from then): focus returns to the Swap mask picker, which stays (the status line that says it was done empties). */
  /* The Reveal's done line, in a status region of the HUD's own. It puts itself away, where My characters' flash stays until the player's next action: the HUD has no next action on its own surface to clear it. */
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => setDone(''), 8000);
    return () => clearTimeout(timer);
  }, [done]);
  /* Hidden from the online lists (My characters' switch): a tag in plain words, beside the class on the Main board and the mask on the phone. */
  const hiddenMark = hud?.presenceHidden ? (
    <Tag tone="outline" className="kb-hud-hidden">
      <span aria-hidden="true">Hidden</span>
      <span className="kb-visually-hidden">hidden from online lists</span>
    </Tag>
  ) : null;
  /* Whether the hand is open and which card is armed are the Frame's (cards/play.tsx): a post's own buttons read them too. */
  const play = usePlay();
  if (!play) throw new Error('the HUD is drawn inside the Frame');
  const { handOpen, setHandOpen, armed, playing } = play;
  /* What the page says of replies and other words whose forms are gone (data/once-page.tsx), beside the cards' notices. */
  const untold = useWordNotices(api, player.session.account);
  /* And what came of connecting a provider's account after a sign-in (account/providers/Claim.tsx). */
  const claimed = useClaimNotices(api, player.session.account);
  const signedIn = player.session.signedIn;
  const boot = useBoot();
  /* The count comes from the shown page's document when its route loads one, else from boot, then from a read on each move (useAlertFeed). */
  const { shown } = useRouterInternals();
  const loader = shown.route?.load !== undefined;
  const docUnread = loader && shown.ready ? (shown.doc as { readonly unread?: unknown } | null | undefined)?.unread : undefined;
  const feed = useAlertFeed(api, player.session.account, location.path, { boot: boot?.unread ?? null, loader, doc: typeof docUnread === 'number' ? docUnread : null, mark: boot?.preferences.alertsSeenAt ?? null });
  const unread = unreadText(feed.unread);

  /* The welcome is read once by the TipsProvider; the HUD tour's gate is the HUD's acting character (debuted, not retired), narrower than "the account has a character" because the plate and the hand need it. */
  const tips = useTipsStore();
  const welcomed = useSyncExternalStore(tips.subscribe, tips.welcomed, tips.welcomed);
  useTour({ plate, orbs: aura, hand: handButton }, signedIn && player.loaded && hud !== null && welcomed);
  /* The ghost tip: the first time the orbs show an estimate (a pending amount), pointing at the orbs' box (the legend that says Ghost is
     in it). Unlike the tour, it is deliberately not gated on the welcome: the plan says the first estimate. */
  useTip('ghost', aura, { when: signedIn && player.wallet !== null && player.pending !== 0 });

  const hudId = hud?.id ?? null;
  /*
   * Every mask the picker offers has its face ready before it is chosen, so a swap draws the new mask's picture in the commit that
   * swaps it, under the recast, and never its letter first. Boot's faces are in the first render, a picture saved since stands for boot's,
   * and the masks boot does not hold (made after it, or no boot at all) are read in one read for all of them, not one per swap
   * (own-faces.ts). A mask whose face is not read yet has its letter in the slot.
   */
  const acting = player.actingCharacters;
  const faceOf = useOwnFaces(acting.map((c) => c.id));
  const face = hudId ? faceOf(hudId) : null;
  /*
   * And its picture is in the browser's cache, decoded: each mask's avatar is fetched once, ahead, and held here so it is not let go
   * before it lands. These are the player's own masks' public pictures, asked for by their own browser; no other player sees the asking.
   * At six masks a player, at most six small files, whatever the size of the instance.
   */
  const avatarUrls = acting.map((c) => faceOf(c.id)?.avatarSquare ?? null).filter((u): u is string => u !== null);
  const avatarKey = avatarUrls.join('\n');
  const warmed = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    for (const url of avatarUrls) {
      if (warmed.current.has(url)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      warmed.current.set(url, img);
      /* Setting the source fetches it; decoding it too, where the browser can, saves the first paint that work. */
      if (typeof img.decode === 'function') void img.decode().catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarKey]);

  const booted = boot !== null;
  const next = booted ? boot.nextSettlementAt : readNext;
  useEffect(() => {
    let live = true;
    setNext(null);
    if (!signedIn || booted) return;
    void api.nextSettlementAt().then((at) => { if (live) setNext(at); }, () => {});
    return () => { live = false; };
  }, [api, signedIn, booted]);

  /* Once the cascade has played (or at once, under reduced motion), this device has seen the new wallet. */
  const { walletSeen, markWalletSeen } = player;
  const balance = player.wallet?.balance ?? null;
  const cap = player.wallet?.cap ?? null;
  useEffect(() => {
    if (walletSeen === null || balance === null || cap === null) return;
    const steps = cascade(walletSeen, balance, cap);
    const t = setTimeout(markWalletSeen, motionReduced() ? 0 : steps.length * CASCADE_BEAT_MS + 600);
    return () => clearTimeout(t);
  }, [balance, cap, walletSeen, markWalletSeen]);

  /*
   * What sits above the HUD (the new-posts bar, a toast) and the page's foot need the HUD's
   * real height, as the window draws it: on the Phone board's layout its rows grow with what they
   * hold, and on the Main board's it is scaled with the window. The tab's four points follow the
   * aura's own box, so the tab sits over the orbs at every width.
   *
   * The HUD is drawn at the board's scale (`zoom`, frame.css), and a box measured here is the
   * window's, so the height is set as it stands, for what sits outside the HUD, and the tab's points
   * are divided by the HUD's zoom, since they are set on the HUD and drawn at it.
   * What stands above the HUD by this height is the caption bar, which the app shell mounts once at the page
   * root (web/src/App.tsx's Shell); a host of the Frame that wants captions mounts `<Captions />` itself.
   *
   * Watching the section and the bar's three groups is enough: the HUD's height changes only with
   * the section's box, and the aura moves only when the section's width or the size of a group
   * beside it changes (a longer name in the plate, the hand's count) or it changes size itself.
   * Each of those resizes something watched here, so no move of the tab goes unmeasured. A change of
   * scale alone resizes nothing in the HUD's own lengths, so it measures again on its own.
   */
  useEffect(() => {
    const el = section.current;
    if (side || !el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const measure = () => {
      /* The late settlement's strip stands on the bar and adds to the HUD's height. The open hand is placed by the bar alone, so it stands where it stands with no strip. Set before the HUD is measured, since the strip's room depends on it. */
      const strip = el.querySelector<HTMLElement>('.kb-hud-late');
      root.style.setProperty('--kb-hud-bar-measured', `${Math.ceil(el.querySelector('.kb-hud-glass')?.getBoundingClientRect().height ?? el.getBoundingClientRect().height)}px`);
      const s = el.getBoundingClientRect();
      root.style.setProperty('--kb-hud-measured', `${Math.ceil(s.height)}px`);
      const a = aura.current?.getBoundingClientRect();
      /* A browser that draws zoom but has no currentCSSZoom (older Safari) draws it at the board's scale. */
      const zoom = el.currentCSSZoom ?? scale;
      /* Where its words are taller than its room it scrolls, and a keyboard scrolls it from a tab stop. */
      if (strip) { if (strip.scrollHeight > strip.clientHeight) strip.tabIndex = 0; else strip.removeAttribute('tabindex'); }
      /* The band is the HUD less its tab, which stands over empty glass: what a windowed page's foot clears. With no tab, or with the strip, which runs down beside it, it is the whole height. */
      root.style.setProperty('--kb-hud-band', `${Math.ceil(s.height - (!strip && a && a.width > 0 ? TAB * zoom : 0))}px`);
      if (a && a.width > 0) {
        const left = Math.round((a.left - s.left) / zoom) - TAB_OUT;
        const right = Math.round((a.left - s.left + a.width) / zoom) + TAB_OUT;
        setTab((t) => (t && t[0] === left - SLOPE && t[1] === left && t[2] === right ? t : [left - SLOPE, left, right, right + SLOPE]));
        setAcross(Math.round(s.width / zoom));
      } else {
        /* An aura with no width (the Phone board's, with no wallet to hold: its characters loading, or failed to load) has nothing to stand a tab on: a tab it had is dropped, so the HUD draws as a plain band. */
        setTab(null);
      }
      /* Where the bar starts in the glass, so the bar can cut what it draws to the tab's shape (frame.css). */
      const bar = el.querySelector('.kb-hud-bar')?.getBoundingClientRect();
      if (bar) el.style.setProperty('--kb-hud-bar-shift', `${Math.round((bar.left - s.left) / zoom)}px`);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    for (const group of el.querySelectorAll('.kb-hud-bar > *')) watch.observe(group);
    return () => { watch.disconnect(); root.style.removeProperty('--kb-hud-measured'); root.style.removeProperty('--kb-hud-bar-measured'); root.style.removeProperty('--kb-hud-band'); };
  }, [signedIn, board, scale, side]);

  /*
   * The rail (side.ts). It stands on none of the window's foot, so what clears the HUD's height clears nothing but a late
   * settlement's note, which stands there beside the rail; and what is fixed to the window starts past the rail's width. The tab is
   * down the right edge, from just above the aura to just below it, and follows it as the rail scrolls; it is not drawn where the
   * aura has gone under the pinned part. The pinned part's height is what the rail scrolls a focused control clear of. Set before
   * the browser paints, so no first frame draws the page under the rail.
   */
  useLayoutEffect(() => {
    const el = section.current;
    if (!side || !el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const measure = () => {
      const s = el.getBoundingClientRect();
      root.style.setProperty('--kb-hud-side', `${Math.ceil(s.width)}px`);
      const strip = el.querySelector<HTMLElement>('.kb-hud-late');
      const foot = `${Math.ceil(strip?.getBoundingClientRect().height ?? 0)}px`;
      for (const name of ['--kb-hud-measured', '--kb-hud-bar-measured', '--kb-hud-band']) root.style.setProperty(name, foot);
      if (strip) { if (strip.scrollHeight > strip.clientHeight) strip.tabIndex = 0; else strip.removeAttribute('tabindex'); }
      const pinned = el.querySelector('.kb-hud-side, .kb-hud-door-actions > .kb-button-row')?.getBoundingClientRect();
      el.style.setProperty('--kb-hud-pinned', `${Math.ceil(pinned?.height ?? 0)}px`);
      setAcross(Math.round(s.width));
      const a = aura.current?.getBoundingClientRect();
      const top = a ? Math.round(a.top - s.top) - RAIL_TAB_OUT : 0;
      const bottom = a ? Math.round(Math.min(a.bottom + RAIL_TAB_OUT, pinned?.height ? pinned.top : s.bottom) - s.top) : 0;
      /* Both slopes need room. */
      if (a && a.height > 0 && bottom - top >= 2 * RAIL_TAB_DEPTH) {
        setTab((t) => (t && t[0] === top && t[3] === bottom ? t : [top, top + RAIL_TAB_DEPTH, bottom - RAIL_TAB_DEPTH, bottom]));
      } else {
        setTab(null);
      }
    };
    const sizes = new ResizeObserver(measure);
    /* A mask's longer name moves the aura and changes no box watched but its own; the note and the orbs arrive after the HUD does. */
    const watch = () => { for (const box of [el, ...el.querySelectorAll('.kb-hud-swap, .kb-hud-aura, .kb-hud-side, .kb-hud-door, .kb-hud-orbs-note, .kb-hud-late, .kb-button-row')]) sizes.observe(box); };
    const arrivals = new MutationObserver(() => { watch(); measure(); });
    measure();
    watch();
    arrivals.observe(el, { childList: true, subtree: true });
    /* A scroll does not bubble, so the bar's is heard in the capture phase. */
    el.addEventListener('scroll', measure, true);
    return () => {
      sizes.disconnect();
      arrivals.disconnect();
      el.removeEventListener('scroll', measure, true);
      el.style.removeProperty('--kb-hud-pinned');
      for (const name of ['--kb-hud-side', '--kb-hud-measured', '--kb-hud-bar-measured', '--kb-hud-band']) root.style.removeProperty(name);
    };
  }, [side, signedIn]);

  /* The tab's box on the window, for the crossing to open from and close back into (hud-tab.ts); read when the crossing starts, so it is never stale. */
  useEffect(() => publishHudTab(() => {
    const a = aura.current?.getBoundingClientRect() ?? section.current?.getBoundingClientRect();
    return a && a.width > 0 ? { x: a.left, y: a.top, width: a.width, height: a.height } : null;
  }), []);

  /*
   * The mask's name is drawn over the picker (frame.css) and wraps at its spaces, so what must fit is its widest word and its lines: the size it keeps
   * is what the picker's room allows for the word, then stepped down until the wrapped name's height fits the box (a name of three words, as a banned
   * one is, would otherwise be three lines in a box for two, clipped top and bottom). It is judged again whenever the bar, the name or the picker changes size, and when the text size does.
   */
  const hudName = hud?.name ?? null;
  /* The mask is banned while its end is ahead: it ends by itself at that time, so the stamp, the link's name and "(banned)" go with no read. */
  const hudBanned = useAhead(hud?.bannedUntil);
  const shownName = hud && hudBanned ? `${hud.name} (banned)` : hudName;
  const accountName = hud && hudBanned && hud.bannedUntil ? `Account menu. ${hud.name} is banned until ${dayAndTime(hud.bannedUntil)}.` : 'Account menu';
  const size = useTextSize();
  useEffect(() => {
    const bar = section.current;
    const choose = picker.current;
    const widest = wordProbe.current;
    const drawn = picked.current;
    if (wide || !bar || !choose || !widest || !drawn || typeof ResizeObserver === 'undefined') { setFit(1); return undefined; }
    const judge = () => {
      const wordWidth = widest.getBoundingClientRect().width;
      const roomNow = choose.getBoundingClientRect().width - PICKER_CHEVRON;
      let kept = wordWidth > 0 && roomNow > 0 ? Math.min(1, roomNow / wordWidth) : 1;
      /* On the rail the picker grows to the name's lines (frame.css), so only its width judges. */
      if (side) { setFit(kept); return; }
      /*
       * The name's own lines, counted as drawn at each size (a range's rects, one or more per line): a step down is a tenth less, and frame.css floors the
       * size (at the floor three lines of 16px are 48 in a 47px box: the half pixel each side is spare leading, no glyph is cut).
       */
      const lines = document.createRange();
      lines.selectNodeContents(drawn);
      const count = () => new Set([...lines.getClientRects()].map((r) => Math.round(r.top))).size;
      /* Past frame.css's floor a step changes nothing drawn, so the loop stops when the computed size does not move between steps. */
      let before = NaN;
      for (let step = 0; step <= FIT_STEPS; step++) {
        drawn.style.setProperty('--kb-hud-pick-fit', String(kept));
        if (drawn.clientHeight <= 0) break;
        const drawnSize = parseFloat(getComputedStyle(drawn).fontSize);
        if (count() * drawnSize <= drawn.clientHeight + 0.5 || drawnSize === before) break;
        before = drawnSize;
        if (step < FIT_STEPS) kept *= 0.9;
      }
      setFit(kept);
    };
    judge();
    const watch = new ResizeObserver(judge);
    for (const el of [bar, choose, widest, drawn]) watch.observe(el);
    return () => watch.disconnect();
  }, [wide, shownName, board, scale, size, side]);

  /* The opened hand takes focus, so the keyboard is in it at once (a focus after a mouse press does not lift the card: the lift follows :focus-visible, frame.css): the armed card's button, else the first card's; with no card, `Show every card` where the hand's chips leave none (Hand), and with no card held, the sheet. On the phone the card's focus brings it to the middle (Hand), and the page is not scrolled for it. */
  useEffect(() => {
    if (!handOpen) return;
    const at = drawer.current?.querySelector<HTMLElement>('li.kb-hand-card[data-armed] > button') ?? drawer.current?.querySelector<HTMLElement>('li.kb-hand-card > button');
    (at ?? drawer.current?.querySelector<HTMLElement>('.kb-hand-none button') ?? drawer.current)?.focus({ preventScroll: true });
  // Only the opening moves focus: arming a card closes the hand, and a card put back leaves it where it is.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handOpen]);

  /*
   * The click that ends a press on the backdrop is stopped once, in the capture phase, before it reaches what lay beneath the backdrop. It belongs to that
   * press alone: it is dropped when the press ends without a click (the touch becomes a scroll and is cancelled, a context menu opens, a drag leaves
   * nothing to click), when any later press begins, and, as a last resort, after 700ms. Only a primary press dismisses; a right or middle press does
   * nothing, and the backdrop, which covers the page, keeps its context menu and auxiliary click from reaching what is beneath.
   */
  const stopClick = useRef<(() => void) | null>(null);
  useEffect(() => () => stopClick.current?.(), []);
  const dismiss = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    stopClick.current?.();
    const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); drop(); };
    const ends = ['pointercancel', 'contextmenu', 'pointerdown'] as const;
    const timer = setTimeout(() => drop(), 700);
    const drop = () => {
      clearTimeout(timer);
      window.removeEventListener('click', swallow, true);
      for (const t of ends) window.removeEventListener(t, drop, true);
      stopClick.current = null;
    };
    window.addEventListener('click', swallow, true);
    for (const t of ends) window.addEventListener(t, drop, true);
    stopClick.current = drop;
    setHandOpen(false);
    handButton.current?.focus();
  };
  const ignoreAside = (e: { preventDefault: () => void }) => e.preventDefault();
  /* On the phone Tab and Shift+Tab wrap inside the dialog: the Hand leaves Tab to it, and the page behind is inert. On the Main board the hand's strip and cards wrap themselves (Hand);
     what is left there is Shift+Tab from the drawer itself, which a press on the strip's words focuses (a character typed there opens the hand's search, Hand): it goes to the last card, or to `Show every card`, and not out to the page. */
  const trapTab = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (wide) {
      if (!e.shiftKey || document.activeElement !== drawer.current) return;
      const end = [...(drawer.current?.querySelectorAll<HTMLElement>('li.kb-hand-card > button, .kb-hand-none button') ?? [])].at(-1);
      if (end) { e.preventDefault(); end.focus({ preventScroll: true }); }
      return;
    }
    const live = [...(drawer.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]') ?? [])];
    const first = live[0];
    const last = live[live.length - 1];
    if (!first || !last) return;
    const on = document.activeElement;
    if (!e.shiftKey && on === last) { e.preventDefault(); first.focus({ preventScroll: true }); }
    else if (e.shiftKey && (on === first || on === drawer.current)) { e.preventDefault(); last.focus({ preventScroll: true }); }
  };

  /*
   * The hand drawer opens from the hand button and its close plays out (glass/play.ts, motion.ts `overlay`). It stays on the page, so on a close it is
   * kept shown, inert and hidden from a reader, until its exit ends. Under Off it is hidden at once, as it was.
   */
  const feel = useFeel(ui.glass.motion);
  const cue = useCue();
  const fill = useFill();
  /*
   * Fetched ahead: the glass's arrival, `menu.open`, on every board, because the glass page plays it as it mounts, too late to fetch it then; and the
   * drawer's two notes and the deal's tick (below), for a signed-in HUD only, since a signed-out one has no hand.
   */
  useWarmCues(signedIn ? ['menu.open', 'pane.open', 'pane.close', 'fill.text'] : ['menu.open']);
  const [drawerLeaving, setDrawerLeaving] = useState(false);
  /* Marked in the render that closes it (state set while rendering is re-rendered before it commits), so no commit ever hides the drawer that is about to play out, and it is measured where it stands. */
  const [shownOpen, setShownOpen] = useState(handOpen);
  if (shownOpen !== handOpen) {
    setShownOpen(handOpen);
    setDrawerLeaving(!handOpen && feel !== null);
  }
  const drawerWas = useRef(handOpen);
  /*
   * The open hand covers the page behind its scrim, so it holds the haze as a modal does (glass/smoke-hold.ts): the page's canvas and the tab's stand still, and the
   * drawer's own, in the layer named here, keeps moving. Held through its exit too, which plays over the page. The hold takes no part in its focus or its inert.
   */
  const handShown = handOpen || drawerLeaving;
  useLayoutEffect(() => (handShown ? holdSmoke({ kind: 'modal' }) : undefined), [handShown]);
  /* The drawer's running play: the next run, and the unmount, stop it, so a superseded exit never clears the entrance that replaced it. */
  const drawerRun = useRef<Stop | null>(null);
  useLayoutEffect(() => () => { drawerRun.current?.(); drawerRun.current = null; }, []);
  /*
   * Hover waits for the pointer. On every open the drawer carries data-kb-hover-waits (frame.css holds the hover's lift back while it does), removed by the
   * first pointermove on the window more than 4px from the press that opened the hand (the hand button's pointerdown point), or by the first pointermove at all
   * when no press opened it (a key). The press belongs to one change of the hand alone: it is read and forgotten there.
   */
  const pressedAt = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const from = pressedAt.current;
    pressedAt.current = null;
    const el = drawer.current;
    if (!handOpen || !el) return undefined;
    el.setAttribute('data-kb-hover-waits', '');
    const move = (e: PointerEvent) => {
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) <= 4) return;
      el.removeAttribute('data-kb-hover-waits');
      window.removeEventListener('pointermove', move);
    };
    window.addEventListener('pointermove', move);
    return () => { window.removeEventListener('pointermove', move); el.removeAttribute('data-kb-hover-waits'); };
  }, [handOpen]);
  useLayoutEffect(() => {
    if (drawerWas.current === handOpen) return;
    drawerWas.current = handOpen;
    /* The hand's drawer is a pane: its opening and its closing each sound once, by whatever path changed the state (the button, Esc, a card picked, the backdrop, a route change). A page that mounts with the hand open never gets here, since the ref starts as the state. */
    cue(handOpen ? 'pane.open' : 'pane.close', { feel: feel?.name ?? null });
    drawerRun.current?.();
    drawerRun.current = null;
    const el = drawer.current;
    el?.removeAttribute('data-kb-dealing');
    /* Every run starts from the stylesheet: a stopped run leaves what it had written, a gather that is in leaves its card at the hand button, unseen, and Motion going Off ends the runs here without a new one. */
    if (el && !wide) unposeSheet(el);
    if (el && !feel) for (const li of el.querySelectorAll<HTMLElement>('li.kb-hand-card')) { li.style.removeProperty('transform'); li.style.removeProperty('opacity'); }
    if (!el || !feel) { setDrawerLeaving(false); return; }
    const a = handButton.current?.getBoundingClientRect();
    const place = () => {
      const b = el.getBoundingClientRect();
      return a && b.width > 0 ? { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top } : undefined;
    };
    /* A run that was just stopped (a reopen during the gather, or the reverse) leaves the pose it had reached written on the card, and a stopped run clears nothing: put each card back on its slot's stylesheet before measuring from it. Only `transform` and `opacity` are the deal's: the phone's pose is in `translate`, `rotate` and `scale`, which stay. */
    const all = [...el.querySelectorAll<HTMLElement>('li.kb-hand-card')];
    for (const li of all) { li.style.transition = 'none'; li.style.removeProperty('transform'); li.style.removeProperty('opacity'); }
    /* The Main board's cards all deal. The phone's row is as long as the kinds held, so only the cards within its visible width deal and the rest stay at rest: a long row deals as fast as a short one. */
    const row = !wide ? el.querySelector<HTMLElement>('ul.kb-hand-cards')?.getBoundingClientRect() : undefined;
    const cards = row && row.width > 0 ? all.filter((li) => { const r = li.getBoundingClientRect(); return r.right > row.left && r.left < row.right; }) : all;
    for (const li of all) if (!cards.includes(li)) li.style.removeProperty('transition');
    /* Each card deals from the hand button and gathers back into it (motion.ts `fanDeal`), on its own `li`. On the Main board the drawer's box plays nothing; on the phone it plays the sheet's `overlay` around them. */
    const delays = stagger(feel, cards.length);
    const runs: Stop[] = [];
    /* The deal ticks on its cards' beats, and the gather on the same ones (last card first, but the beats are the same): one chain, ended by the next run or the unmount through `runs`. Nothing ends it of itself, so its `ended` never settles. */
    runs.push(playFills({ fills: handTicks(delays), ended: new Promise<void>(() => {}) }, fill));
    let left = cards.length;
    /*
     * The close is done when the last card's gather and, on the phone, the sheet's exit have ended. Each ends on an animation frame (glass/play.ts), and the
     * last one hides the drawer there, committed before that frame is drawn: a hide left to React's next render landed a frame later, and the sheet, its exit
     * already taken off, was drawn open for that frame (#1885). Only once it is hidden does the sheet's exit come off it, so it rests on its stylesheet.
     * `gone` is only ever called from a play's end on an animation frame (every preset here has an exit), never during a render or an effect, where flushSync cannot commit.
     */
    let pending = left + (wide ? 0 : 1);
    const gone = () => {
      if (--pending !== 0) return;
      flushSync(() => setDrawerLeaving(false));
      if (!wide) unposeSheet(el);
    };
    if (handOpen) setDrawerLeaving(false);
    else if (pending === 0) { setDrawerLeaving(false); return; }
    /* While the cards deal or gather nothing lifts (frame.css): the mark is on until the last play ends, or the run is stopped. */
    if (left > 0) el.setAttribute('data-kb-dealing', '');
    const landed = () => { if (--left === 0) el.removeAttribute('data-kb-dealing'); };
    cards.forEach((li, i) => {
      const b = li.getBoundingClientRect();
      const from = a && b.width > 0 ? { x: a.left + a.width / 2 - (b.left + b.width / 2), y: a.top + a.height / 2 - (b.top + b.height / 2) } : { x: 0, y: 0 };
      /* The Main board's slot turns the card by --kb-fan-turn; the phone's pose turns it by `rotate`, so its deal adds none. */
      const turn = wide ? parseFloat(li.style.getPropertyValue('--kb-fan-turn')) || 0 : 0;
      const p = fanDeal(feel, i, delays, from, turn);
      /* The stylesheet eases the card's transform for its lift; a running play writes the transform itself, frame by frame, so the ease is off for the run. */
      li.style.transition = 'none';
      /* A stopped run commits the pose it had reached: none of it is left on the card, whose stylesheet draws it. */
      const rest = () => li.style.removeProperty('transition');
      const unpose = () => { li.style.removeProperty('transform'); li.style.removeProperty('opacity'); };
      if (handOpen) {
        /* When the card lands the play removes its inline transform, and the stylesheet's ease for the lift comes back. */
        const stop = playIn(li, p, () => { rest(); landed(); });
        runs.push(() => { stop(); rest(); unpose(); });
        return;
      }
      /* A card that is in stays as its gather left it, at the hand button and unseen, until the drawer hides: given back to its slot's stylesheet while the last cards still gather, its eased transform flew it back to its slot (#1870). The next opening gives it back. */
      const stop = playOut(li, p, () => { rest(); landed(); gone(); }, { hold: true });
      runs.push(() => { stop(); rest(); unpose(); });
    });
    if (!wide) {
      /* The sheet's own stop, like each card's, gives the committed pose back to the stylesheet. */
      /* On a close the sheet's exit is held back by the last card's gather delay, so it ends with the last card: the cards gather while the sheet is whole, the sheet leaves as the last lands, and it is never back at full opacity for the stagger's tail. */
      const sheet = overlayPreset(feel, place(), side ? 'left' : undefined);
      const hold = delays[delays.length - 1] ?? 0;
      const exit = sheet.exit && typeof sheet.exit !== 'string' && hold > 0 ? { ...sheet.exit, transition: { ...(sheet.exit as { transition?: object }).transition, delay: hold } } : sheet.exit;
      /* The exit is held: its values stay on the sheet until the close hides it (`gone`), so no frame draws it open between the two. */
      const stop = handOpen ? playIn(el, sheet) : playOut(el, { ...sheet, exit } as typeof sheet, gone, { hold: true });
      runs.push(() => { stop(); unposeSheet(el); });
    }
    drawerRun.current = () => { for (const stop of runs) stop(); el.removeAttribute('data-kb-dealing'); };
  }, [handOpen, feel]);

  /*
   * The plate recast for another mask (motion.ts `recast`; the owner's choice of 2026-11-20, "Recast in place"). When the HUD's mask
   * changes to another of the same account's, the new mask's parts arrive in a short stagger, from below when it lies after the one left
   * in the picker's order and from above when before (or from below when the one left is gone from it), and the plate's edge flares once
   * (frame.css, data-kb-recast). Enter only: the old mask is gone with the change, so nothing is read twice, and the picker is the same
   * element throughout, so the keyboard stays on it. It plays before paint, so the new mask is never drawn at rest first. Nothing plays
   * when the HUD first draws its mask, when the account changes, or under Off. A change before the last has landed stops it and gives
   * every part back to its stylesheet first. It reads only the player's own rows and sends nothing (player.tsx).
   */
  const account = player.session.account;
  const recastFrom = useRef<{ readonly account: string | null; readonly id: string | null }>({ account, id: hudId });
  const recastRun = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const was = recastFrom.current;
    recastFrom.current = { account, id: hudId };
    if (was.id === hudId && was.account === account) return;
    recastRun.current?.();
    recastRun.current = null;
    const el = plate.current;
    if (!el || !feel || hudId === null || was.id === null || was.account !== account) return;
    const order = acting.map((c) => c.id);
    const from = order.indexOf(was.id);
    const dir: 1 | -1 = from < 0 || order.indexOf(hudId) > from ? 1 : -1;
    /* The parts the board draws: the phone has no name line, and draws the name over the picker instead. */
    const sel = wide ? ['.kb-hud-avatar', '.kb-hud-name', '.kb-hud-class-line'] : ['.kb-hud-avatar', '.kb-hud-picked'];
    const parts = sel.map((s) => el.querySelector<HTMLElement>(s)).filter((p): p is HTMLElement => p !== null);
    const delays = stagger(feel, parts.length);
    const unpose = (p: HTMLElement) => { for (const prop of ['transform', 'opacity', 'filter', 'clip-path']) p.style.removeProperty(prop); };
    const stops = parts.map((p, i) => { unpose(p); return playIn(p, recast(feel, dir, delays, i)); });
    /* The flare is the stylesheet's, on the feel's screen duration and ease, set again from its start for each change. The phone's plate is not a box (frame.css), so it has no edge to flare. */
    const flareEnd = (e: Event) => { if (e.target === el) el.removeAttribute('data-kb-recast'); };
    if (wide) {
      el.style.setProperty('--kb-hud-recast-ms', `${feel.screen}ms`);
      el.style.setProperty('--kb-hud-recast-ease', feel.ease);
      el.removeAttribute('data-kb-recast');
      void el.offsetWidth;
      el.setAttribute('data-kb-recast', '');
      el.addEventListener('animationend', flareEnd);
      el.addEventListener('animationcancel', flareEnd);
    }
    recastRun.current = () => {
      for (const stop of stops) stop();
      for (const p of parts) unpose(p);
      el.removeEventListener('animationend', flareEnd);
      el.removeEventListener('animationcancel', flareEnd);
      el.removeAttribute('data-kb-recast');
    };
  // Only a change of mask plays: the order, the board and the feel are read as they stand when it changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hudId, account]);
  useLayoutEffect(() => () => { recastRun.current?.(); recastRun.current = null; }, []);

  /* Esc on the board: the hand's when it is open, else the menu's. */
  useEffect(() => {
    if (!signedIn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat || e.isComposing) return;
      /* A frame that is leaving (the crossing holds it, inert, under the glass) takes no key: input is the arriving page's from the first frame. */
      if (isLeaving(section.current)) return;
      /* A compose open on a post has its own Esc (cards/play.tsx); one typed in its field is the field's. */
      if (play.compose !== null) return;
      /* An armed card is put back first, and the hand, if it is open, stays; the next Esc is the hand's. */
      if (armed !== null) {
        e.preventDefault();
        play.arm(null);
        return;
      }
      if (handOpen) {
        e.preventDefault();
        setHandOpen(false);
        handButton.current?.focus();
        return;
      }
      if (!pageEscape(e) || loadOut.current) return;
      e.preventDefault();
      openMenu();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [signedIn, handOpen, armed, play, setHandOpen, openMenu]);

  /* A card in the hand is armed, or put back if it was the armed one; a post then offers it (cards/PlayActions.tsx). */
  const pick = (face: { readonly key: string }) => {
    const putBack = armed === face.key;
    play.arm(putBack ? null : face.key);
    /* The hand covers the foot of the page, where the posts to pick are: it is put away when a card is armed, and the armed card waits in the hand. It stays open when the card is put back. */
    if (!putBack) {
      setHandOpen(false);
      /* The hand held the keyboard's place and is hidden now: it goes to the hand button, which on the phone is the armed card's words. */
      handButton.current?.focus();
    }
  };

  const held = player.cards.reduce((n, c) => n + c.held, 0);
  /* The packs waiting sealed, read again whenever the cards change (an opening changes them): the hand draws them and the hand button counts them. */
  const sealedRead = useSealedPacks(signedIn, player.cards);
  const sealedCount = sealedRead.sealed.length;
  const sealedWord = sealedCount === 0 ? '' : `, ${sealedCount} sealed ${sealedCount === 1 ? 'pack' : 'packs'}`;
  /*
   * On the Phone board's layout an armed card is the hand button's words, and one press puts it back
   * (the owner's answer on #80): the sheet is put away once a card is armed, so the HUD is where the
   * player is told, and where the way out is. The name holds the visible words first (WCAG 2.5.3).
   * The Main board keeps the fan open with the armed card and its tag, and Esc.
   */
  const peeked = wide && !handOpen && armed !== null ? faces.find((f) => f.key === armed) ?? null : null;
  const modal = handOpen;
  const cardName = armed !== null ? instance.cards.find((c) => c.key === armed)?.name ?? armed : null;
  /* One function makes the armed card's words, for the phone's hand button and for the Main board's peek button alike. */
  const armedWords = cardName !== null ? `${playing ? 'Playing' : 'Armed'} · ${cardName}, press to put it back` : null;
  const armedName = !wide ? cardName : null;
  const handName = !wide && armedWords !== null ? armedWords : `Hand, ${held} ${held === 1 ? 'postcard' : 'postcards'}${sealedWord}${handOpen ? ', open' : ''}`;
  /* The wallet as it is settled is past its cap when an estimate runs over it (the same reading as the orbs' own note, which the Phone board's HUD draws here). */
  const walletCap = player.wallet?.cap ?? settings.walletCap;
  const pastCap = player.wallet !== null && pastTheCap(player.wallet.balance, player.pending, walletCap);
  const className = hud ? instance.classes.find((c) => c.key === hud.class)?.name ?? hud.class : null;
  /* The tab's height is written beside its four points, so the stylesheets (the bar's cut, the ground's, the sheet's foot and cut) read the one number the seam below is drawn with (tab-height.test.tsx). */
  const tabVars = { '--tab-h': `${TAB}px`, ...(tab ? { '--tab-a': `${tab[0]}px`, '--tab-b': `${tab[1]}px`, '--tab-c': `${tab[2]}px`, '--tab-d': `${tab[3]}px` } : {}) } as CSSProperties;
  /* The seam's gradient runs across the glass, so the rail's line, down its right edge, is lit from the gradient's end. */
  const hot = side ? 1 : tab && across > 0 ? Math.min(Math.max((tab[1] + tab[2]) / 2 / across, 0), 1) : 0.5;
  const seam = seamPoints(tab, wide, side ? across : null);
  /*
   * The Phone board's aura holds only the orbs (its legend is not drawn there), and the orbs are drawn once the wallet is read: with no wallet (the player's rows
   * loading, or failed to load) the aura has no width, no tab stands on it, and the HUD is a plain band, its controls in the top row (frame.css). Read from the
   * wallet and not from the measured tab, so the rows are right in the first frame and do not jump when the measure lands.
   */
  const plain = signedIn && !wide && player.wallet === null;

  return (
    <GlassWaits value={true}>
      {signedIn && modal && <div className="kb-hand-backdrop" aria-hidden="true" onPointerDown={dismiss} onContextMenu={ignoreAside} onAuxClick={ignoreAside} />}
      {signedIn && (
        <Pane ref={drawer} id={drawerId} solid cut="none" live={!wide && (handOpen || drawerLeaving)} className="kb-glass kb-hand-drawer" role="dialog" {...(modal ? { 'aria-modal': true } : {})} aria-label="Your hand" tabIndex={-1} onKeyDown={trapTab} hidden={!handOpen && !drawerLeaving} {...(drawerLeaving && !handOpen ? { inert: true, 'aria-hidden': true, 'data-kb-exiting': '' } : {})} style={{ ...handCalm, ...(side ? undefined : tabVars), '--kb-hand-lift-ms': feel ? `${feel.enter}ms` : '0ms', '--kb-hand-lift-ease': feel?.ease ?? 'ease' } as CSSProperties}>
          <Smoke surface="hand" loop>
            <Hand
              held={player.cards} faces={faces} vendingHref={GLASS_NAV.vending}
              sealed={sealedRead.sealed}
              onOpened={async () => { await player.refresh(); await sealedRead.reload(); }}
              handLink={() => handButton.current}
              armed={armed}
              playing={playing}
              instant={!feel}
              opening={armed}
              open={handOpen}
              onPick={hud ? pick : undefined}
              onClose={() => { setHandOpen(false); handButton.current?.focus(); }}
            />
          </Smoke>
        </Pane>
      )}
      {signedIn && peeked && (
        <div className="kb-hand-peek" style={{ '--kb-fan-z': 1 } as CSSProperties}>
          {/*
            * The card stands as a picture, and an empty button over it takes the press: a press (never the second press of a double click, which armed
            * the arc's rightmost card under it) puts the card back and returns focus to the hand button. The button holds none of the drawn words, so
            * its name is the whole of what it says (WCAG 2.5.3: the words drawn inside a button are read as its label, hidden or not).
            */}
          <div className="kb-hand-peek-card">
            <button type="button" className="kb-hand-peek-press" aria-label={armedWords ?? undefined} onClick={(e) => { if (e.detail > 1) return; play.arm(null); handButton.current?.focus(); }} />
            <Postcard face={peeked} size="fan" armed aria-hidden="true" />
            <span className="kb-hand-armed kb-glass-skew-tag" aria-hidden="true">
              <span className="kb-glass-upright kb-hand-armed-rest">{playing ? `Playing · post #${playing.seq}` : 'Armed · pick a post'}</span>
              <span className="kb-glass-upright kb-hand-armed-put">Put it back</span>
            </span>
          </div>
        </div>
      )}
      <section ref={section} className={HUD_CLASS} aria-label="Game HUD" data-kb-aura={plain ? 'none' : undefined} style={{ ...tabVars, '--kb-hand-fade-ms': feel ? `${feel.exit}ms` : '0ms', '--kb-hand-fade-ease': feel?.ease ?? 'ease' } as CSSProperties} {...(modal ? { 'data-kb-hand-open': '', onPointerDown: (e: ReactPointerEvent) => { if (!handButton.current?.contains(e.target as Node)) dismiss(e); } } : {})}>
        {/* A late settlement's note: a strip on top of the bar, in the section's own flow, so what clears the HUD's height clears it too, and nothing in the bar moves for it (frame.css, `.kb-hud-late`). */}
        {signedIn && <LateNote job="kayfabb-settle" className="kb-hud-late" lead={({ missed }) => (missed === '' ? 'Settlement is late: it has not run.' : `Settlement is late: it was due at ${missed} and has not run.`)} tail="Nothing is lost: every missed window settles when it runs." />}
        <div className="kb-glass kb-hud-glass" style={hudCalm}>
          <Smoke surface="hud" holder="kb-hud-ground kb-glass-hud-tab" loop>
            <Seam points={seam} hot={hot} parked className="kb-hud-seam" />
            <div className="kb-hud-bar" data-kb-parked="">
              <CalmRegion calm={wide} ref={plate} inert={modal || undefined} className={`kb-hud-plate${!signedIn ? ' kb-hud-plate--door' : ''}${!signedIn || (player.loaded && hud) ? ' kb-hud-plate--cast' : ''}`}>
                <div className="kb-hud-plate-in">
                  {!signedIn ? (
                    <CalmRegion calm={!wide} className="kb-hud-door">
                      <div className="kb-hud-door-words">
                        {/* A heading, not a bare element: the HUD is a labeled region, and its prompt is what a screen reader should find in it; it sits under the page's h1 in rank, though the HUD comes first in the document. */}
                        <h2 className="kb-hud-door-title kb-glass-display">{ui.frontDoor.prompt.title}</h2>
                        <p className="kb-hud-door-line">{ui.frontDoor.prompt.line}</p>
                      </div>
                    </CalmRegion>
                  ) : !player.loaded ? null : (
                    <>
                      {/* One button for both, in one place, so a question or a sign-out that is out is not lost as the mask arrives. */}
                      <AccountMenu name={accountName} character={!!hud} toCharacters={toCharacters} handOpen={handOpen} region={section}>
                        {hud ? (
                          <>
                            <Avatar src={face?.avatarSquare ?? null} name={hud.name} className={hudBanned ? 'kb-banned' : undefined} />
                            <BanStamp character={hud.id} until={hud.bannedUntil ?? null} size={wide ? 'small' : 'mark'} />
                          </>
                        ) : (
                          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
                            <circle cx="12" cy="8.5" r="4.5" fill="currentColor" />
                            <path d="M3 22c0-5 4-8 9-8s9 3 9 8z" fill="currentColor" />
                          </svg>
                        )}
                      </AccountMenu>
                      {!hud && player.charactersFailed ? (
                        <CalmRegion as="p" className="kb-hud-failed" role="status">
                          Your characters couldn't be loaded. <TryCharacters />
                        </CalmRegion>
                      ) : !hud ? (
                        <Link to="/characters/new" className="kb-hud-make kb-glass-display-face kb-glass-cut-button">Make a character</Link>
                      ) : (
                        <>
                          <span className="kb-hud-who">
                            <span className="kb-hud-name kb-glass-display" style={{ '--kb-name-chars': hud.name.length } as CSSProperties}>{hud.name}</span>
                            <span className="kb-hud-class-line">
                              {/* The class tag opens the Turn (a change of class) where the character may Turn now and has no Turn waiting (My characters changes, withdraws or announces a waiting one); otherwise it is a plain tag. A Turn from here is posted in the thread being read (`at`), or in one the player picks. Its name starts with the class it shows, so a voice command that reads the tag finds it. */}
                              {hud.retiredAt === null && hud.debutedAt !== null && hud.pendingTurn === null && hud.turnOpensAt === null ? (
                                <button ref={turnButton} type="button" className="kb-hud-turn kb-glass-lit-host" aria-label={`${className}: Turn ${hud.name}`} onClick={() => setTurning(true)}>
                                  <Tag tone={{ class: hud.class }} className="kb-hud-class kb-glass-lit">{className}</Tag>
                                </button>
                              ) : (
                                <Tag tone={{ class: hud.class }} className="kb-hud-class">{className}</Tag>
                              )}
                              {hud.classShownAt !== null ? (
                                <span ref={revealedLine} tabIndex={-1} className="kb-hud-secret"><SecretLock open />Revealed</span>
                              ) : hud.debutedAt !== null && hud.retiredAt === null ? (
                                <button ref={secret} type="button" className="kb-hud-secret" aria-label={`Secret: no other player sees this. Reveal ${hud.name}'s class`} onClick={() => setRevealing(true)}><SecretLock />Secret</button>
                              ) : (
                                /* Defensive: the HUD's mask is always a live one (player.tsx canAct), so this is never drawn today. */
                                <span className="kb-hud-secret"><SecretLock />Secret<span className="kb-visually-hidden">: no other player sees this</span></span>
                              )}
                              {wide && hiddenMark}
                            </span>
                            <span role="status" className="kb-hud-flash">{done}</span>
                          </span>
                          {turning && <TurnDialog kicker="Turn" character={hud} face={face ?? undefined} nextSettlement={null} at={openThread} onClose={() => setTurning(false)} onDone={(m) => { setDone(m); setTurning(false); }} returnFocusTo={() => turnButton.current ?? picker.current} />}
                          {revealing && <RevealOverlay kicker="Reveal" character={hud} at={openThread} onClose={() => setRevealing(false)} onDone={setDone} returnFocusTo={() => secret.current ?? revealedLine.current} />}
                          <CalmRegion as="span" calm={!wide} className="kb-hud-swap">
                            <label htmlFor={selectId} className="kb-hud-swap-label">{wide ? 'Swap mask' : 'Posting as'}</label>
                            {/* The phone's HUD has no name line: the mark stands by the mask it names. */}
                            {!wide && hiddenMark}
                            {!wide && <span ref={wordProbe} className="kb-hud-name-probe kb-hud-name-probe--word kb-glass-display-face" aria-hidden="true">{shownName}</span>}
                            <span className="kb-hud-pick" style={{ '--kb-hud-chevron': `${PICKER_CHEVRON}px` } as CSSProperties}>
                              <select ref={picker} id={selectId} className="kb-hud-select" value={hud.id} onChange={(e) => player.setHudCharacter(e.target.value)}>
                                {player.actingCharacters.map((c) => <HudOption key={c.id} id={c.id} name={c.name} bannedUntil={c.bannedUntil} />)}
                              </select>
                              {/* The phone's picker shows the name here, over its own text (which is clear): a native picker clips the name to its box, this wraps it and sizes it to fit. */}
                              {!wide && <span ref={picked} className="kb-hud-picked kb-glass-display-face" aria-hidden="true" style={{ '--kb-hud-pick-fit': fit } as CSSProperties}>{shownName}</span>}
                              {!wide && <svg className="kb-hud-chevron" aria-hidden="true" focusable="false" width="14" height="10" viewBox="0 0 14 10"><path d="M1 2l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
                            </span>
                          </CalmRegion>
                        </>
                      )}
                    </>
                  )}
                </div>
              </CalmRegion>
              {signedIn && (
                <CalmRegion ref={aura} className="kb-hud-aura" inert={modal || undefined}>
                  <p className="kb-hud-aura-legend"><span>Aura</span><span className="kb-hud-aura-ghost">Ghost = estimate until settlement</span></p>
                  {player.wallet && (
                    <Link
                      to={GLASS_NAV.log}
                      source={orbsWait.source}
                      data-kb-pending={orbsWait.pending ? '' : undefined}
                      className={`kb-hud-orbs kb-glass-lit${waitsLit() ? ' kb-hud-orbs--footed' : ''}`}
                      data-kb-tone="ready"
                    >
                      {orbsWait.pending && !waitsLit() && <span className="kb-hud-wait"><Spinner /></span>}
                      <span className="kb-visually-hidden">My log: </span>
                      {/* On the Phone board the past-the-cap line is a row of its own under the controls (below), so the tab holds the orbs and the figures alone; the link's name keeps the way out. */}
                      <Orbs settled={player.wallet.balance} pending={player.pending} cap={walletCap} cascadeFrom={player.walletSeen} note={wide} />
                      {!wide && pastCap && <span className="kb-visually-hidden"> {WAY_OUT}</span>}
                    </Link>
                  )}
                </CalmRegion>
              )}
              {/* Signed out, the Aura notch is the signed-in one's with its sockets empty, so the door previews the game it opens onto. Its legend is left out: the line under the sockets says what they are. */}
              {!signedIn && (
                <CalmRegion ref={aura} className="kb-hud-aura kb-hud-aura--empty">
                  <span className="kb-hud-sockets" aria-hidden="true">
                    {Array.from({ length: orbFills(0, 0, settings.walletCap).orbs.length }, (_, i) => <span key={i} className="kb-hud-socket" />)}
                  </span>
                  <p className="kb-hud-aura-line">Earn reactions to fill your Aura and add effects to posts.</p>
                </CalmRegion>
              )}
              {!signedIn && (
                <CalmRegion className="kb-hud-door-actions">
                  {/* Tab order is the drawn order: Sign in then Register across the Main board's row, Register (full width) then Sign in on the Phone board's sheet. */}
                  <ButtonRow align="end">
                    {(() => {
                      const signInButton = <GlassButton key="in" to={signInHref(location.path, searchOf(location.query))} kind={settings.registrationMode === 'closed' ? 'primary' : 'secondary'} className="kb-hud-door-in">Sign in</GlassButton>;
                      if (settings.registrationMode === 'closed') return signInButton;
                      const registerButton = (
                        <GlassButton key="join" to={registerHref(location.path, searchOf(location.query))} kind="primary" className="kb-hud-door-join">
                          {settings.registrationMode === 'invite' ? 'Register with an invite' : 'Register'}
                        </GlassButton>
                      );
                      return wide ? [signInButton, registerButton] : [registerButton, signInButton];
                    })()}
                  </ButtonRow>
                  {settings.registrationMode === 'invite' && <p className="kb-hud-door-note">No invite? Ask someone who plays.</p>}
                  {settings.registrationMode === 'closed' && <p className="kb-hud-door-note">Registration is closed for now.</p>}
                </CalmRegion>
              )}
              {signedIn && (
                <div className="kb-hud-side">
                  <CalmRegion as="p" className="kb-hud-clock">
                    <span className="kb-hud-clock-label">Next settle</span>
                    {next ? <time className="kb-hud-clock-time kb-num" dateTime={next}>{dayAndTime(next)}</time> : <span className="kb-hud-clock-time">not yet set</span>}
                  </CalmRegion>
                  <Link
                    to={GLASS_NAV.alerts}
                    source={alertsWait.source}
                    wait="own"
                    data-kb-pending={alertsWait.pending ? '' : undefined}
                    data-kb-waiting={alertsShown ? 'own' : undefined}
                    className="kb-hud-alerts kb-glass-skew kb-glass-lit"
                    inert={modal || undefined}
                    data-kb-held={handOpen ? '' : undefined}
                    aria-busy={alertsWait.pending || undefined}
                    aria-label={unread === null ? 'Alerts' : `Alerts ${unread} new`}
                  >
                    <svg className="kb-hud-bell kb-glass-upright" aria-hidden="true" focusable="false" width="22" height="24" viewBox="0 0 22 24">
                      <path d="M11 2.5c-3.6 0-6.2 2.8-6.2 6.4v4.6L2.5 17.6h17l-2.3-4.1V8.9c0-3.6-2.6-6.4-6.2-6.4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                      <path d="M8.2 20.2a2.9 2.9 0 0 0 5.6 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    <span className="kb-hud-alerts-word kb-glass-display-face kb-glass-upright">Alerts</span>
                    {' '}
                    {unread !== null && <span className="kb-hud-alerts-count kb-glass-upright kb-num" aria-hidden="true">{unread}</span>}
                    {alertsShown && <span className="kb-hud-wait kb-glass-upright"><Spinner /></span>}
                  </Link>
                  <div className="kb-hud-actions">
                    <button
                      type="button"
                      className="kb-hud-menu kb-glass-skew kb-glass-lit"
                      aria-keyshortcuts="Escape"
                      inert={modal || undefined}
                      data-kb-pending={menuWait.pending ? '' : undefined}
                      data-kb-waiting={menuShown ? 'own' : undefined}
                      aria-busy={menuWait.pending || undefined}
                      onClick={openMenu}
                    >
                      <kbd className="kb-hud-key kb-glass-upright" aria-hidden="true">ESC</kbd>
                      <span className={compact ? 'kb-visually-hidden kb-glass-display-face' : 'kb-glass-display-face kb-glass-upright'}>Menu</span>
                      {compact && (
                        <svg className="kb-hud-menu-glyph kb-glass-upright" aria-hidden="true" focusable="false" width="22" height="18" viewBox="0 0 22 18">
                          <path d="M2 3h18M2 9h18M2 15h18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                        </svg>
                      )}
                      {/* Over the label, not beside it: the label fades out under a centered spinner and the button keeps its width. */}
                      {menuShown && <span className="kb-hud-wait kb-glass-upright"><Spinner /></span>}
                    </button>
                    <button
                      ref={handButton}
                      type="button"
                      className="kb-hud-hand kb-glass-skew kb-glass-lit"
                      data-kb-tone="salty"
                      {...(armedName === null ? { 'aria-expanded': handOpen, 'aria-controls': drawerId } : {})}
                      aria-label={handName}
                      data-kb-armed={armedName !== null ? 'true' : undefined}
                      onPointerDown={(e) => { pressedAt.current = { x: e.clientX, y: e.clientY }; }}
                      onClick={() => { if (armedName !== null) { pressedAt.current = null; play.arm(null); } else setHandOpen(!handOpen); }}
                    >
                      {armedName !== null
                        ? <span className="kb-hud-hand-armed kb-glass-display-face kb-glass-upright">{playing ? 'Playing' : 'Armed'} · {armedName}</span>
                        : <><span className="kb-glass-display-face kb-glass-upright">Hand</span> <span className={`kb-hud-hand-count ${wide ? '' : 'kb-glass-display-face '}kb-glass-upright kb-num`}>{held}</span>{sealedCount > 0 && <span className="kb-hud-hand-dot" aria-hidden="true" data-kb-art />}</>}
                    </button>
                    {/* The phone's default hand words, unseen: they hold the cluster's last column at the default hand's width while a card is armed, so arming changes no width (frame.css, `.kb-hud-side`). The dot stands over the button, out of its flow, so it is not held. */}
                    {!wide && <span className="kb-hud-hand-hold" aria-hidden="true"><span className="kb-glass-display-face">Hand</span> <span className="kb-glass-display-face kb-num">{held}</span></span>}
                  </div>
                </div>
              )}
              {signedIn && !wide && player.wallet && pastCap && (
                <CalmRegion className="kb-hud-orbs-note" aria-hidden="true" inert={modal || undefined}>
                  <OrbsNote settled={player.wallet.balance} pending={player.pending} cap={walletCap} />
                </CalmRegion>
              )}
            </div>
          </Smoke>
        </div>
      </section>
      {/* The caption bar is the page's (web/src/App.tsx's Shell mounts it once, glass and board alike), so the HUD holds none. */}
      {signedIn && (
        <Toasts
          key={player.session.account ?? ''}
          arrivals={feed.arrivals}
          hold={handOpen}
          mark={feed.mark}
          notices={untold.notices.length === 0 && claimed.notices.length === 0 ? play.notices : [...play.notices, ...untold.notices, ...claimed.notices]}
          onDismissNotice={(id) => { play.dismissNotice(id); untold.dismiss(id); claimed.dismiss(id); }}
          composing={play.compose !== null}
          returnFocus={() => section.current?.querySelector<HTMLElement>('.kb-hud-alerts')?.focus()}
        />
      )}
    </GlassWaits>
  );
}

/** The HUD's "Try again" for the player's own rows: busy while that read is out (characters/CharactersFailed.tsx). */
function TryCharacters() {
  const { refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  /* The guard is a ref, since a second press in one tick comes before the state is drawn. */
  const out = useRef(false);
  const again = () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    void readBack(refresh).finally(() => { out.current = false; setBusy(false); });
  };
  return <GlassButton busy={waitsLit() && busy} onClick={again}>Try again</GlassButton>;
}
