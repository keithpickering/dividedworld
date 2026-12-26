/**
 * The Pound, a glass page at /pound under the menu's Characters (the Pound plan, Task 14): who waits for a new player, newest first, and a button to write a letter for one. Plain glass,
 * out of character.
 *
 * "A response never proves a private fact": the list is the same for every account, and each row is drawn from that list alone. No row says how many letters its file has, whose the
 * character was, that it was the reader's, or that the reader has written to it. A file says only that it is open, full or closed, and when it closes; a closing time that passes while the
 * page is open is said by itself (useAhead), and the button goes with it.
 *
 * Each name has its character's face before it, as the glass's lists draw them, never edged as the reader's own. The faces are read apart from the rows, by the public lookup, for the
 * ids of the page just read: nothing waits on them, and one that fails or has not landed leaves the first letter in the picture's box.
 *
 * The list is read a page at a time by the server's cursor ("More"), never all of it. When the letter's dialog closes, the one page its row was on is read again, so a letter sent, a file
 * that filled or a character that left meanwhile shows true. That read changes the rows the page has and adds none: a character given up since would push another past the page's end,
 * which the next page no longer holds. Where that would leave no row at all while someone may be waiting, what the read found is the list.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dayAndTime, figure } from '../characters/format.ts';
import { useAhead } from '../composer/until.ts';
import { useKayfa } from '../context.tsx';
import type { Id, PoundCursor, PoundMask, PoundPage } from '../data/api.ts';
import { GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { GlassLink } from '../glass/Link.tsx';
import { ListWho } from '../glass/ListFace.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import type { PoundDoc } from '../glass-docs.ts';
import { SignInPrompt } from '../mini.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { PageTitle } from '../title.ts';
import { Letter } from './Letter.tsx';
import './pound.css';

const TITLE = 'The Pound';
const OPEN = 'Characters whose players gave them up wait here for someone new. Write a letter to ask for one.';
const CLOSED = 'The Pound is closed right now. No letters can be sent.';
const UNREAD = "That didn't load.";

/** One page as it was read, and the cursor that began it. */
interface Block { readonly start: PoundCursor | null; readonly masks: readonly PoundMask[] }

/** The list as the page has it; `blocks` is null where the first read failed. */
interface View { readonly doc: PoundDoc; readonly blocks: readonly Block[] | null; readonly next: PoundCursor | null; readonly loading: boolean; readonly failed: boolean }

const listOf = (page: PoundPage | null) => ({ blocks: page === null ? null : [{ start: null, masks: page.masks }], next: page?.next ?? null });
const fresh = (doc: PoundDoc): View => ({ doc, ...listOf(doc.page), loading: false, failed: false });

/* Each page is read from past the last, and `more` adds one only where the list still ends where it asked from, so no row is in two. */
const rowsOf = (blocks: readonly Block[] | null): readonly PoundMask[] => blocks?.flatMap((x) => x.masks) ?? [];

/** The microseconds of a time past its millisecond, which a Date drops and the server orders by. */
const past = (at: string) => Number((/\.(\d+)/u.exec(at)?.[1] ?? '').slice(3, 6).padEnd(3, '0'));

/** Whether `m` stands after `last` in the server's order, newest first and then by id. */
function after(m: PoundMask, last: PoundCursor): boolean {
  const by = Date.parse(m.since) - Date.parse(last.at) || past(m.since) - past(last.at);
  return by < 0 || (by === 0 && m.id < last.id);
}

/** A page's rows as a second read of it finds them. A row the read should have held and does not has left; one past its end is kept as it was. */
function reread(old: readonly PoundMask[], found: PoundPage): readonly PoundMask[] {
  const now = new Map(found.masks.map((m) => [m.id, m]));
  const last = found.masks.at(-1);
  return old.flatMap((m) => now.get(m.id) ?? (found.next !== null && last && after(m, { at: last.since, id: last.id }) ? m : []));
}

/** The blocks once the page that began at `start` was read again. */
const rereadAt = (blocks: readonly Block[], start: PoundCursor | null, found: PoundPage): readonly Block[] => blocks.map((b) => (b.start === start ? { start, masks: reread(b.masks, found) } : b));

/** The list after that read; where it is to be taken whole, or would leave no row, what was found and nothing else. */
function merged(v: View, start: PoundCursor | null, found: PoundPage, whole: boolean): View {
  /* A document read under the dialog that failed left no list to change. */
  const blocks = rereadAt(v.blocks ?? [], start, found);
  if (whole || rowsOf(blocks).length === 0) return { ...v, blocks: [{ start, masks: found.masks }], next: found.next };
  /* Rows that left can draw ones from past the last page into the read. They are not added here, so More still offers them. */
  const ends = v.blocks!.at(-1)?.start === start && found.next === null && !found.masks.some((m) => v.next !== null && after(m, v.next));
  return { ...v, blocks, next: ends ? null : v.next };
}

const linkIn = (list: HTMLElement | null, id: Id) => list?.querySelector<HTMLElement>(`[data-kb-mask="${CSS.escape(id)}"] a`) ?? null;

/** A row's button, which hands its focus on where it goes while focused (its file filled or closed), never to the page. */
function Write({ name, onWrite, onGone }: { readonly name: string; readonly onWrite: () => void; readonly onGone: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  /* A layout effect's cleanup runs while the button is still on the page, so whether it has focus can still be asked. */
  useLayoutEffect(() => {
    const el = button.current;
    return () => { if (el !== null && document.activeElement === el) gone.current(); };
  }, []);
  return <GlassButton ref={button} className="kb-pound-write" aria-label={`Write a letter for ${name}`} onClick={onWrite}>Write a letter</GlassButton>;
}

function Row({ mask, face, open, onWrite }: { readonly mask: PoundMask; readonly face: string | null; readonly open: boolean; readonly onWrite: () => void }) {
  const link = useRef<HTMLSpanElement>(null);
  const ahead = useAhead(mask.file?.closesAt);
  const file = mask.file;
  const closes = file === null ? null : <time dateTime={file.closesAt}>{dayAndTime(file.closesAt)}</time>;
  return (
    <Pane as="li" cut="panel" className="kb-pound-row" data-kb-mask={mask.id}>
      <div className="kb-pound-who">
        <h2 className="kb-pound-name"><ListWho src={face} name={mask.name} own={false}><span ref={link}><GlassLink to={`/c/${mask.id}`}>{mask.name}</GlassLink></span></ListWho></h2>
        {mask.tagline !== '' && <p className="kb-pound-tagline">{mask.tagline}</p>}
        <p className="kb-pound-facts">
          <span>Standing {figure(mask.standing)}</span>{' '}
          <span>Waiting since <time dateTime={mask.since}>{dayAndTime(mask.since)}</time></span>
        </p>
        <p className="kb-pound-file">
          {file === null ? 'No letters yet'
            /* With The System off nobody rules: the file closes unruled and its letters are refunded. */
            : !ahead ? (open ? 'This file has closed. The ruling is on its way.' : 'This file has closed.')
              : file.full ? <>This file is full. It closes {closes}.</>
                : <>A file is open. It closes {closes}.</>}
        </p>
      </div>
      {open && (file === null || (ahead && !file.full)) && <Write name={mask.name} onWrite={onWrite} onGone={() => link.current?.querySelector('a')?.focus()} />}
    </Pane>
  );
}

export function PoundScreen({ doc }: { readonly doc: ScreenDoc<PoundDoc> }) {
  if (isSignedOutDoc(doc)) return <div className="kb-pound"><CalmRegion className="kb-pound-none"><PageTitle page={TITLE} /><SignInPrompt /></CalmRegion></div>;
  return <PoundList doc={doc} />;
}

function PoundList({ doc }: { readonly doc: PoundDoc }) {
  const { api, settings } = useKayfa();
  const [view, setView] = useState<View>(() => fresh(doc));
  /* A new document (a reload the router made) starts the page over. */
  if (view.doc !== doc) setView(fresh(doc));
  /* The row whose letter is open, as it was when its button was pressed, so no read under the dialog changes what it says. */
  const [writing, setWriting] = useState<{ readonly mask: PoundMask; readonly start: PoundCursor | null } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const none = useRef<HTMLParagraphElement>(null);
  /* One generation for each page, by where it begins, so a newer read of it, a new document or an unmount drops an older one's answer. */
  const gens = useRef(new Map<string, number>());
  const life = useRef(0);
  useEffect(() => () => { life.current++; }, [doc]);
  const moreButton = useRef<HTMLButtonElement>(null);
  /* Where focus goes once the rows a read brought are drawn: a row's name, or the line above the list where no row is left (null). */
  const [focus, setFocus] = useState<{ readonly id: Id | null } | null>(null);
  useLayoutEffect(() => {
    if (focus === null) return;
    (focus.id === null ? none.current : linkIn(list.current, focus.id))?.focus();
    setFocus(null);
  }, [focus]);

  /* Each id's face, as the latest read that asked for it answered: an older one landing after it says nothing. */
  const [faces, setFaces] = useState<ReadonlyMap<Id, string | null>>(new Map());
  const asked = useRef(new Map<Id, object>());
  const readFaces = (masks: readonly PoundMask[]) => {
    if (masks.length === 0) return;
    const read = {};
    for (const m of masks) asked.current.set(m.id, read);
    void api.characters(masks.map((m) => m.id)).then(
      (found) => setFaces((had) => new Map([...had, ...found.filter((c) => asked.current.get(c.id) === read).map((c): [Id, string | null] => [c.id, c.avatarSquare])])),
      () => { /* the first letters stay */ },
    );
  };
  /* The page the document brought. */
  useEffect(() => {
    readFaces(doc.page?.masks ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each document
  }, [doc]);

  const rows = rowsOf(view.blocks);
  /* The list as last drawn, for a read that lands after a newer render than the one that asked for it. */
  const drawn = useRef(view);
  drawn.current = view;

  const bump = (from: PoundCursor | null) => {
    const key = from === null ? '' : `${from.at} ${from.id}`;
    const gen = (gens.current.get(key) ?? 0) + 1;
    gens.current.set(key, gen);
    return () => gens.current.get(key) === gen;
  };

  /** Reads the page after the last one, or the first where it was not read. The button is busy meanwhile, so no press asks twice. */
  const more = async () => {
    const from = view.blocks === null ? null : view.next;
    const mine = life.current;
    setView((v) => ({ ...v, loading: true }));
    try {
      const page = await api.poundPage(from);
      if (mine !== life.current) return;
      /* A re-read moved the list's end meanwhile, so this page no longer follows it. */
      if (drawn.current.next !== from) return setView((v) => ({ ...v, loading: false, failed: false }));
      /* The button goes with the last page. Focus that is still on it, or nowhere, goes to the first row it brought, or the last row where it brought none. */
      if (page.next === null && (document.activeElement === moreButton.current || document.activeElement === document.body)) {
        setFocus({ id: (page.masks[0] ?? rowsOf(drawn.current.blocks).at(-1))?.id ?? null });
      }
      setView((v) => ({ ...v, blocks: [...(v.blocks ?? []), { start: from, masks: page.masks }], next: page.next, loading: false, failed: false }));
      readFaces(page.masks);
    } catch {
      if (mine === life.current) setView((v) => ({ ...v, loading: false, failed: true }));
    }
  };

  /** Reads the page that began at `from` again, after its letter's dialog closed. A read that fails leaves the rows as they are. */
  const again = async (from: PoundCursor | null) => {
    const current = bump(from);
    const mine = life.current;
    let start = from;
    let whole = false;
    let found: PoundPage;
    try {
      found = await api.poundPage(from);
      /* A later page that would empty the list says nothing of those given up since, who are on the first. */
      if (from !== null && rowsOf(rereadAt(drawn.current.blocks ?? [], from, found)).length === 0) {
        start = null;
        whole = true;
        found = await api.poundPage(null);
      }
    } catch {
      return;
    }
    if (mine !== life.current || !current()) return;
    const was = rowsOf(drawn.current.blocks);
    const now = rowsOf(merged(drawn.current, start, found, whole).blocks);
    const held = document.activeElement?.closest<HTMLElement>('[data-kb-mask]')?.dataset.kbMask;
    setView((v) => merged(v, start, found, whole));
    readFaces(found.masks);
    /* The row with focus has left: focus goes to the row that took its place. */
    const at = was.findIndex((m) => m.id === held);
    const stays = (m: PoundMask) => now.some((x) => x.id === m.id);
    if (at < 0 || stays(was[at]!)) return;
    setFocus({ id: (was.slice(at + 1).find(stays) ?? was.slice(0, at).reverse().find(stays) ?? now[0])?.id ?? null });
  };

  /** A letter was taken: its row says a file is open now, whatever the read after it finds. */
  const sent = (id: Id, from: PoundCursor | null, closesAt: string) => {
    bump(from);
    setView((v) => ({ ...v, blocks: v.blocks?.map((b) => ({ ...b, masks: b.masks.map((m) => (m.id === id && m.file === null ? { ...m, file: { closesAt, full: false } } : m)) })) ?? null }));
  };

  const write = (mask: PoundMask) => setWriting({ mask, start: view.blocks?.find((b) => b.masks.some((m) => m.id === mask.id))?.start ?? null });
  /*
   * The page to read again, asked for from an effect and not the press: the dialog gives focus back as it closes (modal.tsx), and a read that answered before that would find focus
   * nowhere, then leave it on a button it is about to take away.
   */
  const [closed, setClosed] = useState<{ readonly start: PoundCursor | null } | null>(null);
  useEffect(() => {
    if (closed !== null) void again(closed.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each close, with the rows as that render has them
  }, [closed]);
  const close = () => {
    setClosed({ start: writing!.start });
    setWriting(null);
  };

  const unread = view.blocks === null;
  return (
    <div className="kb-pound">
      <PageHead title={TITLE} />
      <CalmRegion as="p" className="kb-pound-lead">{settings.systemEnabled ? OPEN : CLOSED}</CalmRegion>
      {rows.length === 0 && !unread && view.next === null && <CalmRegion className="kb-pound-none"><p ref={none} tabIndex={-1}>Nobody is waiting.</p></CalmRegion>}
      {rows.length > 0 && (
        <CalmRegion>
          <ul ref={list} className="kb-pound-list">
            {rows.map((m) => <Row key={m.id} mask={m} face={faces.get(m.id) ?? null} open={settings.systemEnabled} onWrite={() => write(m)} />)}
          </ul>
        </CalmRegion>
      )}
      {(unread || view.next !== null) && (
        <CalmRegion className="kb-pound-more">
          {/* Gone while the retry is out, so a second failure is said again. */}
          {!view.loading && (unread || view.failed) && <RefusalLine className="kb-pound-failure">{UNREAD}</RefusalLine>}
          {/* One button for More and for trying again, so focus stays on it through both. */}
          <GlassButton ref={moreButton} busy={view.loading} onClick={() => void more()}>{unread || view.failed ? 'Try again' : 'More'}</GlassButton>
        </CalmRegion>
      )}
      {writing !== null && (
        <Letter
          key={writing.mask.id} character={writing.mask.id} mask={writing.mask} onClose={close}
          onSent={(closesAt) => sent(writing.mask.id, writing.start, closesAt)}
          returnFocusTo={() => linkIn(list.current, writing.mask.id) ?? list.current?.querySelector<HTMLElement>('a') ?? none.current}
        />
      )}
    </div>
  );
}
