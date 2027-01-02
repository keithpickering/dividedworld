/**
 * The avatar cropper: one picture, two frames. The player picks a picture (a secondary glass button,
 * which opens the file input it labels, an input the eye never sees; the picture is
 * never uploaded as it is), and a portrait frame (from square to twice as tall as wide) and a
 * square frame inside it appear, the square at the portrait's top where a face usually is. Each
 * frame moves and resizes by pointer drag and by keyboard (arrows move, plus and minus resize; the
 * portrait's shape has buttons), with frames held as fractions of the picture they are cut from. On
 * Save each crop is drawn to a canvas and re-encoded as a WebP (crops.ts), so nothing but pixels is
 * sent; a file that would carry anything else is refused here. A recrop of the square alone cuts it
 * from the stored portrait, loaded from its public address, and sends only the square.
 *
 * A picture that moves is cut into moving files too (crops.ts), which takes long enough to count its
 * frames aloud and to be canceled. With motion reduced the stage and previews show its first frame.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useMotionReduced } from '../appearance.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { useKayfa } from '../context.tsx';
import type { Character, Frame } from '../data/api.ts';
import { cutAvatar, type Picture, type PictureIo } from './crops.ts';
import { composeFrames, defaultPortrait, defaultSquare, dragCorner, framePixels, moveFrame, moveInside, portraitProblem, reshapeSquare, scaleFrame, stepSide, tallness } from './frames.ts';
import { browserIo } from './picture.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { waitsLit } from '../wait.ts';

type Cutting =
  | { readonly kind: 'new'; readonly picture: Picture; readonly portrait: Frame; readonly square: Frame }
  | { readonly kind: 'recrop'; readonly picture: Picture; readonly square: Frame };

export interface AvatarEditorProps {
  readonly character: Character;
  readonly onSaved: (character: Character) => void;
  /** The browser's pieces, replaceable in a test (jsdom has no canvas). */
  readonly io?: PictureIo;
}

const STEP = 0.01;
const SCALE = 1.05;
const SHAPE = 0.02;

const words = (error: unknown) => (error instanceof Error && error.message ? error.message : 'That could not be done. Try again.');

interface FrameBoxProps {
  readonly label: string;
  readonly tone: 'portrait' | 'square';
  /** Where it sits on the picture, in fractions of the picture. */
  readonly place: Frame;
  readonly help: string;
  readonly onMove: (dx: number, dy: number) => void;
  readonly onScale: (factor: number) => void;
  /** Dragging the handle: how far across since the last movement, and where the frame's bottom right corner would be if it had followed the pointer all the way, in fractions of the picture. */
  readonly onCorner: (dx: number, corner: { readonly x: number; readonly y: number }) => void;
}

function FrameBox({ label, tone, place, help, onMove, onScale, onCorner }: FrameBoxProps) {
  const last = useRef<{ x: number; y: number } | null>(null);
  const mode = useRef<'move' | 'corner'>('move');
  /* The press, and the corner as it was then. */
  const press = useRef({ x: 0, y: 0, corner: { x: 0, y: 0 } });
  const key = (e: KeyboardEvent) => {
    const big = e.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-STEP * big, 0], ArrowRight: [STEP * big, 0], ArrowUp: [0, -STEP * big], ArrowDown: [0, STEP * big] };
    const m = moves[e.key];
    if (m) { e.preventDefault(); onMove(m[0], m[1]); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); onScale(SCALE); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); onScale(1 / SCALE); }
  };
  const down = (e: PointerEvent<HTMLElement>, how: 'move' | 'corner') => {
    e.preventDefault();
    e.stopPropagation();
    mode.current = how;
    last.current = { x: e.clientX, y: e.clientY };
    press.current = { x: e.clientX, y: e.clientY, corner: { x: place.x + place.w, y: place.y + place.h } };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const drag = (e: PointerEvent<HTMLElement>) => {
    const from = last.current;
    const stage = e.currentTarget.closest('.kb-crop-stage');
    if (!from || !stage) return;
    const r = stage.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const [dx, dy] = [(e.clientX - from.x) / r.width, (e.clientY - from.y) / r.height];
    last.current = { x: e.clientX, y: e.clientY };
    if (mode.current === 'move') onMove(dx, dy);
    else {
      const { x, y, corner } = press.current;
      onCorner(dx, { x: corner.x + (e.clientX - x) / r.width, y: corner.y + (e.clientY - y) / r.height });
    }
  };
  const up = () => { last.current = null; };
  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={label}
      aria-description={help}
      className="kb-crop-frame"
      data-kb-frame={tone}
      style={{ left: `${place.x * 100}%`, top: `${place.y * 100}%`, width: `${place.w * 100}%`, height: `${place.h * 100}%` }}
      onKeyDown={key}
      onPointerDown={(e) => down(e, 'move')}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <span className="kb-crop-corner" aria-hidden="true" onPointerDown={(e) => down(e, 'corner')} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} />
    </div>
  );
}

const SQUARE_STILL = 'The moving version of your portrait could not be read, so the new square will stay still.';

export function AvatarEditor({ character, onSaved, io = browserIo }: AvatarEditorProps) {
  const { api } = useKayfa();
  const [cutting, setCutting] = useState<Cutting | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [cut, setCut] = useState<{ readonly picture: Picture; readonly done: number; readonly total: number } | null>(null);
  const reduced = useMotionReduced();
  const helpId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const current = useRef<Cutting | null>(null);
  current.current = cutting;
  /* Pictures load in any order: only the last one asked for is shown, and Cancel or leaving asks for none. */
  const loads = useRef(0);
  useEffect(() => () => { loads.current++; current.current?.picture.release(); }, []);

  /* Which button asked for the picture that is loading now. */
  const [loading, setLoading] = useState<'choose' | 'recrop' | null>(null);
  const replace = (next: Cutting | null) => {
    current.current?.picture.release();
    setCutting(next);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setSaved('');
    const load = ++loads.current;
    setLoading('choose');
    try {
      const picture = await io.loadFile(file);
      if (load !== loads.current) { picture.release(); return; }
      const portrait = defaultPortrait(picture);
      replace({ kind: 'new', picture, portrait, square: defaultSquare(framePixels(portrait, picture)) });
    } catch (error) {
      if (load === loads.current) setProblem(words(error));
    } finally {
      if (load === loads.current) setLoading(null);
    }
  };

  const recrop = async () => {
    if (!character.avatarPortrait) return;
    setProblem(null);
    setSaved('');
    const load = ++loads.current;
    setLoading('recrop');
    try {
      const picture = await io.loadUrl(character.avatarPortrait);
      if (load !== loads.current) { picture.release(); return; }
      replace({ kind: 'recrop', picture, square: character.squareFrame ?? defaultSquare(picture) });
    } catch (error) {
      if (load === loads.current) setProblem(words(error));
    } finally {
      if (load === loads.current) setLoading(null);
    }
  };

  const update = (fn: (c: Cutting) => Cutting) => setCutting((c) => (c ? fn(c) : c));

  /* The portrait changes shape or place; the square stays square, inside it. */
  const withPortrait = (c: Cutting & { kind: 'new' }, portrait: Frame): Cutting => ({ ...c, portrait, square: reshapeSquare(c.square, framePixels(portrait, c.picture)) });
  const movePortrait = (dx: number, dy: number) => update((c) => (c.kind === 'new' ? withPortrait(c, moveFrame(c.portrait, dx, dy)) : c));
  const scalePortrait = (k: number) => update((c) => (c.kind === 'new' ? withPortrait(c, scaleFrame(c.portrait, k)) : c));
  const shapePortrait = (side: 'w' | 'h', by: number) => update((c) => (c.kind === 'new' ? withPortrait(c, stepSide(c.portrait, side, by, c.picture)) : c));
  const cornerPortrait = (_dx: number, corner: { readonly x: number; readonly y: number }) => update((c) => (c.kind === 'new' ? withPortrait(c, dragCorner(c.portrait, corner, c.picture)) : c));
  const moveSquare = (dx: number, dy: number) => update((c) => (c.kind === 'new' ? { ...c, ...moveInside(c.portrait, c.square, dx, dy) } : { ...c, square: moveFrame(c.square, dx, dy) }));
  const scaleSquare = (k: number) => update((c) => ({ ...c, square: scaleFrame(c.square, k) }));
  /* Its handle is at its left (profile-edit.css), so a pull to the left makes it bigger. Its frame is in the portrait, where a pull on the picture is a longer one. */
  const cornerSquare = (dx: number) => update((c) => ({ ...c, square: scaleFrame(c.square, 1 - dx / ((c.kind === 'new' ? c.portrait.w : 1) * c.square.w)) }));

  const shapeProblem = cutting?.kind === 'new' ? portraitProblem(cutting.portrait, cutting.picture) : null;

  const save = async () => {
    if (!cutting || busy || shapeProblem) return;
    setBusy(true);
    setProblem(null);
    setSaved('');
    const { picture } = cutting;
    /* Canceled, or another picture chosen, while this one was being cut. */
    const left = () => current.current?.picture !== picture;
    let sent = false;
    try {
      const frames = { portrait: cutting.kind === 'new' ? cutting.portrait : null, square: cutting.square };
      const { moving, held, ...files } = await cutAvatar(io, picture, frames, (done, total) => {
        /* Thrown into the encoder, which stops there; cutAvatar answers, and nothing is sent. */
        if (left()) throw new Error('left');
        setCut({ picture, done, total });
      });
      setCut(null);
      if (left()) return;
      sent = true;
      const answer = await api.setAvatar({ character: character.id, square: files.square, portrait: files.portrait, squareFrame: frames.square, portraitFrame: frames.portrait, ...(moving ? { moving } : {}) });
      if (!answer.ok) { setProblem(answer.error); return; }
      if (!left()) replace(null);
      /* A reason known on choosing was told then. */
      const still = held && picture.motion?.kind !== 'held';
      setSaved(still ? `${frames.portrait ? 'Avatar' : 'Square'} saved, but it stays still. ${held}` : 'Avatar saved.');
      onSaved(answer.value);
    } catch (error) {
      if (sent || !left()) setProblem(words(error));
    } finally {
      setCut(null);
      setBusy(false);
    }
  };

  const portraitPixels = cutting?.kind === 'new' ? framePixels(cutting.portrait, cutting.picture) : null;
  const squarePlace = cutting ? (cutting.kind === 'new' ? composeFrames(cutting.portrait, cutting.square) : cutting.square) : null;

  /* On a recrop the stored portrait goes on moving, so only the square is said to stay still. */
  const held = cutting?.picture.motion?.kind === 'held' ? (cutting.kind === 'new' ? cutting.picture.motion.why : SQUARE_STILL) : null;
  /* What the stage and the previews draw: the first frame alone for a reader with motion reduced. */
  const shown = cutting && ((reduced && cutting.picture.stillUrl) || cutting.picture.url);

  return (
    <section className="kb-avatar-editor" aria-labelledby={`${helpId}-head`}>
      <h2 id={`${helpId}-head`} className="kb-heading">Avatar</h2>
      <p className="kb-small kb-muted">
        The portrait is shown beside your posts on a wide screen; the square is shown in lists and on a phone.
        {' '}A GIF, an animated WebP or an APNG moves beside your posts and on your profile, and is a still everywhere else.
      </p>
      <div className="kb-avatar-pick">
        {/* The two crops' frames: what is saved now, or empty ones, as the Edit profile board draws them. */}
        <span className="kb-avatar-frame" data-kb-frame="portrait" aria-hidden="true">{character.avatarPortrait && <img src={character.avatarPortrait} alt="" />}</span>
        <span className="kb-avatar-frame" data-kb-frame="square" aria-hidden="true">{character.avatarSquare && <img src={character.avatarSquare} alt="" />}</span>
        <div className="kb-avatar-pick-side">
          {!character.avatarPortrait && !character.avatarSquare && <p className="kb-avatar-none kb-glass-display-face">No picture yet.</p>}
          {/* The button stands for the file input, which only a screen reader hears by name: a secondary glass button, as every action is. */}
          <GlassButton id={`${helpId}-choose`} busy={waitsLit() && loading === 'choose'} onClick={() => fileInput.current?.click()}>Choose a picture</GlassButton>
          <input
            ref={fileInput} className="kb-visually-hidden" type="file" accept="image/*" tabIndex={-1} aria-hidden="true" aria-labelledby={`${helpId}-choose`}
            onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      </div>
      {character.avatarPortrait && (
        <p><GlassButton size="s" busy={waitsLit() && loading === 'recrop'} onClick={() => void recrop()}>Recrop the square from my stored portrait</GlassButton></p>
      )}

      {cutting && squarePlace && shown && (
        <div className="kb-crop">
          <div className="kb-crop-stage" style={{ ['--kb-aspect' as string]: `${cutting.picture.width} / ${cutting.picture.height}`, aspectRatio: `${cutting.picture.width} / ${cutting.picture.height}` }}>
            <img src={shown} alt="" draggable={false} />
            {cutting.kind === 'new' && (
              <FrameBox
                label="Portrait frame" tone="portrait" place={cutting.portrait}
                help="Arrow keys move it, plus and minus resize it. The buttons below change its shape."
                onMove={movePortrait} onScale={scalePortrait} onCorner={cornerPortrait}
              />
            )}
            <FrameBox
              label="Square frame" tone="square" place={squarePlace}
              help={cutting.kind === 'new' ? 'Arrow keys move it, and the portrait with it at the portrait\'s edge. Plus and minus resize it.' : 'Arrow keys move it, plus and minus resize it.'}
              onMove={moveSquare} onScale={scaleSquare} onCorner={cornerSquare}
            />
          </div>
          <div className="kb-crop-side">
            <p className="kb-legend kb-small"><span className="kb-crop-key" data-kb-frame="portrait" aria-hidden="true" /> Portrait: square, or up to twice as tall as wide. <span className="kb-crop-key" data-kb-frame="square" aria-hidden="true" /> Square, cut from inside the portrait.</p>
            {portraitPixels && cutting.kind === 'new' && (
              <p className="kb-small">
                Portrait: {Math.round(portraitPixels.width)} by {Math.round(portraitPixels.height)} pixels, {tallness(cutting.portrait, cutting.picture).toFixed(2)} times as tall as wide.
              </p>
            )}
            {cutting.kind === 'new' && (
              <div className="kb-crop-shape" role="group" aria-label="Portrait shape">
                <ButtonRow>
                  <GlassButton size="s" onClick={() => shapePortrait('h', SHAPE)}>Make the portrait taller</GlassButton>
                  <GlassButton size="s" onClick={() => shapePortrait('h', -SHAPE)}>Make the portrait shorter</GlassButton>
                  <GlassButton size="s" onClick={() => shapePortrait('w', SHAPE)}>Make the portrait wider</GlassButton>
                  <GlassButton size="s" onClick={() => shapePortrait('w', -SHAPE)}>Make the portrait narrower</GlassButton>
                </ButtonRow>
              </div>
            )}
            <div className="kb-crop-previews" aria-hidden="true">
              <Preview url={shown} frame={cutting.kind === 'new' ? cutting.portrait : { x: 0, y: 0, w: 1, h: 1 }} className="kb-crop-preview-portrait" aspect={cutting.kind === 'new' ? Math.min(2, Math.max(1, tallness(cutting.portrait, cutting.picture))) : cutting.picture.height / cutting.picture.width} />
              <Preview url={shown} frame={squarePlace} className="kb-crop-preview-square" aspect={1} />
            </div>
            {shapeProblem && <RefusalLine className="kb-notice" data-kb-tone="refusal">{shapeProblem}</RefusalLine>}
          </div>
        </div>
      )}
      {problem && <RefusalLine className="kb-notice" data-kb-tone="refusal">{problem}</RefusalLine>}
      {cutting && (
        <p className="kb-dialog-actions">
          <GlassButton kind="secondary" onClick={() => { loads.current++; setLoading(null); replace(null); }}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} disabled={shapeProblem !== null} onClick={() => void save()}>
            {cutting.kind === 'new' ? 'Save the avatar' : 'Save the new square'}
          </GlassButton>
        </p>
      )}
      <div role="status">
        {held && <p className="kb-notice">{held}</p>}
        {cut && cut.picture === cutting?.picture && <p className="kb-small">Cutting frame {cut.done} of {cut.total}.</p>}
        {saved && <p className="kb-notice">{saved}</p>}
      </div>
    </section>
  );
}

/** A box showing the part of the picture a frame cuts, by background position. */
function Preview({ url, frame, className, aspect }: { readonly url: string; readonly frame: Frame; readonly className: string; readonly aspect: number }) {
  const x = frame.w >= 1 ? 0 : (frame.x / (1 - frame.w)) * 100;
  const y = frame.h >= 1 ? 0 : (frame.y / (1 - frame.h)) * 100;
  return (
    <span
      className={`kb-crop-preview ${className}`}
      style={{ aspectRatio: `1 / ${aspect}`, backgroundImage: `url("${url}")`, backgroundSize: `${100 / frame.w}% ${100 / frame.h}%`, backgroundPosition: `${x}% ${y}%` }}
    />
  );
}
