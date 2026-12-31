/**
 * Rankings, as the glass draws it (the web plan's glass amendment to Task 10; the glass plan,
 * section 8): the season's public standings in their order, each with its place, its rank and its
 * standing; the player's own characters lit (a neon bar and a wash, and "Yours" to a screen reader) and shown with their classes in their own
 * colors, from the player's own rows; and another character's class only as its player made it
 * public (`class_reveals`), with its date, and none once an announced Turn came after it. A
 * character with no reveal shows no class. Nothing else about anyone's class is read here.
 *
 * Each row's name has its character's face before it (`ListWho`; the list faces design,
 * docs/plans/2026-12-17-list-faces-design.md): the avatar the character has now, or the first
 * letter of the name the row shows, which in a finished season is the name frozen at its end. Its
 * neon edge marks the player's own rows, as their bar and wash do, from the same rows.
 *
 * A character waiting in the Pound is marked "In the Pound" on its row (the standings' own `inPound`); a class revealed before an adoption
 * (`placements`) is not shown.
 *
 * `Rankings` is the view: it is handed what `standingsPage`, `classReveals`, `placements` and `turnsAnnounced`
 * return and the player's own rows (`myCharacters`), and draws them. Its order is the standings'
 * order, whoever is signed in; the marks and the classes of the player's own rows are drawn on the
 * player's own screen only. No board draws Rankings, so its look is the glass plan's description,
 * drawn first as a story for the owner (Rankings.board.stories.tsx) and approved (issue #50): the
 * heading as the Settings board sets its own, and a table set as the Log board's. The page shell
 * and the menu bar are the route's (web/src/App.tsx puts it in `Page`).
 *
 * On the parts (the glass look plan, Task 9): the table stands in a `Pane`, a class is a `Tag`, and each row's link is the lit state's
 * (`kb-glass-lit`) with a hit area that is the whole row, so a row under the pointer or the keys is lit across its width (rankings.css). What a row
 * shows and carries is what it was: the lit state is the same for every row and the marks are the player's own, drawn from the player's own rows.
 *
 * `RankingsScreen` draws it on the season page (engine/ui/season/Season.tsx; /rankings goes there) from that page's document (`season_page`), fifty
 * to a page as the standings are. Every piece of the document is public and asked the same for every player: the page of standings, its count, the
 * season, and the reveals and announced Turns of the page's characters, the player's own among them, so the questions sent never say which rows are
 * the player's. What differs is the player's own rows (`usePlayer`), which only say what the player already knows; the last settlement is boot's.
 */
import { useEffect, useRef, type MouseEvent } from 'react';
import { rankIndex } from '../../rules/ranks.ts';
import { dayAndTime, figure } from '../characters/format.ts';
import { useKayfa } from '../context.tsx';
import type { ClassReveal, Placement, Id, MyCharacter, Season, SeasonFinished, SeasonPage, SeasonResultRow, Standing, TurnAnnounced } from '../data/api.ts';
import { ListWho } from '../glass/ListFace.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Tag } from '../glass/Tag.tsx';
import { shortDate } from '../postbit/dates.ts';
import { useBoot } from '../boot.tsx';
import { PageLinks } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { reveals as statements, type Statement } from '../postbit/reveals.ts';
import { Link, useLocation, useNavigate } from '../router.tsx';
import { finalClass } from '../reveal/statements.ts';
import { seasonAt } from '../season/address.ts';
import { WHERE } from '../where.ts';
import './rankings.css';
import { CalmRegion } from '../glass/Calm.tsx';

export interface RankingsProps {
  readonly season: Season | null;
  /** When the standings were last settled (`lastSettledAt`). */
  readonly settledAt: string | null;
  /** A page of the season's standings, in their order (`standingsPage`). */
  readonly standings: readonly Standing[];
  /** The public statements of class for the characters on the page (`classReveals`). */
  readonly reveals: readonly ClassReveal[];
  /** The announced Turns of the characters on the page (`turnsAnnounced`), which make a reveal out of date. */
  readonly turns: readonly TurnAnnounced[];
  /** The adoptions out of the Pound of the characters on the page (`placements`), which make a reveal out of date. */
  readonly placements: readonly Placement[];
  /** The player's own characters (`myCharacters`): the rows lit as the player's own, with their classes. */
  readonly mine: readonly MyCharacter[];
  /** How many characters are ranked in all (`standingsCount`); the page's own rows when left out. */
  readonly total?: number;
  /** Which page of the standings this is, from 1, and its address; one page when left out. */
  readonly page?: number;
  readonly href?: (page: number) => string;
  /** The seasons whose results have landed (`finishedSeasons`), newest first: with any, the page offers the season choice. */
  readonly seasons?: readonly SeasonFinished[];
  /** A finished season's final table, drawn in place of the standings (`resultsPage`); `highlight` is the character whose row opens marked, `absent` that the linked character has no row that season. */
  readonly final?: { readonly season: SeasonFinished; readonly rows: readonly SeasonResultRow[]; readonly highlight: Id | null; readonly absent?: boolean } | null;
  /** Drawn inside the season page, whose heading and tabs are above: the table and the pager are as ever, the heading is left out. */
  readonly embedded?: boolean;
}

/** Fifty to a page: a page of the ranking costs a page, however many characters have debuted (the board's standings page, retired with the season page, read fifty as well). */
export const PER_PAGE = 50;
export const rankingsPage = (page: number) => (page === 1 ? '/rankings' : `/rankings?page=${page}`);

/** A class's tag (`Tag`), in the class's own fill and ink: filled for the player's own, outlined (rankings.css) for a public reveal, which is what a class said in public is wherever it is drawn (the season's news too, engine/ui/season/Season.tsx). */
export function ClassChip({ cls, name, kind = 'revealed' }: { readonly cls: string; readonly name: string; readonly kind?: 'own' | 'revealed' }) {
  return <Tag tone={{ class: cls }} {...(kind === 'revealed' ? { className: 'kb-rankings-revealed' } : {})}>{name}</Tag>;
}

/** The player's own, said to a screen reader: in sight the row is lit instead (its bar and its wash), so a badge is always a class (the season's news too, engine/ui/season/Season.tsx). */
export function Yours() {
  return <span className="kb-visually-hidden">Yours</span>;
}

function ClassCell({ own, stated, className }: { readonly own: MyCharacter | undefined; readonly stated: Statement | undefined; readonly className: (key: string) => string }) {
  if (own) return <ClassChip cls={own.class} name={className(own.class)} kind="own" />;
  if (!stated?.revealed) {
    return <><span aria-hidden="true" className="kb-rankings-none">—</span><span className="kb-visually-hidden">Not revealed</span></>;
  }
  return (
    <span className="kb-rankings-stated">
      <ClassChip cls={stated.revealed.class} name={className(stated.revealed.class)} kind="revealed" />
      <span className="kb-rankings-when">Revealed {shortDate(stated.revealed.at)}</span>
    </span>
  );
}

/** What a finished season's player made public of a character's class that season, drawn as the live table draws a reveal: a Turn announced after it clears it. */
function FinalClassCell({ shown, className }: { readonly shown: SeasonResultRow['shown']; readonly className: (key: string) => string }) {
  const f = finalClass(shown);
  if (!f) return <><span aria-hidden="true" className="kb-rankings-none">—</span><span className="kb-visually-hidden">Not revealed</span></>;
  return (
    <span className="kb-rankings-stated">
      <ClassChip cls={f.cls} name={className(f.cls)} kind="revealed" />
      <span className="kb-rankings-when">Revealed {shortDate(f.at)}</span>
    </span>
  );
}

/**
 * A press on a row opens its character where the name's link is not what was pressed (#1496: the name is the link, and the row's other
 * cells are text a reader can select and copy). It is the link's own click, so the move is the link's: the same navigation, and the
 * same wait shown. It does not answer a press that ends a text selection in the row (a drag across its cells), a modifier-click or
 * another button (the browser's, and only the link offers them), or a press on something that answers for itself. The keyboard is
 * unchanged: the link is the row's one tab stop, and the row is no new one.
 */
function openFromRow(e: MouseEvent<HTMLTableRowElement>) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (e.target instanceof Element && e.target.closest('a, button, input, select, textarea, label')) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(e.currentTarget)) return;
  e.currentTarget.querySelector<HTMLAnchorElement>('a.kb-rankings-link')?.click();
}

/** A row's place: its number, or a dash read as "Unplaced" where it stands at 0 or below (#492), as the class column reads "Not revealed". */
function PlaceCell({ place }: { readonly place: number | null }) {
  if (place !== null) return <>{place}</>;
  return <><span aria-hidden="true" className="kb-rankings-none">—</span><span className="kb-visually-hidden">Unplaced</span></>;
}

/** The season choice: "Season 4 (now)", then each finished season. It leaves the page by replacing it, as the tabs do. */
function SeasonChoice({ now, seasons, chosen }: { readonly now: Season | null; readonly seasons: readonly SeasonFinished[]; readonly chosen: number | null }) {
  const navigate = useNavigate();
  const past = seasons.filter((f) => f.number !== now?.number);
  return (
    <label className="kb-glass-field kb-rankings-choice">
      <span>Season</span>
      <select
        className="kb-glass-select" value={chosen === null ? '' : String(chosen)}
        onChange={(e) => navigate(seasonAt('rankings', 1, e.target.value === '' ? undefined : Number(e.target.value)), { replace: true })}
      >
        <option value="">{now ? `Season ${now.number} (now)` : 'This season'}</option>
        {past.map((f) => <option key={f.number} value={String(f.number)}>{`Season ${f.number}`}</option>)}
      </select>
    </label>
  );
}

export function Rankings({ season, settledAt, standings, reveals, turns, placements, mine, total = standings.length, page = 1, href = rankingsPage, embedded = false, seasons = [], final = null }: RankingsProps) {
  const { instance } = useKayfa();
  const { restored } = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const highlighted = final !== null && 'rows' in final ? final.highlight : null;
  const finalSeason = final?.season.number;
  /* The linked row is brought into view when the table first has it, and again only when the highlight, the page or the season changes (`final` is rebuilt on every render, so it is not a dependency: a re-scroll would make the row jump). Reached by Back or Forward the page is left where it was read, which the router brings back (#2931). jsdom has no scrollIntoView. */
  useEffect(() => {
    if (highlighted === null || restored !== undefined) return;
    const row = root.current?.querySelector('tr[data-kb-highlight]');
    if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center' });
    // `restored` is left out on purpose: it says how the page was reached, and a change of it alone is no reason to scroll.
  }, [highlighted, page, finalSeason]);
  const className = (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
  const own = new Map(mine.map((c) => [c.id, c]));
  const stated = statements(reveals, turns, placements);
  const done = final !== null && 'rows' in final ? final : null;
  const rows: readonly (Standing | SeasonResultRow)[] = done ? done.rows : standings;
  const count = done ? done.season.characters : total;
  const pages = Math.max(1, Math.ceil(count / PER_PAGE));
  const lead = final === null
    ? <>{season ? `Season ${season.number}` : 'This season'}{' · '}{settledAt ? `Settled ${dayAndTime(settledAt)}` : 'Nothing settled yet'}</>
    : `Season ${final.season.number} · Final standings · Ended ${shortDate(final.season.endsAt)}`;
  const chosen = done ? done.season.number : null;
  const choice = seasons.length > 0 ? <SeasonChoice now={season} seasons={seasons} chosen={chosen} /> : null;
  return (
    <div className="kb-rankings" ref={root}>
      {embedded
        ? (
          <div className="kb-rankings-bar">
            <CalmRegion as="p" className="kb-rankings-season">{lead}</CalmRegion>
            {choice}
          </div>
        )
        : (
          <>
            <PageHead title="Rankings" lead={<>{lead}</>} />
            {choice}
          </>
        )}
      <p role="status" className="kb-visually-hidden">{done ? `Showing Season ${done.season.number}'s final standings.` : final === null && season ? `Showing Season ${season.number}'s standings.` : ''}</p>
      <div className="kb-rankings-area">
      <CalmRegion as="p" className="kb-rankings-lead">
        {done
          ? 'The final standings, as the season ended. A character that finished at 0 Aura or below takes no place. Your own characters are marked. A class shows only once its player had revealed it that season.'
          : <>The season's standings, as the last settlement left them. A character at 0 Aura or below takes no place. Your own characters are marked, with their classes, which
            no other player sees here. Anyone else's class shows only once its player has revealed it.</>}
      </CalmRegion>
      {rows.length === 0
        ? <CalmRegion as="p" className="kb-rankings-empty">{count === 0 && done === null ? 'No characters yet. A new character shows here as soon as it is made.' : 'Nothing on this page.'}</CalmRegion>
        : (
          <>
          {done?.absent && <CalmRegion as="p" className="kb-rankings-empty">{`That character has no row in Season ${done.season.number}'s final standings.`}</CalmRegion>}
          <Pane className="kb-rankings-board">
            <table className="kb-rankings-table" role="table">
              <caption className="kb-visually-hidden">{done ? `Season ${done.season.number} final standings` : season ? `Season ${season.number} rankings` : 'Rankings'}, highest standing first</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader" className="kb-rankings-place">Place</th>
                  <th scope="col" role="columnheader">Character</th>
                  <th scope="col" role="columnheader">Rank</th>
                  <th scope="col" role="columnheader" className="kb-rankings-num">Standing</th>
                  <th scope="col" role="columnheader">Class</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {rows.map((s) => {
                  const mineHere = own.get(s.character);
                  const rank = instance.ranks[rankIndex(instance.ranks, s.standing)]?.name ?? '';
                  const marked = done !== null && done.highlight === s.character;
                  return (
                    <tr key={s.character} role="row" onClick={openFromRow} data-kb-lit-host="" data-kb-own={mineHere ? '' : undefined} data-kb-highlight={marked ? '' : undefined} aria-current={marked ? 'true' : undefined}>
                      <td role="cell" className="kb-rankings-place kb-num"><PlaceCell place={s.place} /></td>
                      <th scope="row" role="rowheader" className="kb-rankings-name">
                        <ListWho src={s.face} name={s.name} own={mineHere !== undefined}>
                          <Link className="kb-glass-lit kb-rankings-link" to={`/c/${encodeURIComponent(s.character)}`}>{s.name}</Link>
                        </ListWho>
                        {marked && <span className="kb-visually-hidden"> (the character you followed)</span>}
                        {mineHere && <> <Yours /></>}
                        {'inPound' in s && s.inPound && <> <Tag tone="outline" className="kb-rankings-pound">In the Pound</Tag></>}
                      </th>
                      <td role="cell" className="kb-rankings-rank">{rank}</td>
                      <td role="cell" className="kb-rankings-num kb-rankings-standing kb-num" data-kb-enter="figure">{figure(s.standing)}</td>
                      <td role="cell" className="kb-rankings-cls">
                        {'shown' in s ? <FinalClassCell shown={s.shown} className={className} /> : <ClassCell own={mineHere} stated={stated.get(s.character)} className={className} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Pane>
          </>
        )}
      {(pages > 1 || page > pages) && (
        <CalmRegion className="kb-rankings-pages">
          <PageLinks label="Pages of the rankings" page={page} pages={pages} href={href} />
        </CalmRegion>
      )}
      </div>
    </div>
  );
}

/** The part of the season page's document the Rankings tab draws. */
export type RankingsDoc = Extract<SeasonPage, { readonly tab: 'standings' | 'results' }>;

/**
 * Rankings on the season page (`embedded`), drawn from the season page's document (the glass-load plan, Task 11): whole on the first frame.
 * The pager's links are the season page's (`href`), and so is the season choice: each is a navigation to another address, which is another
 * document. `season` names a finished season whose final table the document holds in place of today's standings, and `character` the row
 * it opened at, highlighted. The player's own rows are the player's (`usePlayer`) and the last settlement is boot's.
 */
export function RankingsScreen({ doc, embedded = false, href = rankingsPage, season, character }: {
  readonly doc: RankingsDoc;
  readonly embedded?: boolean;
  readonly href?: (page: number) => string;
  readonly season?: number;
  readonly character?: Id;
}) {
  const boot = useBoot();
  const { characters: mine } = usePlayer();
  if (doc.tab === 'standings') {
    return <Rankings season={doc.season} settledAt={boot?.lastSettledAt ?? null} standings={doc.standings} total={doc.size} reveals={doc.reveals} turns={doc.turns} placements={doc.placements} mine={mine} seasons={doc.finished} page={doc.page} href={href} embedded={embedded} />;
  }
  const ended = doc.finished.find((f) => f.number === season);
  /* The document is of a finished season, so the season is there: a season that is not is a document the server does not answer (the router's "can't be found"). */
  if (!ended) return null;
  const final = { season: ended, rows: doc.results, highlight: character ?? null, absent: character !== undefined && doc.place === null };
  return <Rankings season={doc.season} settledAt={null} standings={[]} reveals={[]} turns={[]} placements={[]} mine={mine} seasons={doc.finished} final={final} page={doc.page} href={href} embedded={embedded} />;
}
