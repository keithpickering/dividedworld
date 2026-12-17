/**
 * The board match: whether a screen the app renders is the screen its board draws. A pure function
 * over two snapshots, with no Playwright in it, so e2e/board-match.test.ts can drive it red on a
 * plain object; e2e/board-snapshot.ts reads the snapshots out of a page, and e2e/boards.spec.ts
 * runs both.
 *
 * A manifest (e2e/boards/<NN>-<name>.ts, or e2e/boards/<folder>/<NN>-<name>.ts for a later folder's board) lists a board's landmarks by role and accessible name. A
 * snapshot says, for each landmark, whether it was found, where, and how its first text is set. The
 * comparison is what docs/plans/2026-10-30-glass-to-the-boards-plan.md section 2.3 specifies: a box
 * within 8px of the board's position and 4px of its size (a popover's parts measured from its own corner,
 * where the manifest says so), the same font family, size and weight,
 * the same opaque color, letter-spacing within half a pixel. It never compares the smoke's pixels,
 * numbers, or anything a manifest leaves out.
 *
 * A mismatch is always a finding, never a skip: a landmark the build lacks, a landmark the board
 * lacks (the manifest is wrong), a `buildName` that matches nothing in the build.
 */

/** How a landmark's box is compared: `full` (the default), x and y only, y and height only, height only (`tall`, a part whose place stands under rows only the build draws, so only its height is the board's), width and height only, x and width only (`across`), horizontal center and y (`center`, for a box whose width follows its words), or not at all. */
export type BoxMode = 'full' | 'position' | 'height' | 'tall' | 'size' | 'across' | 'center' | 'none';

export interface Landmark {
  /** Names the landmark in a snapshot and a report; unique in its manifest. */
  readonly id: string;
  /** An ARIA role, as `getByRole` takes it, or `text` for a part with no role, found by its own words (`getByText`). */
  readonly role: string;
  /** The board's accessible name, matched whole and without case. */
  readonly name: string;
  /** The build's accessible name where a decision makes it differ from the board's. */
  readonly buildName?: string;
  /** The build's role where a decision makes it differ from the board's (the board draws a link where the build has a button, or bare text where the build has a group: `text` on one side only is allowed). */
  readonly buildRole?: string;
  /** Another landmark's id: the search is made inside that one. */
  readonly within?: string;
  /**
   * Another landmark's id, earlier in the manifest: this one's x and y are compared as offsets from
   * that one's top-left on each side, for the parts of a popover whose own place follows a page the
   * board only draws (the React board's picker over its post). Width and height are compared as ever.
   */
  readonly origin?: string;
  /**
   * `bottom`: this one's y is measured from its origin's bottom edge rather than its top, for a part that flows under a block of
   * words (the Settlement's ways out under its Turn card), whose height a browser's own text metrics can change by a line. Only with
   * `origin`.
   */
  readonly originEdge?: 'top' | 'bottom';
  /** Which of several matches (0 is the first). */
  readonly nth?: number;
  /** Which of the build's matches, where the build names a landmark the board leaves unnamed (`nth` otherwise). */
  readonly buildNth?: number;
  readonly box?: BoxMode;
  /**
   * Where a decision moves the build's place from the board's, in px: the build is held to the board's place plus this, within the same
   * tolerance, so a part that a decision moved (the dialog frame's bar, which holds Close where the board's picker holds it at the foot)
   * is still held to where it stands now, and a shift the manifest has wrong fails. `height` is the same for a box the shift made taller (the picker's, by its bar) or, negative, shorter (the Log's tab row, by 6px). `width` is the same for a text the type scale (the glass polish, design section 7: every board size token at 1.25 times) made wider than the board draws it; a shift that moves a box's width is only ever that.
   */
  readonly buildShift?: { readonly x?: number; readonly y?: number; readonly height?: number; readonly width?: number };
  /** `false` for a landmark whose type is not the glass's to compare (an image). */
  readonly type?: boolean;
  /**
   * The build's font size in px where a decision moves it off the board's (the React picker's
   * quadrant labels, 24px by the owner's answer on #54, where the board draws 22px): the build is
   * held to it, and the rest of its type to the board's.
   */
  readonly buildSize?: number;
  /**
   * The build's weight, letter-spacing (px), color and font family where a decision moves them off the board's (the glass type scale, a theme's lettering): where it
   * gives a field the build is held to that value (spacing within `SPACING_TOLERANCE`, family by its first name without case) and the board's is not compared; the fields it
   * leaves out are held to the board's. A value that is the board's own is a departure that is none, and fails.
   */
  readonly buildType?: { readonly weight?: number; readonly letterSpacing?: number; readonly color?: string; readonly family?: string };
  /**
   * A CSS selector for the build's element whose whole text is this landmark's words, for a text the build wraps in an inner span (a Chrome button's label, a
   * skewed button's upright label): `getByText` lands on the innermost element, the label, where the board's box is the button. Only with role `text`.
   */
  readonly buildSelector?: string;
}

export interface BoardManifest {
  /** The board's id: its file name without `.html`, such as `01-main`. */
  readonly board: string;
  readonly size: { readonly width: number; readonly height: number };
  /** What renders the build side: the app at a fixture moment, or a story. */
  readonly build: { readonly moment: string } | { readonly story: string };
  /**
   * Controls pressed on the build's page, in order, before it is read: a board that draws a state
   * the player reaches by a press (the Phone board's hand, open) is reached the same way.
   */
  readonly press?: readonly Press[];
  readonly landmarks: readonly Landmark[];
  /**
   * Further build sides of the same board page, each compared against it on its own: a board that
   * draws two screens at once (the Cards board's hand sheet, a story, and its play form, the app)
   * has one build for each. A side has its own build, presses and landmarks; its ids stand alone.
   */
  readonly also?: readonly BoardSide[];
  /**
   * A theme's recoloring of the board's inks, as pairs of a board ink and the build ink that replaced it: a landmark whose board color is
   * a pair's first may stand in the build in that pair's second, and a board ink may pair with more than one (House's black is now its
   * text and its links). A landmark's `buildType.color` is still the one color it is held to. Each pair is a decision of a design, and
   * the manifest that gives them says which.
   */
  readonly inks?: readonly (readonly [board: string, build: string])[];
}

/**
 * A control pressed on the build's page: found by role and whole name, the `nth` match of those (the first by default; -1 is the last). Or `{ scroll: 'top' }`, which
 * returns the page to its top, as a reader arrives at it: a fill scrolls the page to bring its field into view, by an amount that follows how the words above the field wrap,
 * and a sticky bar (the phone's menu) then stands at the window's top over a page whose parts have moved by that scroll, so a part measured from the bar moves with how the
 * words above it wrap. A manifest whose parts are measured from such a bar ends its presses with it.
 */
export type Press = ControlPress | { readonly scroll: 'top' };

export interface ControlPress {
  readonly role: string;
  readonly name: string;
  readonly nth?: number;
  /** Words typed into a text box in place of a press (the play form's message), to reach the state the board draws it in. */
  readonly fill?: string;
}

/** One further build side of a board (`BoardManifest.also`). */
export interface BoardSide {
  /** Names the side in the test's title and the report's folder. */
  readonly name: string;
  readonly build: BoardManifest['build'];
  readonly press?: readonly Press[];
  readonly landmarks: readonly Landmark[];
}

export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** How a landmark's first text is set, as the browser computes it (`color` as `rgb()` or `rgba()`, lengths in px). */
export interface TypeRead {
  readonly family: string;
  readonly size: number;
  readonly weight: number;
  readonly color: string;
  readonly letterSpacing: number;
}

/** `withWindow`: the build's landmark moves with the window (inside it, not standing with the screen); only those are shifted by `shiftSnapshot`. Absent is false. */
export interface Shot { readonly id: string; readonly found: boolean; readonly box?: Box; readonly type?: TypeRead; readonly withWindow?: boolean }
export interface Snapshot { readonly shots: readonly Shot[] }

export interface Mismatch {
  readonly landmark: string;
  readonly field: string;
  readonly board: string;
  readonly build: string;
  readonly message: string;
}

/** The tolerances, in px. */
export const POSITION_TOLERANCE = 8;
export const SIZE_TOLERANCE = 4;
export const SPACING_TOLERANCE = 0.5;

const mismatch = (landmark: string, field: string, board: string, build: string, note = ''): Mismatch => ({
  landmark, field, board, build,
  message: field === 'presence' ? `${landmark}: ${note}` : `${landmark}: ${field} is ${build} in the build, ${board} on the board${note ? ` (${note})` : ''}`,
});

/** `rgb(r, g, b)`, `rgba(r, g, b, a)`, `rgb(r g b / a)` (channels may be percents), a hex color or `transparent`, as channels 0-255 and alpha 0-1; null when unreadable. */
type Rgba = { r: number; g: number; b: number; a: number };
function parseColor(value: string): Rgba | null {
  const text = value.trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join('') : hex[1]!;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  const fn = /^rgba?\(([^)]+)\)$/.exec(text);
  if (!fn) return null;
  const raw = fn[1]!.split(/[\s,/]+/).filter(Boolean);
  if (raw.length < 3 || raw.length > 4) return null;
  /* A percent is of 255 in a color channel and of 1 in the alpha. */
  const parts = raw.map((p, i) => (p.endsWith('%') ? (parseFloat(p) / 100) * (i < 3 ? 255 : 1) : parseFloat(p)));
  if (parts.some(Number.isNaN)) return null;
  return { r: Math.round(parts[0]!), g: Math.round(parts[1]!), b: Math.round(parts[2]!), a: parts[3] ?? 1 };
}

const firstFamily = (family: string) => family.split(',')[0]!.trim().replace(/^["']|["']$/g, '').toLowerCase();

function compareBox(id: string, mode: BoxMode, board: Box, build: Box, origin?: string): Mismatch[] {
  if (mode === 'none') return [];
  const fields: { name: keyof Box; tolerance: number }[] = [];
  if (mode === 'full' || mode === 'position') fields.push({ name: 'x', tolerance: POSITION_TOLERANCE }, { name: 'y', tolerance: POSITION_TOLERANCE });
  if (mode === 'across') fields.push({ name: 'x', tolerance: POSITION_TOLERANCE }, { name: 'width', tolerance: SIZE_TOLERANCE });
  if (mode === 'height') fields.push({ name: 'y', tolerance: POSITION_TOLERANCE });
  if (mode === 'full' || mode === 'size') fields.push({ name: 'width', tolerance: SIZE_TOLERANCE }, { name: 'height', tolerance: SIZE_TOLERANCE });
  if (mode === 'height' || mode === 'tall') fields.push({ name: 'height', tolerance: SIZE_TOLERANCE });
  const measured = origin === undefined ? '' : `, measured from ${origin}`;
  if (mode === 'center') {
    const centers: { name: string; board: number; build: number; tolerance: number }[] = [
      { name: 'center-x', board: board.x + board.width / 2, build: build.x + build.width / 2, tolerance: POSITION_TOLERANCE },
      { name: 'y', board: board.y, build: build.y, tolerance: POSITION_TOLERANCE },
    ];
    return centers.filter((f) => Math.abs(f.board - f.build) > f.tolerance)
      .map((f) => mismatch(id, f.name, String(f.board), String(f.build), `more than ${f.tolerance}px apart${measured}`));
  }
  return fields.filter((f) => Math.abs(board[f.name] - build[f.name]) > f.tolerance)
    .map((f) => mismatch(id, f.name, String(board[f.name]), String(build[f.name]), `more than ${f.tolerance}px apart${measured}`));
}

/** A box's place as an offset from another's top-left. */
const offsetFrom = (box: Box, origin: Box, edge: 'top' | 'bottom' = 'top'): Box => ({ ...box, x: box.x - origin.x, y: box.y - origin.y - (edge === 'bottom' ? origin.height : 0) });

function compareType(id: string, board: TypeRead, build: TypeRead, decidedSize?: number, decided?: Landmark['buildType'], inks?: BoardManifest['inks']): Mismatch[] {
  const out: Mismatch[] = [];
  if (decided?.family !== undefined) {
    if (firstFamily(decided.family) === firstFamily(board.family)) out.push({ ...mismatch(id, 'font-family', board.family, board.family, `a departure that is none: the manifest's buildType names the board's own font-family ${board.family}`) });
    else if (firstFamily(decided.family) !== firstFamily(build.family)) out.push({ ...mismatch(id, 'font-family', decided.family, build.family), message: `${id}: font-family is ${build.family} in the build, ${decided.family} by decision` });
  } else if (firstFamily(board.family) !== firstFamily(build.family)) out.push(mismatch(id, 'font-family', board.family, build.family));
  if (decidedSize !== undefined) {
    if (build.size !== decidedSize) out.push({ ...mismatch(id, 'font-size', String(decidedSize), String(build.size)), message: `${id}: font-size is ${build.size} in the build, ${decidedSize} by decision` });
  } else if (board.size !== build.size) out.push(mismatch(id, 'font-size', String(board.size), String(build.size)));
  const none = (field: string, value: string) => mismatch(id, field, value, value, `a departure that is none: the manifest's buildType names the board's own ${field} ${value}`);
  const by = (field: string, want: string, got: string): Mismatch => ({ ...mismatch(id, field, want, got), message: `${id}: ${field} is ${got} in the build, ${want} by decision` });
  if (decided?.weight !== undefined) {
    if (decided.weight === board.weight) out.push(none('font-weight', String(board.weight)));
    else if (build.weight !== decided.weight) out.push(by('font-weight', String(decided.weight), String(build.weight)));
  } else if (board.weight !== build.weight) out.push(mismatch(id, 'font-weight', String(board.weight), String(build.weight)));
  if (decided?.color !== undefined) {
    const want = parseColor(decided.color);
    const a = parseColor(board.color);
    const b = parseColor(build.color);
    if (!want || !a || !b) out.push(mismatch(id, 'color', decided.color, build.color, 'a color that cannot be read'));
    else if (a.a === 1 && a.r === want.r && a.g === want.g && a.b === want.b) out.push(none('color', board.color));
    else if (b.a !== 1 || want.a !== 1) out.push(mismatch(id, 'color', decided.color, build.color, 'a translucent color is not an opaque match'));
    else if (b.r !== want.r || b.g !== want.g || b.b !== want.b) out.push(by('color', decided.color, build.color));
  } else {
    const a = parseColor(board.color);
    const b = parseColor(build.color);
    const same = (x: Rgba, y: Rgba) => x.r === y.r && x.g === y.g && x.b === y.b && x.a === y.a;
    const pairs = (inks ?? []).map(([from, to]) => ({ from: parseColor(from), to: parseColor(to), text: `${from} to ${to}` }));
    const unread = pairs.find((p) => !p.from || !p.to);
    const paired = a ? pairs.filter((p) => p.from && same(p.from, a)).map((p) => p.to!) : [];
    if (!a || !b) out.push(mismatch(id, 'color', board.color, build.color, 'a color that cannot be read'));
    else if (unread) out.push(mismatch(id, 'color', board.color, build.color, `a color that cannot be read in the manifest's inks: ${unread.text}`));
    else if (a.a !== 1 || b.a !== 1) out.push(mismatch(id, 'color', board.color, build.color, 'a translucent color is not an opaque match'));
    else if (!same(a, b) && !paired.some((p) => same(p, b))) {
      const named = paired.map((p) => `rgb(${p.r}, ${p.g}, ${p.b})`).join(' or ');
      out.push(mismatch(id, 'color', board.color, build.color, named ? `nor ${named}, the ink the manifest pairs with it` : ''));
    }
  }
  if (decided?.letterSpacing !== undefined) {
    if (Math.abs(decided.letterSpacing - board.letterSpacing) <= SPACING_TOLERANCE) out.push(none('letter-spacing', String(board.letterSpacing)));
    else if (Math.abs(decided.letterSpacing - build.letterSpacing) > SPACING_TOLERANCE) {
      out.push({ ...mismatch(id, 'letter-spacing', String(decided.letterSpacing), String(build.letterSpacing)), message: `${id}: letter-spacing is ${build.letterSpacing} in the build, ${decided.letterSpacing} by decision (more than ${SPACING_TOLERANCE}px apart)` });
    }
  } else if (Math.abs(board.letterSpacing - build.letterSpacing) > SPACING_TOLERANCE) {
    out.push(mismatch(id, 'letter-spacing', String(board.letterSpacing), String(build.letterSpacing), `more than ${SPACING_TOLERANCE}px apart`));
  }
  return out;
}

/**
 * How far a windowed build's column stands from where the maximized board drew it, in px: the board is drawn with its column centered
 * on the whole screen, and a build wider than the window (frame/window-place.ts WINDOW_MAX) centers it in the window's own room, inside the sizing
 * frame and less the scrollbar's column, so the whole page stands a few px off. `page` is the build's measured column (`.kb-frame > .kb-page`),
 * `viewport` the screen's width. Subtracting the result from every build x compares the build as the maximized board was drawn.
 */
export function windowShift(viewport: number, page: { readonly left: number; readonly width: number }): number {
  return page.left - (viewport - page.width) / 2;
}

/** A snapshot with the box of every shot that stands `withWindow` moved left by `shift` px (see `windowShift`); the rest stand with the screen. A zero shift is the snapshot itself. */
export function shiftSnapshot(snapshot: Snapshot, shift: number): Snapshot {
  /* A shift that is no number would make every x NaN, and NaN is never more than 8px from anything: the match would pass by comparing nothing. */
  if (!Number.isFinite(shift)) throw new RangeError(`shiftSnapshot: the window's shift is ${shift}, not a number of px`);
  if (shift === 0) return snapshot;
  return { shots: snapshot.shots.map((s) => (s.box && s.withWindow ? { ...s, box: { ...s.box, x: s.box.x - shift } } : s)) };
}

/** Everything in the build that differs from its board, by the manifest's landmarks, in the manifest's order. */
export function compareBoard(board: Snapshot, build: Snapshot, manifest: BoardManifest): Mismatch[] {
  const out: Mismatch[] = [];
  for (const l of manifest.landmarks) {
    const b = board.shots.find((s) => s.id === l.id);
    const u = build.shots.find((s) => s.id === l.id);
    if (!b?.found) {
      out.push(mismatch(l.id, 'presence', 'missing', u?.found ? 'found' : 'missing', `missing on the board: the manifest is wrong about ${l.role} "${l.name}"`));
      continue;
    }
    if (!u?.found) {
      const asked = l.buildName ?? l.name;
      out.push(mismatch(l.id, 'presence', 'found', 'missing', `missing from the build: no ${l.role} named "${asked}"`));
      continue;
    }
    const shift = l.buildShift;
    const shifted = (box: Box): Box => (shift === undefined ? box : { ...box, x: box.x - (shift.x ?? 0), y: box.y - (shift.y ?? 0), height: box.height - (shift.height ?? 0), width: box.width - (shift.width ?? 0) });
    if (l.originEdge !== undefined && l.origin === undefined) {
      out.push(mismatch(l.id, 'origin', 'none', 'none', `measured from the ${l.originEdge} of nothing: originEdge needs an origin`));
    } else if (l.origin !== undefined) {
      const ob = board.shots.find((s) => s.id === l.origin);
      const ou = build.shots.find((s) => s.id === l.origin);
      if (!manifest.landmarks.some((m) => m.id === l.origin)) {
        out.push(mismatch(l.id, 'origin', l.origin, l.origin, `measured from ${l.origin}, which is no landmark of the manifest`));
      } else if (!ob?.found || !ou?.found || !ob.box || !ou.box) {
        out.push(mismatch(l.id, 'origin', ob?.found ? 'found' : 'missing', ou?.found ? 'found' : 'missing', `measured from ${l.origin}, which is missing, so its place cannot be compared`));
      } else if (b.box && u.box) out.push(...compareBox(l.id, l.box ?? 'full', offsetFrom(b.box, ob.box, l.originEdge), shifted(offsetFrom(u.box, ou.box, l.originEdge)), l.originEdge === 'bottom' ? `the bottom of ${l.origin}` : l.origin));
    } else if (b.box && u.box) out.push(...compareBox(l.id, l.box ?? 'full', b.box, shifted(u.box)));
    if (l.type !== false) {
      if (b.type && u.type) out.push(...compareType(l.id, b.type, u.type, l.buildSize, l.buildType, manifest.inks));
      else if (b.type || u.type) out.push(mismatch(l.id, 'font', b.type ? 'text' : 'no text', u.type ? 'text' : 'no text', 'one side has no text to read'));
    }
  }
  return out;
}

/**
 * Every build side of a board compared, the board's own first and then each of `also` in order, each
 * with its own manifest (its build, presses and landmarks; its ids stand alone) and the report folder
 * `<board>-<side>`. `compare` reads one side and returns its mismatches' words; a further side's are
 * led by its name, so a finding says which screen of the board it is about. A side is never skipped:
 * the list is the manifest's, whatever the first side found.
 */
export async function compareSides(
  manifest: BoardManifest,
  compare: (side: BoardManifest, folder: string, label: string | null) => Promise<string[]>,
): Promise<string[]> {
  const out = await compare(manifest, manifest.board, null);
  for (const side of manifest.also ?? []) {
    const found = await compare({ ...manifest, build: side.build, press: side.press, landmarks: side.landmarks, also: undefined }, `${manifest.board}-${side.name}`, side.name);
    out.push(...found.map((m) => `${side.name}: ${m}`));
  }
  return out;
}

/** A board file ends `.html`; a `.src.html` beside it is a generator's source, not a board. */
const isBoardFile = (f: string): boolean => f.endsWith('.html') && !f.endsWith('.src.html');

/**
 * The boards of the folders, in order, each with its id. A board in one of the first `bareFolders` folders keeps its bare file
 * name as its id (the manifests written before a second kind of folder existed are not renamed); a board in any later folder is
 * `<folder>/<name>`, since two later folders may each draw a `05-admin.html`. A bare id two folders share is reported in `shared`.
 */
export function boardIds(
  folders: readonly { name: string; files: readonly string[] }[],
  bareFolders: number,
): { boards: { id: string; folder: string; file: string }[]; shared: string[] } {
  const boards: { id: string; folder: string; file: string }[] = [];
  const shared: string[] = [];
  const seen = new Set<string>();
  folders.forEach((dir, i) => {
    for (const file of dir.files) {
      if (!isBoardFile(file)) continue;
      const base = file.slice(0, -'.html'.length);
      const id = i < bareFolders ? base : `${dir.name}/${base}`;
      if (seen.has(id)) shared.push(`${id} is drawn in two board folders`);
      else {
        seen.add(id);
        boards.push({ id, folder: dir.name, file });
      }
    }
  });
  return { boards, shared };
}

/**
 * Which boards the spec runs, from the folder's file names, the boards that have a manifest and the
 * pending map (board id to the part that builds it). The list is the folder's, so a board cannot be
 * left out by forgetting it: a board with no manifest that is not pending is a problem, a pending
 * board that has a manifest is one (the map went stale), and so is a name in either list that is no
 * board in the folder.
 *
 * A phone board is compared by the second export (`phone`) of the manifest of the board it belongs to, so it has no file of its
 * own: `phones` lists the ids those exports name. A phone board counts as having a manifest (so it needs no PENDING entry, and
 * is a stale one if it has it), is not run on its own, since its parent's test runs it, and is a problem if it also has a
 * manifest file of its own or names no board in the folder.
 *
 * `colorsOnly` is the boards no task ever gives a manifest (a dark twin, compared on colors by web/contrast.test.tsx, or a reference
 * drawing): they are neither run nor waiting, and one that gains a manifest, or is also pending, is a problem.
 */
export function boardsToRun(
  folder: readonly string[],
  manifests: readonly string[],
  pending: Readonly<Record<string, string>>,
  phones: readonly string[] = [],
  colorsOnly: Readonly<Record<string, string>> = {},
): { run: string[]; pending: string[]; problems: string[] } {
  const boards = folder.filter(isBoardFile).map((f) => f.slice(0, -'.html'.length)).sort();
  const has = new Set([...manifests, ...phones]);
  const phone = new Set(phones);
  const problems: string[] = [];
  const run: string[] = [];
  const waiting: string[] = [];
  for (const b of boards) {
    const part = pending[b];
    const only = colorsOnly[b];
    if (only !== undefined) {
      /* A colors-only board (a dark twin, a reference) is held by web/contrast.test.tsx and is never compared by landmarks. */
      if (has.has(b)) problems.push(`${b} is a colors-only board (${only}) and has a manifest: a colors-only board never has one`);
      if (part !== undefined) problems.push(`${b} is in both PENDING and COLORS_ONLY: it is one or the other`);
    } else if (has.has(b)) {
      if (!phone.has(b)) run.push(b);
      if (phone.has(b) && manifests.includes(b)) problems.push(`${b} is a phone export's board and has a manifest file of its own: keep one`);
      if (part !== undefined) problems.push(`${b} has a manifest and is still in PENDING (${part}): remove it from the map`);
    } else if (part !== undefined) waiting.push(b);
    else problems.push(`${b} has no manifest and is not in PENDING: write e2e/boards/${b}.ts, or name the part that builds it`);
  }
  for (const name of Object.keys(pending)) if (!boards.includes(name)) problems.push(`PENDING names ${name}, which is no board file in the folder`);
  for (const name of Object.keys(colorsOnly)) if (!boards.includes(name)) problems.push(`COLORS_ONLY names ${name}, which is no board file in the folder`);
  for (const name of manifests) if (!boards.includes(name)) problems.push(`e2e/boards/${name}.ts is a manifest for no board file in the folder`);
  for (const name of new Set(phones.filter((n, i) => phones.indexOf(n) !== i))) problems.push(`${name} is the phone board of more than one manifest: a phone board has one parent`);
  for (const name of phones) if (!boards.includes(name)) problems.push(`a phone export names ${name}, which is no board file in the folder`);
  return { run, pending: waiting, problems };
}

/** A phone board is compared at this size. */
export const PHONE_SIZE = { width: 390, height: 844 } as const;

/** A problem for each manifest whose `phone` export is not drawn at the phone size; `parent` is the manifest's board id. */
export function phoneSizeProblems(phones: readonly { readonly parent: string; readonly size: { readonly width: number; readonly height: number } }[]): string[] {
  return phones
    .filter((p) => p.size.width !== PHONE_SIZE.width || p.size.height !== PHONE_SIZE.height)
    .map((p) => `${p.parent}'s phone export is ${p.size.width} by ${p.size.height}: a phone board is compared at ${PHONE_SIZE.width} by ${PHONE_SIZE.height}`);
}

/**
 * Every glass screen is held to a board or says why it has none (a screen's `board`). A problem for a screen with neither, a
 * `board` that is no board's id (a board in `pending` is one: a screen may name a board its task has not built yet), and a
 * `{ none }` whose reason is empty or only whitespace.
 */
export function screensWithoutBoards(
  screens: readonly { readonly name: string; readonly board?: string | { readonly none: string } }[],
  ids: readonly string[],
  pending: Readonly<Record<string, string>>,
  colorsOnly: Readonly<Record<string, string>> = {},
): string[] {
  const known = new Set([...ids, ...Object.keys(pending), ...Object.keys(colorsOnly)]);
  const problems: string[] = [];
  for (const { name, board } of screens) {
    /* The type requires a board; an entry that reaches here without one is an untyped one (a cast, or a spec's own literal), which is what this catches. */
    if (board === undefined || board === null) problems.push(`"${name}" names no board and gives no reason it has none: set its \`board\` in e2e/glass-screens.ts`);
    else if (typeof board === 'string') {
      if (!known.has(board)) problems.push(`"${name}" names the board ${board}, which is no board's id`);
    } else if (typeof board.none !== 'string' || board.none.trim() === '') problems.push(`"${name}" has no board and an empty reason: say why in \`{ none }\``);
  }
  return problems;
}
