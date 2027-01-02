/**
 * Where Deplatformer's tower is seen from (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): from outside, looking in and
 * following the climber round and up, turned a little by a drag or a second thumb; and the title's own pose. It never shakes.
 * The numbers are the bench's.
 */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Body } from './tower.ts';

export const FOV = { climb: 50, title: 58 };
/** A drag turns it this far at most either way, and this much a px. */
const MOST_TURN = 1.2, TURN_BY = 0.006;

export const camera = (): PerspectiveCamera => new PerspectiveCamera(FOV.climb, 1, 0.1, 160);

export interface Follow {
  /** Where the camera stands about the column, before any turn by hand: what the keys and the stick are measured from. */
  readonly angle: number;
  /** A drag of so many px. */
  turn(px: number): void;
  /** The drag is over: once the climber runs, the view comes round behind again. */
  let(): void;
  update(b: Body, dt: number): void;
  /** Goes from where the title has it to where the climb does, over a moment. */
  swoop(from: { position: Vector3; quaternion: Quaternion }): void;
}

export function follow(camera: PerspectiveCamera): Follow {
  let angle = Math.PI / 2, height = 0, nudge = 0, dragging = false, swooping = 0;
  const from = new Vector3(), fromTurn = new Quaternion(), to = new Vector3(), toTurn = new Quaternion();
  return {
    get angle() { return angle + nudge; },
    turn(px) {
      dragging = true;
      nudge = Math.max(-MOST_TURN, Math.min(MOST_TURN, nudge + px * TURN_BY));
    },
    let() {
      dragging = false;
    },
    swoop(at) {
      from.copy(at.position);
      fromTurn.copy(at.quaternion);
      swooping = 1;
    },
    update(b, dt) {
      const r = Math.hypot(b.x, b.z);
      if (r > 2.2) {
        const turn = Math.atan2(b.z, b.x) - angle;
        angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 5));
      }
      if (!dragging && Math.hypot(b.vx, b.vz) > 1) nudge *= Math.exp(-dt * 1.4);
      height += (b.y - height) * (dt ? 1 - Math.exp(-dt * (b.y < height ? 9 : 5)) : 1);
      const a = angle + nudge, wide = Math.min(1.25, Math.max(1, 1.05 / camera.aspect)), d = r + 8.6 * wide;
      camera.position.set(Math.cos(a) * d, height + 6.3 * wide, Math.sin(a) * d);
      camera.lookAt(Math.cos(a) * r * 0.62, height + 1.5, Math.sin(a) * r * 0.62);
      if (swooping > 0) {
        swooping = Math.max(0, swooping - dt / 0.9);
        const e = swooping * swooping * (3 - 2 * swooping);
        to.copy(camera.position);
        toTurn.copy(camera.quaternion);
        camera.position.lerpVectors(to, from, e);
        camera.quaternion.slerpQuaternions(toTurn, fromTurn, e);
      }
    },
  };
}

/** The title's view of a tower in a stage `w` by `h`. */
export function titlePose(camera: PerspectiveCamera, w: number, h: number): void {
  const a = Math.PI / 2 + 0.42, wide = Math.max(1, 1.15 / (w / h));
  camera.fov = FOV.title;
  camera.position.set(Math.cos(a) * (13 + 4 * wide), 1.5, Math.sin(a) * (13 + 4 * wide));
  camera.lookAt(0, 6.2 + wide, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** A place in the view: `across` and `up` from the middle as shares of half the view's size, `far` ahead. */
export function see(camera: PerspectiveCamera, across: number, up: number, far: number): Vector3 {
  const y = Math.tan((camera.fov * Math.PI) / 360) * far;
  return new Vector3(across * y * camera.aspect, up * y, -far).applyMatrix4(camera.matrixWorld);
}
