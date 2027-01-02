/**
 * The play form, a glass overlay (engine/ui/glass/Overlay.tsx) on the `play` smoke, as the Cards
 * board draws it (docs/research/2026-10-29-two-worlds/05-cards.html): the card's name, the post it
 * will land on, the card's own settings (`CardUi.ConfigForm`: Whoops!'s ink), the caster's message
 * (plain text, at most 200 characters, counted as it is typed), what playing costs, the wallet after,
 * and Play as the HUD's character. It is out of character: plain and honest.
 *
 * The price is the rules' (`playPrice`, through `decidePlay`) for the post as it stands, so the
 * surcharge shown is the one the server charges: the post is read again when the form opens and
 * follows its edits live, never the copy the click captured. The server decides again, and a play it
 * refuses comes back in its words, said plainly in the form; the post's plays are then read again, so
 * a play that landed first (a fourth Whoops!) stops this one being offered, here and on the post. A card is paid for at the Vending Machine, so
 * what is paid now is only what the post adds (Whoops!'s long-post surcharge), and the form says the
 * card itself is already paid. Only solid Aura is spent: a wallet that cannot pay is said here,
 * before the server is asked, and the play waits.
 *
 * On a post by another of the player's own characters it says so: the play is the same and costs
 * the same, and the log will say both were theirs. Cancel, Close, Esc, the link to the post and the
 * play are its ways out; leaving changes nothing, and an armed card stays armed so another post can
 * be picked. An answer that comes back after the account changed is dropped: it is the other
 * account's, and this screen is not.
 *
 * A play is not made twice unwarned. A press with no answer stays kept (data/unanswered.ts) and the form stays with its words, saying that playing again is safe. The next press asks the
 * server what came of every such press of this card here, by this mask, before it sends anything: one that landed saying the same is finished as an answer would have finished it, one that
 * landed saying something else is said, and only where none landed is a new press sent. An open form hears the page's own asking the same way.
 *
 * From the press of Play the form holds still what a play changes (`useStill`: the post, its plays, the wallet): its own play is on the target
 * before the form is gone, and a form that read it then would say the card cannot land there and price it a second time (issue #2544). A form
 * that goes on (a refusal, a caught cast, an answer that never came) lets go and reads them as they are now.
 *
 * What a form held when its play was refused, got no answer or was caught is kept (left-form.ts), and the next form of that card on that target, for the same account and mask, opens with it
 * and says so in one line with a Clear beside it. So is what was typed after Play, when that play lands: the next form says that one landed (issue #2658). While it stands in a form it is a draft: what the player changes is kept, as in the reply box, until a play saying the same lands or they clear it.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useIsPresent } from 'motion/react';
import { ENGINE_DEFAULT_PRONOUNS, words } from '../../rules/pronouns.ts';
import { isPost } from '../../rules/types.ts';
import { casterMessage, castOnPost, cuttable, decideSet, gearNotFreeWords, giftHand, giftProblem, MESSAGE_MOST, playOf, withheld, type CardEffect, type CardRules, type CardTarget, type Gift } from '../../rules/cards.ts';
import { rewindConfig } from '../../rules/rewind.ts';
import { useKayfa } from '../context.tsx';
import { type Act, type Id, type PostPlaysRead, type Refusal } from '../data/api.ts';
import { askAfter } from '../data/once.ts';
import { clock, presses, useUnanswered, type Kept, type Outcome, type Went } from '../data/unanswered.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { waitOf } from '../glass/press.tsx';
import { Choice } from '../glass/Choice.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { Editor } from '../composer/Editor.tsx';
import { framingArgs } from '../composer/text.ts';
import { LockedOutNote } from '../composer/LockedOutNote.tsx';
import { useLockedOutUntil } from '../composer/lockout.ts';
import { Orbs } from '../orbs/Orbs.tsx';
import { ThreadPicker, type ChosenThread } from '../characters/ThreadPicker.tsx';
import { useOpenThread } from '../thread/open.tsx';
import { usePlayer } from '../player.tsx';
import { Link } from '../router.tsx';
import { newer } from '../thread/feed.ts';
import { bringFramed, contentAreaOfPost } from './clear.ts';
import { faceOf, orbs, withCardEconomy } from './faces.ts';
import { RefusalLine, sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import { caughtWords } from './marks.ts';
import { endsWords, landing, landingOn, landsWords, lengthOf, springWords, targetOf, waysOn } from './land.ts';
import type { CardPlay, ConfigFormProps } from './types.ts';
import { usePierce } from './pierce.ts';
import { barMoves } from './discipline.ts';
import { landingsOf } from './landings.ts';
import { effectCards, livePlays, readEffects, stackPlays, usePlays } from './plays.ts';
import { usePostVersion } from './tails.ts';
import { RewindPoints } from './RewindPoints.tsx';
import { useStill } from './still.ts';
import { adoptHeld, asItFits, clearLanded, clearLeft, holds, isKept, keepLeft, leftKey, letGo, readLeft, sameSettings, saysOf, type LeftForm, type PlayNote } from './left-form.ts';
import { backWords, didNot, full, KEPT, noAnswer, SAFE, SECOND, sentences, went, whereOf, type PlayFailure } from './left-words.ts';
import type { PlayTarget } from './play.tsx';
import { conditionWords, countOf, fieldOfRefusal, noConditions, SetConditions, whenOf, type ConditionsDraft, type Field, type Problems } from './SetConditions.tsx';
import './play.css';

export interface PlayFormProps {
  /** The card's key. */
  readonly card: string;
  readonly target: PlayTarget;
  readonly onClose: () => void;
  /** The play is on the post. */
  readonly onPlayed: () => void;
  /** The post as `actsById` answered when the form was asked for (play.tsx reads it before the form opens): the form starts from its newest copy. */
  readonly seen?: readonly Act[];
  /** Whether a Move opens as Set face down: the choice the player made last on this armed card (play.tsx keeps it, so the ghost's name follows it). */
  readonly faceDown?: boolean;
  /** The player picked Play it now (false) or Set face down (true). */
  readonly onChoose?: (faceDown: boolean) => void;
  /** The play is over, or may be (a form left with no answer), though no form closes on it (also a cast a trap caught, whose reply is still in the editor): what `onPlayed` does for the screen, short of closing and of saying it was played. */
  readonly onSpent?: () => void;
  /** The play did not land, or is not known to have, and the form is gone or going, so it cannot say it (left-words.ts). `held` says what of its words is kept under `key`; `press` names the press that got no answer. */
  readonly onUntold?: (failure: PlayFailure, key: string, held: { readonly kept: boolean; readonly says: string }, press?: string) => void;
  /** What was kept under this key is gone: its play landed, or the player cleared it. */
  readonly onForgot?: (key: string) => void;
  /** Where the page hears of this form, so what it asks by itself reaches it (play.tsx). */
  readonly asks?: Asks;
}

/** An open form, as the page's asking sees it. */
export interface OpenForm {
  /** The kept words' key it is on now (`leftKey`), or null once it is left. */
  readonly about: () => string | null;
  /** In the middle of a press: it learns what came of one from its own asking. */
  readonly busy: () => boolean;
  /** What came of a press on `about`; 'through' where the form closes on it as for a play that landed, so the notice says it too. */
  readonly hear: (outcome: Outcome) => 'through' | 'quiet';
}
export interface Asks {
  /** Returns the way to take it off. */
  readonly register: (form: OpenForm) => () => void;
  /** A form is asking after this press by its own Play, with what it now says (null when done). */
  readonly settling: (request: string, said: string | null) => void;
  /** Where a press under `about` goes, for a play the page hears of once no form is on it. */
  readonly target: (about: string, target: PlayTarget) => void;
}

/** A post's own plays as the effects the server reads on it (`effectsOf`): the card, the play, its reach and its end. */
const ownEffects = (plays: readonly CardPlay[]): CardEffect[] => plays.map((p) => ({ card: p.card, act: p.id, ...(p.reach ? { reach: p.reach } : {}), ...(p.ends ? { ends: p.ends } : {}) }));

/** The server's own words for a present left on a post no account owns (`place_cast`, 0458): said before a gift is picked, in the same words for every caster, since who is on staff is public. */
const PRESENT_ON_STAFF = "a present is left on a player's post, since only its author can open it";

/** The settings a set sends where the form that would choose them is hidden and what it holds is not accepted. One object, so the memos that read it hold. */
const NO_SETTINGS: Readonly<Record<string, unknown>> = {};

/** Where the message's counter starts to speak: its last stretch before the limit. */
const MESSAGE_NEAR = MESSAGE_MOST - 20;

export function PlayForm({ card, target, onClose, onPlayed, seen = [], faceDown = false, onChoose, onSpent, onUntold, onForgot, asks }: PlayFormProps) {
  const { api, instance, settings: screen, ui } = useKayfa();
  const pressStore = presses(api);
  const names = useRefusalNames();
  /* Priced as the server will charge (withCardEconomy): a surcharge an admin has tuned is the one shown. */
  const priced = useMemo(() => withCardEconomy(instance.settings, screen.cardEconomy), [instance.settings, screen.cardEconomy]);
  /* Set from the press until the form goes on without closing; a form that closes keeps it to its last frame. */
  const still = useRef(false);
  const signedIn = usePlayer();
  const player = useStill(still, signedIn);
  /* Redraws as a press is kept or settled, in this tab or another. */
  useUnanswered(api, signedIn.session.account, 'play');
  const id = useId();
  /* What an earlier play of this card here left behind when it failed, by the HUD's mask, or face down by the post's own; read once, before the first frame, and only as far as it still fits. */
  const [{ kept, adopted }] = useState((): { readonly kept: { readonly key: string; readonly mask: Id; readonly says: string; readonly form: LeftForm | null } | null; readonly adopted: readonly Kept[] } => {
    const adopted: Kept[] = [];
    const none = { kept: null, adopted };
    const own = signedIn.session.account;
    const card0 = instance.cards.find((c) => c.key === card);
    const to: CardTarget | null = target.reach ? ({ reach: target.reach.reach, [target.reach.reach]: target.reach.target } as unknown as CardTarget) : target.post ? targetOf(target.post) : null;
    if (own === null || !card0 || !to) return none;
    const on = target.reach?.target ?? target.post!.id;
    const { plays } = target.plays.get(on);
    const author = signedIn.actingCharacters.find((c) => target.reach === undefined && c.id === target.post?.character)?.id;
    const masks = new Set([signedIn.hudCharacter?.id, author]);
    /* What a page closed mid-press held takes the draft's place first, so it is restored as any other. */
    for (const mask of masks) {
      if (mask === undefined) continue;
      const key = leftKey(own, mask, card, on);
      for (const p of pressStore.unanswered(own, 'play', key, { any: true })) {
        if (adoptHeld(key, p)) adopted.push(p);
      }
    }
    for (const mask of masks) {
      const key = mask === undefined ? '' : leftKey(own, mask, card, on);
      const form = mask === undefined ? null : readLeft(key);
      if (!form || (mask !== signedIn.hudCharacter?.id && !form.faceDown)) continue;
      const now = api.now();
      const effects = ownEffects(livePlays(stackPlays(plays, now), now).filter((p) => !p.caught));
      /* While a press of it is unanswered nothing is dropped as no longer fitting: that press may be what spent it. */
      const asked = pressStore.unanswered(own, 'play', key, { any: true }).length > 0;
      return { kept: { key, mask: mask!, says: saysOf(form), form: asked ? form : asItFits(card0, form, { cards: instance.cards, settings: instance.settings, held: signedIn.cards, target: to, effects, now: new Date(now) }) }, adopted };
    }
    return none;
  });
  const back = kept?.form ?? null;
  /* The words are the draft's now, so the press's note lets go of them. */
  useEffect(() => {
    const own = signedIn.session.account;
    if (own === null) return;
    for (const p of adopted) pressStore.renote(own, p, letGo(p.note));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the form opens
  }, []);
  /* Whether what was kept stands in the form: from the opening until the player clears it. */
  const [restored, setRestored] = useState(back !== null);
  const [unheard, setUnheard] = useState(back?.unheard ?? []);
  const [config, setConfig] = useState<Readonly<Record<string, unknown>> | undefined>(back?.config);
  /* The settings as they stand, and as the form opened with them once the card's own form had put its defaults in: only what differs from those was chosen by the player. */
  const configNow = useRef(config);
  const configAtOpen = useRef(config);
  const changeConfig = useCallback((next: Readonly<Record<string, unknown>>) => { configNow.current = next; setConfig(next); }, []);
  /* Counts the times Clear emptied the form: the card's own form is drawn anew, since it may hold what was typed itself. */
  const [cleared, setCleared] = useState(0);
  /* After the card's own form, whose effects run first. */
  useEffect(() => { configAtOpen.current = configNow.current; }, [cleared]);
  /* The card a card that wraps another holds, and its configuration (`ConfigFormProps.wrap`): sent apart from `config`, so it never joins the box's payload. */
  const [gift, setGift] = useState<Gift | null>(back?.gift ?? null);
  /* The caller's own gear a present may hold, read once when the form opens for a wrapper: each item with its free copies (held, less every copy any of the account's masks wear). `'reading'` until the read answers, `'failed'` when it did not (`ConfigFormProps.wrap`). */
  const [wardrobe, setWardrobe] = useState<readonly { readonly gear: string; readonly free: number }[] | 'reading' | 'failed'>('reading');
  /* Counts the form's Try again, which reads the wardrobe once more. */
  const [wardrobeTry, setWardrobeTry] = useState(0);
  /* Whether the wardrobe holds any gear the form can list (a kind the instance lists), free or worn: a form that lists only the free says why it lists none when every copy is worn (`ConfigFormProps.wrap.heldGear`). */
  const [heldGear, setHeldGear] = useState(false);
  /* A Move on one's own post is played now or set face down; a set card is set, and nothing is asked. */
  const [down, setDown] = useState(back?.faceDown ?? faceDown);
  const [message, setMessage] = useState(back?.message ?? '');
  /* The reply a card that replies carries (`CardRules.replies`): kept through a refusal and a caught cast, which post nothing. */
  const [reply, setReply] = useState(back?.reply ?? '');
  /* A cast the trap caught said so: the form stays, with the reply in it, since it was not posted. */
  const [caught, setCaught] = useState(false);
  /* The caught play spent its card: the form is not played again until the reply is changed (the player's own choice to try with another card), and not at all with none left. */
  const [spent, setSpent] = useState(false);
  const [wasCaught, setWasCaught] = useState(false);
  /**
   * What the counter last said aloud: only on crossing into its last stretch, or on reaching the limit (#89 P2-2). `n` counts what was
   * said, so the same words said again are a change a screen reader hears (a trailing no-break space on every other one).
   */
  const [countSaid, setCountSaid] = useState({ words: '', n: 0 });
  const sayCount = (words: string) => setCountSaid((was) => ({ words, n: words === '' ? was.n : was.n + 1 }));
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* What asking after an unanswered press told this form, until the next press. */
  const [told, setTold] = useState<'second' | 'nothing' | null>(back?.second === true ? 'second' : null);
  /* This form's own press got no answer. */
  const [lossHere, setLossHere] = useState(false);
  /* The unanswered presses this form has shown: another tab may settle one, and it is then listed no more, yet the next press must still ask after it. */
  const shownPresses = useRef(new Map<Id, Kept>());
  const busyNow = useRef(false);
  /* A board card is written in a thread on its board, chosen here: the thread the player has open when it is on that board, else none until one is picked (SQL: 0438). */
  const open = useOpenThread();
  const [picked, setPicked] = useState<ChosenThread | null | undefined>(back?.thread ?? undefined);
  /* Only a play on a board is a board card. */
  const boardTarget = target.reach?.reach === 'board' ? target.reach.target : null;
  const boardThread: ChosenThread | null = boardTarget === null ? null : picked !== undefined ? picked : open !== null && open.board === boardTarget ? { id: open.id, title: open.title } : null;
  /* A Move's conditions (SetConditions.tsx): kept here so a closed group does not lose them, and sent only with a Set. `placed` is a refusal the server gave that belongs to a field. */
  const [draft, setDraft] = useState<ConditionsDraft>(back?.when ?? noConditions);
  const [whenOpen, setWhenOpen] = useState(false);
  const [placed, setPlaced] = useState<{ readonly field: Field; readonly why: string } | null>(null);
  const focusField = useRef<Field | null>(null);
  useEffect(() => {
    const field = focusField.current;
    if (field === null || placed === null || !whenOpen) return;
    focusField.current = null;
    const group = document.getElementById(`${id}-when`);
    const to = field === 'who'
      ? group?.querySelector<HTMLElement>('input[role="combobox"]:not(:disabled)') ?? group?.querySelector<HTMLElement>('input[type="radio"]:checked')
      : document.getElementById(`${id}-${field}`);
    to?.focus();
  }, [placed, whenOpen, id]);
  /* Never held still: an answer is dropped by the account the screen is on now. */
  const account = signedIn.session.account;
  /*
   * The account the screen is on now, read after every wait: an answer for another one is dropped. PlayProvider (play.tsx)
   * reads the form as nothing in the very commit an account changes, so a form never renders under another account; it can
   * render once with none as it closes, where the session is read with no account for a moment. An answer that comes after
   * that is not taken in here: its press stays, words and all, and is asked after once the account is back (unanswered.ts).
   */
  const accountNow = useRef(account);
  accountNow.current = account;
  /* The post as it stands: its edits change its length and so its price, and the click's copy is only where it starts. */
  const [live, setLive] = useState(() => seen.reduce<Act | null>((held, a) => (a.id === target.post?.id && isPost(a.kind) ? (held ? newer(held, a) : a) : held), target.post));
  const post = useStill(still, live !== null && target.post !== null && live.id === target.post.id ? live : target.post);
  const postId = target.post?.id ?? null;
  const postThread = target.post?.thread ?? null;
  useEffect(() => {
    if (postId === null || postThread === null) return;
    let open = true;
    const take = (a: Act) => { if (open && a.id === postId && isPost(a.kind)) setLive((held) => (held ? newer(held, a) : a)); };
    /* The form opens at once from the answer read before it (it may be up to 30 s old); the post is read again here in the background, so an edit in the gap reaches the price. */
    try { void api.actsById([postId]).then((again) => { for (const a of again) take(a); }, () => { /* the live edits still arrive */ }); } catch { /* ditto */ }
    const stop = api.subscribeThread(postThread, { onAct: take });
    return () => { open = false; stop(); };
  }, [api, postId, postThread]);
  /* A play beyond a post (the card mechanic's design, section 7) goes on the reach's target, where its plays are kept. */
  const beyond = target.reach ?? null;
  const goal: CardTarget | null = beyond ? ({ reach: beyond.reach, [beyond.reach]: beyond.target } as unknown as CardTarget) : post ? targetOf(post) : null;
  const home = beyond ? beyond.target : post?.id ?? '';

  const rules = instance.cards.find((c) => c.key === card);
  const cardUi = ui.cards.find((c) => c.key === card);
  /* A card that wraps reads the caller's wardrobe once, as the form opens: gear is given only while a copy is free (no mask of the account wears it). A read that fails is `'failed'`, which says nothing of what is free; the read starts again as the account changes. */
  const wraps = rules?.wraps === true;
  useEffect(() => {
    if (!wraps) return;
    let live = true;
    setWardrobe('reading');
    void api.wardrobe().then((answer) => {
      if (live) setHeldGear(answer.ok && answer.value.some((w) => w.held > 0 && instance.gear.some((g) => g.key === w.gear)));
      if (live) setWardrobe(answer.ok ? answer.value.map((w) => ({ gear: w.gear, free: w.held - w.wornBy.length })).filter((w) => w.free > 0) : 'failed');
    }).catch(() => { if (live) setWardrobe('failed'); });
    return () => { live = false; };
  }, [wraps, api, account, wardrobeTry]);
  /* How the card is played (the card mechanic's design, section 1; the face-down Moves design, section 8). */
  const how = rules ? playOf(rules) : 'cast';
  /* Read on every render until Play is pressed (`still`): a play landing on the post meanwhile (live) changes what it can take. The plays that hold a place in the stack, as the server counts it: a spent fall holds its place, though it draws no layer. */
  const homePlays = useStill(still, usePlays(target.plays, home));
  const version = useStill(still, usePostVersion(home));
  const carried = stackPlays(homePlays.plays, api.now());
  /*
   * The post is one of the player's own characters'. `waysOn` says which ways a cast card lands there, the same answer the post's mark
   * reads. It is asked without the card's settings, so the choice never comes or goes as the player types.
   * Both ways, and the pair is asked. Only one, and that one is the play, with no choice. A card that reaches a character is only ever set
   * on a post. A faceUpOnly card (it writes, needs a message, draws or runs a drive) is only cast face up, by decideSet.
   * A remembered Set face down never opens a card as a set that cannot be one, since `setting` follows `ways`. A set card is set there alone.
   */
  /* The acting character's live pierce, if any: a ward at or below it does not turn this cast away, and the cast spends it. */
  const pierceUp = useStill(still, usePierce(player.hudCharacter?.id ?? null, target.plays));
  const pierce = pierceUp?.upTo;
  const ownPost = !beyond && post !== null && player.actingCharacters.some((c) => c.id === post.character);
  /* A card that replies writes its reply with the play, face up (`faceUpOnly`): its form holds the editor and offers no face-down choice, and waysOn never says it sets. */
  const replying = rules?.replies === true;
  const ways = rules && post && !beyond && how === 'cast' ? waysOn(rules, post, carried, { cards: instance.cards, own: ownPost, now: api.now(), postEffects: instance.settings.postEffects, states: homePlays.states, version, ...(pierce === undefined ? {} : { pierce }) }) : { cast: false, set: false };
  const choosing = how === 'cast' && ownPost && ways.cast && ways.set;
  const setting = how === 'set' || (how === 'cast' && ownPost && ways.set && (!ways.cast || down));
  /* A Set is the post author's own: the character that wrote it sets it, which is the HUD's unless the post is another mask's. */
  const setter = (setting && post ? player.actingCharacters.find((c) => c.id === post.character) : undefined) ?? player.hudCharacter;
  const castable = useMemo(() => instance.cards.filter((r) => castOnPost(r) && !withheld(r, instance.settings)).map((r) => faceOf(r, ui.cards.find((c) => c.key === r.key), priced, ui.copy.cardKinds)), [instance.cards, instance.settings, ui.cards, priced, ui.copy.cardKinds]);
  const face = useMemo(() => (rules ? faceOf(rules, cardUi, priced, ui.copy.cardKinds) : null), [rules, cardUi, priced, ui.copy.cardKinds]);
  const hud = player.hudCharacter;
  const wallet = player.wallet;
  /* A lockout holds one character in one thread: a play on a post there, on the thread, or on a character reached from a post there is refused; a play on a board is no part of a thread. */
  const lockThread = beyond?.reach === 'board' ? boardThread?.id ?? null : beyond?.reach === 'thread' ? beyond.target : postThread;
  const lockedUntil = useLockedOutUntil(setting ? setter : hud, lockThread);

  const context = { cards: instance.cards, now: api.now(), postEffects: instance.settings.postEffects, states: homePlays.states, version, ...(pierce === undefined ? {} : { pierce }), ...(beyond?.above ? { above: beyond.above } : {}), ...(setting ? { faceDown: true as const } : {}) };
  const lands = !rules || !goal ? { ok: false as const, why: 'there is no such card' }
    : beyond ? landingOn(rules, goal, carried, context) : landing(rules, post!, carried, context);
  /* The live price effects above the target, from the plays the page holds on its thread, board and author (a post's) or the ones the reach was read with: each says which card adds what, where. */
  const onThread = useStill(still, usePlays(target.plays, postThread ?? ''));
  const onBoard = useStill(still, usePlays(target.plays, target.board ?? ''));
  const onAuthor = useStill(still, usePlays(target.plays, post?.character ?? ''));
  const raises = useMemo(() => {
    if (!rules || setting || how !== 'cast') return [];
    const effect = (reach: 'thread' | 'board' | 'character') => (p: CardPlay): CardEffect => ({ card: p.card, act: p.id, reach, ...(p.ends ? { ends: p.ends } : {}) });
    const above = beyond ? beyond.above ?? {} : {
      ...(postThread ? { thread: livePlays(onThread.plays, api.now()).filter((p) => p.reach === 'thread').map(effect('thread')) } : {}),
      ...(target.board ? { board: livePlays(onBoard.plays, api.now()).filter((p) => p.reach === 'board').map(effect('board')) } : {}),
      ...(post?.character ? { character: livePlays(onAuthor.plays, api.now()).filter((p) => p.reach === 'character').map(effect('character')) } : {}),
    };
    const now = api.now();
    const where = { thread: 'in this thread', board: 'on this board', character: 'on this character' } as const;
    return (Object.entries(above) as [keyof typeof where, readonly CardEffect[]][]).flatMap(([reach, list]) => list.flatMap((e) => {
      const named = instance.cards.find((c) => c.key === e.card);
      const gimmick = e.gimmick ?? named?.gimmick;
      if (gimmick?.kind !== 'price' || !gimmick.flavors.includes(rules.alignment) || (e.ends !== undefined && Date.parse(e.ends) <= now)) return [];
      return [{ key: e.act, add: gimmick.add, words: `${named?.name ?? 'A card'} adds ${orbs(gimmick.add)} ${where[reach]}.` }];
    }));
  }, [rules, setting, how, beyond, postThread, post?.character, target.board, onThread.plays, onBoard.plays, onAuthor.plays, instance.cards, api]);
  /* A Set of a card whose settings are fixed when set (`setAs`) asks for none, unless it has no default: then the set needs the choice. */
  const fixedWhenSet = setting && rules?.setAs !== undefined && rules.validateConfig({}).ok;
  /* What a Set is made of: a choice behind the hidden form that is not accepted never blocks it, and stays held for Play it now. */
  const asSet = fixedWhenSet && !rules!.validateConfig(config).ok ? NO_SETTINGS : config;
  const ownPrice = useMemo(() => {
    /* A Set costs only the card. */
    if (!rules || setting) return 0;
    try {
      const checked = rules.validateConfig(config);
      /* The plays the post carries, as the server reads them for the price (`decidePlay`'s effects). Read from the store's plays, which hold still between renders, so the memo holds. */
      const now = api.now();
      const effects = ownEffects(livePlays(stackPlays(homePlays.plays, now), now).filter((p) => !p.caught));
      return goal ? rules.playPrice(priced, goal, checked.ok ? checked.value : config ?? {}, effects) : 0;
    } catch {
      return 0;
    }
  }, [rules, setting, priced, goal, config, homePlays.plays, api]);
  /* What a gift costs to play on this post, as the server will charge it at the wrap (`place_cast`): the gift's own rules on the post as it stands, whatever it writes included. The Aura of a box left unopened is not given back. */
  const giftRules = rules?.wraps === true && gift?.kind === 'card' ? instance.cards.find((c) => c.key === gift.card) : undefined;
  const giftGear = rules?.wraps === true && gift?.kind === 'gear' ? instance.gear.find((g) => g.key === gift.gear) : undefined;
  const giftPrice = useMemo(() => {
    /* A card given and a gear carry no price of their own: only the box's. */
    if (!giftRules || gift?.kind !== 'card' || gift.how !== 'spring' || !goal || setting) return 0;
    try {
      const checked = giftRules.validateConfig(gift.config);
      const now = api.now();
      const effects = ownEffects(livePlays(stackPlays(homePlays.plays, now), now).filter((p) => !p.caught));
      return checked.ok ? Math.max(0, giftRules.playPrice(priced, goal, checked.value, effects)) : 0;
    } catch {
      return 0;
    }
  }, [giftRules, gift, setting, priced, goal, homePlays.plays, api]);
  /* What the card itself asks (`ownPrice`, the surcharge row), and with the price effects and the gift on it (`price`, what is paid). */
  const price = ownPrice + giftPrice + raises.reduce((sum, r) => sum + r.add, 0);

  /* A Move being set may carry conditions; a set card never does (the rules refuse them), and a card played face up has none. */
  const conditional = setting && how === 'cast';
  /* A card with its own phrase has its Says fixed to it. */
  const lockedSays = useMemo(() => {
    if (!conditional || !rules?.setPhrase) return null;
    try { const checked = rules.validateConfig(asSet); return checked.ok ? rules.setPhrase(rules.setAs ? rules.setAs(checked.value) : checked.value) : ''; } catch { return ''; }
  }, [conditional, rules, asSet]);
  const when = useMemo(() => (conditional ? whenOf(draft, lockedSays !== null) : undefined), [conditional, draft, lockedSays]);
  /* The post's visible words, parsed once for each edit of it: the view of it and the rules' look at the passage both read them. */
  const watched = useMemo(() => (post ? targetOf(post) : null), [post]);
  /* The rules' own word on the conditions, asked as the server will ask it, so a refusal shows beside its field before anything is sent. */
  const problems = useMemo((): Problems => {
    if (!when || !rules || !watched) return {};
    const decided = decideSet(rules, priced, watched, [], asSet ?? {}, instance.cards, when);
    const field = decided.ok ? null : fieldOfRefusal(decided.why);
    return decided.ok || field === null ? {} : { [field]: sentence(decided.why, names) };
  }, [when, rules, watched, priced, asSet, instance.cards]);
  const shown: Problems = Object.keys(problems).length > 0 ? problems : placed ? { [placed.field]: placed.why } : {};

  /* What the form holds, as it is kept when its play fails once it is left. Read through a ref, so the answer to a form that is gone finds what was last in it. */
  const opened = cleared === 0 && back?.config !== undefined ? back.configAtOpen : configAtOpen.current;
  const configChosen = config !== undefined && !sameSettings(config, opened);
  const faceDownNow = setting || down;
  const holding = useMemo((): LeftForm => ({ message, reply, ...(configChosen ? { config, ...(opened ? { configAtOpen: opened } : {}) } : {}), gift, when: draft, thread: picked ?? null, faceDown: faceDownNow, unheard, ...(told === 'second' ? { second: true as const } : {}) }), [message, reply, configChosen, config, opened, gift, draft, picked, faceDownNow, unheard, told]);
  const holdingNow = useRef(holding);
  /* When the words in it were last changed. */
  const typed = useRef({ says: saysOf(holding), at: back?.at ?? 0 });
  if (typed.current.says !== saysOf(holding)) typed.current = { says: saysOf(holding), at: clock() };
  /* This form's play is on the target: what it holds from then on would make a second one. */
  const onIt = useRef(false);
  holdingNow.current = { ...holding, at: typed.current.at, ...(onIt.current ? { second: true as const } : {}) };
  /* The kept words that follow the form's: what was put back, or what was kept when a press failed. `says` is what they say as last written; null while the form, empty when its press failed, has none yet. */
  const following = useRef<{ readonly key: string; readonly mask: Id; readonly says: string | null } | null>(kept?.form ? kept : null);
  const forgotten = useRef(onForgot);
  forgotten.current = onForgot;
  const forget = useCallback(() => {
    const was = following.current ?? kept;
    following.current = null;
    if (was === null || was.says === null) return;
    clearLeft(was.key, was.says);
    forgotten.current?.(was.key);
  }, [kept]);
  /* What no longer fits at all is let go, once, as the form opens: what the form holds after that is its own, and may be kept under the same key as it closes. */
  useEffect(() => { if (kept !== null && kept.form === null) forget(); }, [kept, forget]);
  /* Empties the form of everything the player put in. How it is played (now, or face down) stays. */
  const empty = useCallback(() => {
    following.current = null;
    setTold(null);
    setRestored(false);
    setUnheard([]);
    configNow.current = undefined;
    setConfig(undefined);
    setGift(null);
    setMessage('');
    setReply('');
    setPicked(undefined);
    setDraft(noConditions);
    setPlaced(null);
    setCaught(false);
    setSpent(false);
    setRefusal(null);
    setCountSaid((was) => ({ words: '', n: was.n }));
    setCleared((n) => n + 1);
  }, []);
  /* One mask's words are never played as another: a Set is its post's author's, and a play now the HUD's, so a change between them puts what was kept aside, before it is drawn. It stays kept for its mask. */
  const setterId = setter?.id;
  const others = restored && setterId !== undefined && setterId !== kept?.mask;
  useLayoutEffect(() => { if (others) empty(); }, [others, empty]);
  /* The mask that would play now. */
  const maskNow = (setting ? setter : hud)?.id;
  /* What was kept is a draft while it stands in the form: a change is kept as it is made. Emptied by hand, or let go in another tab, it is over; emptied while a press is out, what is typed next starts another. A press that carried nothing leaves no draft, and the first words after it start one. */
  useEffect(() => {
    const to = following.current;
    if (to === null || to.mask !== maskNow) return;
    if (!holds(holding)) { if (to.says !== null) { forget(); setRestored(false); if (busyNow.current) following.current = { ...to, says: null }; } return; }
    if (to.says !== null && readLeft(to.key) === null) { following.current = null; return; }
    following.current = { ...to, says: saysOf(holding) };
    if (!keepLeft(to.key, holdingNow.current, to.says ?? undefined)) forgotten.current?.(to.key);
  }, [holding, maskNow, forget]);
  /* The way it was played is put back with the rest, so the ghost's name follows it. */
  useEffect(() => {
    if (back !== null && choosing && back.faceDown !== faceDown) onChoose?.(back.faceDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the form opens
  }, []);
  /* The choices that only a read can judge: a thread that left the board, a character that is no longer on it. A read that fails leaves them, and the server decides. */
  const [threadGone, setThreadGone] = useState(false);
  useEffect(() => {
    let live = true;
    const was = back?.thread ?? null;
    if (was !== null) void api.thread(was.id).then((t) => { if (live && t?.board !== boardTarget) { setPicked((p) => (p?.id === was.id ? null : p)); setThreadGone(true); } }, () => {});
    const named = back?.when.who ?? [];
    if (named.length > 0) {
      void api.characters(named.map((c) => c.id)).then((found) => {
        if (live) setDraft((d) => ({ ...d, who: d.who.filter((c) => !named.some((n) => n.id === c.id) || found.some((f) => f.id === c.id)) }));
      }, () => {});
    }
    return () => { live = false; };
  }, [api, back, boardTarget]);
  /* And a gear with no free copy left, once the wardrobe is read. */
  const gearGone = restored && shownPresses.current.size === 0 && gift?.kind === 'gear' && typeof wardrobe !== 'string' && !wardrobe.some((w) => w.gear === gift.gear);
  useEffect(() => { if (gearGone) setGift(null); }, [gearGone]);
  const formEl = useRef<HTMLFormElement>(null);
  /* Clear is gone once it is pressed, so focus goes to the first field the player can see that it emptied, past the choice of how to play it; where there is none, to that choice, or the first button left. */
  const toField = useRef(false);
  useEffect(() => {
    if (!toField.current) return;
    toField.current = false;
    const shownFirst = (which: string) => [...formEl.current!.querySelectorAll<HTMLElement>(which)].find((e) => e.closest('[hidden]') === null);
    (shownFirst('input:not([type=radio]):not(:disabled), textarea:not(:disabled)') ?? shownFirst('input[type=radio]:checked, button:not(:disabled)'))?.focus();
  }, [cleared]);

  /* The page's asking reaches the form as it is now, through this. */
  const heard = useRef<OpenForm | null>(null);
  useEffect(() => asks?.register({ about: () => heard.current?.about() ?? null, busy: () => heard.current?.busy() ?? false, hear: (o) => heard.current?.hear(o) ?? 'quiet' }), [asks]);

  if (!rules || !face) return null;
  const length = post ? lengthOf(post) : 0;
  /* Another of the player's own masks is the target: a post's author, or the character a play beyond a post lands on. */
  const other = beyond ? (beyond.reach === 'character' ? beyond.target : null) : post?.character ?? null;
  const ownBoth = hud !== null && other !== null && other !== hud.id && player.actingCharacters.some((c) => c.id === other);
  const after = wallet ? wallet.balance - price : null;
  const short = wallet !== null && after !== null && after < 0;
  const shortWords = short && wallet ? sentence(`that costs ${orbs(price)}, and your wallet holds ${orbs(wallet.balance)}`, names) : '';
  /* A Set waits for the card's own settings to be accepted, as a cast's price does (a set card that names a card has no card until the player names one). */
  const unsettled = setting && !rules.validateConfig(asSet).ok;
  /* A rewind names the moment it goes back to, and a form with none picked (or none offered) plays nothing, whatever the card's own check takes. */
  const unpicked = rules.rewind !== undefined && !(rewindConfig(config).ok && rules.validateConfig(config).ok);
  const flawed = Object.keys(problems).length > 0;
  /* A card that wraps another waits for its gift, and for the gift's own rules to take it (what the open will land is tried then, never here). */
  const giftWords = rules.wraps !== true || setting ? null
    : target.staff === true ? PRESENT_ON_STAFF
    : gift?.kind === 'gear' ? (!giftGear ? 'Choose what to wrap, and the box is ready.' : typeof wardrobe === 'string' ? null : wardrobe.some((w) => w.gear === gift.gear && w.free > 0) ? null : gearNotFreeWords(giftGear.name))
    : gift?.kind !== 'card' || !giftRules ? 'Choose what to wrap, and the box is ready.'
    : giftProblem(rules, giftRules, gift.config, instance.settings, gift.how);
  /* The reply is a post: a letter or a digit in it, and no longer than a post may be. */
  const replyMost = screen.postMaxLength;
  const unwritten = replying && (!/[\p{L}\p{N}]/u.test(reply) || [...reply].length > replyMost);
  const out = wasCaught && player.loaded && (player.cards.find((c) => c.card === card)?.held ?? 0) === 0;
  const waitsOnThread = boardTarget !== null && how !== 'use' && boardThread === null;
  /* A gear chosen while the wardrobe is unread (or unreadable) waits, and says nothing of copies: it is not known to be taken. */
  const unseenWardrobe = rules.wraps === true && !setting && gift?.kind === 'gear' && typeof wardrobe === 'string';
  /* What the form itself lacks, and what the play itself may have done to the page: an unanswered press saying the same may still be asked after past the second. */
  const lacking = spent || unwritten || busy || !setter || (!setting && !wallet) || unsettled || unpicked || flawed || waitsOnThread;
  const barred = out || short || !lands.ok || giftWords !== null || unseenWardrobe || lockedUntil !== null;
  /* What a press from here would carry: equal strings mean nothing changed. */
  const saidNow = JSON.stringify([setting, boardThread?.id ?? null, saysOf(holding)]);
  const about = account === null || maskNow === undefined ? null : leftKey(account, maskNow, card, home);
  const listed = account === null || about === null ? [] : pressStore.unanswered(account, 'play', about, { any: true });
  for (const k of listed) shownPresses.current.set(k.press.request, k);
  /* A Set is the post's author's and a play now the HUD's, so each of them asks after the other's too. */
  const abouts = (): readonly string[] => (account === null ? [] : [hud?.id, ownPost ? post?.character : undefined].flatMap((mask) => (mask ? [leftKey(account, mask, card, home)] : [])));
  const toAsk = (): readonly Kept[] => {
    const found = new Map(shownPresses.current);
    for (const key of abouts()) for (const k of pressStore.unanswered(account!, 'play', key, { any: true })) found.set(k.press.request, k);
    return [...found.values()].sort((a, b) => a.press.at - b.press.at);
  };
  const blocked = lacking || (barred && toAsk().length === 0);
  const nameOf = (who: string) => draft.who.find((c) => c.id === who)?.name ?? 'someone';
  /* What the Set does, in the form's one sentence: the conditions read back where there are any (a locked phrase is the card's Says), the card's plain sentence where there are none. */
  const springs = when || lockedSays ? `Springs ${conditionWords({ ...when, ...(lockedSays ? { says: lockedSays } : {}) }, nameOf)}, and lands on ${landsWords(rules)}.` : springWords(rules);

  const change = (value: string) => {
    const typed = [...value];
    const was = [...message].length;
    const now = Math.min(typed.length, MESSAGE_MOST);
    setMessage(typed.slice(0, MESSAGE_MOST).join(''));
    /* Said politely and seldom: never on every key, only as the message nears its limit, reaches it, or loses what ran past it. */
    if (typed.length > MESSAGE_MOST) sayCount(`${MESSAGE_MOST} of ${MESSAGE_MOST} characters: the message is full, and the rest was not kept.`);
    else if (now === MESSAGE_MOST && was < MESSAGE_MOST) sayCount(`${MESSAGE_MOST} of ${MESSAGE_MOST} characters: the message is full.`);
    else if (now >= MESSAGE_NEAR && was < MESSAGE_NEAR) sayCount(`${MESSAGE_MOST - now} characters left.`);
    /* Words that stopped being true are taken back silently: below the stretch, or under the limit after saying it was reached. */
    else if (now < MESSAGE_NEAR || (now < MESSAGE_MOST && was === MESSAGE_MOST)) sayCount('');
  };
  /* Clear, beside "is back". */
  const clear = () => { forget(); empty(); toField.current = true; };

  /*
   * The caster's own play on the post they pressed it on: the page is first brought to the post, then the play is added with the post held by the form, so its landing starts
   * only once the form is gone from the page (`PlayForm`'s unmount, after the close has played out), not while it still covers the post (issue #1833, and the owner's follow-up).
   */
  const held = useRef(new Set<Id>());
  /* A hold is taken only while the form is mounted: a form closed while its play was out has nothing left to wait for, and nothing would release a hold taken after it. */
  const mounted = useRef(false);
  /* Left is not yet unmounted: a form plays its close out on the page (glass/layer.tsx), and what it would say then is not read. */
  const present = useRef(true);
  present.current = useIsPresent();
  const left = () => !mounted.current || !present.current;
  const landOwn = (acts: readonly Act[], pressed: Id) => {
    bringFramed(contentAreaOfPost(target.post?.seq));
    if (mounted.current) {
      landingsOf(target.plays).hold(pressed, 'play-form', true);
      held.current.add(pressed);
    }
    target.plays.add(acts, { arrived: true, own: pressed });
  };
  /* Let go of what the form held: at the form's unmount (its close is over), and at once on any path that goes on without closing it (a caught cast, an account that changed, a read that failed), so a form that stays open never withholds a landing. */
  const store = target.plays;
  const release = useCallback(() => { const landings = landingsOf(store); for (const post of held.current) landings.hold(post, 'play-form', false); held.current.clear(); }, [store]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; release(); }; }, [release]);
  /* Set where the form goes on to close (`onPlayed`): the hold then lasts until the form is gone. */
  const closing = useRef(false);

  /* A play saying this landed: the draft that says the same goes with it. What was changed since, here or in a form opened beside, stays. */
  const wentThrough = (key: string, says: string) => {
    if (!clearLanded(key, says, pressStore.unanswered(account ?? '', 'play', key, { any: true }))) return;
    forgotten.current?.(key);
    if (following.current?.key === key && following.current.says === says) following.current = null;
  };
  /* Keeps what the form holds as `by`'s draft, followed from here. A form on its way out takes a draft it was following as it stands, and a draft let go in another tab is not written again. */
  const keep = (by: Id) => {
    const key = leftKey(account ?? '', by, card, home);
    const form: LeftForm = { ...holdingNow.current, faceDown: setting };
    const says = saysOf(form);
    const was = following.current?.key === key ? following.current.says : null;
    if (was !== null && (readLeft(key) === null || (left() && !isKept(key, was)))) return { key, says, kept: isKept(key, was) };
    const kept = keepLeft(key, form, was ?? undefined);
    following.current = kept ? { key, mask: by, says } : holds(form) ? null : { key, mask: by, says: null };
    return { key, says, kept };
  };
  /* Keeps what Play was pressed on and was not sent, even where its draft went meanwhile: another form's play saying the same may have taken it, and may not have carried these words (a Set carries no message). */
  const keepUnsent = (by: Id) => {
    if (!isKept(leftKey(account ?? '', by, card, home), saysOf({ ...holdingNow.current, faceDown: setting }))) following.current = null;
    return keep(by);
  };
  /* What the form can no longer say, for the page's notice. */
  const untold = (failure: PlayFailure, held: ReturnType<typeof keep>, press?: string) => {
    onUntold?.(failure, held.key, held, press);
    /* What is kept is the next form's from here: this one writes no more to it. */
    following.current = null;
  };
  /* Whether a trap caught this cast, so its reply was not posted. */
  const caughtReply = (act: Act): boolean => replying && typeof act.payload.caught === 'string';
  /* A cast a trap caught wrote no reply: the form stays to say so, with the words still in the editor, and Close is its way out. */
  const trapped = (by: Id) => {
    const held = keep(by);
    setCaught(true); setWasCaught(true); setSpent(true); onSpent?.();
    if (left()) untold({ how: 'caught' }, held);
  };
  /* The caster is named before the tag is drawn (a player's character may never have posted in this thread), and the setter's own card shows under their new back without waiting on the live broadcast. */
  const draw = async (act: Act) => {
    await target.know([act.character]);
    if (accountNow.current !== account) return;
    target.plays.add([act], { arrived: true });
    if (act.kind === 'set') target.plays.setFaces(await api.myFaceDown([act.id]).catch(() => ({})));
    await player.refresh();
  };
  /* From here on, whether the account that pressed is on the page no more. A form that was left does not hear of a sign-out, so the store says it, though the account be back. */
  const accountGone = (): (() => boolean) => {
    const signedOut = pressStore.leaving(account ?? '');
    return () => accountNow.current !== account || (left() && signedOut());
  };
  /* An older cast, with other words than the form has now, was caught: said, and Play stays on, since what it would play was changed already. */
  const trappedBefore = async (act: Act) => {
    setCaught(true); setWasCaught(true);
    await draw(act);
  };
  /* What the player put in after the Play that landed is kept for the next form; put back to what was played, it is not. */
  const keepAfter = (by: Id, says: string) => {
    if (following.current?.says === says) wentThrough(leftKey(account ?? '', by, card, home), says);
    onIt.current = true;
    holdingNow.current = { ...holdingNow.current, second: true };
    if (saysOf(holdingNow.current) !== says) keep(by);
  };
  const landed = async (act: Act, by: Id, says: string) => {
    const gone = accountGone();
    const unposted = caughtReply(act);
    if (!unposted) {
      wentThrough(leftKey(account ?? '', by, card, home), says);
      keepAfter(by, says);
    }
    await target.know([act.character]);
    if (gone()) return;
    /* The caster's own play lands at once on the post they pressed it on, though that post is not framed; the page is first brought to it, only where it is not already framed, so the landing is seen (issue #1833). */
    const pressed = target.post?.id;
    if (pressed !== undefined) landOwn([act], pressed); else target.plays.add([act], { arrived: true });
    /* A heart or an unban changed its character's postbit as it landed: the thread reads the character again now, without waiting on the live broadcast. */
    if (act.kind === 'card' && act.payload.reach === 'character' && barMoves(rules)) { try { await target.knowAgain?.([act.payload.character as Id]); } catch { /* the broadcast's read, or the page's next, draws it */ } }
    if (act.kind === 'set') target.plays.setFaces(await api.myFaceDown([act.id]).catch(() => ({})));
    await player.refresh();
    if (gone()) return;
    if (unposted) { trapped(by); return; }
    /* The form stood while the page read what the play changed, and could be typed in. */
    keepAfter(by, says);
    closing.current = true;
    onPlayed();
  };
  /* The post may have changed under a refused play (a fourth Whoops! landed first): its plays are read again. */
  const read = async () => {
    const [, got] = await Promise.all([player.refresh(), beyond
      ? api.effectsAbove(beyond.reach === 'character' ? [beyond.target] : [], beyond.reach === 'thread' ? beyond.target : null, beyond.reach === 'board' ? beyond.target : null).then((a): PostPlaysRead => ({ plays: a.map((p) => p.act), counts: [] }))
      : api.postPlays([post!.id])]);
    /* The read carries the plays' ends too (an admin's reversal): they join the store, but name no caster. */
    await target.know(got.plays.filter((a) => a.kind !== 'card_end').map((a) => a.character));
    target.plays.add(got.plays);
    target.plays.setCounts(got.counts);
    await readEffects(api, target.plays, got.plays, effectCards(ui));
  };
  const verb = setting ? 'Set' : how === 'use' ? 'Use' : 'Play';
  /* The press got no answer: the form stays with its words, which are kept, and says that playing again is safe. */
  const unheardOf = (press: Kept, by: Id) => {
    /* A form on its way out stays as it was; one that goes on reads the page afresh. */
    if (left()) closing.current = true; else still.current = false;
    shownPresses.current.set(press.press.request, press);
    setLossHere(true);
    const held = keep(by);
    /* A draft holds the words now. */
    if (held.kept) pressStore.renote(account!, press, letGo(press.note));
    /* Left, the card is put down: the play may be there, and the page now asks after it. */
    if (left()) { onSpent?.(); untold({ how: 'unanswered' }, held, press.press.request); }
  };
  /* Asks what came of the presses before this one, or takes what those it waited for came to (`went`). True where none landed and a new one is to be sent; `over` ends this one's own wait, and `gone` says the account is not the one that pressed. */
  const askFirst = async (went: readonly Went[], by: Id, over: (went: Went | null) => void, gone: () => boolean): Promise<boolean> => {
    const mine = leftKey(account!, by, card, home);
    const found: { went?: Went; same?: { readonly act: Act; readonly says: string }; second?: { readonly act: Act; readonly press: string }; trap?: { readonly act: Act; readonly press: string } } = {};
    const landedOne = (one: Went) => {
      const { about: key, said, note } = one;
      const { says } = note as PlayNote;
      const act = one.value as Act;
      /* A play that landed for the form it waited behind has no request here: its Act names it, so two forms tell of it once. */
      const press = one.request ?? act.id;
      shownPresses.current.delete(press);
      found.went = one;
      if (said === saidNow && key === mine) found.same ??= { act, says };
      else if (caughtReply(act)) found.trap = { act, press };
      else {
        found.second = { act, press };
        if (key !== mine || says !== saysOf(holdingNow.current)) wentThrough(key, says);
      }
    };
    const answered = await askAfter(pressStore, account!, went, toAsk, gone, {
      landed: landedOne,
      answered: (request) => { shownPresses.current.delete(request); },
      settling: (request, asking) => { asks?.settling(request, asking ? saidNow : null); },
    });
    if (answered === null) return false;
    const { asked: earlier, stopped } = answered;
    const { same, second, trap } = found;
    /* This one is not sent then, so whoever waits behind it hears of the one that landed. */
    if (found.went) over(found.went);
    if (same) {
      await landed(same.act, by, same.says);
      return false;
    }
    if (second) {
      still.current = false;
      setTold('second');
      holdingNow.current = { ...holdingNow.current, second: true };
      const held = keepUnsent(by);
      if (left()) untold({ how: 'landed' }, held, second.press);
    }
    if (trap) {
      still.current = false;
      const held = keepUnsent(by);
      if (left()) untold({ how: 'caught' }, held, trap.press);
    }
    if (stopped !== null) {
      still.current = false;
      for (const k of toAsk()) pressStore.hold(account!, k);
      /* Where nothing on the screen lists the press any more, the refusal says it. */
      const unlisted = pressStore.unanswered(account!, 'play', mine, { any: true }).length === 0;
      setRefusal(!stopped.why.uncertain ? sentence(stopped.why.error, names) : unlisted ? sentences(full(noAnswer(face.name)), SAFE) : null);
      if (stopped.why.uncertain) setLossHere(true);
      if (left()) untold({ how: 'unanswered' }, keepUnsent(by), stopped.press);
    }
    /* All is said and kept by now: the page reads what landed last, and nothing waits on that. */
    await Promise.all([second && draw(second.act), trap && trappedBefore(trap.act)]);
    if (second || trap || stopped !== null) return false;
    if (!barred) return true;
    still.current = false;
    setTold('nothing');
    const held = keepUnsent(by);
    if (left()) untold({ how: 'nothing' }, held, earlier.at(-1)?.press.request);
    return false;
  };
  /* A form's end of a press, or of hearing of one: it lets go of what it held still, unless it is closing. */
  const done = () => {
    if (closing.current) return;
    still.current = false;
    busyNow.current = false;
    setBusy(false);
    release();
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busyNow.current || blocked || !hud || !setter || account === null) return;
    const said = setting ? { ok: true as const, value: '' } : casterMessage(message);
    if (!said.ok) { setRefusal(sentence(said.why, names)); return; }
    /* What this press carries, read now: the player may type on while an older one is asked after, and those words are not in it. */
    const { second: _, ...carried } = holdingNow.current;
    const words: LeftForm = { ...carried, faceDown: setting };
    const says = saysOf(words);
    busyNow.current = true;
    setBusy(true);
    setRefusal(null);
    setPlaced(null);
    setCaught(false);
    setSpent(false);
    setTold(null);
    closing.current = false;
    still.current = true;
    const by = (setting ? setter : hud).id;
    const key = leftKey(account, by, card, home);
    asks?.target(key, target);
    const gone = accountGone();
    /* Older presses to ask after, and a form of the same that waits on them already: this one takes its place behind both, so only one of the two is sent. */
    const ahead = pressStore.waiting(account, 'play', abouts());
    const over = ahead.length > 0 || toAsk().length > 0 ? pressStore.wait(account, 'play', key) : null;
    try {
      if (over !== null) {
        /* No press holds these words until the older ones are over, so a draft does from now, even where another tab let go of the one it followed: Play was pressed on them here. */
        if (readLeft(key) === null) following.current = null;
        keep(by);
        const went = (await Promise.all(ahead)).filter((w) => w !== null);
        if (gone()) return;
        if (!await askFirst(went, by, over, gone)) return;
      }
      const there = readLeft(key);
      /* The press holds the words only while no draft does, so a page closed before the answer loses nothing. */
      const note: PlayNote = { card, says, ...(holds(words) && !(there && saysOf(there) === says) ? { held: words } : {}) };
      /* What is typed from here on is a draft as it is typed: this press does not carry it. */
      if (following.current?.mask !== by) following.current = { key, mask: by, says: null };
      const { answer, kept: press } = await pressStore.make(account, { kind: 'play', about: key, said: saidNow, note }, async () => (beyond
        ? how === 'use' ? await api.useCard(card, hud.id, beyond.target, config ?? {}, message, beyond.reach, post?.id)
          : await api.playCard(card, hud.id, beyond.target, config ?? {}, message, beyond.reach, post?.id, undefined, undefined, boardThread?.id)
        : setting ? await (when ? api.setCard(card, setter.id, post!.id, asSet ?? {}, when) : api.setCard(card, setter.id, post!.id, asSet ?? {}))
        : how === 'use' ? await api.useCard(card, hud.id, post!.id, config ?? {}, message)
        : replying ? await api.playCard(card, hud.id, post!.id, config ?? {}, message, undefined, undefined, undefined, { body: reply, ...(framingArgs(reply).length > 0 ? { framing: framingArgs(reply)[0] } : {}) })
        : gift !== null && rules.wraps === true ? await api.playCard(card, hud.id, post!.id, config ?? {}, message, undefined, undefined, undefined, undefined, undefined, gift)
        : await api.playCard(card, hud.id, post!.id, config ?? {}, message)));
      over?.(answer.ok ? { about: key, said: saidNow, note: { card, says } satisfies PlayNote, value: answer.value } : null);
      if (gone()) return;
      if (answer.ok) await landed(answer.value, by, says);
      else if (press !== null) unheardOf(press, by);
      else {
        still.current = false;
        /* Judged as the refusal comes: a player who saw it and then left has been told. */
        const wasLeft = left();
        const held = keep(by);
        /* A refusal that belongs to a condition stands beside its field, which takes the focus; any other is the form's alert. */
        const field = when ? fieldOfRefusal(answer.error) : null;
        if (field !== null) {
          setPlaced({ field, why: sentence(answer.error, names) });
          setWhenOpen(true);
          focusField.current = field;
        } else setRefusal(sentence(answer.error, names));
        try { await read(); } catch { /* the refusal stands; the next read is the live one */ }
        /* After the read, so whether the card is still held is known. An answer that may have landed, with no id to ask after it by, is not said to be a refusal. */
        if (gone()) return;
        if (wasLeft) untold({ how: answer.uncertain ? 'unanswered' : 'refused', why: sentence(answer.error, names) }, held);
      }
    } finally {
      over?.(null);
      /* A form that closes stays busy, so a press as it goes never plays a second card. */
      done();
    }
  };

  /* What the page's own asking found of a press on what this form is on, while it is in no press of its own. */
  const hear = ({ kept: k, came, value }: Outcome): 'through' | 'quiet' => {
    shownPresses.current.delete(k.press.request);
    const note = k.note as PlayNote;
    const by = maskNow!;
    if (came === 'old') return 'quiet';
    if (came === 'nothing') { setTold('nothing'); keep(by); return 'quiet'; }
    const act = value as Act;
    if (k.said === saidNow) {
      busyNow.current = true;
      setBusy(true);
      closing.current = false;
      still.current = true;
      void landed(act, by, note.says).finally(done);
      return caughtReply(act) ? 'quiet' : 'through';
    }
    if (caughtReply(act)) { keep(by); void trappedBefore(act); return 'quiet'; }
    if (note.says !== saysOf(holdingNow.current)) wentThrough(k.about, note.says);
    setTold('second');
    void draw(act);
    return 'quiet';
  };
  heard.current = { about: () => (left() ? null : about), busy: () => busyNow.current, hear };

  const Config = cardUi?.ConfigForm;
  /* A card that wraps another is given the player's hand (every card of it the rules know) and the means to choose the gift. */
  const wrap: ConfigFormProps['wrap'] = rules.wraps === true && !setting
    ? { hand: giftHand(rules, player.cards.flatMap((h) => instance.cards.filter((c) => c.key === h.card).map((card) => ({ card, held: h.held })))), wardrobe, heldGear, gift, onGift: (next) => { setGift(next); setRefusal(null); }, onRetryWardrobe: () => { setWardrobe('reading'); setWardrobeTry((n) => n + 1); } }
    : undefined;
  /* A card that cuts is given the Gimmicks it may end on its target: the store's live plays there (a post's own, or a character's, which the page reads above its posts), and the engine's `cuttable` says which. */
  /* A card that wraps one that cuts hands the box's form what the gift may end, for the gift's own form (the wrapped card is played at the open, but named here). */
  const cutter = rules?.cuts !== undefined ? rules : rules?.wraps === true && !setting && giftRules?.cuts !== undefined ? giftRules : undefined;
  const gimmicks: ConfigFormProps['gimmicks'] = cutter === undefined || !goal ? undefined : (() => {
    const now = api.now();
    /* As the ghost marks read them (`effectsOf`): a caught play is no Gimmick there. */
    const plays = livePlays(carried, now).filter((p) => !p.caught);
    const effects = ownEffects(plays);
    const named = new Set(cuttable(cutter, effects, goal, new Date(now), (key) => instance.cards.find((c) => c.key === key)).map((e) => e.act));
    return plays.filter((p) => named.has(p.id) && p.caster !== null)
      .sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt))
      .map((p) => ({ play: p.id, card: p.card, caster: p.caster!, ...(p.ends ? { ends: p.ends } : {}) }));
  })();
  const surcharge = cardUi?.surcharge?.(priced) ?? 'This post';
  const hint = `${id}-hint`;
  const pick = (value: boolean) => { setDown(value); onChoose?.(value); setRefusal(null); };
  const named = setter ?? hud;
  const isBack = restored && holds(holding);
  /* Words an older build kept say to look first instead. */
  const legacy = unheard.length > 0;
  const unanswered = !busy && listed.length > 0;
  /* One another page may still be sending is not said to have no answer. */
  const noneCame = !busy && account !== null && about !== null && pressStore.unanswered(account, 'play', about).length > 0;
  const keptHere = following.current !== null && following.current.says !== null && holds(holding);
  /* Where the post, the hand, the wallet or a lockout takes no second one, playing does not make one. */
  const noSecond = out || short || !lands.ok || lockedUntil !== null;
  const promised = told === null && noneCame && (lossHere || !isBack);
  /* While a line says playing again is safe, its presses are held: what another tab learns of them first is asked after here too, and said. */
  const backSafe = isBack && unanswered && !lossHere && !legacy;
  const safeOf = promised || backSafe ? listed.map((k) => k.press.request).join(' ') : '';
  useEffect(() => {
    if (safeOf !== '') for (const k of pressStore.unanswered(account!, 'play', about!, { any: true })) pressStore.hold(account!, k);
  }, [pressStore, account, about, safeOf]);
  const status = told === 'second' ? (noSecond ? sentences(full(went(face.name)), keptHere && KEPT) : SECOND)
    : told === 'nothing' ? sentences(full(didNot(face.name)), keptHere && KEPT)
    : promised ? sentences(full(noAnswer(face.name)), keptHere && KEPT, SAFE) : '';

  return (
    <Overlay
      title={face.name}
      kicker={<span>{setting ? 'Set a card face down' : how === 'use' ? 'Use a card' : 'Play a card'}</span>}
      surface="play"
      className="kb-play-dialog"
      describedBy={isBack ? `${id}-back` : undefined}
      onClose={onClose}
      returnFocusTo={() => target.focusBack?.() ?? (post ? document.getElementById(`post-${post.seq}`) : null)}
    >
      <form ref={formEl} className="kb-play" data-kb-alignment={face.alignment} data-kb-setting={setting ? 'true' : undefined} style={{ '--kb-card-color': face.art.color } as React.CSSProperties} onSubmit={(e) => void submit(e)} noValidate>
        <div className="kb-play-fields">
          {choosing && (
            <Choice role="group" label="How to play it" options={[{ value: 'now', label: 'Play it now' }, { value: 'down', label: 'Set face down' }]} value={down ? 'down' : 'now'} onChange={(v) => pick(v === 'down')} />
          )}
          <p className="kb-play-target">
            {beyond || !post
              ? <>On <Link to={target.to} onClick={onClose}>{beyond?.name ?? target.title}</Link>{beyond?.reach === 'character' ? `, on every post of ${words(beyond.pronouns ?? ENGINE_DEFAULT_PRONOUNS).theirs}` : beyond?.reach === 'thread' ? ', the whole thread' : beyond?.reach === 'board' ? ', the whole board' : ''}, until its time is up.</>
              : <>On <Link to={target.to} onClick={onClose}>{target.author}'s post #{post.seq}</Link> in “{target.title}”, {length} {length === 1 ? 'character' : 'characters'} long.</>}
          </p>
          {isBack && (
            <div className="kb-play-back">
              <p className="kb-play-sets" id={`${id}-back`} role="status" aria-label="What is back">{sentences(backWords(whereOf(target), legacy), backSafe && SAFE)}</p>
              <GlassButton size="s" {...waitOf(busy ? 'play' : null, 'clear', 'disabled')} onClick={clear}>Clear</GlassButton>
            </div>
          )}
          {boardTarget !== null && how !== 'use' && (
            <div className="kb-play-board-thread">
              <p className="kb-play-label">Play it in a thread on {beyond?.name ?? 'this board'}</p>
              {/* Keyed by the open thread, which may be published a moment after the form opens: the field then starts on it. */}
              <ThreadPicker key={`${open?.id ?? ''}:${cleared}${threadGone ? ':gone' : ''}`} only={boardTarget} value={boardThread} onChange={setPicked} />
              {/* Kept mounted so a screen reader hears its text when it comes back after a pick is cleared; the send button names it as the reason it waits. */}
              <p className="kb-play-fine" id={`${id}-thread`} role="status" aria-label="Where to play it">{boardThread === null ? 'Pick the thread to play it in. The card is written there, and the board shows it too.' : ''}</p>
            </div>
          )}
          {ownBoth && !setting && <p className="kb-play-both">You play both. It costs the same; your log will say so.</p>}
          {setting && <p className="kb-play-sets" data-kb-sets>{springs}</p>}
          {rules.rewind !== undefined && post && !beyond && <RewindPoints post={post} plays={target.plays} held={still} config={config} onChange={changeConfig} />}
          {/* Hidden and never unmounted: a card's form puts its defaults in as it mounts, and `configAtOpen` is read once after that, so one mounted later would make a default look like the player's choice. */}
          {rules.rewind === undefined && Config && post && <div key={cleared} hidden={fixedWhenSet}><Config config={config} onChange={changeConfig} post={post} id={id} castable={castable} faceDown={setting ? 'will' : choosing ? 'can' : 'no'} {...(gimmicks ? { gimmicks } : {})} {...(wrap ? { wrap } : {})} /></div>}
          {conditional && post && (
            <SetConditions id={id} open={whenOpen} onToggle={() => setWhenOpen((o) => !o)} draft={draft} onChange={(next) => { setPlaced(null); setDraft(next); }} lockedSays={lockedSays} words={watched!.text} count={countOf(when)} problems={shown} />
          )}
          {setting && <p className="kb-play-sets" data-kb-ends>{endsWords(screen.setLasts)}</p>}
          {/* A Set's Act says nothing, so it carries no message and costs no more than the card: every card set face down is alike. */}
          {replying && (
            <div className="kb-play-reply">
              <label htmlFor={`${id}-reply`} className="kb-play-label">Your reply</label>
              <Editor
                label="Your reply" id={`${id}-reply`} value={reply} max={replyMost} describedBy={`${id}-reply-note`} submitVerb="plays the card"
                onChange={(next) => { setReply(next); setCaught(false); setSpent(false); }} onSubmit={() => void submit()}
              />
              <p className="kb-play-fine" id={`${id}-reply-note`}>Posted with the card, right under that post.</p>
              <p className="kb-play-fine" role="status" aria-label="What came of the play">{[...(caught ? [caughtWords(null), 'Your reply was not posted.'] : []), ...(out ? ['You hold no more of this card, so it cannot be played again.'] : [])].join(' ')}</p>
            </div>
          )}
          {!setting && <div className="kb-play-message">
            <label htmlFor={`${id}-message`} className="kb-play-label">Your message</label>
            <textarea id={`${id}-message`} className="kb-play-input" rows={3} value={message} aria-describedby={hint} onChange={(e) => change(e.target.value)} />
            <div className="kb-play-count">
              <span id={hint}>Shown on the card's Act. Plain text.</span>
              {/* In the face's own figures, as the board draws it: tabular ones are wider, and the board match refuses the difference. */}
              <span>{`${[...message].length} / ${MESSAGE_MOST}`}</span>
              <span className="kb-visually-hidden" aria-live="polite" data-kb-count-said>{countSaid.words}{countSaid.words && countSaid.n % 2 === 0 ? '\u00a0' : ''}</span>
            </div>
          </div>}
          {setting
            ? <p className="kb-play-fine" role="status" aria-label="Whether it can be set">{!lands.ok ? sentence(lands.why, names) : whenOpen ? '' : Object.values(shown)[0] ?? ''}</p>
            : <div className="kb-play-sum">
              <dl className="kb-play-cost">
                <div><dt>Card</dt><dd>Paid</dd></div>
                <div><dt>{surcharge}</dt><dd className="kb-num">{orbs(ownPrice)}</dd></div>
                {giftRules && gift?.kind === 'card' && gift.how === 'spring' && <div><dt>{`${giftRules.name}, wrapped inside`}</dt><dd className="kb-num">{orbs(giftPrice)}</dd></div>}
                {raises.map((r) => <div key={r.key}><dt>{r.words}</dt><dd className="kb-num">{orbs(r.add)}</dd></div>)}
                <div className="kb-play-total"><dt>To pay now</dt><dd className="kb-num">{orbs(price)}</dd></div>
              </dl>
              {how === 'cast' && pierceUp && <p className="kb-play-fine">{`This Move uses up your ${instance.cards.find((c) => c.key === pierceUp.card)?.name ?? pierceUp.card}.`}</p>}
              {wallet && after !== null && (
                <div className="kb-play-wallet">
                  <Orbs settled={wallet.balance} pending={-price} cap={wallet.cap} figures={false} label={`Wallet after playing: ${orbs(Math.max(0, after))} of ${orbs(wallet.cap)}`} />
                  <span className="kb-play-wallet-sum kb-num">{orbs(wallet.balance)} → <b>{orbs(Math.max(0, after))}</b> solid</span>
                </div>
              )}
              <p className="kb-play-fine" role="status" aria-label="Cost">{shortWords || (!lands.ok ? sentence(lands.why, names) : giftWords !== null ? sentence(giftWords, names) : '')}</p>
            </div>}
          {lockedUntil !== null && named && <LockedOutNote character={named} until={lockedUntil} />}
          {unsettled && <p className="kb-play-fine" id={`${id}-unsettled`} role="status">Choose the card's settings above to set it.</p>}
          <p className="kb-play-fine">
            {setting
              ? `Setting is a public Act${named ? ` under ${named.name}'s name` : ''}. Everyone sees a card back on the post; no other player sees which card it is.`
              : `${verb === 'Play' ? 'Playing' : 'Using'} is a public Act${hud ? ` under ${hud.name}'s name` : ''}. Only solid Aura is spent; the ghost doesn't count.`}
          </p>
        </div>
        {/* Always there, so a screen reader hears what comes into it. */}
        <p className="kb-play-fine" role="status" aria-label="What came of your press">{status}</p>
        {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
        <ButtonRow>
          {/* Its own wait never disables it, whatever reason to block turns up meanwhile. */}
          <GlassButton type="submit" kind="primary" tone="salty" {...waitOf(busy ? 'play' : null, 'play', 'disabled', blocked && !busy)} {...(waitsOnThread || unsettled ? { 'aria-describedby': [waitsOnThread ? `${id}-thread` : '', unsettled ? `${id}-unsettled` : ''].filter(Boolean).join(' ') } : {})}>{setting ? (named ? `Set face down as ${named.name}` : 'Set face down') : hud ? `${verb} as ${hud.name}` : verb}</GlassButton>
          <GlassButton onClick={onClose}>Cancel</GlassButton>
        </ButtonRow>
      </form>
    </Overlay>
  );
}
