/**
 * What an instance gives the engine's screens, beside the rules' `Instance`
 * (engine/rules/types.ts): its look and its out-of-character words. The engine's screens are
 * written against `InstanceUi` and never name an instance; the composition root (web/) hands one
 * to them ("KayfaBB never knows which instance it runs").
 *
 * Everything here a player reads out of character is plain and true ("The fiction may lie; the
 * log never does"). The System's in-character words are the rules' `Copy`.
 */
import type { ApplicationForm } from '../rules/application.ts';
import type { ComponentType, ReactNode } from 'react';
import type { ConductMailOverride } from '../mail/conduct.ts';
import type { GearView, GearViewShape } from '../rules/cosmetics.ts';
import type { Alignment, Quadrant, Span } from '../rules/types.ts';
import type { Stance } from '../system/recap.ts';
import type { ArtCopy, CardArt, CardUi, PackArtLook } from './cards/types.ts';
import type { Alert, TrophySprite } from './data/api.ts';
import type { SoundsUi } from './audio/types.ts';
import type { TipKey } from './tips/keys.ts';
import type { FloatTuning } from './glass/float.ts';

/**
 * The cues of an event band's entrance (thread/event-timeline.ts's `EventCue`, which it is held to: the band indexes `eventBand.cues` by that type, so a list that drifts does not compile). Named here, not imported, so this
 * file stays free of the DOM-typed motion module and the tools' type check does not read it.
 */
export type EventBandCue = 'open' | 'latch' | 'blade' | 'arrive' | 'hit' | 'empty';
/** The stories a move band tells, each with a hit of its own (docs/plans/2026-12-17-move-band-design.md, section 6). */
export type MoveBandStory = 'land' | 'met' | 'drain' | 'struck' | 'short' | 'handover';
/** A group bar's style (docs/plans/2026-12-13-bar-styles-design.md): the gel bar, the flat bar or the pixel bar. */
export type BarStyle = 'gel' | 'flat' | 'pixel';
/**
 * A theme: a stylesheet that sets the `--kb-` tokens of engine/ui/tokens.css. `modes` says
 * which it holds: both (it follows the device, or the player's light or dark), or one only.
 */
export interface ThemeOption {
  readonly key: string;
  readonly name: string;
  readonly href: string;
  readonly modes: 'both' | 'light' | 'dark';
  /**
   * The style of the group bars while this theme is on: `flat` is the flat bar, `pixel` the pixel bar, and `gel` the gel bar. None is
   * the gel bar, so a theme with no `bars` (or one holding anything else, as an instance's content is data) shows the gel bar.
   */
  readonly bars?: BarStyle;
  /**
   * The tokens the picker's miniature draws, per mode, read from the theme's own file at build time (the instance imports it as
   * `theme.css?preview`, tools/theme-preview.mjs), so a preview never drifts from its theme. A theme that holds one mode only fills
   * that mode.
   */
  readonly preview: { readonly light?: ThemePreview; readonly dark?: ThemePreview };
  /** A picture tiled along the foot of the banner while this theme is on, or none (the theme's `--kb-banner-bg` alone). */
  readonly banner?: BannerArt;
  /** A toy drawn over the banner while this theme is on and motion is not reduced, or none (BannerToyProps). */
  readonly toy?: BannerToyLoader;
}

/**
 * What the engine hands a theme's banner toy (docs/plans/2026-12-07-fan-site-banner-design.md, section 6). The toy is drawn in a
 * layer over the whole banner (frame.css, `.kb-banner-toy`), clipped to it, which takes no press itself: the toy gives
 * `pointer-events` back only to what it means to be pressed. While it is mounted the banner draws `--kb-banner-scene-under-toy`
 * in place of its scene, so the toy draws what it moves. It is not mounted where motion is reduced, so the theme's still scene stays.
 * It names no instance; the engine names no game.
 */
export interface BannerToyProps {
  /** The layer's size, in CSS pixels, as it is now. */
  readonly width: number;
  readonly height: number;
  /** A source of chance, 0 up to and not including 1: seeded in the end-to-end build, so a test sees the same toy each time. */
  readonly random: () => number;
  /**
   * The boxes of the banner's own content (its name, its search, its Boards button: each child of the banner but the toy's layer that
   * has a size), in the layer's pixels from its top left, as they are now. A toy keeps out of them what it means to be pressed or read
   * (docs/plans/2026-12-07-fan-site-banner-design.md, section 11), so it never catches a press meant for them.
   */
  readonly clear: readonly BannerToyRect[];
}
/** A box in a banner toy's layer, in CSS pixels from the layer's top left. */
export interface BannerToyRect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** A theme's banner toy, imported only while the theme is on, so other themes pay nothing for it. */
export type BannerToyLoader = () => Promise<{ readonly default: ComponentType<BannerToyProps> }>;

/**
 * Art a theme tiles across the banner's foot (engine/ui/frame/frame.css, `.kb-banner`). A theme's stylesheet may fetch nothing
 * (tools/check-theme.mjs: an image it loads could watch who reads a page), so a picture is the instance's own file, imported
 * with `?url` and served from the instance's origin, and named here beside the stylesheet. It lies over `--kb-banner-bg` and
 * under nothing: the banner's foot grows by `clear` so its words stand above the art, on the ground contrast.ts holds them on.
 */
export interface BannerArt {
  /** The tile as it moves (an animated GIF), drawn at its own size and repeated across. */
  readonly moving: string;
  /** One frame of it, drawn instead when motion is reduced (the device's setting or the player's). */
  readonly still: string;
  /** The tile's height, in CSS pixels. */
  readonly height: number;
  /** How far the banner's foot is lowered below its words, in CSS pixels: the part of the tile that is more than ground. */
  readonly clear: number;
  /** Whose work it is, said in the footer while the theme is on, as its license asks. */
  readonly credit: ArtCredit;
}

/** A credit for a work used under a license: "{work} by {author}, {license}", each linked to where it is published. */
export interface ArtCredit {
  readonly work: string;
  readonly author: string;
  /** The work's own page, where its author published it. */
  readonly source: string;
  /** The license's short name ("CC BY-SA 3.0") and the address of its deed. */
  readonly license: string;
  readonly licenseUrl: string;
}

/** A theme's tokens for one mode, resolved to literals (no `var()`), by token name: `--kb-head-bg`, `--kb-row-1` and the rest of tools/theme-preview.mjs's list. */
export type ThemePreview = Readonly<Record<string, string>>;

/** A class's look on the reveal's bar and a badge: a color, and a pattern for those who cannot tell colors apart. */
export interface ClassLook {
  readonly color: string;
  /** A CSS background-image drawn over the color (a hatch, dots), or none. */
  readonly pattern?: string;
  /**
   * How the class earns, in plain words, for the class cards, with the numbers in force written in (the core loop
   * design, section 6, #57): `economy` is the instance's economy as the server holds it now (`economyNow`), so a number an admin has
   * retuned is the one said. `settlementLength` is the settlement span in force (the screen settings'), for a class whose rule counts
   * per settlement window (#179). What hurts the class is `hurtsBy`, never in here: the card sets the two apart (the backfill design, section 5).
   */
  readonly description: (economy: Readonly<Record<string, number>>, settlementLength: Span) => string;
  /**
   * What hurts the class, in plain words and given the same numbers as `description` (it begins "Hurt by"): the card sets it under
   * the description, in the hurt color. `instanceUiProblems` refuses a class with none, and a description that still says "Hurt by".
   */
  readonly hurtsBy: (economy: Readonly<Record<string, number>>, settlementLength: Span) => string;
  /**
   * The class's marks on the reaction map, as the Turn board draws them on its class cards: the
   * quadrants it earns from (a plus), is hurt by (a minus), or earns by calling where a post ends up
   * (a dotted cell), and the same said in words, which is the marks' accessible name.
   */
  readonly marks?: ClassMarks;
}

/** The map's cells in the React picker's order: Heat and Hype on top, Groan and Calm below (the class cards and the guide draw it; a split must sit side by side in one row). */
export const MAP: readonly Quadrant[] = ['excitedNegative', 'excitedPositive', 'boredNegative', 'calmPositive'];

export interface ClassMarks {
  readonly label: string;
  readonly earns?: readonly Quadrant[];
  readonly hurts?: readonly Quadrant[];
  readonly calls?: readonly Quadrant[];
  /**
   * Two quadrants the class earns from together, by their balance: drawn as two cells each half-filled
   * toward the other and joined by a bar. The pair must sit side by side on the map (one row of
   * `MAP` above), and neither is also in `earns`, `hurts` or `calls`.
   */
  readonly splits?: readonly [Quadrant, Quadrant];
}

/**
 * A pip style's images, by the rules' `PipStyle.key`. Each is drawn as a mask over the pip's token
 * color (`--kb-pip`, `--kb-pip-empty`), so one image serves light and dark: its shape is what
 * counts, not its colors.
 */
export interface PipImages {
  readonly full: string;
  readonly empty: string;
}

/**
 * The out-of-character strings the engine's screens need. Each screen's words that are not the
 * instance's to give are the engine's own; these are the ones an instance names.
 */
export interface UiCopy {
  /** The banner's name, and the line under it. */
  readonly siteName: string;
  readonly siteTagline: string;
  /**
   * Who speaks for the board, in the instance's words, so the engine names no one. `roleWord` is the role that runs the board and
   * signs its moves ("The Boss"); `staffWord` is the staff as a whole, the name of an unsigned Act's author and of the index's
   * last post by one ("The staff"); `gameWord` is the game in the glass's plain voice, in the middle of a sentence ("the game":
   * "checked by the game"); `staffBoardTag` is the tag on the staff's board in the index ("Staff post here; you react and spin").
   * Each is non-empty text; `instanceUiProblems` refuses one that is not.
   */
  readonly roleWord: string;
  readonly staffWord: string;
  readonly gameWord: string;
  readonly staffBoardTag: string;
  /**
   * The staff board's stickies and the admin's unpin, in plain words (the arc announcements design, section 4): `stickyPrefix` goes
   * before a staff pin's title on the board ("Sticky:"); the Machine screen lists the live staff pins under `adminStaffPins`, each with
   * an `adminUnpin` button, and says `adminUnpinRefused` when the pin is already gone. Each is non-empty text; `instanceUiProblems`
   * refuses one that is not.
   */
  readonly stickyPrefix: string;
  readonly adminStaffPins: string;
  readonly adminUnpin: string;
  readonly adminUnpinRefused: string;
  /**
   * How a card's kind is said on its face and in its spoken name, in the instance's words, for each way a card is played: cast on a
   * target (`cast`), set face down (`set`) and used on the player's own post (`use`). Absent, a face says the play capitalized
   * ("Cast", "Set", "Use"). Each is non-empty text; `instanceUiProblems` refuses one that is not.
   */
  readonly cardKinds?: Readonly<Record<'cast' | 'set' | 'use', string>>;
  /** What the shop is called, in plain words: the log's line and the machine's group label say it. */
  readonly shopName: string;
  /**
   * What the menu's one tab for the shop and the Trading Post is called, in plain words: the engine names the group by its
   * key and never writes the word. At most 20 characters (a menu tab's width on a phone); `instanceUiProblems` refuses one that is empty or longer.
   */
  readonly marketName: string;
  /**
   * What the Trading Post is called, in plain words: its menu tab, its page's title and the log's and alerts' sentences about it say it. At most 20
   * characters (a menu tab's width on a phone); `instanceUiProblems` refuses one that is empty or longer.
   */
  readonly tradingPostName: string;
  /**
   * Names for the machine's sign, decoration only: the Vending screen draws one picked at random each time it mounts. Absent,
   * the sign shows `shopName`. Each is at most 20 characters (the sign's width at 390px); `instanceUiProblems` refuses an empty
   * list, an empty entry and a long one.
   */
  readonly marquees?: readonly string[];
  /**
   * The footer's 80 by 15 badges, each a pair of short words (the first on the dark half, the second on the light), drawn in the
   * instance's own pixel face (`--kb-font-badge`) and hidden from assistive tech: decoration the instance may joke in, never a claim.
   * Absent, the footer holds the credit alone. A pair is at most 12 characters in all, which is what 80 pixels hold; `instanceUiProblems`
   * refuses an empty list, a pair that is not two words and a pair too wide.
   */
  readonly badges?: readonly (readonly [string, string])[];
  /**
   * How a card's effect still happens with motion Off, in Settings' Motion sentence after "A card's
   * effect still happens: ", naming the instance's own card the way its players know it (the engine names
   * none), such as "a card that holds you in place still does, only instantly."
   */
  readonly reducedMotionCard: string;
  /**
   * What the glass calls a Mod Bot's role where a screen names it, as it begins a sentence or a by-line ("A Moderator"): the Lens's visit tab
   * credits a Mod's acts with it. Absent, the engine's plain "A Mod" stands (engine/ui/cards/visit.ts).
   */
  readonly modRole?: string;
  /** Words where the instance names a thing in an alert; absent, the engine's plain words stand (engine/ui/alerts/words.ts). */
  readonly alerts?: AlertCopy;
}

/** The instance's words for the alerts that name something it invented. Each is plain and true: the glass describes the game, it never bluffs. */
export interface AlertCopy {
  /**
   * A hint's line and its detail by the pattern that fired (`leading:<quadrant>`, `divisive` or `thunder`, the alerts design's section 5),
   * and whether the Act it is about is a card play (`about.card`) and not a post: a hint can be about either, and for a thunder it says
   * which side of the theft the player is on. Undefined for a pattern the instance has no words for, which is then said in the engine's plain words. May joke, may not mislead.
   */
  readonly hint?: (pattern: string, about: { readonly card: boolean }) => { readonly line: string; readonly detail: string } | undefined;
  /**
   * A season-news alert's line and detail by its sub (`results`, `roster`, `tally`, `bossArrived`, `bossLeft`) and the row (the Boss's name, a count of names);
   * undefined for one the instance has no words for, which is then said in the engine's plain words. The link to the Season page is the engine's.
   */
  readonly seasonNews?: (sub: string, row: Alert) => { readonly line: string; readonly detail: string } | undefined;
  /**
   * A `trapStruck` alert's line and detail, for the player whose post a face-down card landed on after a quote (`how: 'quote'`), or whose cast a
   * catching set card caught (`how: 'caught'`), in the instance's voice. It is handed only what the spring already shows everyone: the setter's character
   * (null where it could not be read), the setter's card (the quote's `card`; for a caught cast, the caster's own card), the card laid (null for a
   * caught cast) and how long the card was set face down before it sprang ("two days"; null where unknown). It may gloat and may not bluff:
   * what it says happened did. Undefined for one the instance has no words for, which is then said in the engine's plain words.
   */
  readonly trapStruck?: (facts: TrapStruckFacts) => { readonly line: string; readonly detail: string } | undefined;
}

/** What a `trapStruck` alert's words may say (AlertCopy.trapStruck): public facts of the spring, never an account or a class. */
export interface TrapStruckFacts {
  /** `rode`: a cast landed as usual on a ride back's post (the setter is paid for its reactions); `laid` is the caster's own card that landed, and `card` the setter's card, null where its spring was not read. */
  /** `returned`: a cast landed on a refund back's post and its card went back to its caster's hand (the caster is told). */
  /** `passed`: a pierce got the player's cast past a set card that would have caught it; `laid` is the cast's card, `card` the pierce's card, and `setter` and `span` are null (nothing about the back is public). */
  /** `lockedOut`: a cast landed on a lockout back's post and its character is locked out of the thread until `until`; `card` is the setter's card, `laid` the caster's own. */
  readonly how: 'quote' | 'caught' | 'rode' | 'returned' | 'passed' | 'lockedOut';
  readonly setter: string | null;
  readonly card: string | null;
  readonly laid: string | null;
  readonly span: string | null;
  /** Whether the setter is a staff character (a public fact of a character): a staff catching set card takes nothing, so the caught card is spent. */
  readonly setterStaff: boolean;
  /** For `lockedOut`: when the lockout ends, already written as the alerts write times ("Nov 3 · 09:41 UTC"). */
  readonly until?: string;
  /** For `lockedOut`: when an admin ended the lockout early, already written as the alerts write times; absent where it has not been ended. */
  readonly ended?: string;
  /** For a quote that met conditions: the passage the quoted excerpt held, already shortened and in quotation marks; null where none was set. Never an Anyone-but list. */
  readonly passage?: string | null;
  /** For a quote that met conditions: the phrase the quoting post said, already shortened and in quotation marks; null where none was set. */
  readonly says?: string | null;
}

/**
 * Where the glass draws smoke: the engine's closed list. Each surface names one of the instance's
 * smoke recipes (`GlassTheme.smoke.surfaces`), so a surface the engine adds is a surface every
 * instance must name a recipe for, and tools/check-glass-contrast.mjs refuses one that does not.
 */
export type GlassSurface =
  | 'hud' | 'hand' | 'play' | 'react' | 'turn' | 'effect' | 'vending' | 'trading'
  | 'characters' | 'rankings' | 'log' | 'settings' | 'account' | 'settlement' | 'event' | 'desktop';

/**
 * Where the glass draws a sheet over the board instead of smoke: the engine's closed list of overlay sheets. An overlay's panel is
 * `--kb-glass-pane-solid` over a scrim over whatever page is behind it, which can be white, so a sheet is read by its own rule in
 * tools/check-glass-contrast.mjs (the scrim's share read from the overlay's stylesheet), and the guard refuses an overlay it has no
 * rule for. `'tips'` is the spotlight's panel (engine/ui/tips/tips.css).
 */
export type GlassOverlay = 'tips';

/**
 * How a class's large text (`GlassClassColor.large`) is drawn on a surface: on the full smoke, inside
 * a calm, or not at all. The engine says which for every surface (`classLargeText`,
 * engine/ui/glass/apply.ts), and tools/check-glass-contrast.mjs reads each class against it.
 */
export type ClassLargeDraw = 'full' | 'calmed' | 'none';

/** How a field layer slides: `seconds` each way across `travel` px, so layers at different rates read as depth. */
export interface FieldDrift {
  readonly seconds: number;
  readonly travel: number;
}

/**
 * One layer of the field: haze, drawn once by a fragment shader (engine/ui/glass/haze.ts, the glass language design's section 4).
 * The shape is shared by every surface; a surface's recipe gives only the layer's color and opacity (`LayerColor`).
 *
 * `kind` is how the noise becomes density: `soft` is value noise through a smooth step, `sharp` the same noise warped by itself
 * twice, through the step and a power, with relief toward its light. `lit` is where the layer's light is: `top` (the cool horizon
 * behind the menu bar) or `floor` (the violet wash off the foot). `scale` is the noise's frequency across and down, in cycles for
 * each 1000px. `cut` is the two ends of the smooth step that turns noise into density. `reach` is how far down (or up) the light's
 * profile runs, as a share of the height. `base` is the alpha where the air is clear, at the light's brightest. `max` is the cap on
 * the layer's alpha, above 0 and at most 1: the shader's last line clamps to it and the contrast guard reads it. `drift` is how the
 * layer slides.
 */
export interface FieldLayer {
  readonly kind: 'soft' | 'sharp';
  readonly lit: 'top' | 'floor';
  readonly scale: readonly [number, number];
  readonly seed: number;
  readonly cut: readonly [number, number];
  readonly reach: number;
  readonly base: number;
  readonly max: number;
  readonly drift: FieldDrift;
}

/**
 * One baked set of the field's haze masks (#1510): the viewport, in CSS pixels, the layers were drawn for, the pixel ratio they were drawn at (`density`: 1 for a
 * screen of one pixel to a CSS pixel, 2 for a denser one), and each layer's mask as the URL of an image (a lossless WebP, white with the haze as its alpha), in the
 * field's order. The field is drawn when the instance is built, never in the player's browser.
 */
export interface FieldMaskClass {
  readonly width: number;
  readonly height: number;
  readonly density: number;
  readonly urls: readonly string[];
}

/**
 * The masks an instance supplies for its field: one set for each size class and density of the wide field (`GlassTheme.smoke.field.layers`) and of the
 * narrow field (`narrow`). The engine shows the density nearest the screen's pixel ratio, in it the class nearest the window's size, and stretches that over the
 * window (engine/ui/glass/field.ts); it knows no class in advance, so an instance's classes are its own (engine/ui/glass/haze-classes.ts is what the bake is told to make, and the guard holds the two together).
 * Left out, the field draws no haze and the ground shows.
 */
export interface FieldMasks {
  readonly wide: readonly FieldMaskClass[];
  readonly narrow: readonly FieldMaskClass[];
}

/**
 * Where one layer's band sits in the loop's frame (`rect`, in the frame's pixels) and which rows of the window it covers (`view`, in the same pixels, out of
 * `FieldMotion.view.height`). A layer's light is zero past its reach, so only that band of rows is in the video; the rest of the window holds none of it.
 */
export interface FieldMotionLayer {
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly view: { readonly y: number; readonly height: number };
}

/**
 * The field's haze as a loop (docs/plans/2026-12-10-haze-motion-design.md): a grayscale video (one of `sources`) of `seconds` at `fps`, each frame `width` by `height`
 * pixels, holding each layer's alpha as a band (`layers`, in the field's order) of a window `view` pixels in size. It holds no color: the engine paints each
 * layer its recipe's color as it draws. Frame 0 is the still masks' haze.
 */
export interface FieldMotionSource {
  /** The file's URL. */
  readonly src: string;
  /** Its codec string, as MediaCapabilities and `<video>` take it inside `video/webm; codecs="..."`. */
  readonly codec: string;
  /** Its average bitrate in bits a second. */
  readonly bitrate: number;
}

export interface FieldMotion {
  /** The loop's files, in the order the engine tries them; at least one. */
  readonly sources: readonly FieldMotionSource[];
  readonly seconds: number;
  readonly fps: number;
  readonly width: number;
  readonly height: number;
  readonly view: { readonly width: number; readonly height: number };
  readonly layers: readonly FieldMotionLayer[];
}

/** Where the top light stands across the width: `at` (0 to 1) and its half-width `spread`, as a share of the width. */
export interface FieldTopLight {
  readonly at: number;
  readonly spread: number;
}

/** The field's two lights: the top's place across the width, and the floor's, which spans it and needs none. */
export interface FieldLights {
  readonly top: FieldTopLight;
  readonly floor: Readonly<Record<string, never>>;
}

/**
 * What one surface's recipe says of one field layer: the matrix's constant color as an 8-bit hex
 * (what the browser quantizes it to) and the opacity of the layer's element. An opacity of 0 leaves
 * the layer out on that surface.
 */
export interface LayerColor {
  readonly color: string;
  readonly opacity: number;
}

/**
 * The smoke of one kind of screen: a color and opacity for each field layer, in the field's order
 * (`colors`, one per `GlassTheme.smoke.field.layers`). Below 600px the field's `narrow` layers are
 * drawn instead, in `narrowColors` (one per narrow layer) or, where the recipe has none, in the
 * first colors. `calm` is this surface's calm opacity where it differs from the theme's; `calmAll`
 * says every text node on the surface stands in a calm, large text too (the guard does not hold its
 * large text to the full smoke).
 */
export interface SmokeRecipe {
  readonly colors: readonly LayerColor[];
  readonly narrowColors?: readonly LayerColor[];
  readonly calm?: number;
  readonly calmAll?: boolean;
}

/**
 * How the contrast guard reads a token: `body` (4.5:1 against its surface's calmed worst pixel),
 * `large` (3:1 against the full smoke), `waiting` (3:1 calmed), `ink` (4.5:1 against the fill it is
 * for, named by `on`). A token with no tag is not text.
 */
export type GlassTag = 'body' | 'large' | 'waiting' | 'ink';

export interface GlassToken {
  readonly value: string;
  readonly tags?: readonly GlassTag[];
  /** For an ink: the tokens it is set on. */
  readonly on?: readonly string[];
}

/** A key: every `--kb-glass-*` token the glass reads, name to value. */
export type GlassKey = Readonly<Record<string, GlassToken>>;

/**
 * The four kinds of pane, the engine's closed list (the glass look plan, Task 3; the glass language design, section 5): a pane, the menu
 * bar, the title's slab and a resting control. tools/check-glass-contrast.mjs reads this union and holds each kind's worst pixel to the
 * tokens' ratios, so a kind added here is a kind every instance must give numbers for.
 */
export type GlassPaneKind = 'pane' | 'bar' | 'slab' | 'control';

/**
 * What one kind of pane is, in numbers (`GlassTheme.panes`): the names of its fill token, of the fill it falls back to where the browser
 * cannot blur (`data-kb-pane-solid` on the root) and of its highlight token (the light's), and how it treats its backdrop, the air: `dim`
 * is the share of its brightness the backdrop keeps (0 to 1, `brightness()`), `blur` the blur's radius in px and `saturate` the
 * saturation (`saturate()`). The guard reads the backdrop as the surface's worst pixel after those, and every token is held against it.
 */
export interface GlassPane {
  readonly fill: string;
  readonly solid: string;
  readonly light: string;
  readonly dim: number;
  readonly blur: number;
  readonly saturate: number;
}

/** The ten type roles, a closed list the engine names and an instance gives values to (the glass language design, section 10). */
export type GlassRole = 'display' | 'headline' | 'heading' | 'subhead' | 'title' | 'lead' | 'read' | 'body' | 'label' | 'eyebrow';

/** A type role: its face (`--kb-glass-font-<face>`), weight, size on the Main layout and on the phone layout in px, and the leading (a key of `GlassTheme.leadings`). */
export interface GlassType {
  readonly face: 'display' | 'body';
  readonly weight: number;
  readonly px: number;
  readonly phone: number;
  readonly leading: string;
}

/** A measure: a length the layout names, in px, and its phone layout's where a stylesheet does not state it. */
export interface GlassMeasure {
  readonly px: number;
  readonly phone?: number;
}

/** One font file: the family it joins, its weight and style, and its ink ratio (see tools/check-glass-contrast.mjs). */
export interface GlassFont {
  readonly family: string;
  /** In glass.json a path under the instance's ui/ folder; in `InstanceUi.glass` the URL the instance resolved it to. A `.woff2`, `.woff`, `.ttf` or `.otf` file, declared in that format. */
  readonly file: string;
  readonly weight: number;
  readonly style: 'normal' | 'italic';
  /** The share of its em the face inks from ascender to descender. */
  readonly ink: number;
}

/** A class's color on the glass: its fill, the ink set on that fill, and its color as large text. */
export interface GlassClassColor {
  readonly fill: string;
  readonly ink: string;
  readonly large: string;
}

/** An orb's three stops: highlight, color, shade. */
export interface GlassOrbStops {
  readonly highlight: string;
  readonly color: string;
  readonly shade: string;
}

/** One control size's height in px, its horizontal padding by the spacing step's name (`l`), and its type by the role's name (`body`). */
export interface GlassControlSize {
  readonly height: number;
  readonly pad: string;
  readonly size: GlassRole;
}

/** A control size on the phone layout: its height and padding only, since a role's size changes there by itself. */
export interface GlassPhoneControlSize {
  readonly height: number;
  readonly pad: string;
}

/** The skewed controls (GlassButton): sizes m and s on the Main layout and on the phone's, the letter spacing by a tracking's name and the gap in a row by a spacing step's. */
export interface GlassControls {
  readonly m: GlassControlSize;
  readonly s: GlassControlSize;
  readonly phone: { readonly m: GlassPhoneControlSize; readonly s: GlassPhoneControlSize };
  readonly spacing: string;
  readonly gap: string;
}

/** What a theme may give of the controls' measure: any field it leaves out is the engine's default (`glassVars` merges field by field). */
export interface GlassControlsInput {
  readonly m?: Partial<GlassControlSize>;
  readonly s?: Partial<GlassControlSize>;
  readonly phone?: { readonly m?: Partial<GlassPhoneControlSize>; readonly s?: Partial<GlassPhoneControlSize> };
  readonly spacing?: string;
  readonly gap?: string;
}

/** A feel of the glass's motion: Smooth or Snappy (docs/plans/2026-11-04-glass-polish-design.md, section 9). */
export type Feel = 'smooth' | 'snappy';

/** One feel's tokens: durations in ms, an ease (a cubic-bezier), an optional spring, and how an enter looks. */
export interface FeelTokens {
  /** An enter's duration, ms. */
  readonly enter: number;
  /** An exit's duration, ms. */
  readonly exit: number;
  /** A screen change's (and a crossing's) duration, ms. */
  readonly screen: number;
  /** The gap between one item's entrance and the next's, ms; capped so the last starts within `screen`. */
  readonly stagger: number;
  /** How fast an entrance's clock runs, a finite number above 0: 1 is the beats as written, 0.5 halves them (Smooth 1, Snappy 0.5). */
  readonly pace: number;
  /** A CSS `cubic-bezier(a, b, c, d)`. */
  readonly ease: string;
  /** Where a thing lands with a spring (stiffness, damping); absent means eased. */
  readonly spring?: { readonly stiffness: number; readonly damping: number };
  /** How the floating bands trail the scroll: the spring's stiffness and damping ratio, and the reach in px (float.ts). An override replaces it whole. */
  readonly float: FloatTuning;
  /** How far an enter travels, px. */
  readonly distance: number;
  /** The blur an enter clears, px. */
  readonly blur: number;
  /** The scale an enter grows from. */
  readonly scale: number;
  /** What a mask does: a plain fade, or a wipe along the glass's skew. */
  readonly mask: 'fade' | 'skew';
}

/** An instance's overrides of either feel's tokens in glass.json; the engine's defaults stand where it gives none. */
export interface GlassMotion {
  readonly smooth?: Partial<FeelTokens>;
  readonly snappy?: Partial<FeelTokens>;
}

/** The glass's five strengths and four line weights, by name and in rising order (the glass screens plan, "The tokens"). */
export type GlassStrength = 'faint' | 'soft' | 'mid' | 'strong' | 'dense';
export type GlassLine = 'edge' | 'frame' | 'mark' | 'side';

/** The glass: an instance's look for everything outside the board, as data (docs/plans/2026-10-30-glass-to-the-boards-plan.md, sections 4 to 6). */
export interface GlassTheme {
  /** Standard and high contrast: the same tokens, each with its tags, the high key's values reaching 7:1. */
  readonly keys: { readonly standard: GlassKey; readonly high: GlassKey };
  /** Each kind of pane's fill, fallback, highlight and backdrop treatment (`--kb-glass-<kind>-dim`, `-blur`, `-saturate`, and the three token names). */
  readonly panes: Readonly<Record<GlassPaneKind, GlassPane>>;
  readonly smoke: {
    /**
     * The one field of clouds every surface is a window onto: its layers, and `narrow` below 600px. At most 4 layers, 3 narrow. `masks` is the still haze;
     * `motion`, the loop that moves it where the device can play it (`narrow` for the narrow layers). Without `motion` the haze stands still.
     */
    readonly field: {
      readonly layers: readonly FieldLayer[];
      readonly narrow?: readonly FieldLayer[];
      readonly lights: FieldLights;
      readonly masks?: FieldMasks;
      readonly motion?: { readonly wide: FieldMotion; readonly narrow?: FieldMotion };
    };
    readonly recipes: Readonly<Record<string, SmokeRecipe>>;
    readonly surfaces: Readonly<Record<GlassSurface, string>>;
    /**
     * For a surface, a recipe's name for each class key: a tint is the surface's recipe once a class is named on it (`Smoke`'s `tint`), so the air can
     * take a class's color. Each names a recipe in `recipes`, for a key in `classes`, on a surface the engine lists; the contrast guard
     * (tools/check-glass-contrast.mjs) holds each tint's recipe as it holds the surface's own, and the surface's ceilings are the worst over its recipe and its tints.
     * A key with no tint draws the surface's own recipe.
     */
    readonly tints?: Partial<Record<GlassSurface, Readonly<Record<string, string>>>>;
  };
  /** The calm's backing: its opacity and the width of its feathered edge in px. */
  readonly calm: { readonly opacity: number; readonly feather: number };
  /**
   * The dim: the opacity a control that is off, or a drawing that is not yet anything, is drawn at (`--kb-glass-dim-opacity`: a stepper's button at its
   * bound, a blank want line's face). Above 0 and under 1 (tools/check-glass-contrast.mjs). Not a pane kind's `dim`, which darkens the backdrop behind a pane.
   */
  readonly dim: { readonly opacity: number };
  /** The skewed controls' measure; any field not given is the engine's default, merged field by field (DEFAULT_CONTROLS, engine/ui/glass/apply.ts). */
  readonly controls?: GlassControlsInput;
  /** Either feel's tokens, over the engine's defaults (engine/ui/glass/motion-tokens.ts). */
  readonly motion?: GlassMotion;
  /** The ten type roles (`--kb-glass-type-<role>*`). */
  readonly type: Readonly<Record<GlassRole, GlassType>>;
  /** Weights by name (`--kb-glass-weight-<name>`). */
  readonly weights: Readonly<Record<string, number>>;
  /** Leadings by name, unitless (`--kb-glass-leading-<name>`). */
  readonly leadings: Readonly<Record<string, number>>;
  /** Letter spacings by name, in em (`--kb-glass-tracking-<name>`). */
  readonly trackings: Readonly<Record<string, number>>;
  /** The five strengths a color is mixed at, in percent, each above 0 and under 100 and rising (`--kb-glass-strength-<name>`). Optional for an engine theme, which then draws on tokens.css's plain defaults; the instance's glass.json must give them (`tools/check-glass-contrast.mjs`). */
  readonly strengths?: Readonly<Record<GlassStrength, number>>;
  /** The four line weights, in whole px and rising (`--kb-glass-line-<name>`): an edge and every hairline, a frame, a mark, a side bar. Optional on the same terms as `strengths`. */
  readonly lines?: Readonly<Record<GlassLine, number>>;
  /** Spacing steps by name, in px, whole and rising (`--kb-glass-space-<name>`). */
  readonly space: Readonly<Record<string, number>>;
  /** Named lengths of the layout (`--kb-glass-measure-<name>`). */
  readonly measures: Readonly<Record<string, GlassMeasure>>;
  readonly fonts: readonly GlassFont[];
  /** Each class's glass colors, by the class's key. */
  readonly classes: Readonly<Record<string, GlassClassColor>>;
  /** The orbs: six gradients and the orb's body. */
  readonly orbs: { readonly gradients: readonly GlassOrbStops[]; readonly body: { readonly core: string; readonly edge: string } };
}

/** An instance's code of conduct: a version and its sections, read by engine/ui/conduct/Conduct.tsx. */
export interface ConductUi {
  readonly version: number;
  readonly sections: readonly { readonly key: string; readonly title: string; readonly text: string }[];
  /** Words for the moderation emails in place of the engine's (engine/mail/conduct.ts); a template left out keeps the engine's. */
  readonly mail?: ConductMailOverride;
}

/** Where this deployment's source can be had (AGPL section 13), its content terms, and its credits (the licensing design, section 5). */
export interface Licensing {
  /** An https URL where the source this deployment runs can be had. */
  readonly source: string;
  /** The instance's own terms, Markdown, drawn on /license through the guide's renderer. */
  readonly terms: string;
  /** The credits /license lists (Task 5 fills it; [] until then). */
  readonly credits: readonly LicenseCredit[];
}
export interface LicenseCredit {
  readonly work: string;
  readonly maker: string;
  readonly terms: string;
  readonly termsUrl?: string;
  readonly source?: string;
  readonly note?: string;
}

/** One view of a piece of gear: its picture's URL (a file the bundler resolved), and its size and pivot in the picture's own pixels. */
export interface GearViewArt extends GearViewShape { readonly art: string }

export interface InstanceUi {
  /** The application form: its questions, weights and words (engine/rules/application.ts); `applicationProblems` holds it to the classes. */
  readonly application: ApplicationForm;
  /** The themes a player may pick; the first is the house theme, used when the account says "system". */
  readonly themes: readonly ThemeOption[];
  /** The sounds the instance supplies, each with its bus and caption (docs/plans/2026-11-11-laugh-track-plan.md); none means a silent instance. */
  readonly sounds?: SoundsUi;
  /**
   * The sounds the glass asks for (engine/ui/glass/cues.ts): a cue's name, or `cue:variant`, to a key of `sounds.slots`. A cue it names nothing for is silent.
   * Which cues are captioned, and which voice each plays in, is the engine's (the cue table), not the instance's.
   */
  readonly glassSounds?: { readonly cues: Readonly<Record<string, string>> };
  /**
   * The sounds an event band (a reveal or an announced Turn in a thread; docs/plans/2026-12-14-event-band-design.md, section 7) plays: a key of `sounds.slots` for each of its five
   * cues, and for the hit, one for each class by the class's key (a class with none takes `cues.hit`). A cue it names nothing for is silent; an instance with none has silent bands.
   */
  readonly eventBand?: { readonly cues: Partial<Record<EventBandCue, string>>; readonly hits?: Readonly<Record<string, string>>;
    /** A move band's hit for each of its stories, a key of `sounds.slots` (docs/plans/2026-12-17-move-band-design.md, section 6); a story with none takes `cues.hit`. */
    readonly moveHits?: Readonly<Partial<Record<MoveBandStory, string>>>;
  };
  /**
   * The sounds the board itself makes (docs/plans/2026-12-16-board-click-design.md): `navigate` is a key of `sounds.slots` the board plays when it starts toward a page
   * (engine/ui/frame/NavClick.tsx), and a board button that loads plays it too (engine/ui/button/BoardButton.tsx). `land` is a post's stamp (engine/ui/thread/use-stamp.ts):
   * `key` the full sound, `still` the render for a post shown at once, and `leadMs` how far into the full sound the stamp falls, which is when the post is shown.
   * An instance that names none of these has a silent board.
   */
  readonly boardSounds?: { readonly navigate?: string; readonly land?: { readonly key: string; readonly still: string; readonly leadMs: number } };
  /**
   * The sounds a play's landing makes (engine/ui/cards/Landing.tsx; docs/plans/2026-12-16-play-landing-design.md): `throws` is played as the card flies, `hits` as it lands,
   * each keyed by the card's flavor, or `back` for a card thrown face down, to a key of `sounds.slots`. A sound it names nothing for is silent; an instance with none has silent landings.
   */
  readonly landing?: {
    readonly throws: Partial<Record<Alignment | 'back', string>>;
    readonly hits: Partial<Record<Alignment | 'back', string>>;
  };
  /** The four quadrants' labels on the reaction picker. */
  readonly quadrantLabels: Readonly<Record<Quadrant, string>>;
  /** What this instance calls each stance a staff character takes toward the crowd, on a staff profile's Crowd Response section. */
  readonly stanceLabels: Readonly<Record<Stance, string>>;
  /**
   * The class whose glass colors (`GlassTheme.classes`) each quadrant wears on the reaction picker,
   * by the class's key: its tint and its label in the class's large text, as the React board draws
   * them. A quadrant the instance gives no class is drawn in the glass's own text.
   */
  readonly quadrantClasses?: Readonly<Partial<Record<Quadrant, string>>>;
  /**
   * The keys of every card that covers the row (`CardUi.coversRow`) or fills it (`CardUi.fillsRow`), outermost first: the one order the row's layers nest in, whatever the
   * order they were played in (a stack of one card is latest outermost). The fold (`foldsRow`) is outside all of them and is not listed. `rowOrderProblems` holds it to the cards.
   */
  readonly rowOrder?: readonly string[];
  /**
   * The instance's secret emoji pool (docs/plans/2026-11-29-secret-emoji-design.md, section 3): each entry's `hash` is `codewordHash` of its codeword (the codeword is never written here),
   * its spoken `name`, and its picture's address (`art`). A codeword in a post's plain words, and a reaction's chip or picker button for one, is drawn as its picture. Absent means none.
   */
  readonly secretEmoji?: readonly { readonly hash: string; readonly name: string; readonly art: string }[];
  /**
   * The group bars' looks (docs/plans/2026-12-13-group-bars-design.md): `offices` is the color of the Administrator bar (`boss`) and the Moderator bar (`mod`), each a #rrggbb,
   * where the instance names one; `art` is the URL of a group's own 72 by 11 picture, by the group's key, which the pixel bar draws; `smooth` is the URL of its 144 by 19 picture, by the group's key, which the gel and flat bars draw.
   * A group with none is drawn hatched, or striped where it is a striped group.
   */
  readonly bars?: { readonly offices?: Partial<Record<'boss' | 'mod', string>>; readonly art?: Readonly<Record<string, string>>; readonly smooth?: Readonly<Record<string, string>> };
  /** Each class's look, by the class's key. */
  readonly classLooks: Readonly<Record<string, ClassLook>>;
  /**
   * A ledger reason (a class's `face.cheered`) as one plain sentence for the player's own log,
   * saying what the character did or drew. The log prints the amount, and where a line has them
   * the Act and the quadrant, beside it. Never who reacted.
   *
   * `params` are the numbers the sentence states (the core loop design, section 6, #57): a settled
   * line's own, which the settlement wrote into its ledger row (`ledger.params`, 0073), so a line
   * settled before a retune says the numbers it was settled under; and, for a row with none and for
   * the live estimate, the economy as the server holds it now (`economyNow`).
   *
   * `amount` is a settled line's own, in hundredths, given so that a reason whose line can take pay back (a card's boost, when a vote it paid
   * for moves away) can say so in words of its own; the live estimate gives none.
   */
  readonly reasonWords: (reason: string, params: Readonly<Record<string, number | string>>, amount?: number) => string;
  readonly copy: UiCopy;
  /** Each pip style's images, by key; `default` is always there. */
  readonly pips: Readonly<Record<string, PipImages>>;
  /** The glass: smoke, tokens, fonts and class colors for every screen outside the board. */
  readonly glass: GlassTheme;
  /** The instance's pictures for its personas, by the key its rules name (`DeveloperPersona.avatar`) as a URL; a persona with none is drawn as an initial. */
  readonly avatars?: Readonly<Record<string, string>>;
  /**
   * The instance's pictures for its staff personas, by the roster key (`Persona.key`, or `Agency.key`): a square, and a portrait where it has one (engine/ui/data/staff-faces.ts
   * gives them to the persona's character); a persona with none is drawn as an initial.
   */
  readonly staffAvatars?: Readonly<Record<string, { readonly square: string; readonly portrait?: string }>>;
  /** How each card draws and describes itself, one per card key the instance sells; a card with none is shown as its tag alone (engine/ui/cards/types.ts). */
  readonly cards: readonly CardUi[];
  /** How each pack the instance sells draws itself, by the rules' `PackRules.key`: its name and its face art, placed as a card's face art is (engine/ui/cards/types.ts, `CardArt`). */
  readonly packs: Readonly<Record<string, { readonly name: string; readonly art: PackArtLook }>>;
  /**
   * Each piece of gear's art, by the rules' `GearRules.key`: `default`, the view drawn when a piece names none (or one the item does not ship),
   * and `views`, one `GearViewArt` for each view the item ships. A rendered item's numbers (each view's size and pivot) come from the `views.json`
   * beside its pictures, so the picture and its geometry are written once.
   */
  readonly gear: Readonly<Record<string, { readonly default: GearView; readonly views: Readonly<Partial<Record<GearView, GearViewArt>>> }>>;
  /** Each trophy kind's badge art, by the rules' `TrophyRules.key`, as a URL the bundler resolved. */
  readonly trophies: Readonly<Record<string, { readonly art: string; /** A sprite's size in its own pixels, each a whole number from 1 to 16, drawn at a whole scale; absent for smooth art. */ readonly sprite?: TrophySprite }>>;
  /**
   * The instance's look for a card's back (`PostcardBack`), each a URL the bundler resolved. `mark` is drawn at the center of the
   * back's crossed bands; without it the back is the bands alone. `canvas` is a picture for the back, a canvas as a card's is
   * (specs/card-art.md); a back with its picture draws that, and no mark over it. Both are the instance's, never a card's, and
   * every card has the same back, so a back still says nothing about the card it is. `canvasSet` is a raster picture's smaller
   * copies, as a card's art has (`CardArt.canvasSet`).
   */
  readonly cardBack?: { readonly mark: string; readonly canvas?: string; readonly canvasSet?: readonly ArtCopy[] };
  /**
   * The instance's throbber, the picture in the toolbar's corner box (engine/ui/frame/Throbber.tsx): a URL the bundler resolved for one
   * image of `frames` square frames side by side, frame 0 the one shown at rest. While a page opens the frames step round in one second.
   * Without it the engine draws its own globe and ring.
   */
  readonly throbber?: { readonly strip: string; readonly frames: number };
  /**
   * The pictures the instance's prose names with `{{icon:<name>}}` (engine/ui/guide/markdown.ts), each an element the instance draws,
   * sized in `em` so it follows the words around it. The engine wraps one hidden from a screen reader, since an icon is decoration
   * beside words that say the same thing. A name its prose uses and this lacks is an instance fault (`instanceUiProblems`).
   */
  readonly proseIcons?: Readonly<Record<string, ReactNode>>;
  /** The instance's onboarding words, in its developer persona's voice (docs/plans/2026-11-02-onboarding-plan.md, Task 4). */
  readonly onboarding: OnboardingUi;
  /** The instance's Strategy Guide: its prose, and Gabe's hint for each class (docs/plans/2026-11-02-onboarding-plan.md, Task 8). */
  readonly guide: GuideUi;
  /**
   * The instance's code of conduct (docs/plans/2026-11-02-conduct-design.md, section 9): versioned, so an account accepts the current
   * version. Each section's `key` is its anchor on /conduct, its `title` the bold sentence, its `text` plain Markdown.
   */
  readonly conduct: ConductUi;
  /** Where this deployment's source can be had, its content terms and its credits: the footer's Source link and the /license page (docs/plans/2026-11-25-licensing-design.md, section 5). */
  readonly licensing: Licensing;
  /** What a signed-out visitor meets: a made-up sample thread, the developer persona's note and the HUD's prompt (docs/plans/2026-11-05-front-door-design.md, section 4). */
  readonly frontDoor: FrontDoorUi;
}

/** A made-up character in the front door's sample thread; there is no profile behind it. */
export interface FrontDoorCharacter {
  /** Unique in the cast: what a post's `by` names. */
  readonly key: string;
  readonly name: string;
  /** The postbit's custom title, as a character's. */
  readonly title?: string;
  /** Which of the instance's ranks the postbit draws (an index into `instance.ranks`). */
  readonly rank: number;
  readonly posts: number;
  /**
   * The class this character's player revealed, and when: drawn by the postbit's own class bar, so a sample cast
   * can show one of each class through a mechanic the game has. None keeps the class hidden, as a character's is until its player reveals it.
   */
  readonly revealed?: { readonly class: string; readonly at: string };
  /** The sample character's pictures, URLs the instance's bundler gives; none keeps the initial the postbit draws where a character has no avatar. */
  readonly avatarSquare?: string;
  readonly avatarPortrait?: string;
}

/** A post in the front door's sample thread. */
export interface FrontDoorPost {
  /** The key of a cast member. */
  readonly by: string;
  /** BBCode; `{{setting:<path>}}` is filled from the instance's settings, as the guide's are. */
  readonly body: string;
  /** The counts the post starts with, by reaction key; a visitor's own reactions are added on their screen alone. */
  readonly reactions: Readonly<Record<string, number>>;
  /**
   * Cards played on the post, each shown by its card's mark and drawn by its `CardUi.Effect`: its key, who cast it (a cast key), its
   * config (a seeded card's seed included), its layer where the card stacks (1 when none is given), the caster's message on it (none when
   * not given), and the counts its play starts with.
   * `id` names the play, unique in the thread, where its card rolls something from the play's id and the instance wants a particular roll
   * (front-door/ids.ts); none gives it its place in the thread.
   */
  readonly plays?: readonly {
    readonly id?: string;
    readonly card: string; readonly by: string; readonly config: Readonly<Record<string, unknown>>;
    readonly layer?: number; readonly message?: string; readonly reactions?: Readonly<Record<string, number>>;
    readonly state?: Readonly<Record<string, unknown>>;
    readonly draws?: readonly { readonly by: string; readonly draw: unknown }[];
  }[];
}

/**
 * The front door: the sample thread a signed-out visitor reads in place of the board, which stays hidden. Every word is the instance's,
 * committed and approved by the owner in review; nothing in it is read from the server (`instanceUiProblems` holds it to the instance).
 */
export interface FrontDoorUi {
  /** The sample thread's title. */
  readonly title: string;
  /** The crumb's last step, after the site's name: the visible words that say the thread is a sample, and the region's name. */
  readonly label: string;
  readonly cast: readonly FrontDoorCharacter[];
  readonly posts: readonly FrontDoorPost[];
  /** The developer persona's closing post, Markdown with `{{setting:<path>}}` markers, drawn through the guide's renderer. */
  readonly note: string;
  /** The HUD's plate signed out: its heading and the one line under it. */
  readonly prompt: { readonly title: string; readonly line: string };
}

export interface GuideAside {
  /**
   * What is drawn. The engine hides it from a screen reader and names the figure with `alt`. It fills the width its box gives it, which on a
   * phone narrower than `width.phone` is the prose's: the figure does not clip, so a drawing of fixed pixels would lean out of it.
   */
  readonly draw: ReactNode;
  readonly alt: string;
  /** Its width in CSS pixels on the desktop layout and on the phone's (at most the prose's width on the phone). */
  readonly width: { readonly desktop: number; readonly phone: number };
}

/**
 * The Strategy Guide's words from an instance. `markdown` is the guide's prose: the Markdown engine/ui/guide/markdown.ts reads, with its
 * markers (the letter, the reaction grid, the classes, the cards) and `{{setting:<path>}}` for every number, so a retune keeps it true.
 * `hints` is one line for each of the instance's classes, in the persona's voice, shown with the class's own description; the keys are
 * exactly the instance's classes (tools/check-guide.mjs). `asides` are the pictures the guide's Markdown, or the welcome letter, names with `<!-- kayfabb:aside <name> -->`:
 * an aside is a block the instance draws and the engine places (floated beside the prose on the desktop, centered on its own lines on a phone),
 * named for a screen reader by its alt text; a name either uses and `asides` lacks fails the build (`instanceUiProblems`).
 */
export interface GuideUi {
  readonly markdown: string;
  readonly hints: Readonly<Record<string, string>>;
  /** The pictures the guide's Markdown and the welcome letter name with `<!-- kayfabb:aside <name> -->`. */
  readonly asides?: Readonly<Record<string, GuideAside>>;
  /**
   * What the guide's asides need fetched before the page's first render (a picture's own chunk, say), so they are drawn with it and the page
   * does not fill in after. The guide's route and the welcome's await it beside their own chunks (web/src/App.tsx); an aside's `draw` still works where
   * nothing awaited it, drawing a placeholder until its piece lands.
   */
  readonly preload?: () => Promise<unknown>;
}

/**
 * The words onboarding needs from an instance. `tips` has every tip key the engine knows and none it does not
 * (`instanceUiProblems`, engine/ui/tips/problems.ts); each is a title (what the spotlight is headed) and a line. `letter` is the
 * welcome page's letter, Markdown (Task 7 draws it), which may name `GuideUi.asides`.
 */
export interface OnboardingUi {
  readonly tips: Readonly<Record<TipKey, { readonly title: string; readonly line: string; /** The label of the button the engine gives this tip (`ACTION_TIPS`, engine/ui/tips/keys.ts). */ readonly action?: string }>>;
  readonly letter: string;
}
