/**
 * The welcome page at /welcome (the onboarding design, sections 2, 10 and 11; the plan's Task 7; boards
 * docs/research/2026-11-02-onboarding/01-welcome.html and 04-phone.html): a glass page in the Updates page's frame. The instance's developer
 * persona's letter (`InstanceUi.onboarding.letter`, Markdown through the guide's renderer, so the letter is written once and the Strategy
 * Guide's first section reads the same words) stands on a post, drawing the guide's asides it names (`InstanceUi.guide.asides`); under it,
 * Before you start (the theme tiles Settings › The board draws, without its preview, and the motion, text size, Brighter effects and sound
 * rows Settings draws, saved as they change); then the way on (Go to the board for a player with a character who can post, else Make your
 * first character, or Choose another name where the one applied for was taken) and a quieter link to the Strategy Guide. A column beside says what happens next, plainly.
 *
 * It shows once. The page marks the welcome seen when it opens (`seeWelcome`), and `SendToWelcome` sends an account here only while it has
 * not been seen, so leaving by any way (the button, the guide, a menu tab, Back to the board) leaves it behind. The page is a glass page
 * with the menu bar, so the menu's Back to the board and every tab are ways out ("No player is ever stuck").
 *
 * The persona's voice is allowed here and only because the letter is committed to the repository and approved by the owner in review
 * (CLAUDE.md, "The fiction may lie; the log never does"); the side column and the rest are the glass's plain words, out of character and
 * true.
 *
 * Signed out the board is hidden, and so is this page: the sign-in prompt stands in its place.
 */
import { useEffect, useId, useMemo, useRef } from 'react';
import { EffectsRow, MotionRow, SoundRow, TextSizeRow } from '../account/appearanceRows.tsx';
import { ThemeRow } from '../account/ThemePicker.tsx';
import { useTakenName } from '../characters/takenName.ts';
import { pagePreferences } from '../account/pagePreferences.ts';
import { usePreferenceSaves } from '../account/preferences.ts';
import { useBoot } from '../boot.tsx';
import { WELCOME_PATH } from '../data/arrive.ts';
import { useKayfa } from '../context.tsx';
import { backHref, boardPlace, returnState } from '../glass/back.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { asideOf, Blocks, DASH, type Fill } from '../guide/render.tsx';
import { inlineText, parse, settingText } from '../guide/markdown.ts';
import { SignInPrompt, useSignedIn } from '../mini.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { usePlayer } from '../player.tsx';
import './welcome.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { PageTitle } from '../title.ts';

export { WELCOME_PATH };

/** What happens next, in the glass's own words: out of character, plain and true of the game as it stands. A player with a character has made the first of them. */
const CHARACTER = {
  ready: { lede: 'You\'re in. One letter, a few settings, then the board.', title: 'Your main character', line: 'Made from your application, and ready to post.' },
  none: { lede: 'You\'re in. One letter, three settings, then your first character.', title: 'Your first character', line: 'A name, a class, and when the character arrives on the board. Then it can post.' },
  /* The application opened the account, and its name was taken by then (takenName.ts). */
  taken: { lede: 'You\'re in. One letter, three settings, then your first character.', title: 'Your main character', line: 'Its name was taken. Choose another, and it can post.' },
} as const;
const LATER: readonly { readonly title: string; readonly line: string }[] = [
  { title: 'A short tour', line: 'On the board, three short notes point out your mask, your orbs and your hand. Skip all tips ends them.' },
  { title: 'Change anything later', line: 'These settings live in Settings › Accessibility, and the Strategy Guide has the rest.' },
];

export function Welcome() {
  const { api, ui, settings } = useKayfa();
  const { session, loaded, actingCharacters, charactersFailed } = usePlayer();
  /* Nothing is claimed, and neither way on offered, until the roster is read (a roster unread or failed reads as empty) and, for a player with no character, their application. */
  const taken = useTakenName();
  const none = taken === undefined ? null : taken === null ? CHARACTER.none : CHARACTER.taken;
  const character = actingCharacters.length > 0 ? CHARACTER.ready : session.account !== null && loaded && !charactersFailed ? none : null;
  const { path } = useLocation();
  const boot = useBoot();
  /* The preferences are boot's (the page's start); none is read for them while boot has them. */
  const { prefs, refusal, saved, change } = usePreferenceSaves(session.account, boot ? boot.preferences : undefined);
  const setup = useId();
  /* The page the player came for, where the menu's Back to the board goes too, or the index. */
  const place = boardPlace();

  /* It shows once whatever the player does next: seen when it opens. A refusal changes nothing; the page is still a way on. */
  const marked = useRef<string | null>(null);
  const reader = useRef(session.account);
  reader.current = session.account;
  useEffect(() => {
    const account = session.account;
    if (account === null || marked.current === account) return;
    marked.current = account;
    /* The board the player goes to next reads its tips from what the page holds, so the tour starts there with no reload. */
    api.seeWelcome().then(
      (a) => { if (a.ok && reader.current === account) pagePreferences.setTips(account, { welcomedAt: a.value.welcomedAt }); },
      () => { /* the next board page decides again from the account */ },
    );
  }, [api, session.account]);

  /* The letter's first heading is the post's headline; the rest is its prose. A marker has no place in a letter, nor has a conditional passage: a letter is the same for every state of the switch. */
  const letter = useMemo(() => {
    const blocks = parse(ui.onboarding.letter).filter((b) => b.t !== 'marker' && b.t !== 'when');
    const first = blocks[0];
    const say = (p: string) => settingText(p, settings) ?? DASH;
    return first?.t === 'heading' && first.level === 2
      ? { title: inlineText(first.children, say), rest: blocks.slice(1) }
      : { title: null, rest: blocks };
  }, [ui.onboarding.letter, settings]);
  const fill: Fill = { settings, path, marker: () => null, aside: asideOf(ui.guide.asides) };
  const headline = useId();

  return (
    <div className="kb-welcome">
      <PageHead title="Welcome" />
      <div className="kb-welcome-cols">
        <Pane as="article" cut="dialog" className="kb-welcome-post" aria-labelledby={letter.title === null ? undefined : headline}>
          {letter.title !== null && <h2 id={headline} className="kb-welcome-headline kb-glass-display">{letter.title}</h2>}
          <div className="kb-welcome-prose"><Blocks blocks={letter.rest} fill={fill} demote={1} /></div>

          <section className="kb-welcome-setup kb-acct" aria-labelledby={setup}>
            <h3 id={setup} className="kb-welcome-setup-title kb-glass-display">Before you start</h3>
            <p className="kb-welcome-setup-lede">How the board and the glass look and move. None of it changes how the game plays.</p>
            {prefs === null ? (
              <div aria-busy={refusal === null || undefined}>{refusal && <RefusalLine className="kb-acct-refusal">{refusal}</RefusalLine>}</div>
            ) : (
              <>
                <ThemeRow level={4} value={prefs} onChange={(theme) => change({ theme })} />
                <MotionRow level={4} value={prefs.motion} onChange={(v) => change({ motion: v })} />
                <TextSizeRow level={4} value={prefs.textSize} onChange={(v) => change({ textSize: v })} />
                <EffectsRow level={4} value={prefs.effects} onChange={(v) => change({ effects: v })} />
                <SoundRow level={4} bus="game" value={prefs.gameSound} volume={prefs.gameVolume} onChange={(v) => change({ gameSound: v })} onVolume={(v) => change({ gameVolume: v })} />
                <SoundRow level={4} bus="interface" value={prefs.interfaceSound} volume={prefs.interfaceVolume} onChange={(v) => change({ interfaceSound: v })} onVolume={(v) => change({ interfaceVolume: v })} />
                {refusal && <RefusalLine className="kb-acct-refusal">{refusal}</RefusalLine>}
                <p role="status" className="kb-acct-note">{saved && !refusal ? 'Saved to your account.' : ''}</p>
              </>
            )}
          </section>

          <div className="kb-welcome-go">
            <ButtonRow>
              {character === CHARACTER.ready && <GlassButton to={backHref(place)} state={place?.thread ? returnState(place.thread) : undefined} kind="primary">Go to the board</GlassButton>}
              {character === CHARACTER.none && <GlassButton to="/characters/new" kind="primary">Make your first character</GlassButton>}
              {character === CHARACTER.taken && <GlassButton to="/characters/new" kind="primary">Choose another name</GlassButton>}
              <GlassButton to="/guide">Read the Strategy Guide first</GlassButton>
            </ButtonRow>
          </div>
        </Pane>
        <aside className="kb-welcome-side" aria-label="What happens next">
          {character !== null && <CalmRegion as="p" className="kb-welcome-lede">{character.lede}</CalmRegion>}
          <CalmRegion as="ul" className="kb-welcome-next">
            {[...(character === null ? [] : [character]), ...LATER].map((n) => <li key={n.title}><b>{n.title}</b>{n.line}</li>)}
          </CalmRegion>
        </aside>
      </div>
    </div>
  );
}

/** The welcome at /welcome. */
export function WelcomeScreen() {
  const { api } = useKayfa();
  const signedIn = useSignedIn(api);
  if (signedIn === false) return <div className="kb-welcome"><CalmRegion className="kb-welcome-empty"><PageTitle page="Welcome" /><SignInPrompt /></CalmRegion></div>;
  if (signedIn === null) return <div className="kb-welcome" aria-busy="true" />;
  return <Welcome />;
}

/**
 * The session listener that sends a new account to the welcome: a signed-in account with no `welcomedAt`, with a character or without, on a
 * board page (`active`; the sign-in pages and the glass pages are let through, and it waits for the first board page after them). It decides
 * once for each account for the app's life, at the first board page after the session is known (and an answer that comes after the player has
 * moved to a glass page sends nobody), so the welcome shows once.
 *
 * It reads nothing while boot is in hand, which holds the preferences. A session that changed after boot reads them once, at that first board
 * page. A read that fails sends nobody.
 */
const decisions = new WeakMap<object, Set<string>>();
const decidedFor = (api: object): Set<string> => {
  const known = decisions.get(api) ?? new Set<string>();
  decisions.set(api, known);
  return known;
};

export function SendToWelcome({ active }: { readonly active: boolean }) {
  const { api } = useKayfa();
  const { session, sessionKnown } = usePlayer();
  const { path } = useLocation();
  const navigate = useNavigate();
  const boot = useBoot();
  const account = session.account;
  /* The accounts this session has decided for, the one signed in now (an answer for another is dropped), and whether the player is still on a
   * board page (an answer that arrives after they opened Settings must not pull them away from it). */
  /*
   * Kept for the app's life, not this component's: a move into the glass swaps the shell and mounts this again, and boot's preferences (read
   * before the welcome was seen) must not decide a second time for the account that has just left the welcome.
   */
  const decided = useRef<Set<string>>(decidedFor(api));
  const now = useRef<string | null>(null);
  const onBoard = useRef(active);
  /* A move from a board page to a glass page swaps the shell, so this listener is unmounted and a new one mounted: the old one's answer is dropped. */
  const mounted = useRef(false);
  now.current = account;
  onBoard.current = active;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    if (!account || !sessionKnown) return;
    /* On the welcome itself it is seen (or is being); a Back to the board from it is not decided again. */
    if (path === WELCOME_PATH) { decided.current.add(account); return; }
    if (!active || decided.current.has(account)) return;
    decided.current.add(account);
    void (boot ? Promise.resolve(boot.preferences) : api.preferences()).then((p) => {
      if (now.current === account && mounted.current && onBoard.current && p.welcomedAt === null) navigate(WELCOME_PATH, { replace: true });
    }, () => { /* nobody is sent on a read that failed */ });
  }, [api, boot, account, sessionKnown, active, path, navigate]);
  return null;
}
