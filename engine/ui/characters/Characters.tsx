/**
 * My characters: the player's own masks, out of character and plain, on the glass as the Roster
 * board draws it (docs/research/2026-10-29-two-worlds/10-roster.html): a card for each character in
 * the order they joined, then New character and the slots still open, and the selected one's panel
 * beside them. A card shows the character's class in its own color, its rank and its Turn; the
 * panel holds everything a character offers: its class and since when, marked Secret or Revealed as the HUD marks it, what it
 * was where a Turn said so in public, its rank and standing and pips, the wallet, its posts and the
 * month it joined, its pip style (the profile's, saved as it is chosen), and its Turn: the button,
 * the date it opens, a silent pending Turn with Change, Withdraw and Announce, or a committed (announced) Turn,
 * which stands and offers nothing but the thread it was announced in.
 * A character can be given up to the Pound, and one waiting there takes no slot and shows only its facts, its log and the way back (PoundControls.tsx).
 *
 * Nothing here is public: every class is
 * drawn from the player's own rows to the player alone ("A response never proves a private fact").
 * Which card is selected is the page's own: it opens on the character a navigation carried in
 * history.state (New character's, the profile editor's), else on the HUD's, and no address names it.
 */
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState, type ComponentProps } from 'react';
import { words } from '../../rules/pronouns.ts';
import { rankIndex } from '../../rules/ranks.ts';
import { useKayfa } from '../context.tsx';
import type { Character, Id, MyCharacter, MyCharactersPage } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Carousel, carouselPanelId, carouselTabId } from '../glass/Carousel.tsx';
import { BanAppeal } from '../cards/Forms.tsx';
import { useAhead } from '../composer/until.ts';
import { BanStamp } from '../glass/BanStamp.tsx';
import { Leaving } from '../glass/Held.tsx';
import { swap, useFeel } from '../glass/motion.ts';
import { PageHead } from '../glass/PageHead.tsx';
import { SecretLock } from '../glass/SecretLock.tsx';
import { SignInPrompt } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { Pips } from '../postbit/Postbit.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Stat, Stats } from '../glass/Stat.tsx';
import { Tag } from '../glass/Tag.tsx';
import { pageOf, threadHref } from '../thread/pages.ts';
import { monthYear, shortDate } from '../postbit/dates.ts';
import { useLocation, useRouterInternals } from '../router.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { useFaces } from './faces.ts';
import { GlassLink } from '../glass/Link.tsx';
import { Portrait } from './Portrait.tsx';
import { dayAndTime, figure, inDays, spanWords } from './format.ts';
import { GiveUpDialog } from './GiveUpDialog.tsx';
import { fullRosterWords, poundLit, waits } from './pound.ts';
import { GiveUpControl, PoundCell } from './PoundControls.tsx';
import { readBack, STALE_PAGE } from './readBack.ts';
import { RevealOverlay } from './RevealOverlay.tsx';
import { TurnDialog } from './TurnDialog.tsx';
import './characters.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { Layers } from '../glass/layer.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { PageTitle } from '../title.ts';

type Dialog =
  | { readonly kind: 'turn' | 'reveal' | 'announce' | 'giveUp'; readonly id: Id };

/** Where focus goes when the control that opened a dialog has been replaced by the dialog's own result. */
const returnTo = (id: Id) => () => document.querySelector<HTMLElement>(`[data-kb-character="${id}"] [data-kb-return]:not(:disabled)`);

/** The roster's panel, a Pane on the air. While it is the one leaving (a swap to another character) it gives up its id, so the one arriving is what the tabs control. */
function PanelRegion({ id, ...props }: ComponentProps<'section'>) {
  const present = useIsPresent();
  return <Pane as="section" id={present ? id : undefined} {...props} />;
}
/** The panel as a motion element: it is the tabpanel itself, directly after the roster, so a swap adds no wrapper between them. */
const MotionPanel = motion.create(PanelRegion);

/** A card's portrait: grayed under the ban stamp while the character is banned, drawn plain when its ban has passed (`useAhead`: it ends by itself, with no read). */
function RosterPortrait({ c, face }: { readonly c: MyCharacter; readonly face: Character | undefined }) {
  const banned = useAhead(c.bannedUntil);
  return <Portrait face={face} className="kb-roster-portrait" data-kb-enter="picture" banned={banned}><BanStamp character={c.id} until={c.bannedUntil} size="large" /></Portrait>;
}

/** A banned card's red line above its Turn line, until the ban's end. */
function BanLine({ c }: { readonly c: MyCharacter }) {
  const banned = useAhead(c.bannedUntil);
  return banned && c.bannedUntil ? <span className="kb-roster-ban">Banned until {dayAndTime(c.bannedUntil)}</span> : null;
}

/**
 * Whether another of the player's masks can post as usual right now: one that is acting (debuted, not retired, not waiting in the Pound) and not banned.
 * A board bar or a thread lockout is per place and does not stop a mask posting elsewhere, so neither counts. While every
 * other mask is banned, it waits on the soonest of their ends (`useAhead`), so the answer turns true by itself with no read.
 */
function useOthersCanPost(others: readonly MyCharacter[], now: number): boolean {
  const acting = others.filter((o) => o.debutedAt !== null && o.retiredAt === null && !waits(o));
  const free = acting.some((o) => o.bannedUntil === undefined || Date.parse(o.bannedUntil) <= now);
  const soonest = free ? null : acting.map((o) => o.bannedUntil!).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
  useAhead(soonest);
  return free;
}

/** The panel's plain note on a ban, with the way out beside it (the appeal); gone at the ban's end. It says the others can post only while one can. */
function BanNote({ c, others }: { readonly c: MyCharacter; readonly others: readonly MyCharacter[] }) {
  const { api } = useKayfa();
  const banned = useAhead(c.bannedUntil);
  const othersCanPost = useOthersCanPost(others, api.now());
  if (!banned || !c.bannedUntil) return null;
  return (
    <p className="kb-notice" role="status">
      <b>{c.name} is banned until {dayAndTime(c.bannedUntil)}.</b> The ban ends by itself then, and it holds only this character{othersCanPost ? ': your other characters can post as usual.' : '.'}{' '}
      {!waits(c) && <BanAppeal character={c.id} glass />}
    </p>
  );
}

/** The order they joined (a character with no joining date, a staff persona's, after every one that has). */
const joined = (a: MyCharacter, b: MyCharacter) => (a.debutedAt ?? '￿').localeCompare(b.debutedAt ?? '￿') || a.name.localeCompare(b.name);

/** The character a navigation carried in history.state, if it named one. */
const carried = (state: unknown): Id | null => {
  const id = (state as { character?: unknown } | null)?.character;
  return typeof id === 'string' ? id : null;
};

/** The thread a navigation carried in history.state (the HUD's, when the player was reading one), if it named one with all three fields as strings. */
const carriedThread = (state: unknown): { readonly id: Id; readonly title: string; readonly board: Id } | null => {
  const t = (state as { thread?: { id?: unknown; title?: unknown; board?: unknown } | null } | null)?.thread;
  return t && typeof t.id === 'string' && typeof t.title === 'string' && typeof t.board === 'string' ? { id: t.id, title: t.title, board: t.board } : null;
};

/** The page draws its document: whole on the first frame. Signed out, the marker is the sign-in line. */
export function Characters({ doc }: { readonly doc: ScreenDoc<MyCharactersPage> }) {
  if (isSignedOutDoc(doc)) return <div className="kb-characters"><PageTitle page="Your characters" /><SignInPrompt /></div>;
  return <Roster page={doc} />;
}

function Roster({ page }: { readonly page: MyCharactersPage }) {
  const { api, instance, ui, settings } = useKayfa();
  const player = usePlayer();
  const location = useLocation();
  const { retry: reload } = useRouterInternals();
  const rosterId = useId();
  const { faces, setFace } = useFaces(page);
  const standings = page.standings;
  const next = page.nextSettlementAt;
  /* What a character was, where its latest announced Turn said so in public. */
  const was = useMemo(() => {
    const latest = new Map<Id, { at: string; was: string | null }>();
    for (const t of page.turns) if (!latest.has(t.character) || latest.get(t.character)!.at < t.at) latest.set(t.character, { at: t.at, was: t.was });
    return new Map([...latest].flatMap(([id, t]) => (t.was ? [[id, t.was] as const] : [])));
  }, [page.turns]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /* Each opening is its own dialog: one that is leaving as another opens never lends it a button left busy by a write that landed. */
  const [opening, setOpening] = useState(0);
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState<Id | null>(null);
  /* A pip style being saved: its character and the style chosen, shown while the save is out. */
  const [savingPip, setSavingPip] = useState<{ readonly id: Id; readonly style: string } | null>(null);
  const [savingHidden, setSavingHidden] = useState<{ readonly id: Id; readonly hidden: boolean } | null>(null);
  const [problem, setProblem] = useState<{ readonly id: Id; readonly text: string; readonly pip?: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [refocus, setRefocus] = useState<{ readonly id: Id; readonly was: MyCharactersPage } | null>(null);
  /* Only what Reveal… pre-fills: it opens nothing by itself, so Back to a thread and forward again land here quietly. */
  const thread = carriedThread(location.state);
  const [picked, setPicked] = useState<Id | null>(() => carried(location.state));

  const mine = useMemo(() => [...page.characters].sort(joined), [page.characters]);
  const selected = mine.find((c) => c.id === picked) ?? mine.find((c) => c.id === player.hudCharacter?.id) ?? mine[0] ?? null;

  /* Another character chosen: the panel swaps (motion.ts `swap`), the old one leaving upward when the one chosen is after it in the roster's order, downward when before. */
  const feel = useFeel(ui.glass.motion);
  const at = selected ? mine.findIndex((c) => c.id === selected.id) : -1;
  const [seen, setSeen] = useState(at);
  const [dir, setDir] = useState<1 | -1>(1);
  if (at !== seen) {
    if (at >= 0 && seen >= 0) setDir(at > seen ? 1 : -1);
    setSeen(at);
  }

  /* An action that changes what the panel's main control is (a Turn asked for or withdrawn) reads the document again in place, and the control
     the keyboard was on is replaced when the new document lands: focus that fell to the page then goes to the panel's new main control. A focus
     that is somewhere else by then (the player moved on) is left alone. */
  useEffect(() => {
    if (refocus === null || page === refocus.was) return;
    setRefocus(null);
    const at = document.activeElement;
    /* The character has gone from the list (adopted meanwhile): its panel and dialog are leaving, so focus still in one is about to be lost. */
    const gone = !page.characters.some((c) => c.id === refocus.id);
    const leaving = gone && at?.closest(`[role="dialog"], [data-kb-character="${refocus.id}"]`);
    if (at !== null && at !== document.body && !leaving) return;
    if (!gone) { returnTo(refocus.id)()?.focus(); return; }
    const heading = root.current?.querySelector<HTMLElement>('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [refocus, page]);

  const active = mine.filter((c) => c.retiredAt === null && !waits(c));
  const per = settings.charactersPerPlayer;
  const open = Math.max(0, per - active.length);
  const className = (k: string) => instance.classes.find((c) => c.key === k)?.name ?? k;
  const rankOf = (c: MyCharacter) => {
    const standing = standings[c.id];
    if (c.debutedAt === null || standing === undefined) return null;
    const index = rankIndex(instance.ranks, standing);
    const rank = instance.ranks[index];
    return rank ? { index, rank, standing } : null;
  };
  const target = dialog ? mine.find((c) => c.id === dialog.id) ?? null : null;
  /* The dialogs have saved and refreshed the HUD's rows; the page's own document is read again in place. */
  const current = useRef(opening);
  current.current = opening;
  /* A write that landed answers for the opening it was sent from: a late answer never closes or flashes over a newer dialog. */
  const done = (message: string, from: number) => { if (from !== current.current) return; setFlash(message); setProblem(null); if (dialog) setRefocus({ id: dialog.id, was: page }); setDialog(null); reload(); };
  /* Words from an earlier action are not left standing under a new one. */
  const show = (next: Dialog) => { setFlash(''); setProblem(null); setOpening((n) => n + 1); setDialog(next); };

  const withdraw = async (c: MyCharacter) => {
    setBusy(c.id);
    setProblem(null);
    setFlash('');
    try {
      const answer = await api.withdrawTurn(c.id);
      if (!answer.ok) { setProblem({ id: c.id, text: answer.error }); return; }
      await readBack(player.refresh);
      reload();
      setFlash(`${c.name}'s Turn is withdrawn.`);
      setRefocus({ id: c.id, was: page });
    } catch {
      setProblem({ id: c.id, text: 'That could not be sent. Check your connection and try again.' });
    } finally {
      setBusy(null);
    }
  };

  const takeBack = async (c: MyCharacter) => {
    setBusy(c.id);
    setProblem(null);
    setFlash('');
    try {
      const answer = await api.reclaim(c.id);
      if (!answer.ok) {
        setProblem({ id: c.id, text: answer.error });
        /* The page showed a button the server no longer grants, or the answer was lost: it is read again and shows which. */
        await readBack(player.refresh);
        reload();
        setRefocus({ id: c.id, was: page });
        return;
      }
      const fresh = await readBack(player.refresh);
      reload();
      setFlash(`${answer.value.waits ? `You asked for ${c.name} back.` : `${c.name} is back.`}${fresh ? '' : STALE_PAGE}`);
      setRefocus({ id: c.id, was: page });
    } catch {
      setProblem({ id: c.id, text: 'That could not be sent. Check your connection and try again.' });
    } finally {
      setBusy(null);
    }
  };

  /*
   * The pip style is the profile's: it is saved with the title and signature the profile holds now
   * (the profile editor sets those). While a save is out the select keeps the keyboard (it is
   * aria-disabled, never disabled, which would drop focus to the page) and a further change waits:
   * it is not sent. A refused save puts the select back on the style that is saved.
   */
  const pipStyle = async (face: Character, style: string) => {
    if (savingPip !== null) return;
    setSavingPip({ id: face.id, style });
    setProblem(null);
    setFlash('');
    try {
      const answer = await api.setProfile(face.id, face.title, face.signature, style);
      if (!answer.ok) { setProblem({ id: face.id, text: answer.error, pip: true }); return; }
      setFace(answer.value);
      reload();
    } catch {
      setProblem({ id: face.id, text: 'That could not be sent. Check your connection and try again.', pip: true });
    } finally {
      setSavingPip(null);
    }
  };

  /*
   * Online status: hidden from "Who is online" and "Users browsing" (0041_presence.sql). As the pip
   * style, the select keeps the keyboard while it saves, a further change waits, and a refusal puts
   * it back on what is saved; the HUD's mark follows the player's own characters, read again.
   */
  const presenceHidden = async (c: MyCharacter, hidden: boolean) => {
    if (savingHidden !== null) return;
    setSavingHidden({ id: c.id, hidden });
    setProblem(null);
    setFlash('');
    try {
      const answer = await api.setPresenceHidden(c.id, hidden);
      if (!answer.ok) { setProblem({ id: c.id, text: answer.error, pip: true }); return; }
      /* Saved: the select and the HUD's mark follow the characters read again (a read that fails keeps them, and says so). */
      reload();
      if (!(await readBack(player.refresh))) setProblem({ id: c.id, text: 'Saved, but this page could not read it back. Reload to see it.', pip: true });
    } catch {
      setProblem({ id: c.id, text: 'That could not be sent. Check your connection and try again.', pip: true });
    } finally {
      setSavingHidden(null);
    }
  };

  /* A card's last line: where its Turn stands, in a few words. */
  const cardTurn = (c: MyCharacter) => {
    if (c.retiredAt !== null) return <span className="kb-roster-turn" data-kb-enter="text">Retired</span>;
    if (waits(c)) return <span className="kb-roster-turn" data-kb-enter="text">In the Pound</span>;
    if (c.pendingTurn) return <span className="kb-roster-turn" data-kb-enter="text" data-kb-state="ready">{c.pendingTurn.announced ? 'Turn announced' : 'Turn waiting'}</span>;
    if (c.turnOpensAt) return <span className="kb-roster-turn" data-kb-enter="text">Next Turn opens {shortDate(c.turnOpensAt)}</span>;
    return <span className="kb-roster-turn" data-kb-enter="text" data-kb-state="ready">Turn ready</span>;
  };

  const turnCell = (c: MyCharacter) => {
    if (c.retiredAt !== null) return <p className="kb-roster-line">Retired. An admin can restore {words(c.pronouns).them}.</p>;
    if (c.pendingTurn?.announced) {
      /* A committed Turn stands (0435): its announcement is written, so there is nothing to change or withdraw, and no button. */
      const p = c.pendingTurn;
      const when = p.takesEffectAt ?? next;
      const told = p.announced!;
      return (
        <div className="kb-roster-pending">
          <p className="kb-turn-pending"><b>Turn announced</b>: to {className(p.class)}.</p>
          <p className="kb-roster-line kb-turn-when">
            Announced in <GlassLink to={threadHref(told.thread, pageOf(told.seq, settings.postsPerPage), told.seq)}>{told.title || 'its thread'}</GlassLink>. Takes effect {when ? dayAndTime(when) : 'at the next settlement'}.
          </p>
          <p className="kb-roster-line kb-turn-note">It stands until then: it can&apos;t be changed or withdrawn.</p>
        </div>
      );
    }
    if (c.pendingTurn) {
      const p = c.pendingTurn;
      const when = p.takesEffectAt ?? next;
      const named = p.loudness === 'silent' ? 'silent' : `announced${p.showFrom ? ', naming the old class' : ''}${p.showTo ? ', naming the new class' : ''}`;
      return (
        <div className="kb-roster-pending">
          <p className="kb-turn-pending"><b>Turn waiting</b>: to {className(p.class)}, {named}.</p>
          <p className="kb-roster-line kb-turn-when">Takes effect at the next settlement{when ? `, ${dayAndTime(when)}` : ''}.</p>
          <p className="kb-roster-line kb-turn-note">If the settlement is due, a reveal waits until it has run.</p>
          <ButtonRow>
            <GlassButton data-kb-return="" aria-label={`Change ${c.name}'s Turn`} onClick={() => show({ kind: 'turn', id: c.id })}>Change</GlassButton>
            <GlassButton aria-label={`Announce ${c.name}'s Turn`} onClick={() => show({ kind: 'announce', id: c.id })}>Announce</GlassButton>
            <GlassButton aria-label={`Withdraw ${c.name}'s Turn`} busy={busy === c.id} onClick={() => void withdraw(c)}>Withdraw</GlassButton>
          </ButtonRow>
          {dialog?.id !== c.id && problem?.id === c.id && !problem.pip && <RefusalLine className="kb-notice" data-kb-tone="refusal">{problem.text}</RefusalLine>}
        </div>
      );
    }
    if (c.turnOpensAt) {
      return (
        <>
          {/* The date it opens is the button's; how far off it is, its description's, with the line's why. */}
          <GlassButton kind="primary" data-kb-return="" disabled aria-label={`Turn ${c.name}`} aria-describedby={`turn-soon-${c.id} turn-when-${c.id}`}>Turn · opens {shortDate(c.turnOpensAt)}</GlassButton>
          <span id={`turn-soon-${c.id}`} className="kb-visually-hidden">Opens {inDays(c.turnOpensAt, api.now())}.</span>
          <p id={`turn-when-${c.id}`} className="kb-roster-line kb-turn-when">
            A character can Turn once every {spanWords(settings.turnCooldown).replace(/^1 /u, '')}. {c.name} last Turned at the {shortDate(c.classSince)} settlement.
          </p>
        </>
      );
    }
    return <GlassButton kind="primary" data-kb-return="" aria-label={`Turn ${c.name}`} onClick={() => show({ kind: 'turn', id: c.id })}>Turn…</GlassButton>;
  };

  const standingLine = (c: MyCharacter) => {
    if (c.debutedAt === null) return <>Not in the season yet.</>;
    const r = rankOf(c);
    if (!r) return <>No standing yet.</>;
    const face = faces.get(c.id);
    return (
      <>
        {r.rank.name} · <span className="kb-num">{figure(r.standing)}</span> this season{' '}
        <Pips ranks={instance.ranks.length} index={r.index} name={r.rank.name} style={ui.pips?.[face?.pipStyle ?? 'default'] ?? ui.pips?.default} />
      </>
    );
  };

  const panel = (c: MyCharacter) => {
    const face = faces.get(c.id);
    const playing = c.debutedAt !== null && c.retiredAt === null;
    const waiting = waits(c);
    const live = playing && !waiting;
    const posts = page.counts[c.id]?.posts ?? null;
    const before = was.get(c.id);
    return (
      <Leaving key={c.id} tag={MotionPanel} custom={dir} {...swap(feel)} id={carouselPanelId(rosterId)} role="tabpanel" className="kb-roster-panel" aria-labelledby={`${carouselTabId(rosterId, c.id)}-name`} data-kb-character={c.id}>
        <div className="kb-roster-panel-head">
          <p className="kb-roster-selected">Selected</p>
          <h2 className="kb-roster-panel-name kb-glass-display">{c.name}</h2>
          {face?.title && <p className="kb-roster-line kb-character-sub">{face.title}</p>}
        </div>
        <BanNote c={c} others={mine.filter((o) => o.id !== c.id)} />
        <Stats className="kb-roster-facts">
          <Stat
            label="Class"
            value={(
              <>
                <Tag tone={{ class: c.class }}>{className(c.class)}</Tag>{' '}
                {c.debutedAt === null ? `(chosen when ${words(c.pronouns).they} ${words(c.pronouns).was} made)` : `since ${shortDate(c.classSince)}`}{' '}
                {c.classShownAt !== null
                  ? <span className="kb-roster-secret" tabIndex={-1} data-kb-revealed=""><SecretLock open />Revealed</span>
                  : <span className="kb-roster-secret"><SecretLock />Secret<span className="kb-visually-hidden">: no other player sees this</span></span>}
              </>
            )}
          />
          {before && <Stat label="Was" value={`${className(before)}, announced publicly`} />}
          <Stat label="Rank" value={standingLine(c)} />
          {player.wallet && <Stat label="Wallet" value={<><span className="kb-num">{figure(player.wallet.balance)}</span> of {figure(player.wallet.cap)}</>} />}
          {playing && face?.joined && <Stat label="Posts" value={<>{posts === null ? '' : <><span className="kb-num">{posts}</span> · </>}joined {monthYear(face.joined)}</>} />}
        </Stats>
        {live && face && (
          <label className="kb-roster-pip kb-glass-stat-row">
            Pip style
            <select
              className="kb-glass-select"
              value={savingPip?.id === c.id ? savingPip.style : face.pipStyle}
              aria-disabled={savingPip?.id === c.id || undefined}
              onChange={(e) => void pipStyle(face, e.target.value)}
            >
              {instance.pipStyles.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
          </label>
        )}
        {live && (
          <>
            <label className="kb-roster-pip kb-glass-stat-row">
              Online status
              <select
                className="kb-glass-select"
                value={(savingHidden?.id === c.id ? savingHidden.hidden : c.presenceHidden) ? 'hidden' : 'shown'}
                aria-disabled={savingHidden?.id === c.id || undefined}
                aria-describedby={`presence-help-${c.id}`}
                onChange={(e) => void presenceHidden(c, e.target.value === 'hidden')}
              >
                <option value="shown">Shown online</option>
                <option value="hidden">Hidden</option>
              </select>
            </label>
            <p id={`presence-help-${c.id}`} className="kb-roster-line">A hidden character isn't listed in Who is online or Users browsing. While you post as {words(c.pronouns).them}, no other player sees {words(c.pronouns).them} there.</p>
          </>
        )}
        {problem?.id === c.id && problem.pip && <RefusalLine className="kb-notice" data-kb-tone="refusal">{problem.text}</RefusalLine>}
        <div className="kb-roster-actions">
          {/* A waiting character has no Turn to ask for; one already announced still stands, and is still said. */}
          {(!waiting || c.pendingTurn?.announced) && turnCell(c)}
          {waiting && <PoundCell c={c} busy={busy === c.id} refusal={dialog?.id !== c.id && problem?.id === c.id && !problem.pip ? problem.text : null} onTakeBack={() => void takeBack(c)} />}
          {live && <GlassButton to="/characters/edit" state={{ character: c.id }} aria-label="Edit profile">Edit profile</GlassButton>}
          {live && <GlassButton to="/wardrobe" state={{ character: c.id }} aria-label={`Dress up ${c.name}`}>Dress up</GlassButton>}
          {/* Its own tab of My log, chosen by the navigation's state and never the address (engine/ui/log/Log.tsx), as the Roster board draws the link. */}
          <GlassButton to="/log" state={{ character: c.id }} data-kb-return={poundLit() ? '' : undefined}>{c.name}'s log</GlassButton>
          {live && c.classShownAt === null && <GlassButton aria-label={`Reveal ${c.name}'s class`} onClick={() => show({ kind: 'reveal', id: c.id })}>Reveal…</GlassButton>}
          {live && poundLit() && <GiveUpControl c={c} onOpen={() => show({ kind: 'giveUp', id: c.id })} />}
        </div>
        <p className="kb-roster-line kb-roster-most">{per} characters at most. {poundLit() ? 'Giving one up frees its slot' : 'To free a slot, ask an admin to retire one'}; every Act it made stays on the board.</p>
      </Leaving>
    );
  };

  return (
    <div className="kb-characters" ref={root}>
      <PageHead title="Your characters" count={`(${active.length} of ${per})`} lead="This page is out of character, and no other player can see it. Classes are shown here and nowhere else unless you reveal them." />
      <div role="status" className="kb-flash">{flash && <CalmRegion as="p" className="kb-notice">{flash}</CalmRegion>}</div>

      {/* A refusal about a character the read after it no longer holds (adopted meanwhile) has no panel to stand in. */}
      {problem && !mine.some((c) => c.id === problem.id) && <RefusalLine className="kb-notice" data-kb-tone="refusal">{problem.text}</RefusalLine>}

      {mine.length === 0 && <CalmRegion as="p" className="kb-characters-empty">You have no characters yet. <GlassLink to="/characters/new">Make one</GlassLink> to start playing.</CalmRegion>}

      <div className="kb-roster-layout">
          <Carousel
            role="tablist" id={rosterId} className="kb-roster-carousel"
            label={`Roster, ${active.length} of ${per} slots used`}
            items={mine.map((c) => ({ key: c.id, c }))} value={selected?.id ?? null} onChange={setPicked}
            renderItem={({ c }, { props }) => {
              const r = rankOf(c);
              /* The tab's name is its words, as drawn (a name that left out visible words would fail WCAG 2.5.3); its panel is named by the character's name alone, inside it. */
              return (
                <button key={c.id} type="button" {...props} className="kb-roster-card kb-glass-lit-host" data-kb-enter="pane">
                  <RosterPortrait c={c} face={faces.get(c.id)} />
                  {/* What lights is the name plate, never the art (the design's section 8): `kb-roster-hit` is the plate's reach over the whole card, so a pointer anywhere on the card lights it. */}
                  <span className="kb-roster-plate kb-glass-lit">
                    <span className="kb-roster-hit" aria-hidden="true" />
                    <span id={`${carouselTabId(rosterId, c.id)}-name`} className="kb-roster-name kb-glass-display" data-kb-enter="heading">{c.name}</span>
                    <span className="kb-roster-more">
                      <span className="kb-roster-class">
                        <Tag tone={{ class: c.class }}>{className(c.class)}</Tag>
                        {r && <span className="kb-roster-rank" data-testid="kb-roster-rank" data-kb-enter="text">{r.rank.name}</span>}
                      </span>
                      <BanLine c={c} />
                      {cardTurn(c)}
                    </span>
                  </span>
                </button>
              );
            }}
            after={open > 0 ? (
              <div className="kb-roster-new" data-kb-enter="pane">
                {/* The slot's resting face, a control's frosted pane under its dashed gold border; the link above it is what lights, in gold. */}
                <Pane kind="control" cut="none" className="kb-roster-new-face" aria-hidden="true" data-kb-enter="none" />
                <GlassLink to="/characters/new" className="kb-roster-new-link kb-glass-lit" data-kb-tone="ready">
                  <svg aria-hidden="true" width="44" height="44" viewBox="0 0 44 44"><path d="M22 6 V38 M6 22 H38" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
                  <span className="kb-glass-display">New character</span>
                </GlassLink>
                <span className="kb-roster-slots">You have {open} open {open === 1 ? 'slot' : 'slots'}.</span>
              </div>
            ) : undefined}
          />
        <AnimatePresence initial={false} custom={dir}>
          {selected && panel(selected)}
        </AnimatePresence>
          {open === 0 && (
            <CalmRegion as="p" className="kb-characters-new">
              {fullRosterWords(active.length, per, true)}
            </CalmRegion>
          )}
      </div>

      <Layers>
      {dialog && target && dialog.kind === 'announce' && <TurnDialog key={`announce-${opening}`} announce character={target} face={faces.get(target.id)} standing={standings[target.id]} nextSettlement={next} onClose={() => { if (opening === current.current) setDialog(null); }} onDone={(m) => done(m, opening)} returnFocusTo={returnTo(target.id)} />}
      {dialog && target && dialog.kind === 'turn' && <TurnDialog key={`turn-${opening}`} character={target} face={faces.get(target.id)} standing={standings[target.id]} nextSettlement={next} onClose={() => { if (opening === current.current) setDialog(null); }} onDone={(m) => done(m, opening)} returnFocusTo={returnTo(target.id)} />}
      {dialog && target && dialog.kind === 'giveUp' && <GiveUpDialog key={`giveup-${opening}`} character={target} onClose={() => { if (opening === current.current) { setProblem(null); setDialog(null); } }} onDone={(m) => done(m, opening)} onRefused={(text) => { setProblem({ id: target.id, text }); setRefocus({ id: target.id, was: page }); reload(); }} returnFocusTo={() => document.querySelector<HTMLElement>(`[data-kb-character="${target.id}"] [data-kb-giveup]`) ?? returnTo(target.id)()} />}
      {dialog && target && dialog.kind === 'reveal' && <RevealOverlay key={`reveal-${opening}`} kicker="My characters › Reveal" character={target} at={thread} onClose={() => { if (opening === current.current) setDialog(null); }} onDone={(message) => { if (opening === current.current) { setFlash(message); reload(); } }} returnFocusTo={() => document.querySelector<HTMLElement>(`[data-kb-character="${target.id}"] [data-kb-revealed]`) ?? returnTo(target.id)()} />}
      </Layers>
    </div>
  );
}
