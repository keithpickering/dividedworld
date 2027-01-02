/**
 * The season page, at /season (the alerts plan, Task 8; the alerts design, sections 1, 4 and 7; board
 * docs/research/2026-11-02-alerts/04-season-news.html): Rankings grown into the season's page, with two tabs. Rankings is today's
 * `RankingsScreen`, drawn as it was (its heading and season line aside, which this page's heading and tabs replace). News is the season's
 * public record, newest first: the results (the top three with their final standings and what their players made public of their
 * classes, and a link to all of them), debuts, Turns, and the Boss arriving and leaving.
 *
 * Everything on the News tab is read from Acts already written (`api.seasonNews()`, supabase/migrations/0063_season_news.sql) and is the
 * same for every reader: no item says whose a character is. The player's own characters are marked "yours" here, by this screen, from
 * the player's own characters (`usePlayer`), as Rankings marks them: the row or the podium card is lit (`data-kb-own`, season.css), and "Yours" is a screen
 * reader's word, so a badge is always a class. Every name on the News tab has its character's face beside it
 * (engine/ui/glass/ListFace.tsx; the list faces plan, Task 5): the large one holds the left of a podium card, the line one stands before a debut's
 * or a Turn's name, and each is edged as the player's own by the same rows. The page is drawn from `season_page`'s document: a tab, a season, a
 * page of the rankings or the season choice is another address and so another load, with the tab pressed spinning (web/src/App.tsx). The glass describes the game; it never speaks as
 * The System or a Boss: the Boss's arrival quotes its first words, as words that are its, and links its post on the staff's board.
 *
 * The tabs are `Tabs` (engine/ui/glass/Tabs.tsx) as a tablist of links, `?tab=rankings|news` naming the open one (Rankings by default): the part
 * has the keys (Left and Right, Home and End, replacing the history entry as a press does), the open tab alone is in the tab order, and the open
 * panel is labelled by its tab. The standings stand in a `Pane` and a class is a `Tag` (engine/ui/rankings/Rankings.tsx).
 * `/rankings` and `/standings` open this page (web/src/App.tsx).
 */
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { dayAndTime, figure } from '../characters/format.ts';
import { useBoot } from '../boot.tsx';
import { useKayfa } from '../context.tsx';
import { SEASON_NEWS_PAGE, type Id, type MyCharacter, type Season, type SeasonNewsItem, type SeasonPage, type SeasonResult, type TallyName } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { ENTERING, useEnterAdded } from '../glass/enter.ts';
import { PageHead } from '../glass/PageHead.tsx';
import { PREPARED_FAILED } from '../glass/prepared.ts';
import { ListFace, ListWho } from '../glass/ListFace.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Tabs, tabsPanelId, tabsTabId } from '../glass/Tabs.tsx';
import { ScreenBody } from '../glass/ScreenBody.tsx';
import { SignInPrompt } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { ClassChip, RankingsScreen, Yours } from '../rankings/Rankings.tsx';
import { useLocation, useNavigation } from '../router.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { GlassLink } from '../glass/Link.tsx';
import { pageOf, threadHref } from '../thread/pages.ts';
import { finalClass } from '../reveal/statements.ts';
import { seasonAt, type SeasonTab } from './address.ts';
import './season.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { PageTitle } from '../title.ts';

export { seasonAt, type SeasonTab };
const TABS: readonly { readonly key: SeasonTab; readonly label: string }[] = [{ key: 'rankings', label: 'Rankings' }, { key: 'news', label: 'News' }];


/** A place in words, by the place itself (never the row's index): places are dense (#453), so a tie at first is two Firsts and the next row Second. */
const PLACES = ['First', 'Second', 'Third'];
const BBCODE = /\[\/?[a-z*]+(?:=[^\]]*)?\]/giu;
/** A post's first words for a quotation: its markup left out, cut where a long one runs on. */
export function firstWords(body: string, most = 280): string {
  const plain = body.replace(BBCODE, '').replace(/\s+/gu, ' ').trim();
  const chars = [...plain];
  return chars.length > most ? `${chars.slice(0, most).join('').trimEnd()}…` : plain;
}

export interface NewsProps {
  readonly items: readonly SeasonNewsItem[];
  /** The player's own characters (`myCharacters`): the ones marked "yours". */
  readonly mine: readonly MyCharacter[];
  readonly season: Season | null;
  /** Posts to a page, for the link to a Boss's post. */
  readonly perPage: number;
  readonly more: boolean;
  readonly onMore: () => void;
  /** True while the earlier page is out: the button is busy. */
  readonly busy?: boolean;
  /** The last press for an earlier page was refused. */
  readonly failed?: boolean;
  /** The element the rows are found in, for their entrance, and which rows are the ones a press added (`useEnterAdded`). */
  readonly scope?: RefObject<HTMLDivElement | null>;
  readonly entering?: (key: string) => true | undefined;
}

/**
 * What was said in public of a character's class, as the tags a row ends with: the old class, the new one, or both with an arrow between. The feed's sentences
 * hold no tag, so these line up at the right edge down the page (season.css). A Turn that gave its old class alone says "was" in sight, so the tag is
 * not read as the class now; the other joining words are a screen reader's, and
 * a debut's say what was announced then, not what the character is now.
 */
function ClassTags({ was, now, turned = false, className }: { readonly was: string | null; readonly now: string | null; readonly turned?: boolean; readonly className: (key: string) => string }) {
  if (was === null && now === null) return null;
  const hidden = (words: string) => <span className="kb-visually-hidden">{words}</span>;
  return (
    <span className="kb-season-tags">
      {was !== null && <>{turned && now === null ? <span> was{hidden(' a')} </span> : hidden(' was a ')}<ClassChip cls={was} name={className(was)} /></>}
      {was !== null && now !== null && <span aria-hidden="true" className="kb-season-to" />}
      {now !== null && <>{hidden(was !== null ? ', now a ' : turned ? ' is now a ' : ', announced as a ')}<ClassChip cls={now} name={className(now)} /></>}
    </span>
  );
}

/** What a result's player made public of its class that season: the last class it revealed, none where a Turn was announced after it. */
function stated(r: SeasonResult): { readonly cls: string } | null {
  const f = finalClass(r.shown);
  return f === null ? null : { cls: f.cls };
}

function Results({ item, own, className }: { readonly item: SeasonNewsItem; readonly own: ReadonlySet<Id>; readonly className: (key: string) => string }) {
  return (
    <>
      <h3>Season {item.season} results</h3>
      <p>The final standings, and the class each player made public that season.</p>
      {/* The podium is the placed masks alone (#492): a season where none finished above 0 gave no place. */}
      {item.top.length === 0 && <p>No character finished above 0 Aura, so none took a place.</p>}
      {item.top.length > 0 && (
        <ol className="kb-season-podium-list">
          {item.top.map((r) => {
            const s = stated(r);
            return (
              <Pane as="li" key={r.character} solid cut="dialog" className="kb-season-podium" {...(own.has(r.character) ? { 'data-kb-own': '' } : {})}>
                <ListFace size="card" src={r.face} name={r.name} own={own.has(r.character)} />
                <span className="kb-season-place">{PLACES[r.place - 1] ?? `Place ${r.place}`}</span>
                <b className="kb-season-name kb-glass-display-face"><GlassLink to={`/c/${encodeURIComponent(r.character)}`}>{r.name}</GlassLink></b>
                <span className="kb-season-standing" data-kb-enter="figure">
                  {figure(r.standing)}{s === null && ' · class not revealed'}
                </span>
                {s !== null && <ClassTags was={s.cls} now={null} className={className} />}
                {own.has(r.character) && <Yours />}
              </Pane>
            );
          })}
        </ol>
      )}
      <p><GlassLink className="kb-season-link" to={seasonAt('rankings', 1, item.season)}>{item.count !== null ? `All ${item.count} characters and their standings` : 'All the standings'}</GlassLink></p>
    </>
  );
}

/** What a Turn's announcement gave: the tags beside the name say which class, this says what kind of announcement it was. */
function turnWords(n: TallyName): string {
  if (n.class === null) return `${n.was !== null ? 'Announced with the old class.' : 'Announced.'} What ${n.name} is now isn’t being said.`;
  return n.was !== null ? 'Announced with the old class and the new one.' : 'Announced with the new class.';
}

/** `total` is how many the item stands for where `names` is only the first of them (a Roster Report entry lists 20 of however many Turns took effect); the rest are said as a count. */
function Names({ names, own, verb, className, total = names.length }: { readonly names: readonly TallyName[]; readonly own: ReadonlySet<Id>; readonly verb: 'debuted' | 'turned'; readonly className: (key: string) => string; readonly total?: number }) {
  const one = names.length === 1 && total <= 1 ? names[0]! : null;
  const turned = verb === 'turned';
  /* One character's row: the face and the name, then the class tags, which season.css sets at the right edge; the player's own is lit. It enters whole, as a sentence does, so its light comes in with its words. */
  const who = (n: TallyName) => ({
    className: 'kb-season-who',
    'data-kb-enter': 'text',
    ...(own.has(n.character) ? { 'data-kb-own': '' } : {}),
    children: (
      <>
        <ListWho src={n.face} name={n.name} own={own.has(n.character)}>
          <GlassLink className="kb-season-link" to={`/c/${encodeURIComponent(n.character)}`}>{n.name}</GlassLink>
        </ListWho>
        <ClassTags was={turned ? n.was : null} now={n.class} turned={turned} className={className} />
        {own.has(n.character) && <> <Yours /></>}
      </>
    ),
  });
  if (one) {
    return (
      <>
        <h3>{one.name} {verb}</h3>
        <p>{turned ? turnWords(one) : `A new character joins the board. ${one.class !== null ? 'The class is announced.' : 'The class stays a secret until the player says otherwise.'}`}</p>
        <div {...who(one)} />
      </>
    );
  }
  return (
    <>
      <h3>{Math.max(total, names.length)} characters {verb}</h3>
      <ul className="kb-season-names">
        {names.map((n) => (
          <li key={n.character} {...who(n)} />
        ))}
      </ul>
      {total > names.length && <p>and {total - names.length} more</p>}
    </>
  );
}

/** A Roster Report entry that named Turns taking effect: the Turns as a tally lists them, and a link to the entry's first post, where the whole report is. */
function RosterTurns({ item, own, className, perPage }: { readonly item: SeasonNewsItem; readonly own: ReadonlySet<Id>; readonly className: (key: string) => string; readonly perPage: number }) {
  const entry = item.act !== null && item.thread !== null && item.seq !== null ? threadHref(item.thread, pageOf(item.seq, perPage), item.seq) : null;
  const total = Math.max(item.count ?? item.turns.length, item.turns.length);
  return (
    <>
      <Names names={item.turns} own={own} verb="turned" className={className} total={total} />
      {entry !== null && <p><GlassLink className="kb-season-link" to={entry}>{`Read the Roster Report entry of ${dayAndTime(item.at)}, ${total} ${total === 1 ? 'Turn' : 'Turns'}`}</GlassLink></p>}
    </>
  );
}

/** The name of the board only the staff post on, as the board has it now (a move may have renamed it): boot's boards, so the first render has it; only where boot is not there (a story, a screen before boot) is it read, and null until then. */
function useStaffBoardName(): string | null {
  const { api } = useKayfa();
  const boot = useBoot();
  const [read, setRead] = useState<string | null>(null);
  useEffect(() => {
    if (boot) return undefined;
    let live = true;
    void api.boards().then((bs) => { if (live) setRead(bs.find((b) => b.isSystem)?.name ?? null); }, () => { /* the words say "the board" */ });
    return () => { live = false; };
  }, [api, boot]);
  return (boot ? boot.boards.find((b) => b.isSystem)?.name : read) ?? null;
}

function Boss({ item, perPage }: { readonly item: SeasonNewsItem; readonly perPage: number }) {
  const { ui } = useKayfa();
  const board = useStaffBoardName() ?? 'the board';
  const arrived = item.kind === 'bossArrived';
  const name = item.name ?? ui.copy.roleWord;
  const post = item.act !== null && item.thread !== null && item.seq !== null ? threadHref(item.thread, pageOf(item.seq, perPage), item.seq) : null;
  const words = item.quote === null ? '' : firstWords(item.quote);
  return (
    <>
      <h3>{name} has {arrived ? 'arrived' : 'left'}</h3>
      {arrived
        ? <p>{name} runs the board for Season {item.season}.{words !== '' && ` ${name}’s first words, on ${board}:`}</p>
        : <p>Season {item.season}&apos;s Boss has left.{words !== '' && ` ${name}’s last words are still on ${board}.`}</p>}
      {words !== '' && <blockquote className="kb-season-quote">{'“'}{words}{'”'}</blockquote>}
      {post !== null && <p><GlassLink className="kb-season-link" to={post}>{arrived ? 'Read the post on the board' : 'Read the last post on the board'}</GlassLink></p>}
    </>
  );
}

/** One feed row: its time, and its words. A tally with debuts and Turns is two rows at one instant. */
function Row({ at, children, entering }: { readonly at: string; readonly children: React.ReactNode; readonly entering?: true }) {
  return <li className="kb-season-item" {...(entering ? { [ENTERING]: '' } : {})}><time dateTime={at}>{dayAndTime(at)}</time><div>{children}</div></li>;
}

/** The keys of the rows an item draws: a settlement or a Boss is one, a tally is a row for its debuts and a row for its Turns. */
export function newsKeys(item: SeasonNewsItem): string[] {
  const key = item.act ?? `${item.kind}:${item.at}:${item.name ?? ''}`;
  if (item.kind === 'tally') return [...(item.debuts.length > 0 ? [`${key}:d`] : []), ...(item.turns.length > 0 ? [`${key}:t`] : [])];
  return [key];
}

export function News({ items, mine, season, perPage, more, onMore, busy = false, failed = false, scope, entering }: NewsProps) {
  const { instance } = useKayfa();
  const className = (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
  const own = new Set(mine.map((c) => c.id));
  const boss = season ? items.find((i) => i.kind === 'bossArrived' && i.season === season.number)?.name ?? null : null;
  return (
    <div ref={scope} className="kb-season-news">
      {season && (
        <CalmRegion as="p" className="kb-season-lede">
          {`Season ${season.number} began ${dayAndTime(season.startsAt)}.`}
          {boss !== null && ` The Boss this season is ${boss}.`}
        </CalmRegion>
      )}
      {items.length === 0
        ? <CalmRegion as="p" className="kb-season-empty">Nothing yet. A Turn, a new Boss or a season&apos;s final results put news here.</CalmRegion>
        : (
          <CalmRegion as="ul" className="kb-season-feed">
            {items.flatMap((item) => {
              const keys = newsKeys(item);
              const row = (key: string, body: React.ReactNode) => <Row key={key} at={item.at} entering={entering?.(key)}>{body}</Row>;
              if (item.kind === 'results') return [row(keys[0]!, <Results item={item} own={own} className={className} />)];
              if (item.kind === 'roster') return [row(keys[0]!, <RosterTurns item={item} own={own} className={className} perPage={perPage} />)];
              if (item.kind === 'tally') {
                /* newsKeys lists the debuts' row, where there are debuts, then the Turns' row, where there are Turns. */
                const [debuts, turns] = item.debuts.length > 0 ? [keys[0]!, keys[1]] : [undefined, keys[0]];
                return [
                  ...(debuts !== undefined ? [row(debuts, <Names names={item.debuts} own={own} verb="debuted" className={className} />)] : []),
                  ...(turns !== undefined ? [row(turns, <Names names={item.turns} own={own} verb="turned" className={className} />)] : []),
                ];
              }
              return [row(keys[0]!, <Boss item={item} perPage={perPage} />)];
            })}
          </CalmRegion>
        )}
      {more && (
        <ButtonRow>
          <GlassButton busy={busy} onClick={onMore}>Show earlier news</GlassButton>
          {/* refusal-line: the screen's own sentence, never server text */}
          {failed && <CalmRegion as="span" className="kb-season-more-failed" role="alert">{PREPARED_FAILED}</CalmRegion>}
        </ButtonRow>
      )}
    </div>
  );
}

/** The News tab: the first page of the news is the document's, and the older pages a press brings are added to it. */
function NewsPanel({ doc }: { readonly doc: Extract<SeasonPage, { readonly tab: 'news' }> }) {
  const { api, settings } = useKayfa();
  const { characters: mine } = usePlayer();
  const [older, setOlder] = useState<{ readonly doc: typeof doc; readonly items: readonly SeasonNewsItem[]; readonly more: boolean | null } | null>(null);
  const [paging, setPaging] = useState(false);
  const [failed, setFailed] = useState(false);
  const scope = useRef<HTMLDivElement>(null);
  const added = useEnterAdded(scope, paging);
  const { track } = useNavigation();
  /* Older rows belong to the document they were read after: a new document starts from its own first page. */
  const held = older?.doc === doc ? older : null;
  const items = held ? [...doc.news, ...held.items] : doc.news;
  const more = held?.more ?? doc.news.length >= SEASON_NEWS_PAGE;
  const onMore = () => {
    const last = items.at(-1);
    if (!last || paging) return;
    setPaging(true);
    setFailed(false);
    added.arm(items.flatMap(newsKeys));
    track(api.seasonNews(last.at)).then(
      (page) => setOlder((was) => {
        const kept = was?.doc === doc ? was.items : [];
        const fresh = page.filter((o) => ![...doc.news, ...kept].some((x) => x.kind === o.kind && x.act === o.act && x.at === o.at && x.name === o.name));
        return { doc, items: [...kept, ...fresh], more: page.length >= SEASON_NEWS_PAGE };
      }),
      () => setFailed(true),
    ).finally(() => setPaging(false));
  };
  return <News items={items} mine={mine} season={doc.season} perPage={settings.postsPerPage} more={more} onMore={onMore} busy={paging} failed={failed} scope={scope} entering={added.entering} />;
}

/** The season page at /season, drawn from its document: whole on the first frame. Signed out, the marker is the sign-in line. */
export function SeasonScreen({ doc }: { readonly doc: ScreenDoc<SeasonPage> }) {
  const { query } = useLocation();
  const ids = useId();
  const signedOut = isSignedOutDoc(doc);
  const tab: SeasonTab = query.get('tab') === 'news' ? 'news' : 'rankings';
  /* A finished season's final table, and the character whose row opens highlighted: from the address, as the Record's Seasons rows and News link them. */
  const asked = Number.parseInt(query.get('season') ?? '', 10);
  const shownSeason = Number.isInteger(asked) && asked >= 1 ? asked : undefined;
  const shownCharacter = shownSeason === undefined ? undefined : query.get('character') ?? undefined;
  const rankingsAt = (page: number) => seasonAt('rankings', page, shownSeason);

  if (signedOut) return <div className="kb-season"><CalmRegion className="kb-season-empty"><PageTitle page="Season" /><SignInPrompt /></CalmRegion></div>;
  const season = doc.season;
  return (
    <div className="kb-season">
      <PageHead
        title={season ? `Season ${season.number}` : 'Season'}
        tabs={<Tabs as="tablist" label="Season" id={ids} items={TABS.map((t) => ({ id: t.key, label: t.label, to: seasonAt(t.key) }))} current={tab} />}
      />
      <div role="tabpanel" id={tabsPanelId(ids)} aria-labelledby={tabsTabId(ids, tab)} className="kb-season-panel">
        <ScreenBody at={TABS.findIndex((t) => t.key === tab)} axis="x">
          {doc.tab === 'news' ? <NewsPanel doc={doc} /> : <RankingsScreen doc={doc} embedded season={shownSeason} character={shownCharacter} href={rankingsAt} />}
        </ScreenBody>
      </div>
    </div>
  );
}
