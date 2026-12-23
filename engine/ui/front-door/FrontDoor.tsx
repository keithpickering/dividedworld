/**
 * The front door: what a signed-out visitor meets at every board address in place of the board, which stays hidden
 * (docs/plans/2026-11-05-front-door-design.md, sections 2.1 and 2.2). It is a board page, in the board's frame: a made-up thread, "Sample
 * thread", drawn with the thread's own pieces, then the developer persona's closing note on the glass.
 *
 * Every word is the instance's (`InstanceUi.frontDoor`), committed and approved by the owner; nothing here is read from the server or differs
 * between visitors, so the screen calls no API method and nothing on it proves a private fact ("A response never proves a private fact").
 *
 * The thread plays like one (docs/plans/2026-11-07-front-door-play-design.md). Each post is drawn as a thread draws it: the postbit, the
 * marks of the cards played on it on its date row, its words wrapped by those cards' effects (`PostEffects`), and its reactions under them.
 * All of it runs on stores this page builds for itself, inside `StagedCtx` (../staged.ts), so a visitor can react to a post or a play,
 * open a mark's Lens and scrub a splat there with its keyboard path, as in play ("An accessible path costs what the obstacle costs"),
 * and nothing is sent anywhere: a reload brings back the thread as the instance wrote it. The postbits are not links, and there is no
 * Quote, Spin, Edit, Report, permalink or Go to post: a sample thread has nowhere for them to go.
 *
 * The door's moments (docs/plans/2026-12-18-front-door-moments-design.md, sections 2 and 3): every post and play has a time taken from list order (`./moments.ts`), so a thread
 * reads over days and a post's plays land minutes apart, and each play's Lens row has As it landed. The door builds each play's moment itself (`stagedMoment`: the post and the plays
 * listed up to that one, none with a saved state) and keeps it in the Lens store before any mark is drawn (`SeedMoments`, as the ORIGIN box keeps its page's), so pressing As it landed
 * reads nothing and the door still calls no API method.
 * The door's post has the whole row (`usePostRow`, thread/row.tsx), as a thread's has: a card that folds the row (`CardUi.foldsRow`) draws a bar with the marks in it and the row behind,
 * for the visitor's own press to open; a card that covers it (`coversRow`) draws its `Cover` over it, and one that fills it (`fillsRow`) its effect in the row's layer. Its plays are live at the staged instant, since no clock is read.
 *
 * The door is also the first page's impact (docs/plans/2026-11-27-front-door-impact-design.md, section 1): for a visitor it stages bright effects
 * (`stageEffects`, unless the device asks for more contrast or forced colors) and, when a staged play's card has sounds, the game bus
 * (`stageSound`), both released when the door unmounts. The "Sound" toggle is the visitor's mute for the game and interface buses at once, and its press is also the
 * gesture that unlocks audio. It shows what is heard (docs/plans/2026-12-11-door-sound-design.md, section 2): "Sound: on" only while the visitor wants sound and the page's audio
 * is unlocked, so on a phone nothing reads on before the first tap, and a browser that refuses the unlock leaves the button truthfully off.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Attachment } from '../../rules/anchor.ts';
import { DEFAULT_DEVELOPER } from '../../rules/instance.ts';
import { rankFloor } from '../../rules/ranks.ts';
import { coatsOf, paintedCount } from '../../rules/surface.ts';
import { BbCode } from '../bbcode/render.tsx';
import { stageEffects } from '../appearance.ts';
import { stageSound, useSoundUnlocked, useVisitorSound } from '../audio/sound.ts';
import type { EffectProps } from '../cards/types.ts';
import { PostEffects, WriteLateNote } from '../cards/Effects.tsx';
import { CueProvider } from '../cards/Cue.tsx';
import type { CueMemory } from '../cards/cues.ts';
import { LensProvider, useLensStore } from '../cards/Lens.tsx';
import { useShownMoment } from '../cards/Moment.tsx';
import { PostMarks } from '../cards/Marks.tsx';
import { createPlays, duelCards, type Plays } from '../cards/plays.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Character, Id, SurfaceAct } from '../data/api.ts';
import { Blocks, DASH, type Fill } from '../guide/render.tsx';
import { parse, settingText } from '../guide/markdown.ts';
import { Postbit, type PostbitPerson } from '../postbit/Postbit.tsx';
import { createMine, type Mine } from '../reactions/mine.ts';
import { Reactions } from '../reactions/Reactions.tsx';
import { useLocation } from '../router.tsx';
import { StagedCtx, StagedSoundCtx } from '../staged.ts';
import { FoldedRow, RowMarks } from '../thread/fold.tsx';
import { MomentSlotHost, useMomentSlot } from '../thread/moment-slot-host.tsx';
import { useMomentRow, usePostRow } from '../thread/row.tsx';
import { createTallies, type Tallies } from '../thread/tallies.ts';
import type { FrontDoorCharacter } from '../types.ts';
import { PersonaMark } from '../updates/Persona.tsx';
import './front-door.css';
import { frontDoorId, frontDoorPlayId } from './ids.ts';
import { STAGED_NOW, stagedMoment, stagedPlayAt, stagedPostAt } from './moments.ts';
import { absolutePictures, absoluteSrc } from './pictures.ts';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import { forgedList } from '../../bbcode/quoted.ts';
import { BoardButton } from '../button/BoardButton.tsx';
import { Pane } from '../glass/Pane.tsx';
import { PageTitle } from '../title.ts';

const idOf = frontDoorId;

/** A staged draw's marks on a picture name it by the address the page draws it from (`./pictures.ts`), as the post's own words are filled, so a mark finds its picture. */
function markedOnPictures(payload: Record<string, unknown>): Record<string, unknown> {
  const groups: unknown = payload.groups;
  if (!Array.isArray(groups)) return payload;
  return { ...payload, groups: groups.map((g: { anchor?: { kind?: string; src?: string } } | null) => g?.anchor?.kind === 'image' && typeof g.anchor.src === 'string' ? { ...g, anchor: { ...g.anchor, src: absoluteSrc(g.anchor.src, window.location.origin) } } : g) };
}

/**
 * Where a staged draw's groups are, as `surface_acts` gives them for the post's current version: each group attached to the words or picture of a version is
 * placed where it was drawn when that is the post's version (a made-up post has just the one), and has fallen (null) when it names another. A group on the box has no entry, and
 * a draw with no groups (the old shape) has none. An empty list for a draw with attachments would drop every group to its spot in the box, whatever the screen shows.
 */
function placesOf(payload: Record<string, unknown>, version: string): { grp: number; place: Attachment | null }[] {
  const groups: unknown = payload.groups;
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((g: { anchor?: Attachment } | null, grp: number) => {
    const at = g?.anchor;
    return at === undefined || at.kind === 'box' ? [] : [{ grp, place: 'version' in at && at.version === version ? at : null }];
  });
}

/** A made-up character is in the ladder's first rung, the one every new character starts in. */
const stage = (c: FrontDoorCharacter, group: string): Character => ({
  id: idOf(c.key), name: c.name, title: c.title ?? '', signature: '', avatarSquare: c.avatarSquare ?? null, avatarPortrait: c.avatarPortrait ?? null, squareFrame: null,
  portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'default', pronouns: ENGINE_DEFAULT_PRONOUNS, joined: '', group,
});

interface Staged { readonly act: Act; readonly person: PostbitPerson | undefined }

/** The stores a thread keeps beside its page, built here once for the staged thread: its plays, its counts, and the visitor's own. */
interface Stores {
  readonly plays: Plays; readonly tallies: Tallies; readonly mine: Mine;
  /** Each post's play Acts, in list order (what a play's moment is built from). */
  readonly playActs: readonly (readonly Act[])[];
}

const noSpin = () => {};
/** A visitor has no account to remember on, so the page is the memory: every cue can show on each visit, a ✕ or a follow lasts the page, and no lesson ends them (cards/cues.ts). */
const PAGE_MEMORY: CueMemory = { kind: 'page' };
/** Keeps every staged play's moment in the Lens store during its own render, so it is kept before any Post below it draws a mark whose As it landed would otherwise read it. */
function SeedMoments({ staged, stores }: { readonly staged: readonly Staged[]; readonly stores: Stores }) {
  const lens = useLensStore();
  useMemo(() => staged.forEach((s, i) => stores.playActs[i]!.forEach((play, j) => lens.seedMoment(play.id, stagedMoment(s.act, stores.playActs[i]!, j)))), [lens, staged, stores]);
  return null;
}

const stagedRelease: EffectProps['release'] = async () => ({ ok: false, error: 'nothing on the front door is saved' });

function Post({ staged, stores, nameOf, faceOf }: { readonly staged: Staged; readonly stores: Stores; readonly nameOf: (c: Id | null) => string; readonly faceOf: (c: Id | null) => string | null }) {
  const { act, person } = staged;
  const seq = act.seq!;
  const name = person?.character.name ?? 'A character';
  const marks = <PostMarks post={act.id} plays={stores.plays} to={null} moments nameOf={nameOf} faceOf={faceOf} tallies={stores.tallies} mine={stores.mine} onSpin={noSpin} />;
  const body = typeof act.currentPayload.body === 'string' ? act.currentPayload.body : '';
  /* A post wearing a card that folds the row is drawn as the thread draws it (thread/fold.tsx): a bar with the marks in it, and the row behind. A staged post's plays are live at the staged instant. */
  const { ui } = useKayfa();
  const ref = useRef<HTMLElement>(null);
  /* The moment's plate and its edge, given the slot as the thread's post gives it (thread/Post.tsx). */
  const momentSlot = useMomentSlot();
  const articleRef = useCallback((el: HTMLElement | null) => { ref.current = el; momentSlot.frame(el); }, [momentSlot]);
  /* Staged stores send nothing, so a Cover's release is refused: nothing the visitor does here is saved. */
  /* While the Lens shows a moment of a play on this post, the row is the moment's, as in a thread (thread/Post.tsx). */
  const lens = useLensStore();
  const shownMoment = useShownMoment(lens);
  const ownPlays = stores.playActs[seq - 1]!;
  const momentHere = shownMoment !== null && ownPlays.some((p) => p.id === shownMoment);
  const keptMoment = useSyncExternalStore(lens.subscribe, () => (momentHere ? lens.kept(shownMoment) : undefined), () => undefined);
  const momentRun = useSyncExternalStore(lens.subscribe, () => (momentHere ? lens.run(shownMoment) : 0), () => 0);
  const inMoment = useMomentRow(keptMoment ?? null, momentRun, shownMoment ?? undefined);
  const { fold, cover, fill } = usePostRow({ plays: stores.plays, actId: act.id, eligible: true, now: Date.parse(STAGED_NOW), cards: ui.cards, order: ui.rowOrder, article: ref, release: stagedRelease, ...inMoment });
  return (
    <article
      ref={articleRef} id={`front-door-post-${seq}`} className="kb-act" aria-labelledby={`front-door-post-${seq}-title`} data-kb-seq={seq} data-kb-kind="post" data-kb-postbit="side"
      data-kb-fold={fold.folding ? (fold.folded ? 'open' : 'folded') : undefined}
    >
      <MomentSlotHost host={momentSlot.host}>
      <FoldedRow
        fold={fold} cover={cover} fill={fill} id={`front-door-post-${seq}-row`} bar={{ person, name, spoken: name, seq, marks }}
        before={<>
          <h2 id={`front-door-post-${seq}-title`} className="kb-visually-hidden">Post {seq} by {name}</h2>
          <div ref={momentSlot.plate} className="kb-moment-plate-slot" />
          <div className="kb-moment-edge" aria-hidden="true" />
        </>}
      >
        {person && <Postbit person={person} layout="side" link={false} />}
        <header className="kb-act-meta">{!fold.folding && <RowMarks />}<span className="kb-act-number">#{seq}</span></header>
        <div className="kb-act-main" data-kb-content-area>
          <PostEffects plays={stores.plays} post={act} place="thread" marks={marks} nameOf={nameOf} bodyOf={(version) => <BbCode text={typeof version.currentPayload.body === 'string' ? version.currentPayload.body : ''} forged={forgedList(version.currentPayload)} />}><BbCode text={body} forged={forgedList(act.currentPayload)} /></PostEffects>
          <Reactions act={act.id} author={act.character} authorName={name} tallies={stores.tallies} mine={stores.mine} plays={stores.plays} />
        </div>
        <WriteLateNote plays={stores.plays} post={act} />
      </FoldedRow>
      </MomentSlotHost>
    </article>
  );
}

const CONTRAST_QUERIES = ['(prefers-contrast: more)', '(forced-colors: active)'] as const;
const mediaOf = (): MediaQueryList[] => (typeof window === 'undefined' ? [] : CONTRAST_QUERIES.flatMap((q) => window.matchMedia?.(q) ?? []));
function subscribeContrast(onChange: () => void): () => void {
  const queries = mediaOf();
  for (const q of queries) q.addEventListener?.('change', onChange);
  return () => { for (const q of queries) q.removeEventListener?.('change', onChange); };
}
/** Whether the device asks for more contrast or forced colors, kept current; without `matchMedia` it does not. */
function useHighContrast(): boolean {
  return useSyncExternalStore(subscribeContrast, () => mediaOf().some((q) => q.matches), () => false);
}

/**
 * The visitor's own mute for the door's sound; its press is the gesture that unlocks audio, so it needs no other code. `on` is what is
 * heard, not what is wanted, so a press sets the opposite of what the button showed: before the unlock it sets what is wanted on (already so),
 * and the press itself unlocks the page, which then reads on. The press's own pointer-down or key-down is the gesture that unlocks, and the
 * unlock can land before the click that follows, so the button remembers what it showed when the press began and the click reads that.
 */
function SoundToggle({ on, set }: { readonly on: boolean; readonly set: (on: boolean) => void }) {
  const began = useRef<boolean | null>(null);
  /* Each press starts afresh: a press abandoned by dragging off the button leaves no click, and Safari does not focus a pressed button, so
     its blur may never come; a held key's repeats are not new presses. Space clicks on its key-up, after the unlock may have landed, so
     its key-down begins a press; Enter clicks within its own key-down, before anything draws again, so its click already reads what it began with. */
  const begin = () => { began.current = on; };
  return (
    <BoardButton
      glyph="sound" type="button" press="quiet" aria-pressed={on}
      onPointerDown={begin} onKeyDown={(e) => { if (!e.repeat && e.key === ' ') begin(); }} onBlur={() => { began.current = null; }}
      onClick={() => { const was = began.current ?? on; began.current = null; set(!was); }}
    >Sound: {on ? 'on' : 'off'}</BoardButton>
  );
}

export function FrontDoor() {
  const { instance, ui, settings } = useKayfa();
  const { path } = useLocation();
  const door = ui.frontDoor;
  const label = useId();
  const noteTitle = useId();
  const persona = instance.developer ?? DEFAULT_DEVELOPER;
  const picture = persona.avatar === undefined ? undefined : ui.avatars?.[persona.avatar];
  /* A post's picture must be an http(s) address (`safeImageSrc`), and a bundled file's address is root-relative, so a staged
     picture that starts with a single `/` is made absolute against the page's own origin. These words are the instance's
     committed content, never a player's; a protocol-relative or absolute address is left to the parser as anywhere. */
  const fill = useCallback((text: string) => absolutePictures(text
    .replace(/\{\{setting:([^}]+)\}\}/gu, (_m, p: string) => settingText(p.trim(), settings) ?? DASH), window.location.origin), [settings]);

  const cast = useMemo(() => new Map(door.cast.map((c) => {
    const rank = Math.min(Math.max(c.rank, 0), Math.max(instance.ranks.length - 1, 0));
    /* The rank's floor is a standing the postbit's rankIndex lands on that rank. */
    const standing = rankFloor(instance.ranks, rank);
    const person: PostbitPerson = { character: stage(c, settings.groups[0]?.key ?? ''), posts: c.posts, standing, revealed: c.revealed ?? null };
    return [c.key, person] as const;
  })), [door.cast, instance.ranks]);
  const nameOf = useCallback((id: Id | null) => door.cast.find((c) => idOf(c.key) === id)?.name ?? 'A character', [door.cast]);
  /* A caster's face in the Lens is the square picture its postbit draws from; a cast member with none shows the initial, as a character with no avatar does. */
  const faceOf = useCallback((id: Id | null) => door.cast.find((c) => idOf(c.key) === id)?.avatarSquare ?? null, [door.cast]);

  const staged = useMemo<readonly Staged[]>(() => door.posts.map((post, i) => {
    const person = cast.get(post.by);
    const act: Act = {
      id: idOf(String(i)), character: person?.character.id ?? null, kind: 'post', thread: idOf('thread'), targetActId: null, seq: i + 1, createdAt: stagedPostAt(i, door.posts.length),
      payload: { body: post.body }, currentPayload: { body: fill(post.body) }, editedAt: null, shownEditedAt: null,
    };
    return { act, person };
  }), [door.posts, cast, fill]);

  /* The plays as the Acts a thread reads them from, and every count the instance starts the thread with, on the post or on a play. */
  const stores = useMemo<Stores>(() => {
    const n = door.posts.length;
    const playActs: Act[][] = [];
    const plays = createPlays(duelCards(instance));
    const tallies = createTallies();
    const acts: Act[] = [];
    door.posts.forEach((post, i) => {
      tallies.merge(idOf(String(i)), post.reactions);
      const own: Act[] = [];
      playActs.push(own);
      (post.plays ?? []).forEach((p, j) => {
        const id = frontDoorPlayId(i, j, p);
        const play: Act = {
          id, character: idOf(p.by), kind: 'card', thread: idOf('thread'), targetActId: idOf(String(i)), seq: null, createdAt: stagedPlayAt(i, j, n),
          payload: { card: p.card, layer: p.layer ?? 1, config: p.config, ...(p.message === undefined ? {} : { message: p.message }) }, currentPayload: {}, editedAt: null, shownEditedAt: null,
        };
        acts.push(play);
        own.push(play);
        if (p.reactions) tallies.merge(id, p.reactions);
      });
    });
    plays.add(acts);
    /* A play's saved state, and a surface play's draws as its wall's live Acts (what `readSurface` would have read), both with no read. */
    door.posts.forEach((post, i) => {
      (post.plays ?? []).forEach((p, j) => {
        const id = frontDoorPlayId(i, j, p);
        if (p.state !== undefined) plays.setStates({ [id]: { state: p.state, savedAt: stagedPlayAt(i, j, n) } });
        const rules = instance.cards.find((c) => c.key === p.card);
        if (p.draws === undefined || !rules?.surface) return;
        /* A wall's draws are each its own coats (the surface's `coats` rules): a draw owns the cells it paints, ink over another's ink is paid for again, and the wall covers the sum. A draw that paints nothing is no live Act, as a thread's would not be. */
        const kept: { readonly by: string; readonly payload: Record<string, unknown>; readonly painted: number }[] = [];
        for (const d of p.draws) {
          const verdict = rules.surface.validateDraw(d.draw);
          if (verdict.ok) kept.push({ by: d.by, payload: markedOnPictures(verdict.value.payload), painted: paintedCount(coatsOf(verdict.value.strokes, rules.surface.coats)) });
        }
        const wall: SurfaceAct[] = kept.flatMap((k, d) => k.painted === 0 ? [] : [{
          id: idOf(`draw:${i}:${j}:${d}`), character: idOf(k.by), kind: 'draw', thread: idOf('thread'), targetActId: id, seq: null, createdAt: stagedPlayAt(i, j, n),
          payload: k.payload, currentPayload: {}, editedAt: null, shownEditedAt: null, share: k.painted, places: placesOf(k.payload, idOf(String(i))),
        }]);
        plays.setSurfaceActs(id, kept.reduce((total, k) => total + k.painted, 0), wall);
      });
    });
    return { plays, tallies, mine: createMine(), playActs };
  }, [door.posts, instance.cards]);

  /* Whether the door can make a sound: a staged play's card has sounds, or the instance has an interface-bus slot (a theme's toy may be on the door, and the engine does not know which). Only then is there sound to stage or to mute. */
  const audible = useMemo(() => door.posts.some((post) => (post.plays ?? []).some((p) => (ui.cards.find((c) => c.key === p.card)?.sounds?.length ?? 0) > 0))
    || (ui.sounds?.slots.some((s) => s.bus === 'interface') ?? false), [door.posts, ui.cards, ui.sounds]);
  /* What the visitor wants is the page's switch (`useVisitorSound`), which starts on and outlives the door; what the button shows is what is heard, so it also needs the page's audio unlocked. One switch holds both buses. */
  const { wanted, set: setWanted } = useVisitorSound();
  const unlocked = useSoundUnlocked();
  const shown = wanted && unlocked;
  useEffect(() => (audible ? stageSound({ gameSound: wanted ? 'on' : 'off', interfaceSound: wanted ? 'on' : 'off' }) : undefined), [audible, wanted]);
  /* A card's Lens toggle on the door is this same switch, called Sound (it mutes the toy too). */
  const soundSwitch = useMemo(() => ({ on: shown, set: setWanted, label: 'Sound' }), [shown, setWanted]);
  const highContrast = useHighContrast();
  useLayoutEffect(() => stageEffects(highContrast ? 'standard' : 'bright'), [highContrast]);

  const note = useMemo(() => parse(door.note).filter((b) => b.t !== 'marker'), [door.note]);
  const noteFill: Fill = { settings, path, marker: () => null, icon: (name) => ui.proseIcons?.[name] };

  return (
    <div className="kb-front-door">
      <section aria-labelledby={label}>
        <div className="kb-front-door-top">
          <p className="kb-crumb">{ui.copy.siteName} » <span id={label}>{door.label}</span></p>
          {audible && <SoundToggle on={shown} set={setWanted} />}
        </div>
        <PageTitle page={door.title} />
        <h1 className="kb-heading kb-thread-title">{door.title}</h1>
        <StagedCtx.Provider value={true}>
          <CueProvider memory={PAGE_MEMORY}>
            <StagedSoundCtx.Provider value={soundSwitch}>
              <LensProvider>
                <SeedMoments staged={staged} stores={stores} />
                <div className="kb-acts">
                  <div className="kb-acts-head" aria-hidden="true"><span>Author</span><span>Message</span></div>
                  {staged.map((s) => <Post key={s.act.id} staged={s} stores={stores} nameOf={nameOf} faceOf={faceOf} />)}
                </div>
              </LensProvider>
            </StagedSoundCtx.Provider>
          </CueProvider>
        </StagedCtx.Provider>
        {/* Gabe's note stands on the board, not on the air, so its pane is solid (the glass screens plan, Task 6). */}
        <Pane as="section" solid cut="dialog" className="kb-glass kb-front-door-note" aria-labelledby={noteTitle}>
          <h2 id={noteTitle} className="kb-visually-hidden">A note from {persona.name}</h2>
          <div className="kb-front-door-prose"><Blocks blocks={note} fill={noteFill} demote={2} /></div>
          <div className="kb-updates-by">
            <PersonaMark name={persona.name} picture={picture} />
            <div>
              <b className="kb-updates-name kb-glass-display-face">{persona.name}</b>
              {persona.tagline !== '' && <span className="kb-updates-tagline">{persona.tagline}</span>}
            </div>
          </div>
        </Pane>
      </section>
    </div>
  );
}
