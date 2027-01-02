/** Deplatformer's climber, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import { Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';

import { camera as lens } from './camera.ts';
import { climber } from './climber.ts';
import { tower as towerOf, type Body } from './tower.ts';

const tower = towerOf(3, 12);
const body = (over: Partial<Body> = {}) => ({ x: 0, y: 5, z: 4, vx: 0, vy: 0, vz: 0, on: null, face: 0, stun: 0, slick: false, skid: 0, ...over }) as Body;

/** The head's front and top as the camera sees them. */
function seen(b: Body, how: 'triple' | 'flip' | null, t: number) {
  const me = climber(), camera = lens();
  camera.position.set(0, 9, 14);
  camera.lookAt(0, 5, 4);
  camera.updateMatrixWorld();
  if (how) me.jumped(how, 0);
  me.update(b, t, tower);
  me.face(camera, b);
  me.body.updateMatrixWorld();
  const turn = camera.quaternion.clone().invert().multiply(me.body.getObjectByName('head')!.getWorldQuaternion(new Quaternion()));
  return { me, front: new Vector3(0, 0, 1).applyQuaternion(turn), top: new Vector3(0, 1, 0).applyQuaternion(turn) };
}

test('the face is toward the camera however the climber is turned, and goes over with a somersault the way it goes', () => {
  for (const face of [0, 1.6, 3.1, -1.6]) {
    for (const [how, over] of [[null, {}], ['triple', {}], ['flip', {}], [null, { stun: 1 }], [null, { slick: true }], [null, { skid: 1 }]] as const) {
      const { front, top } = seen(body({ face, ...over }), how, 0.28);
      expect(front.z).toBeCloseTo(1, 5);
      if (!how && !('stun' in over)) expect(top.y).toBeCloseTo(1, 5);
      else expect(top.y).toBeLessThan(0.9);
    }
  }
  /* Running to the right of the screen, it somersaults clockwise; to the left, the other way. */
  for (const how of ['triple', 'flip'] as const) {
    expect(seen(body({ face: Math.PI / 2 }), how, 0.28).top.x).toBeGreaterThan(0.5);
    expect(seen(body({ face: -Math.PI / 2 }), how, 0.28).top.x).toBeLessThan(-0.5);
  }
});

test('a somersault goes round the middle of it, a skid leans back, and the shadow lies on the floor below, fainter the higher', () => {
  const middle = new Vector3(0, 0.7, 0);
  const over = seen(body(), 'triple', 0.4).me.body;
  expect(over.localToWorld(middle.clone()).y).toBeCloseTo(5.7, 5);
  expect(seen(body({ skid: 1 }), null, 0).me.body.rotation.x).toBeLessThan(0);
  const shadowAt = (y: number) => {
    const { shadow } = seen(body({ y }), null, 0).me;
    return [shadow.position.y, ((shadow as Mesh).material as MeshBasicMaterial).opacity] as const;
  };
  const [low, high] = [shadowAt(1), shadowAt(4)];
  expect(high[0]).toBeLessThan(1);
  expect(high[1]).toBeLessThan(low[1]);
});

test('the head turns and tips a little toward where it runs across the screen, and not for a run away from the eye', () => {
  const still = seen(body(), null, 0), right = seen(body({ vx: 5 }), null, 0), left = seen(body({ vx: -5 }), null, 0);
  expect(still.front.x).toBeCloseTo(0, 5);
  expect(right.front.x).toBeCloseTo(Math.sin(0.325), 1);
  expect(left.front.x).toBeCloseTo(-right.front.x, 5);
  expect(right.top.x).toBeGreaterThan(0.1);
  expect(left.top.x).toBeLessThan(-0.1);
  expect(seen(body({ vz: -5 }), null, 0).front.x).toBeCloseTo(0, 5);
});

test('on the title the face is turned to the eye itself, however far to the side it stands', () => {
  const me = climber(), camera = lens();
  camera.position.set(6, 3, 10);
  camera.lookAt(0, 0, 0);
  me.body.position.set(-3, 1, 0);
  me.face(camera, null);
  const head = me.body.getObjectByName('head')!;
  const front = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Quaternion()));
  const eye = camera.position.clone().sub(head.getWorldPosition(new Vector3())).normalize();
  expect(front.distanceTo(eye)).toBeLessThan(1e-5);
});

test('the body under the head is in red, and no part of the climber is left white but the face', () => {
  const colors: string[] = [];
  climber().body.traverse((o) => {
    const m = (o as Mesh).material as MeshBasicMaterial | undefined;
    if (m && o.name !== 'head') colors.push(m.color.getHexString());
  });
  expect(colors).toContain('e03a3e');
  expect(colors).not.toContain('ffffff');
});
