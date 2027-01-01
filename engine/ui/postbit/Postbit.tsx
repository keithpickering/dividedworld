/**
 * What a post shows about the character who wrote it: its avatar, name, title, a 2003 member rank
 * with a row of pips, its group's bar under the name (a BANNED bar in its place while a ban holds, with a second bar under it: a staff character's office title, or the class its player made public), its posts, and the month it joined.
 *
 * Everything here is public. The rank comes from the season standing (the exact number is on the
 * profile) and the instance's ranks; the pips from the character's pip style. "Joined" is the month
 * and never the day: two characters made a minute apart is a way of reading who owns them. The
 * layout is the reader's setting, side by side with a tall avatar or stacked with a square one; a
 * phone draws the side markup whatever the reader chose, with the portrait, and the stylesheet
 * (postbit.css) lays that markup out for the narrow screen. The square is for the stacked band and
 * for a mask with no portrait.
 */
import { memo, type CSSProperties, type ReactNode } from 'react';
import { BbCode } from '../bbcode/render.tsx';
import { mentionOf } from '../thread/mention.tsx';
import { useKayfa } from '../context.tsx';
import { useAhead } from '../composer/until.ts';
import { useNarrow } from '../media.ts';
import type { Character, Id, TurnAnnounced } from '../data/api.ts';
import { outfitOverhang, pieceShape } from '../../rules/cosmetics.ts';
import { rankIndex } from '../../rules/ranks.ts';
import { monthYear, shortDate } from './dates.ts';
import { Link } from '../router.tsx';
import type { Statement } from './reveals.ts';
import { Outfit, slotShape } from '../gear/Outfit.tsx';
import { BannedBar, ClassBar, GroupBar } from './GroupBar.tsx';
import { StaffBadge, showsStaffBadge } from './StaffBadge.tsx';
import { WarnMeter } from './WarnMeter.tsx';
import { TrophyBadge, heldBelts, postbitTrophies } from './Trophy.tsx';
import { usePictureLoading } from '../pictures.ts';
import { useMovingPicture } from '../moving-picture.ts';
import './postbit.css';

/** A character and what a postbit shows beside it, gathered once for a page of posts. */
export interface PostbitPerson extends Statement {
  readonly character: Character;
  readonly posts: number;
  /** Hundredths; null when the season has none for it yet. */
  readonly standing: number | null;
  /** The character's announced Turns as the page read them (`ThreadPerson.turns`): an event band reads when a Turn announced ahead took effect from it. Not drawn by the postbit. */
  readonly turns?: readonly TurnAnnounced[];
  /** Where the character entered (`ThreadPerson.entrance`): the Act of its first post or spin, or null. The debut band reads it before that post; the postbit draws neither this nor `entered`. */
  readonly entrance?: Id | null;
  /** Whether the character has entered (`ThreadPerson.entered`). */
  readonly entered?: boolean;
  /** The posts and spins the character returned by after an adoption (`ThreadPerson.returns`): the debut band is drawn before each as a re-debut. Not drawn by the postbit, as `returning` is not. */
  readonly returns?: readonly Id[];
  /** Whether the character's next post is such a return (`ThreadPerson.returning`). */
  readonly returning?: boolean;
}

export type PostbitLayout = 'side' | 'stacked';

/**
 * The avatar slot: the portrait in the tall slot, the square where there is none, the initial where there is no avatar. A portrait draws at the shape it
 * was cut (`portraitTallness`) and wears its outfit; the square, on the stacked band, wears the same pieces cut through its own frame.
 * A mask with no portrait wears nothing.
 */
function Avatar({ character, layout }: { readonly character: Character; readonly layout: PostbitLayout }) {
  const { avatarSquare: square, avatarPortrait: portrait, outfit, squareFrame, portraitTallness } = character;
  const loading = usePictureLoading();
  const banded = layout === 'stacked' || !portrait;
  const still = !banded ? portrait : layout === 'stacked' ? square : square ?? portrait;
  const picture = useMovingPicture(still);
  if (banded) {
    const squareFor = portrait && outfit.length > 0 ? <Outfit pieces={outfit} on="square" frame={squareFrame ?? (portraitTallness ? { x: 0, y: 0, w: 1, h: 1 / portraitTallness } : null)} /> : null;
    return (
      <span className="kb-postbit-avatar" data-kb-slot={layout === 'side' && still ? 'tall' : 'square'} aria-hidden="true">
        {picture.src ? <img ref={picture.ref} src={picture.src} onError={picture.onError} alt="" loading={loading} decoding="async" /> : <span className="kb-postbit-none">{character.name.slice(0, 1)}</span>}
        {still && still === square && squareFor}
      </span>
    );
  }
  /* One picture and one outfit layer, the portrait's, at every width: a phone draws this markup too. */
  return (
    <span className="kb-postbit-avatar" data-kb-slot="portrait" data-kb-shaped={portraitTallness === null ? undefined : ''} aria-hidden="true" style={slotShape(portraitTallness)}>
      <picture>
        <img ref={picture.ref} src={picture.src!} onError={picture.onError} alt="" loading={loading} decoding="async" />
      </picture>
      <Outfit pieces={outfit} on="portrait" />
    </span>
  );
}

/**
 * The character's square, small (a fold bar's): its square avatar; else its portrait cropped to a square from the top; else the initial. It wears no
 * outfit. The caller gives it the person the postbit is given, so a veiled post's stand-in stands here too.
 */
export function SquareAvatar({ character, size = 24 }: { readonly character: Character; readonly size?: number }) {
  const { avatarSquare: square, avatarPortrait: portrait } = character;
  const src = square ?? portrait;
  const loading = usePictureLoading();
  return (
    <span className="kb-fold-avatar" aria-hidden="true" style={{ width: size, height: size }}>
      {src
        ? <img src={src} alt="" loading={loading} decoding="async" style={square ? undefined : { objectFit: 'cover', objectPosition: 'top' }} />
        : <span className="kb-postbit-none">{character.name.slice(0, 1)}</span>}
    </span>
  );
}

/** The rank's pips: as many as the instance has ranks, the first (rank index + 1) filled. */
export function Pips({ ranks, index, name, style }: { readonly ranks: number; readonly index: number; readonly name: string; readonly style: { readonly full: string; readonly empty: string } | undefined }) {
  const images = style ? ({ '--kb-pip-full': `url("${style.full}")`, '--kb-pip-none': `url("${style.empty}")` } as CSSProperties) : undefined;
  return (
    <span className="kb-pips" role="img" aria-label={`Rank ${index + 1} of ${ranks}: ${name}`} style={images}>
      {Array.from({ length: ranks }, (_, i) => <span key={i} className="kb-pip" data-kb-filled={i <= index ? '' : undefined} />)}
    </span>
  );
}

export const Postbit = memo(function Postbit({ person, layout, marks = null, link = true }: {
  readonly person: PostbitPerson; readonly layout: PostbitLayout;
  /** The name links to the character's profile; false draws it as text, for a made-up character with no profile behind it (the front door). */
  readonly link?: boolean;
  /** The character's own marks (its live plays beyond a post), drawn under its name: the thread hands them in. */
  readonly marks?: ReactNode;
}) {
  const { instance, ui, settings } = useKayfa();
  const { character: c } = person;
  /* The look of the group it is in; a key the settings do not list (an answer older than groups) draws no bar rather than a wrong one. */
  const group = settings.groups.find((g) => g.key === c.group);
  /* The stand-in a card's veil shows in place of a post's author (office `anonymous`) is no scored character and holds no rung: no bar, no badge, no meter, no rank. */
  const standIn = c.office === 'anonymous';
  const scored = !c.staff && !standIn;
  /* A phone draws the side markup whatever the reader chose, and drops Posts and Joined: the profile carries them a tap away (the board look design, section 3). */
  const narrow = useNarrow();
  const shape: PostbitLayout = layout === 'stacked' && !narrow ? 'stacked' : 'side';
  const counts = layout === 'side' && !narrow;
  const index = rankIndex(instance.ranks, person.standing);
  const rank = instance.ranks[index]?.name ?? '';
  /* The class its player made public. Only a scored character has one, and only a staff character has an office's bar, so a postbit holds two bars at most. */
  const shown = scored ? person.revealed?.class : undefined;
  const joined = monthYear(c.joined);
  /* A ban holds while its time is in the future (characters_public.banned_until), and goes by itself at its time. */
  const banned = useAhead(c.bannedUntil);
  /* A full bar's ban empties the bar as it lands, so the burst stands for it while it runs. Points gathered since are the truth about the new bar, and are drawn instead. */
  const barFull = useAhead(c.barFullUntil);
  const points = c.warnPoints ?? 0;
  /* A lockout from this thread holds while its time is in the future (`thread_page`'s locked_until), and goes by itself at its time. */
  const locked = useAhead(c.lockedUntil);
  /* The side layout shows the chosen trophies and any belt under the rank; the stacked band and a phone show a held belt only, beside the name. */
  const shelf = counts ? postbitTrophies(c.trophies, instance.settings.cosmetics.trophies.shownMost) : [];
  const belts = counts ? [] : heldBelts(c.trophies);
  /* On a phone the postbit's top edge is the post's: a piece standing above the slot would cover the post above, so the root pads by how far (postbit.css). */
  const overhang = shape === 'side' && c.avatarPortrait ? outfitOverhang(c.outfit, (p) => { const item = ui.gear[p.gear]; return item === undefined ? undefined : pieceShape(p, item); }, c.portraitTallness, instance.settings.cosmetics.gear.reach) : 0;
  const pipImages = ui.pips?.[c.pipStyle] ?? ui.pips?.default;
  return (
    <div className="kb-postbit" role="group" aria-label={`About ${c.name}`} data-kb-postbit={shape} style={overhang > 0 ? ({ '--kb-overhang': overhang } as CSSProperties) : undefined}>
      <Avatar character={c} layout={shape} />
      <div className="kb-postbit-text">
        <span className="kb-postbit-name">{link ? <Link to={`/c/${encodeURIComponent(c.id)}`}>{c.name}</Link> : c.name}{belts.length > 0 && <span className="kb-postbit-belts">{belts.map((t) => <TrophyBadge key={t.award} trophy={t} />)}</span>}</span>
        {/* The group's bar under the name, or the BANNED bar in its place while a ban holds; under it a staff character's office bar or the class its player made public. */}
        {!standIn && (banned || group || showsStaffBadge(c) || shown !== undefined) && <span className="kb-postbit-group">{banned ? <BannedBar until={shortDate(c.bannedUntil!)} /> : group && <GroupBar look={group} art={ui.bars?.art?.[group.key]} smooth={ui.bars?.smooth?.[group.key]} />}<StaffBadge character={c} />{shown !== undefined && <ClassBar cls={shown} name={instance.classes.find((k) => k.key === shown)?.name ?? shown} color={ui.glass.classes[shown]?.fill} />}</span>}
        {marks && <span className="kb-postbit-marks">{marks}</span>}
        {(c.title || locked) && (
          <span className="kb-postbit-title kb-small kb-muted">
            {c.title}
            {locked && <>{c.title && ' '}<strong className="kb-postbit-locked">LOCKED OUT <span>until {shortDate(c.lockedUntil!)}</span></strong></>}
          </span>
        )}
        {/* A staff character, and the stand-in, are not scored: no rank, no pips, and no class to reveal. */}
        {scored && (
          <span className="kb-postbit-rank">
            <span className="kb-postbit-rank-name" aria-hidden={instance.ranks.length > 0 || undefined}>{rank}</span>
            {instance.ranks.length > 0 && <Pips ranks={instance.ranks.length} index={index} name={rank} style={pipImages} />}
          </span>
        )}
        {shelf.length > 0 && <span className="kb-postbit-trophies">{shelf.map((t) => <TrophyBadge key={t.award} trophy={t} />)}</span>}
        {scored && (points > 0 || barFull) && <WarnMeter points={points} size={instance.settings.warnBar.size} full={points <= 0} />}
        {counts && (
          <span className="kb-postbit-counts kb-small kb-muted">
            <span>Posts: {person.posts}</span>
            {joined && <span>Joined {joined}</span>}
          </span>
        )}
      </div>
    </div>
  );
});

/** A character's signature, in BBCode, under its posts. */
export function Signature({ text }: { readonly text: string }) {
  if (!text.trim()) return null;
  return <div className="kb-signature kb-small"><BbCode text={text} mention={mentionOf} /></div>;
}
