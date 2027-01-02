/**
 * Deplatformer's climber (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): a ball of a head wearing the reader's avatar over the
 * whole side that faces the camera, a body and two shoes, and its shadow. A triple is a somersault forward and a flip one
 * sideways, about the body's middle, the face turning with them. A skid leans back.
 */
import { BoxGeometry, type BufferAttribute, type Camera, CircleGeometry, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { faceCanvas, texture } from './paint.ts';
import { under, type Body, type Jump, type Tower } from './tower.ts';

export interface Climber {
  readonly body: Group;
  readonly shadow: Mesh;
  /** The head is put on the camera, leaning a little the way it runs: call it after the camera is placed. */
  face(camera: Camera, b: Body | null): void;
  update(b: Body, t: number, tower: Tower): void;
  /** It has jumped, which way: a run's third and a skid's jump are somersaults. */
  jumped(how: Jump, t: number): void;
  wear(avatar: CanvasImageSource | null): void;
  dispose(): void;
}

const ease = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };

export function climber(): Climber {
  const made: { dispose(): void }[] = [];
  const keep = <D extends { dispose(): void }>(d: D): D => { made.push(d); return d; };
  const group = new Group();
  const ball = keep(new SphereGeometry(0.47, 32, 24));
  const at = ball.getAttribute('position'), uv = ball.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / 0.95, 0.5 + at.getY(i) / 0.95);
  const map = keep(texture(faceCanvas(null)));
  const head = new Mesh(ball, keep(new MeshPhongMaterial({ map, shininess: 60, specular: '#444444' })));
  head.name = 'head';
  head.position.y = 0.95;
  const torso = new Mesh(keep(new BoxGeometry(0.5, 0.4, 0.36)), keep(new MeshLambertMaterial({ color: '#e03a3e' })));
  torso.position.y = 0.38;
  const foot = keep(new BoxGeometry(0.22, 0.2, 0.34)), shoe = keep(new MeshLambertMaterial({ color: '#2a1a10' }));
  const f1 = new Mesh(foot, shoe), f2 = new Mesh(foot, shoe);
  f1.position.set(-0.15, 0.1, 0);
  f2.position.set(0.15, 0.1, 0);
  group.add(head, torso, f1, f2);
  const shadow = new Mesh(keep(new CircleGeometry(0.46, 24).rotateX(-Math.PI / 2)), keep(new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));

  /* Last frame's somersault, which the face turns with; and the jump it is in, and when it began (the body keeps neither). */
  let spin = 0, spun = 0;
  let trick: Jump | null = null, began = 0;
  const look = new Vector3(), lean = new Quaternion(), euler = new Euler(), inverse = new Quaternion(), middle = new Vector3();
  const toward = new Quaternion(), sight = new Matrix4();

  return {
    body: group,
    shadow,
    jumped(how, t) {
      trick = how;
      began = t;
    },
    update(b, t, tower) {
      if (b.on !== null) trick = null;
      const air = t - began;
      const run = Math.hypot(b.vx, b.vz), grounded = b.on !== null;
      const k = Math.sin(t * 17) * Math.min(1, run / 4) * (grounded ? 1 : 0.3);
      spin = trick === 'triple' ? ease(air / 0.85) * Math.PI * 2 : trick === 'flip' ? ease(air / 0.75) * Math.PI * 2 : 0;
      group.rotation.set(0, b.face, 0, 'YXZ');
      if (b.stun > 0) group.rotation.x = t * 11;
      else if (b.slick) group.rotation.set(-0.35, b.face, Math.sin(t * 19) * 0.3, 'YXZ');
      else if (trick === 'triple') group.rotation.x = spin;
      else if (trick === 'flip') group.rotation.z = -spin;
      else if (b.skid > 0) group.rotation.x = -0.45;
      else if (trick === 'kick' && air < 0.3) group.rotation.x = 0.5;
      spun = t;
      /* Somersaults go round the middle of them, not their feet. */
      if (spin || b.stun > 0) group.position.set(0, -0.7, 0).applyEuler(group.rotation).add(middle.set(b.x, b.y + 0.7, b.z));
      else group.position.set(b.x, b.y, b.z);
      f1.position.z = k * 0.26;
      f2.position.z = -k * 0.26;
      f1.position.y = 0.1 + Math.max(0, k) * 0.14;
      f2.position.y = 0.1 + Math.max(0, -k) * 0.14;
      head.position.y = 0.95 + (grounded ? Math.abs(k) * 0.05 : 0.04);
      torso.rotation.x = grounded ? 0.08 * Math.min(1, run / 5) : -0.15;
      const floor = under(tower, b, t);
      shadow.position.set(b.x, floor + 0.02, b.z);
      (shadow.material as MeshBasicMaterial).opacity = 0.5 - Math.min(0.28, (b.y - floor) * 0.06);
      shadow.scale.setScalar(1 - Math.min(0.45, (b.y - floor) * 0.07));
    },
    face(camera, b) {
      camera.updateMatrixWorld();
      group.updateMatrixWorld();
      look.set(b?.vx ?? 0, 0, b?.vz ?? 0).applyQuaternion(inverse.copy(camera.quaternion).invert());
      lean.setFromEuler(euler.set(0, Math.max(-0.4, Math.min(0.4, look.x * 0.065)), -Math.max(-0.2, Math.min(0.2, look.x * 0.03))));
      /* Off to the side, as on the title, it is turned to the eye itself, so the whole face is seen. */
      if (!b) toward.setFromRotationMatrix(sight.lookAt(camera.position, head.getWorldPosition(middle), camera.up));
      else toward.copy(camera.quaternion);
      head.quaternion.copy(group.quaternion).invert().multiply(toward).multiply(lean);
      if (b && b.stun > 0) head.rotateZ(spun * 11);
      else if (b && spin) head.rotateZ((Math.sin(b.face - camera.rotation.y) > 0 ? -1 : 1) * spin);
    },
    wear(avatar) {
      faceCanvas(avatar, map.image as HTMLCanvasElement);
      map.needsUpdate = true;
    },
    dispose() {
      for (const d of made) d.dispose();
    },
  };
}
