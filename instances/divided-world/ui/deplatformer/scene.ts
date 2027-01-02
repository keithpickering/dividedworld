/**
 * A Deplatformer `Run` as a picture (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): it owns the canvas, the renderer, the
 * camera and every mesh (meshes.ts, platforms.ts, world.ts, climber.ts, things.ts, chair3d.ts, camera.ts), steps the run with what
 * the reader's hands want, and tells what happened. It decides nothing of the climb and plays no sound: it says `heard`.
 *
 * - One runs on a page: starting a second stops the first and tells its `stopped`.
 * - A hidden page draws nothing and asks no frame, and calls off a chair, as a pause does.
 * - It is drawn at the device's density, at most 2, and lower where frames run long (density.ts).
 * - A lost context is told to `lost` and the scene draws no more; a renderer that cannot be made is a null from `sceneOf`.
 * - Every draw of chance is the caller's and every time is the frame's own stamp.
 */
import { Scene as ThreeScene, Vector3, WebGLRenderer } from 'three';
import { motionReduced } from '../../../../engine/ui/appearance.ts';
import { camera as newCamera, follow, FOV, see, titlePose, type Follow } from './camera.ts';
import { chair3d, loadChair, type LoadChair } from './chair3d.ts';
import { climber } from './climber.ts';
import { densityOf } from './density.ts';
import { loadImage, type Load } from './faces.ts';
import type { Hands } from './hands.ts';
import { noisesOf, type Happening, type Heard } from './noises.ts';
import type { Picture } from './picture.ts';
import type { Piece } from './pieces.ts';
import { platforms } from './platforms.ts';
import { themeOf } from './skin.ts';
import type { Run, RunEvent } from './run.ts';
import { things } from './things.ts';
import { pose, STEP, warns, type Tower, type Want } from './tower.ts';
import { world } from './world.ts';

export type { Heard, Noise } from './noises.ts';
export { slotOf } from './noises.ts';

/** The stills of the two avatars the tower wears: the post's author's on the column, and the reader's on the head. Null is a plain one. */
export interface Wearing { readonly author: string | null; readonly climber: string | null }

export interface SceneOptions {
  /** The canvas goes in it and follows its size; the theme's properties are read from it. */
  readonly host: HTMLElement;
  readonly tower: Tower;
  readonly run: Run;
  /** Null leaves plain platforms. */
  readonly picture: Picture | null;
  readonly pieces: readonly Piece[];
  /** The emoji of a reaction's kind. */
  readonly emoji: (kind: string) => string;
  /** A kind that cannot be taken now, which is drawn faint. */
  readonly faint?: (kind: string) => boolean;
  readonly wearing: Wearing;
  readonly chance: () => number;
  /** What the reader holds. */
  readonly hands?: Hands;
  /** Each noise, once. The scene plays nothing. */
  readonly heard?: (h: Heard) => void;
  /** Every run event, after the scene has drawn it in. */
  readonly happened?: (e: RunEvent) => void;
  /** After every frame drawn while it runs, for a count on the screen. */
  readonly drawn?: () => void;
  /** The context was lost in the middle. */
  readonly lost?: () => void;
  /** Another scene took the page. */
  readonly stopped?: () => void;
  /** Whether the reader has asked for less motion: by default the board's setting and the device's. */
  readonly reduced?: () => boolean;
  /** A size to draw at, where the host has none of its own to follow (the title's picture). */
  readonly size?: { readonly width: number; readonly height: number };
  /** Its canvas is never seen (the title's picture). */
  readonly unseen?: boolean;
}

export interface Scene {
  /** Climbs from where the run is; from the title's pose the camera swoops in. */
  start(): void;
  /** Stops the climb's frames, calls off a chair and lets go of the hands. */
  pause(): void;
  readonly running: boolean;
  /** Its canvas, for a press to be measured against. */
  readonly canvas: HTMLCanvasElement;
  /** A new avatar; the old one stays until it is loaded. */
  wear(w: Wearing): void;
  /** Drawn once in the title's pose, with the star where the title has it; the star goes home after. */
  title(): void;
  /** Drawn once as it stands. */
  draw(): void;
  /** The theme changed. */
  skin(): void;
  /** Events the run gave to something other than a step (`letGo`, `close`, `refused`), to be drawn and heard. */
  tell(events: readonly RunEvent[]): void;
  /** The held reaction under a press, in client px, or null. */
  itemAt(x: number, y: number): number | null;
  /** The ad whose X is under a press, or null. */
  adAt(x: number, y: number): number | null;
  /** A drag of so many px turns the camera a little, and `turned` says the drag is over. */
  turn(px: number): void;
  turned(): void;
  /** The avatars asked for so far are in, or cannot be had. */
  readonly ready: Promise<void>;
  /** Disposes of everything. */
  letGo(): void;
}

/** What is needed of a renderer, so a test can stand in for one. */
export type Renderer = Pick<WebGLRenderer, 'render' | 'setSize' | 'setPixelRatio' | 'dispose' | 'forceContextLoss' | 'domElement'> & { readonly capabilities?: { getMaxAnisotropy(): number } };
export interface SceneEnv { renderer(): Renderer | null; load: Load; chair: LoadChair }

export const browser: SceneEnv = {
  renderer() {
    try {
      return new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return null;
    }
  },
  load: loadImage,
  chair: loadChair,
};

/** The one whose climb runs. */
let active: { scene: Scene; stopped: (() => void) | undefined } | null = null;

/** A press this near a held reaction, px, lets it go, and this near an X shuts its ad (a thumb is allowed a wide miss). */
const NEAR = { item: 46, x: 20, xThumb: 34 };
/** An ad farther from the climber than this is not pressed. */
const AD_REACH = 9;
/** No more time than this is stepped in a frame, seconds. */
const MOST_STEP = 0.1;
/** Seconds of the climb between two shoves heard. */
const RUB = 0.55;

export function sceneOf(o: SceneOptions, env: SceneEnv = browser): Scene | null {
  const renderer = env.renderer();
  if (!renderer) return null;
  const { run, tower, host } = o;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  if (o.unseen) {
    canvas.style.position = 'absolute';
    canvas.style.visibility = 'hidden';
  }
  host.append(canvas);

  let skin = themeOf(host);
  const scene = new ThreeScene();
  const camera = newCamera();
  const view: Follow = follow(camera);
  const stage = world(scene, tower, skin);
  const plats = platforms(tower, o.picture, o.pieces, skin, renderer.capabilities?.getMaxAnisotropy() ?? 1);
  scene.add(plats.group);
  const me = climber();
  scene.add(me.body, me.shadow);
  const extra = things(scene, tower, { emoji: o.emoji, ...(o.faint ? { faint: o.faint } : {}), chance: o.chance });
  extra.star.name = 'star';

  const density = densityOf(window.devicePixelRatio);
  const reduced = o.reduced ?? (() => motionReduced());
  let width = 0, height = 0;
  let running = false, dead = false, lostContext = false, posed = false, chairAsked = false;
  let frame = 0, stamp: number | null = null, owed = 0;
  /* Seconds of frames drawn, which gears and star turn by; it goes on after the star, when the run's own time stops. */
  let elapsed = 0;
  let rubbed = -1, falling = false, stood = 0;
  const warned = new Set<number>();

  /* ---- avatars ---- */

  const worn: { author: string | null | undefined; climber: string | null | undefined } = { author: undefined, climber: undefined };
  const loading: Promise<void>[] = [];
  function put(who: 'author' | 'climber', url: string | null): void {
    if (worn[who] === url) return;
    worn[who] = url;
    const wear = who === 'author' ? stage.wear : me.wear;
    if (url === null) {
      wear(null);
      return;
    }
    /* The old one stays until this one is in. */
    loading.push(env.load(url).then((image) => {
      if (dead || worn[who] !== url) return;
      wear(image);
      if (!running) redraw();
    }));
  }

  /* ---- drawing ---- */

  function resize(): void {
    const w = o.size?.width ?? host.clientWidth, h = o.size?.height ?? host.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer!.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function poseTitle(): void {
    titlePose(camera, width || 1, height || 1);
    stage.dome.position.copy(camera.position);
    extra.star.position.copy(see(camera, 0.66, -0.02, 13));
    extra.star.scale.setScalar(1.25);
    extra.star.quaternion.copy(camera.quaternion);
    extra.star.rotateY(-0.45);
    extra.star.rotateZ(0.12);
    me.body.position.copy(see(camera, 0.66, -0.8, 10.5)).setY(0);
    me.body.rotation.set(0, 0, 0);
    me.shadow.position.set(me.body.position.x, 0.02, me.body.position.z);
    me.face(camera, null);
  }

  /** The scene as it stands, posed and looked at from the climb's camera; `dt` is how long since the last. */
  function lay(dt: number): void {
    if (posed) leavePose();
    const still = reduced();
    const b = run.body;
    plats.update(run.t);
    stage.update(still ? 0 : elapsed);
    me.update(b, run.t, tower);
    view.update(b, dt);
    stage.dome.position.copy(camera.position);
    me.face(camera, b);
    extra.update(run, still ? 0 : elapsed, dt, camera, still);
    if (still) extra.star.rotation.y = 0;
  }

  /** From the title's pose back to the climb's. */
  function leavePose(): void {
    posed = false;
    extra.starHome();
    camera.fov = FOV.climb;
    camera.updateProjectionMatrix();
  }

  const hidden = () => document.hidden;

  function render(): void {
    renderer!.render(scene, camera);
  }

  function redraw(): void {
    if (dead || lostContext || hidden()) return;
    resize();
    if (posed) title();
    else {
      lay(0);
      render();
    }
  }

  function title(): void {
    if (dead || lostContext || hidden()) return;
    resize();
    if (!posed) {
      plats.update(run.t);
      stage.update(0);
      me.update(run.body, run.t, tower);
      view.update(run.body, 0);
      extra.update(run, 0, 0, camera);
    }
    posed = true;
    poseTitle();
    render();
    /* The star goes home as the title's drawing ends: it hangs where it can be reached. */
    extra.starHome();
    camera.fov = FOV.climb;
    camera.updateProjectionMatrix();
  }

  /* ---- what happens ---- */

  function say(e: Happening): void {
    if (!o.heard) return;
    const heard = noisesOf(e, { chance: o.chance, held: run.items.filter((i) => i.state === 'held').length, rubbing: run.clock - rubbed < RUB });
    if (e.is === 'shove' && heard.length) rubbed = run.clock;
    for (const h of heard) {
      o.heard(h);
      if (dead) return;
    }
  }

  function tell(events: readonly RunEvent[]): void {
    const b = run.body;
    let away = false;
    for (const e of events) {
      const at = { x: b.x, y: b.y + 0.05, z: b.z };
      const dusty = !reduced();
      switch (e.is) {
        case 'jump':
          me.jumped(e.how, run.t);
          if (e.how === 'kick' && dusty) extra.dust({ ...at, y: b.y + 0.3 }, { x: 0, y: 1, z: 0 }, 4, 8);
          break;
        case 'skid':
          if (dusty) extra.dust(at, { x: b.vx * 0.3, y: 1.6, z: b.vz * 0.3 }, 2, 8);
          break;
        case 'thrown':
          extra.thrown(run.chair?.is === 'thrown' ? run.chair.mark : null);
          break;
        case 'clang': {
          const mark = extra.clang();
          if (mark && dusty) extra.dust({ ...mark, y: mark.y + 0.1 }, { x: 0, y: 2.5, z: 0 }, 6, 10);
          break;
        }
        case 'shove':
          extra.shoved(e.ad);
          break;
        case 'off':
          extra.gone(e.ad, 'off');
          break;
        case 'shut':
          extra.gone(e.ad, 'shut');
          break;
        case 'star':
          extra.settle();
          break;
      }
      /* One noise for all the reactions shaken loose at once. */
      if (e.is === 'loose') {
        if (!away) say(e);
        away = true;
      } else say(e);
      /* Whoever listens may let go of the scene, and then nothing more is drawn in or told. */
      if (dead) return;
      o.happened?.(e);
      if (dead) return;
    }
  }

  /** What the tower does that is no event: a long way down, and a block about to turn. */
  function notice(): void {
    const b = run.body;
    if (b.on !== null) {
      stood = b.y;
      falling = false;
    } else if (!falling && b.vy < 0 && b.y < stood - 2.4) {
      falling = true;
      say({ is: 'falling' });
    }
    for (const p of tower.platforms) {
      if (p.kind !== 'tick' || Math.abs(p.y - b.y) >= 7) continue;
      const now = warns(p, run.t);
      if (now && !warned.has(p.id)) say({ is: 'warns' });
      if (now) warned.add(p.id);
      else warned.delete(p.id);
    }
    /* Dust trails a skid. */
    if (b.skid > 0 && b.on !== null && !reduced()) extra.dust({ x: b.x, y: b.y + 0.08, z: b.z }, { x: b.vx * 0.3, y: 1.6, z: b.vz * 0.3 }, 2, 1);
  }

  const STILL: Want = { x: 0, z: 0, jump: false };

  function loop(at: number): void {
    if (!running) return;
    const passed = stamp === null ? 0 : Math.max(0, (at - stamp) / 1000);
    stamp = at;
    const dt = Math.min(MOST_STEP, passed);
    if (passed > 0) {
      const ratio = density.note(passed);
      if (ratio !== null) {
        renderer!.setPixelRatio(ratio);
        width = 0;
      }
    }
    elapsed += dt;
    owed += dt;
    /* Whoever listens may pause, and the frame's other steps are not taken. */
    while (running && owed >= STEP) {
      owed -= STEP;
      if (run.won) {
        owed = 0;
        break;
      }
      tell(run.tick(o.hands?.want(view.angle) ?? STILL));
      if (running) notice();
    }
    if (dead || lostContext) return;
    resize();
    lay(dt);
    render();
    o.drawn?.();
    /* `o.drawn` may have paused or let go of it. */
    if (running) frame = requestAnimationFrame(loop);
  }

  function halt(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    stamp = null;
    owed = 0;
  }

  function stop(): void {
    halt();
    running = false;
    run.pause();
    o.hands?.drop();
  }

  /* ---- the page ---- */

  const visibility = () => {
    if (hidden()) {
      if (!running) return;
      halt();
      run.pause();
      o.hands?.drop();
    } else if (running) {
      halt();
      frame = requestAnimationFrame(loop);
    } else redraw();
  };
  document.addEventListener('visibilitychange', visibility);

  const gone = (e: Event) => {
    e.preventDefault();
    if (dead || lostContext) return;
    lostContext = true;
    stop();
    o.lost?.();
  };
  canvas.addEventListener('webglcontextlost', gone);

  const watcher = o.size || typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    resize();
    if (!running) redraw();
  });
  watcher?.observe(host);

  renderer.setPixelRatio(density.ratio);
  resize();
  put('author', o.wearing.author);
  put('climber', o.wearing.climber);

  const self: Scene = {
    get running() { return running; },
    canvas,
    get ready() { return Promise.all(loading).then(() => undefined); },
    start() {
      if (dead || lostContext || running) return;
      if (active && active.scene !== self) {
        const was = active;
        was.scene.pause();
        was.stopped?.();
      }
      active = { scene: self, stopped: o.stopped };
      running = true;
      if (!chairAsked) {
        chairAsked = true;
        void env.chair().then((art) => {
          if (art && !dead) extra.setChair(chair3d(art));
        });
      }
      if (posed) {
        /* The title's view is where it swoops in from. */
        const from = (() => {
          titlePose(camera, width || 1, height || 1);
          return { position: camera.position.clone(), quaternion: camera.quaternion.clone() };
        })();
        leavePose();
        if (!reduced()) view.swoop(from);
      }
      halt();
      if (!hidden()) frame = requestAnimationFrame(loop);
    },
    pause() {
      if (!running) return;
      stop();
    },
    wear(w) {
      put('author', w.author);
      put('climber', w.climber);
    },
    title,
    draw: redraw,
    skin() {
      if (dead) return;
      skin = themeOf(host);
      stage.paint(skin);
      plats.paint(skin);
      if (!running) redraw();
    },
    tell(events) {
      if (dead) return;
      tell(events);
      if (!running) redraw();
    },
    itemAt(x, y) {
      const r = canvas.getBoundingClientRect();
      let near = NEAR.item, got: number | null = null;
      run.items.forEach((item, i) => {
        if (item.state !== 'held') return;
        const v = extra.held(i)?.clone().project(camera);
        if (!v) return;
        const d = Math.hypot(r.left + ((v.x + 1) * r.width) / 2 - x, r.top + ((1 - v.y) * r.height) / 2 - y);
        if (d < near) {
          near = d;
          got = i;
        }
      });
      return got;
    },
    adAt(x, y) {
      const r = canvas.getBoundingClientRect();
      let near = window.matchMedia?.('(pointer: coarse)').matches ? NEAR.xThumb : NEAR.x;
      let got: number | null = null;
      const b = run.body;
      run.ads.forEach((ad, i) => {
        if (ad.state !== 'up') return;
        const at = extra.cross(i);
        if (!at || at.distanceTo(new Vector3(b.x, b.y, b.z)) > AD_REACH) return;
        const v = at.clone().project(camera);
        const d = Math.hypot(r.left + ((v.x + 1) * r.width) / 2 - x, r.top + ((1 - v.y) * r.height) / 2 - y);
        if (d < near && v.z <= 1) {
          near = d;
          got = i;
        }
      });
      return got;
    },
    turn(px) {
      view.turn(px);
      if (!running) redraw();
    },
    turned() {
      view.let();
    },
    letGo() {
      if (dead) return;
      dead = true;
      if (running) stop();
      halt();
      if (active?.scene === self) active = null;
      document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('webglcontextlost', gone);
      watcher?.disconnect();
      extra.dispose();
      plats.dispose();
      stage.dispose();
      me.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  return self;
}

/** Where a platform is now, for a count on the screen: the one the climber stands on, or the last passed. */
export const reached = (tower: Tower, y: number, t: number): number => tower.platforms.filter((p) => pose(p, t).y <= y + 0.2).length;
