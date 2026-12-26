/**
 * What playing a card is, on a screen (the cards plan's Task 3; the screens' design, section 9):
 * which card is armed, whether the hand is open, and which play form is open.
 * The Frame holds it once, so the HUD's hand, a post's ghost mark ("Play Whoops! on post 41") and the form all read
 * the same state, and none of them owns another's.
 *
 * A card whose play is made on the post itself (`CardUi.Compose`) opens no form: its ghost mark mounts the card's own `Compose` in the post's effect
 * slot (Effects.tsx reads `compose` here), and the play lands through `submitCompose`, which shows its answer in the same status. One compose is open at
 * a time. Its ways out are Esc, its own Cancel, the armed card pressed again and arming another; each first asks, in the card's words, when the card
 * says it holds work (`hold`), and the browser asks the same before the page is left. Nothing of what is held is the engine's to know.
 *
 * A compose's play that got no answer is kept as a form's is (data/unanswered.ts): the next press asks after it before another goes (useOnce.ts), the
 * compose says so (`composeLine`), and what the page finds by asking finishes the compose, is said on it, or is a notice once it is gone.
 *
 * One way leads to the form (the owner: a game act is glass, so no post's row offers "Play card"):
 * from the hand, picking a card arms it, every post it can land on shows a dashed + mark, "Play Whoops! on post N", and
 * pressing one opens the form on that post. An armed card is a state like any other and names its
 * way out: Esc, the armed card pressed again, or playing it.
 *
 * What the screen says it says twice, once for the eye and once to a screen reader in a status of
 * its own ("Playing a card"): that a card is armed, that it was put back, that it was played. The
 * form itself is `PlayForm`, opened here so it stands over whichever page the player is on, and so a
 * post that is no longer on screen when the play lands does not take the form down with it.
 *
 * Arming and putting back sound, in the glass's feel, asked in `apply`: the one place every way
 * of arming or putting back passes, and never a state updater, which StrictMode runs twice.
 * `card.arm` sounds in the card's flavor when a card other than the armed one is armed, and
 * `card.disarm` when the armed one is put back. A card played or spent (`setArmed(null)` after
 * it) and an account change put nothing back by a press, so they stay silent.
 *
 * A play that did not land, or got no answer, after its form was left is said in a notice of its own (`notices`, issue #2573): the HUD's toast column draws it
 * (alerts/Toasts.tsx), and the player dismisses it. A press with no answer is asked after by the page (data/unanswered.ts); what came of it is told to the open form on it, or
 * takes its notice's place. The words are left-words.ts's; the keeping is left-form.ts's (issue #2584).
 *
 * All of it is the signed-in account's: the armed card, the open form and what was
 * said are kept with the account they were made for and read against the account signed in now, so
 * a switch (or a sign-out) takes them away in the very commit it happens, and an answer that comes
 * back for the other account changes nothing here.
 */
import { createContext, useId, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import { usePlayer } from '../player.tsx';
import { useNavigationGuard } from '../router.tsx';
import { useWindow } from '../frame/window.tsx';
import { useBoard } from '../glass/useBoard.ts';
import type { Act, Answer, Id } from '../data/api.ts';
import { PlayForm, type Asks, type OpenForm } from './PlayForm.tsx';
import { adoptHeld, clearLanded, isKept, isLeftKey, leftKey, secondAfter, type PlayNote } from './left-form.ts';
import { presses, type Outcome } from '../data/unanswered.ts';
import { pressOnce, useWaitingOn } from '../useOnce.ts';
import { targetOf } from './land.ts';
import { livePlays, stackPlays } from './plays.ts';
import { draftKey } from '../composer/draft.ts';
import { didNot, full, KEPT, leftWords, noAnswer, SAFE, SECOND, sentences, went, whereOf, type PlayFailure } from './left-words.ts';
import { NO_NOTICES, type Notice } from '../alerts/Toasts.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import type { Plays } from './plays.ts';
import { landingsOf, type Landings } from './landings.ts';
import type { PronounSet } from '../../rules/pronouns.ts';
import type { BeyondPost, EffectsAbove } from '../../rules/cards.ts';
import { bringClear, bringFramed, contentAreaOfPost } from './clear.ts';
import { Layers } from '../glass/layer.tsx';
import { PREPARED_FAILED, usePrepared } from '../glass/prepared.ts';
import { useCue, useWarmCues } from '../glass/useCue.ts';

/** A post a card may be played on, with what the form says about it. */
export interface PlayTarget {
  /** The post the card goes on, or for a play beyond a post the post whose postbit took it (a character's); none for a thread's head or a board's banner. */
  readonly post: Act | null;
  /**
   * A play beyond a post (the card mechanic's design, section 7): the reach, its target, the target's name as the form says it ("Spritey",
   * "“Glitter everywhere”", "General"), and the live plays above it, which the card's rules see.
   */
  readonly reach?: { readonly reach: BeyondPost; readonly target: Id; readonly name: string; readonly pronouns?: PronounSet; readonly above?: EffectsAbove };
  /** Where focus goes when the form closes, for a target the form cannot find by its post's number (a thread's head, a board's banner). */
  readonly focusBack?: () => HTMLElement | null;
  /** The board the post's thread is on, whose plays above the post the form prices a cast against. */
  readonly board?: Id | null;
  /** The thread's title. */
  readonly title: string;
  /** The post's author's name, as the thread knows it. */
  readonly author: string;
  /** The post is staff-authored (a public fact the postbit reads, never who owns it): a card that wraps another is refused on it before anything is chosen. */
  readonly staff?: boolean;
  /** The post's own address, which the form links to. */
  readonly to: string;
  /** The plays on the posts on screen, for what the post already carries and for finding a play after a lost answer. */
  readonly plays: Plays;
  /** Have the thread read these characters, so a tag naming one is drawn with the name. */
  readonly know: (characters: readonly (Id | null)[]) => Promise<void>;
  /** Have the thread read these characters again, for what the play changed on their postbits as it landed (a heart's warn points, an unban's ban). Absent where the screen draws no postbits. */
  readonly knowAgain?: (characters: readonly (Id | null)[]) => Promise<void>;
}

export interface PlayControls {
  /** The key of the armed card, if any. */
  readonly armed: string | null;
  readonly handOpen: boolean;
  /** The HUD's hand button, and every other way the hand opens or closes. */
  readonly setHandOpen: (open: boolean) => void;
  /** Arm a card, or put the armed one back (null). */
  readonly arm: (card: string | null) => void;
  /** The armed Move is set face down rather than cast (the choice at the top of its form on one's own post); a post's ghost is named by it. Always false for a card that is not a Move, and when nothing is armed. */
  readonly faceDown: boolean;
  /** Choose between playing the armed card now and setting it face down. */
  readonly choose: (faceDown: boolean) => void;
  /**
   * Open the play form for a card on a post; the hand is put away. The post is read first and the form opens once it has landed
   * (`opening` says which trigger waits); Escape cancels the wait.
   */
  readonly openForm: (card: string, target: PlayTarget) => void;
  /** The pointer's rest or focus on a trigger: read the post early, so the press that follows opens the form at once. */
  readonly readyForm: (card: string, target: PlayTarget) => () => void;
  /** Whether the form this trigger would open is being read for now. */
  readonly opening: (card: string, target: PlayTarget) => boolean;
  /** The play being made on a post itself, or null; the post's effect slot mounts the card's `Compose` for it. */
  readonly compose: Composing | null;
  /**
   * The post a card is being played on, while a compose is open on one: derived from `compose`, so it is the signed-in account's alone and is gone in
   * the commit a compose ends (its post leaving the page, an account switch). Ghosts and the hand read this, never their own copy of it.
   */
  readonly playing: { readonly card: string; readonly seq: number } | null;
  /** Open a compose on a post (replacing one already open, after its ask). */
  readonly openCompose: (card: string, target: PlayTarget) => void;
  /** Land the compose's play, as PlayForm does: the answer, or the refusal, which leaves the compose open. */
  readonly submitCompose: (config: unknown, first: unknown) => Promise<Answer<unknown>>;
  /** A way out of the compose, asking first when the card holds work. */
  readonly cancelCompose: () => void;
  /** A compose's play is out: the screen says so where a press of Esc or Cancel, which then do nothing, can be seen. */
  readonly sending: boolean;
  /** The card says whether it holds work leaving would lose: its question, or null, and what was made (`ComposeProps.hold`). */
  readonly holdCompose: (ask: string | null, says?: unknown) => void;
  /** What became of an earlier play of the open compose that got no answer (`ComposeProps.line`). */
  readonly composeLine: string | null;
  /** Why the open compose cannot be played, once an earlier play of it is known to have landed (`ComposeProps.shut`). */
  readonly composeShut: string | null;
  /** The compose's slot is gone (its post left the screen): the compose ends with it, with no ask the page could not wait for. */
  readonly dropCompose: (composing: Composing) => void;
  /** The compose's screen is on the page (`ComposeProps.ready`): the post being played on is brought clear of what the screen covers, a frame later. */
  readonly composeReady: () => void;
  /** What the page says of plays whose forms are gone, oldest first; each stays until the player dismisses it. */
  readonly notices: readonly Notice[];
  readonly dismissNotice: (id: string) => void;
}

/** The one play being made on a post itself (`CardUi.Compose`). */
export interface Composing {
  readonly card: string;
  readonly target: PlayTarget;
}

/** Where focus goes when a compose is left: the post's ghost mark, or the post itself once that mark is gone. */
const focusTarget = (seq: number | null): HTMLElement | null => (seq === null ? null : document.querySelector<HTMLElement>(`#post-${seq} .kb-ghost-mark`) ?? document.getElementById(`post-${seq}`));
const focusPost = (seq: number | null): void => { setTimeout(() => focusTarget(seq)?.focus(), 0); };

/** What a trigger reads for: the card and the target's own id. */
const askOf = (card: string, target: PlayTarget): string => `${card}:${target.reach ? target.reach.target : target.post?.id ?? ''}`;

interface Ask { readonly card: string; readonly target: PlayTarget }

const Ctx = createContext<PlayControls | null>(null);

/** The play controls, or null outside the Frame (a thread drawn on its own offers no card to play). */
export function usePlay(): PlayControls | null {
  return useContext(Ctx);
}

export function PlayProvider({ children }: { readonly children: ReactNode }) {
  const { instance } = useKayfa();
  const account = usePlayer().session.account;
  /* The account the screen is on now, for the callbacks that outlive a render. */
  const accountNow = useRef(account);
  accountNow.current = account;
  /* Each is kept with the account it was made for, and reads as nothing under another: in the commit the account changes, not after it (the clearing effect below runs after that commit, and a render between would show the other account's card; play.test.tsx pins it). */
  const [armedHeld, setArmedHeld] = useState<{ readonly card: string; readonly for: Id | null; readonly faceDown: boolean } | null>(null);
  const [formHeld, setFormHeld] = useState<{ readonly card: string; readonly target: PlayTarget; readonly for: Id | null; readonly read: readonly Act[]; readonly opening: number } | null>(null);
  /* A form opened once the last was closed is a form of its own, though that one is still leaving the page: it is spent (PlayForm.tsx holds it as it was at the press) and is never taken up again. One asked for over a form that is open stays that form. */
  const openings = useRef(0);
  const [saidHeld, setSaidHeld] = useState<{ readonly words: string; readonly for: Id | null }>({ words: '', for: null });
  const [untoldHeld, setUntoldHeld] = useState<readonly { readonly id: string; readonly for: Id; readonly card: string; readonly failure: PlayFailure; /** The key what the form held is kept under; null when nothing is, or no longer. */ readonly kept: string | null; /** What it held says (`saysOf`). */ readonly says: string }[]>([]);
  const [handOpen, setHandOpenState] = useState(false);
  const { api } = useKayfa();
  const names = useRefusalNames();
  /* Read as a press is answered: a new list must not make the controls new. */
  const namesNow = useRef(names);
  namesNow.current = names;
  const player = usePlayer();
  /* The compose is the account's like the form: kept with it, and read as nothing under another. `ask` is the card's question while it holds work. */
  const [composeHeld, setComposeHeld] = useState<(Composing & { readonly for: Id | null }) | null>(null);
  const [askHeld, setAskHeld] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ readonly ask: string; readonly then: () => void } | null>(null);
  const compose = composeHeld?.for === account ? composeHeld : null;
  const composeNow = useRef(compose);
  composeNow.current = compose;
  const askNow = useRef(askHeld);
  askNow.current = askHeld;
  const playerNow = useRef(player);
  playerNow.current = player;
  const sending = useRef<Promise<Answer<unknown>> | null>(null);
  const [out, setOut] = useState(false);
  /* What the open compose holds, as `said` compares it, and what the engine has told it of an earlier play. */
  const made = useRef<string | null>(null);
  /* The compose an earlier play of which is known to have landed where no second one can go. */
  const [landedOn, setLandedOn] = useState<Composing | null>(null);
  const [toldHeld, setTold] = useState<{ readonly words: string; readonly of: Composing } | null>(null);
  const askId = useId();
  /* The post is read before the form opens, so the form's first render holds the post as it stands. A target without a post (a thread's head, a board's banner) reads nothing. */
  const prepared = usePrepared<readonly Act[], Ask>(
    (_signal, ask) => (ask.target.post ? Promise.resolve(api.actsById([ask.target.post.id])) : Promise.resolve([])),
    (ask) => askOf(ask.card, ask.target),
  );
  const [reading, setReading] = useState<string | null>(null);
  const armed = armedHeld?.for === account ? armedHeld.card : null;
  const form = formHeld?.for === account ? formHeld : null;
  const formNow = useRef(form);
  formNow.current = form;
  /* A form is open, or its post is being read for it: the read's answer is kept until the form closes. */
  const coming = useRef(false);
  coming.current = prepared.busy || prepared.data !== null;
  const said = saidHeld.for === account ? saidHeld.words : '';
  const setArmed = useCallback((card: string | null) => setArmedHeld(card === null ? null : { card, for: accountNow.current, faceDown: false }), []);
  const faceDown = armedHeld?.for === account && armedHeld.faceDown;
  const choose = useCallback((down: boolean) => setArmedHeld((held) => (held ? { ...held, faceDown: down } : held)), []);
  const setSaid = useCallback((words: string) => setSaidHeld({ words, for: accountNow.current }), []);
  /* Read against the account in the commit it changes; dropped just after, so signing back in finds none of it. */
  useEffect(() => () => {
    setArmedHeld(null);
    setFormHeld(null);
    setComposeHeld(null);
    setAskHeld(null);
    setLeaving(null);
    setSaidHeld({ words: '', for: null });
    setUntoldHeld([]);
    setHandOpenState(false);
  }, [account]);
  /* Which way out the status line names: on the Phone board's layout the hand button turns into Armed and puts the card back (#80), where a wide screen has Esc. */
  const { board } = useBoard();
  const phone = useRef(board === 'phone');
  phone.current = board === 'phone';
  const cue = useCue();
  useWarmCues(account ? ['card.arm', 'card.disarm'] : []);
  const nameOf = useCallback((card: string) => instance.cards.find((c) => c.key === card)?.name ?? card, [instance]);
  /* Whether the card is still held is read now, not when the play was refused: it can be played again while the notice stands. */
  const notices = useMemo<readonly Notice[]>(() => (untoldHeld.length === 0 ? NO_NOTICES : untoldHeld.filter((u) => u.for === account).map((u) => ({
    id: u.id, ...leftWords(u.failure, nameOf(u.card), player.cards.some((c) => c.card === u.card && c.held > 0), u.kept !== null),
  }))), [untoldHeld, account, nameOf, player.cards]);
  const dismissNotice = useCallback((id: string) => setUntoldHeld((was) => (was.some((u) => u.id === id) ? was.filter((u) => u.id !== id) : was)), []);
  /* Something kept under `key` went: a notice whose words are no longer there stops saying they are kept. */
  const unkept = useCallback((key: string | null) => {
    const gone = (u: (typeof untoldHeld)[number]) => u.kept !== null && isLeftKey(key, u.kept) && !isKept(u.kept, u.says);
    setUntoldHeld((was) => (was.some(gone) ? was.map((u) => (gone(u) ? { ...u, kept: null } : u)) : was));
  }, []);
  /* Words cleared or played in another tab are kept no more, and a notice stops saying they are. */
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith('kb-draft:')) unkept(e.key);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [unkept]);
  /* The forms on the page, the presses one is asking after by its own Play, and where each press's play goes. */
  const forms = useRef(new Set<OpenForm>());
  const asking = useRef(new Map<string, string>());
  const targets = useRef(new Map<string, PlayTarget>());
  const asks = useMemo<Asks>(() => ({
    register: (form) => { forms.current.add(form); return () => { forms.current.delete(form); }; },
    settling: (request, said) => { if (said === null) asking.current.delete(request); else asking.current.set(request, said); },
    target: (about, target) => { targets.current.set(about, target); },
  }), []);
  useEffect(() => { targets.current.clear(); }, [account]);
  /* What came of a press with no answer: an open form on it says it, and a notice where there is none, in the unanswered one's place. */
  const outcome = useRef<(o: Outcome) => void>(() => {});
  outcome.current = ({ kept, came, value, first }: Outcome) => {
    const owner = accountNow.current;
    if (owner === null || !kept.about.startsWith(draftKey(owner, ''))) return;
    const note = kept.note as PlayNote;
    const id = `press-${kept.press.request}`;
    const act = value as Act;
    const caught = came === 'landed' && instance.cards.find((c) => c.key === note.card)?.replies === true && typeof act.payload.caught === 'string';
    const say = (failure: PlayFailure | null, held: boolean, standing = false) => setUntoldHeld((was) => {
      if (failure === null) return was.filter((u) => u.id !== id);
      const next = { id, for: owner, card: note.card, failure, kept: held ? kept.about : null, says: note.says };
      if (was.some((u) => u.id === id)) return was.map((u) => (u.id === id ? next : u));
      return standing ? was : [...was, next];
    });
    const holdsThem = () => isKept(kept.about, note.says);
    const failure: PlayFailure | null = came === 'old' ? null : caught ? { how: 'caught' } : { how: came };
    /* Words the press alone still holds, of a page that was closed or a form that was left, are kept as any others. */
    if (came !== 'landed' || caught) adoptHeld(kept.about, kept);
    /* The form asking after it by its own Play does the rest itself. */
    const saying = asking.current.get(kept.press.request);
    if (saying !== undefined) { say(saying === kept.said ? null : failure, holdsThem(), true); return; }
    /* A compose open on it is told there, or finished, unless its own press is out. */
    const open = composeNow.current;
    const mask = playerNow.current.hudCharacter?.id;
    if (came !== 'old' && open?.target.post && mask && !sending.current && leftKey(owner, mask, open.card, open.target.post.id) === kept.about) {
      if (came === 'landed' && made.current === kept.said) {
        say({ how: 'landed' }, false);
        oneAtATime(composed(open, act, owner).then(() => ({ ok: true as const, value: act })));
        return;
      }
      say(null, false);
      /* What the press said of itself is over: its line says what came of it. */
      setSaid('');
      if (came === 'nothing') setTold({ words: sentences(full(didNot(nameOf(open.card))), made.current !== null && KEPT), of: open });
      else {
        const tell = (read: boolean) => { if (composeNow.current === open) setTold({ words: secondWords(open, read), of: open }); };
        void readPost(open).then(() => tell(true), () => tell(false));
      }
      return;
    }
    const form = [...forms.current].find((f) => f.about() === kept.about);
    if (form && !form.busy()) {
      const how = form.hear({ kept, came, value, first });
      say(how === 'through' ? { how: 'landed' } : null, false);
      return;
    }
    if (came === 'landed' && !caught) {
      if (first && clearLanded(kept.about, note.says, presses(api).unanswered(owner, 'play', kept.about, { any: true }))) {
        unkept(kept.about);
      }
      secondAfter(kept.about, kept.press.at);
      const target = targets.current.get(kept.about);
      if (target) {
        void (async () => {
          try {
            await target.know([act.character]);
            if (accountNow.current !== owner) return;
            target.plays.add([act], { arrived: true });
            if (act.kind === 'set') target.plays.setFaces(await api.myFaceDown([act.id]));
          } catch { /* the play has landed; the page catches up from its channel */ }
        })();
      }
      void playerNow.current.refresh();
    }
    say(failure, holdsThem());
  };
  useEffect(() => presses(api).listen('play', (o) => outcome.current(o)), [api]);
  /* Read by the callbacks below without making each of them a new function when the state moves. */
  const armedNow = useRef(armed);
  armedNow.current = armed;

  const setHandOpen = setHandOpenState;
  /** Run `then` now, or after the player answers the card's question when it holds work: Leave runs it, Stay drops it. */
  const leave = useCallback((then: () => void) => {
    /* A play that is out is not left: it is landing or being refused in a moment, and ending the compose now would lose its answer. */
    if (sending.current) { setSaid('Your play is on its way. It can be left when it lands.'); return; }
    const ask = askNow.current;
    if (composeNow.current === null || ask === null) { then(); return; }
    setLeaving({ ask, then });
  }, []);
  const endCompose = useCallback((refocus: boolean) => {
    const was = composeNow.current;
    setComposeHeld(null);
    setAskHeld(null);
    setTold(null);
    made.current = null;
    askNow.current = null;
    composeNow.current = null;
    if (refocus && was?.target.post) focusPost(was.target.post.seq);
  }, []);
  const apply = useCallback((card: string | null) => {
    const was = armedNow.current;
    if (card !== null && card !== was) cue('card.arm', { flavor: instance.cards.find((c) => c.key === card)?.alignment });
    else if (card === null && was !== null) cue('card.disarm');
    setArmed(card);
    if (card !== null) setSaid(`${nameOf(card)} is armed. Press Play ${nameOf(card)} on a post, the dashed + mark beside its date, to play it there, or ${phone.current ? 'press Armed' : 'press the armed card or Esc'} to put it back.`);
    else if (was !== null) setSaid(`${nameOf(was)} is put back.`);
  }, [nameOf, setArmed, setSaid, cue, instance]);
  const { send: sendWindow } = useWindow();
  const arm = useCallback((card: string | null) => {
    /* The posts a card is played on are in the window: arming brings it back from the taskbar or the desktop. Putting a card back does not. */
    if (card !== null) sendWindow({ type: 'armed' });
    if (composeNow.current !== null && card !== composeNow.current.card) { leave(() => { endCompose(false); apply(card); }); return; }
    apply(card);
  }, [apply, leave, endCompose, sendWindow]);
  const { open: readOpen, early: readEarly, busy: readBusy, failed: readFailed, cancel: readCancel } = prepared;
  /**
   * A form's play is over: its card is armed no more. A form can be left while its play is still out, and the answer then finds the page as the player has made it since: a form opened after
   * it, or one being read for, keeps its read and its armed card, and so does another card armed meanwhile. Answers whether the form that was played is still the one open.
   */
  const playOver = useCallback((played: { readonly card: string; readonly opening: number }): boolean => {
    const here = formNow.current?.opening === played.opening;
    if (here) readCancel();
    if (here || (!coming.current && armedNow.current === played.card)) setArmed(null);
    return here;
  }, [readCancel, setArmed]);
  const openForm = useCallback((card: string, target: PlayTarget) => {
    const key = askOf(card, target);
    if (readBusy && reading === key) return;
    setHandOpen(false);
    setReading(key);
    const owner = accountNow.current;
    void readOpen({ card, target }).then((acts) => {
      if (acts === null || accountNow.current !== owner) return;
      openings.current += 1;
      const opening = openings.current;
      setFormHeld((was) => ({ card, target, for: owner, read: acts, opening: was?.opening ?? opening }));
    });
  }, [setHandOpen, readOpen, readBusy, reading]);
  const readyForm = useCallback((card: string, target: PlayTarget) => readEarly({ card, target }), [readEarly]);
  const opening = useCallback((card: string, target: PlayTarget) => readBusy && reading === askOf(card, target), [readBusy, reading]);
  /* A read that failed is said to a screen reader in the status the form's states use, until the next press. */
  useEffect(() => { if (readFailed) setSaid(PREPARED_FAILED); }, [readFailed, setSaid]);

  const openCompose = useCallback((card: string, target: PlayTarget) => {
    const same = composeNow.current;
    if (same && same.card === card && same.target.post?.id === target.post?.id) return;
    setHandOpen(false);
    const open = () => {
      endCompose(false);
      setComposeHeld({ card, target, for: accountNow.current });
      setSaid(`${nameOf(card)} is open on ${target.author}'s post #${target.post?.seq ?? ''}. Esc leaves it.`);
    };
    if (same) leave(open); else open();
  }, [setHandOpen, endCompose, leave, nameOf, setSaid]);
  const cancelCompose = useCallback(() => leave(() => endCompose(true)), [leave, endCompose]);
  const holdCompose = useCallback((ask: string | null, says?: unknown) => {
    askNow.current = ask;
    setAskHeld(ask);
    const now = says === undefined || says === null ? null : JSON.stringify(says);
    /* What was told was of the work as it stood. */
    if (now !== made.current) { made.current = now; setTold(null); }
  }, []);
  const dropCompose = useCallback((gone: Composing) => {
    const now = composeNow.current;
    if (now && now.card === gone.card && now.target.post?.id === gone.target.post?.id) endCompose(false);
  }, [endCompose]);
  /* The posts the caster's plays are held on while a compose still stands (`submitCompose`): let go in the commit where the compose is gone, and when the provider leaves, so none is held for the page's life. */
  const landHeld = useRef(new Map<string, { readonly landings: Landings; readonly post: Id }>());
  const letGo = useCallback(() => {
    for (const { landings, post } of landHeld.current.values()) landings.hold(post, 'compose', false);
    landHeld.current.clear();
  }, []);
  useEffect(() => { if (compose === null) letGo(); }, [compose, letGo]);
  useEffect(() => letGo, [letGo]);
  /* One play or ending at a time: a press while it runs is the same press. */
  const oneAtATime = useCallback((run: Promise<Answer<unknown>>): Promise<Answer<unknown>> => {
    sending.current = run;
    setOut(true);
    const done = () => { sending.current = null; setOut(false); };
    void run.then(done, done);
    return run;
  }, []);
  /* A compose's play that landed, whether it answered just now or was found to have. */
  const composed = useCallback(async (c: Composing, act: Act, owner: Id) => {
    const post = c.target.post!;
    try {
      await c.target.know([act.character]);
      /* The caster's own play, as the form's is (PlayForm.tsx): the post is brought into view where it is not framed, and the landing starts on it at once. */
      bringFramed(contentAreaOfPost(post.seq));
      /* The post is held until the compose is off the page (`landHeld`, released once the compose ends), so the landing does not start over a compose that is still drawn. */
      /* Only while this compose still stands: one dropped while its play was out has no ending left to release a hold taken now. */
      if (composeNow.current === c) {
        const landings = landingsOf(c.target.plays);
        landings.hold(post.id, 'compose', true);
        landHeld.current.set(post.id, { landings, post: post.id });
      }
      c.target.plays.add([act], { arrived: true, own: post.id });
      await playerNow.current.refresh();
    } catch { /* the play has landed; the page catches up from its channel */ }
    if (accountNow.current !== owner) return;
    /* A compose opened since is left alone. */
    if (composeNow.current === c || composeNow.current === null) {
      endCompose(true);
      setArmed(null);
    }
    setSaid(`Played ${nameOf(c.card)} on ${c.target.author}'s post #${post.seq ?? ''}.`);
  }, [endCompose, nameOf, setArmed, setSaid]);
  /* The post's plays read again, so one found to have landed is on it and whether it takes another is known. */
  const readPost = useCallback(async (c: Composing) => {
    const got = await api.postPlays([c.target.post!.id]);
    await c.target.know(got.plays.filter((a) => a.kind !== 'card_end').map((a) => a.character));
    c.target.plays.add(got.plays);
    c.target.plays.setCounts(got.counts);
    await playerNow.current.refresh();
  }, [api]);
  /* Why the post takes no more of the card as it stands, or null. */
  const whyNot = useCallback((c: Composing): string | null => {
    const post = c.target.post!;
    const rules = instance.cards.find((r) => r.key === c.card);
    const to = targetOf(post);
    const now = api.now();
    const effects = livePlays(stackPlays(c.target.plays.get(post.id).plays, now), now).filter((p) => !p.caught).map((p) => ({ card: p.card, act: p.id, ...(p.reach ? { reach: p.reach } : {}), ...(p.ends ? { ends: p.ends } : {}) }));
    const can = rules !== undefined && to !== null ? rules.canApply(to, effects, {}, new Date(now)) : null;
    return can === null ? '' : can.ok ? null : can.why;
  }, [api, instance]);
  /* Where the post takes no second one, or could not be read to know, playing is not said to make one. */
  const secondWords = useCallback((c: Composing, read: boolean): string => {
    if (read && whyNot(c) === null) return SECOND;
    if (read) setLandedOn(c);
    return sentences(full(went(nameOf(c.card))), made.current !== null && KEPT);
  }, [nameOf, whyNot]);
  const submitCompose = useCallback((config: unknown, first: unknown): Promise<Answer<unknown>> => {
    /* One play at a time: a press while one is out is the same press. */
    if (sending.current) return sending.current;
    const c = composeNow.current;
    const p = playerNow.current;
    const owner = accountNow.current;
    if (!c || !c.target.post || owner === null) return Promise.resolve({ ok: false, error: 'there is nothing open to play' });
    const post = c.target.post;
    const who = p.hudCharacter;
    if (!who) return Promise.resolve({ ok: false, error: 'choose a character to play as' });
    const what = (config ?? {}) as Readonly<Record<string, unknown>>;
    const about = leftKey(owner, who.id, c.card, post.id);
    const said = made.current ?? JSON.stringify([what, first]);
    made.current = said;
    setTold(null);
    asks.target(about, c.target);
    const store = presses(api);
    const left = store.leaving(owner);
    return oneAtATime((async (): Promise<Answer<unknown>> => {
      /* The page's notices leave to this press what it asks after itself. */
      const older = store.unanswered(owner, 'play', about, { any: true }).map((k) => k.press.request);
      for (const request of older) asks.settling(request, said);
      const note: PlayNote = { card: c.card, says: '' };
      const once = await pressOnce(api, owner, () => accountNow.current === owner, { kind: 'play', about, said, note, changed: 'stop', send: () => api.playCard(c.card, who.id, post.id, what, '', undefined, undefined, first) })
        .finally(() => { for (const request of older) asks.settling(request, null); });
      if (once.how === 'gone' || left()) return { ok: false, error: '' };
      const say = (error: string, uncertain?: true): Answer<unknown> => { setSaid(sentence(error, namesNow.current)); return { ok: false, error, ...(uncertain ? { uncertain } : {}) }; };
      const lost = () => say(sentences(full(noAnswer(nameOf(c.card))), SAFE), true);
      if (once.how === 'landed') {
        await composed(c, once.value as Act, owner);
        return { ok: true, value: once.value };
      }
      if (once.how === 'second') {
        const read = await readPost(c).then(() => true, () => false);
        return say(secondWords(c, read));
      }
      /* Never: nothing here is blocked. */
      if (once.how === 'nothing') return say(sentences(full(didNot(nameOf(c.card))), SAFE));
      if (once.how === 'stopped') return once.answer.uncertain ? lost() : say(once.answer.error);
      const { answer, kept } = once;
      if (answer.ok) {
        await composed(c, answer.value as Act, owner);
        return answer;
      }
      if (kept === null) return say(answer.error, answer.uncertain ? true : undefined);
      /* Gone with its post while the play was out: the page says it instead. */
      if (composeNow.current !== c) {
        const id = `press-${kept.press.request}`;
        setUntoldHeld((was) => [...was.filter((u) => u.id !== id), { id, for: owner, card: c.card, failure: { how: 'unanswered' }, kept: null, says: '' }]);
      }
      return lost();
    })());
  }, [api, asks, composed, nameOf, oneAtATime, readPost, secondWords, setSaid]);
  /* A compose opened while a play of its own has no answer says so, closed and opened again or after a reload alike. */
  const mask = player.hudCharacter?.id;
  const composeOn = account !== null && mask !== undefined && compose?.target.post ? leftKey(account, mask, compose.card, compose.target.post.id) : null;
  const waiting = useWaitingOn(composeOn === null ? [] : [{ kind: 'play', about: composeOn }]).length > 0;
  /* Read as the post changes, so an end of what is on it opens the compose again. */
  const shutOn = compose !== null && landedOn === compose ? compose : null;
  const readShut = () => (shutOn === null ? null : whyNot(shutOn));
  const hearShut = useCallback((fn: () => void) => (shutOn?.target.post ? shutOn.target.plays.subscribe(shutOn.target.post.id, fn) : () => {}), [shutOn]);
  const why = useSyncExternalStore(hearShut, readShut, readShut);
  const composeShut = why ? sentence(why, names) : null;
  const composeLine = compose === null || out ? null : toldHeld?.of === compose ? toldHeld.words : waiting ? sentences(full(noAnswer(nameOf(compose.card))), SAFE) : null;
  /*
   * The post's body is brought clear of what covers the window's edges (the sticky bar, the HUD and the dock a card's screen sets at the foot) when a compose
   * opens, so the drawing has room. It is measured here, after the commit that mounted the card's `Compose` and after its layout effects set the root's scroll
   * padding, and one frame later still so a dock's measured height is in place: measured inside `openCompose` it would run before any of that and see no padding.
   * Keyed on the compose's card and post, so it runs once per compose, not on each render, and the compose ending runs nothing.
   */
  const composeKey = compose === null ? null : `${compose.card}:${compose.target.post?.id ?? ''}`;
  const composeSeq = compose?.target.post?.seq ?? null;
  const clearFrame = useRef(0);
  /* Reads the post under play when the frame runs, not when asked: a compose that ended in between runs nothing. */
  const bringComposeClear = useCallback(() => {
    cancelAnimationFrame(clearFrame.current);
    clearFrame.current = requestAnimationFrame(() => {
      const seq = composeNow.current?.target.post?.seq;
      const body = seq === undefined ? null : document.querySelector<HTMLElement>(`#post-${seq} .kb-act-main`);
      if (body) bringClear(body);
    });
  }, []);
  useEffect(() => {
    if (composeKey === null || composeSeq === null) return undefined;
    bringComposeClear();
    return () => cancelAnimationFrame(clearFrame.current);
  }, [composeKey, composeSeq, bringComposeClear]);
  /* Esc leaves a compose before anything else answers it (the armed card's own Esc, a Lens): captured at the window so it comes first. */
  const open = compose !== null;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing) return;
      /* Esc belongs to a field it was typed in, to an open menu or list, and to a dialog above it (the leave question itself, a Lens). */
      const t = e.target;
      if (t instanceof Element && (t.matches('[aria-expanded="true"]') || t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="menu"], [role="listbox"]'))) return;
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cancelCompose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, cancelCompose]);
  /* A link or Back while work is held asks the same question, and Leave goes on. */
  const guard = useCallback((proceed: () => void): boolean => {
    const ask = askNow.current;
    if (composeNow.current === null) return false;
    if (sending.current) { setSaid('Your play is on its way. It can be left when it lands.'); return true; }
    if (ask === null) return false;
    setLeaving({ ask, then: () => { endCompose(false); proceed(); } });
    return true;
  }, [endCompose, setSaid]);
  useNavigationGuard(guard);
  /* Leaving the page with work held is the browser's question. */
  const holding = compose !== null && askHeld !== null;
  useEffect(() => {
    if (!holding) return undefined;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [holding]);

  /* From `compose`, which is read against the signed-in account above: a compose that has ended is null here in the same commit. */
  const playingSeq = compose?.target.post?.seq ?? null;
  const playingCard = compose?.card ?? null;
  const playing = useMemo(() => (playingCard !== null && playingSeq !== null ? { card: playingCard, seq: playingSeq } : null), [playingCard, playingSeq]);
  const controls = useMemo<PlayControls>(
    () => ({ armed, handOpen, setHandOpen, arm, faceDown, choose, openForm, readyForm, opening, compose, playing, openCompose, submitCompose, cancelCompose, sending: out, holdCompose, composeLine, composeShut, dropCompose, composeReady: bringComposeClear, notices, dismissNotice }),
    [armed, handOpen, setHandOpen, arm, faceDown, choose, openForm, readyForm, opening, compose, playing, openCompose, submitCompose, cancelCompose, out, holdCompose, composeLine, composeShut, dropCompose, bringComposeClear, notices, dismissNotice],
  );

  return (
    <Ctx.Provider value={controls}>
      {children}
      <p className="kb-visually-hidden" role="status" aria-label="Playing a card">{said}</p>
      <Layers>
      {leaving && (
        <Overlay title="Leave?" surface="play" className="kb-play-dialog" describedBy={askId} onClose={() => setLeaving(null)} returnFocusTo={() => composeNow.current?.target.post ? focusTarget(composeNow.current.target.post.seq) : null}>
          <div className="kb-play">
            <div className="kb-play-fields"><p id={askId}>{leaving.ask}</p></div>
            <ButtonRow>
              {/* Stay is first, so focus starts on it: the way that loses nothing. */}
              <GlassButton kind="primary" onClick={() => setLeaving(null)}>Stay</GlassButton>
              <GlassButton onClick={() => { const then = leaving.then; setLeaving(null); then(); }}>Leave</GlassButton>
            </ButtonRow>
          </div>
        </Overlay>
      )}
      {form && (
        <PlayForm
          key={form.opening}
          card={form.card}
          target={form.target}
          seen={form.read}
          faceDown={faceDown && armed === form.card}
          onChoose={choose}
          onSpent={() => { if (accountNow.current === form.for) playOver(form); }}
          onClose={() => { setFormHeld(null); prepared.cancel(); }}
          asks={asks}
          onUntold={(failure, key, held, press) => {
            const owner = form.for;
            if (owner === null || accountNow.current !== owner) return;
            /* A press that got no answer names its notice, so what comes of it takes that place; else a form is left once, so its opening does. */
            const id = press === undefined ? `play-${form.opening}` : `press-${press}`;
            const next = { id, for: owner, card: form.card, failure, kept: held.kept ? key : null, says: held.says };
            setUntoldHeld((was) => (was.some((u) => u.id === id) ? was.map((u) => (u.id === id ? next : u)) : [...was, next]));
          }}
          onForgot={unkept}
          onPlayed={() => {
            if (accountNow.current !== form.for) return;
            if (playOver(form)) setFormHeld(null);
            setSaid(`Played ${nameOf(form.card)} on ${whereOf(form.target)}.`);
          }}
        />
      )}
      </Layers>
    </Ctx.Provider>
  );
}
