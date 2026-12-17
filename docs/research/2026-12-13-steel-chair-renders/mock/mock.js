"use strict";
(() => {
  // instances/divided-world/ui/steel-chair/body.ts
  var STEP = 1 / 120;
  var DEPTH = 40;
  var HALF = [23, 45, 4];
  var REST_RISE = 3 * 2 * HALF[2] + 2 * HALF[2] + 2 * 0.5;
  var GRAVITY = 1900;
  var LINEAR_DAMPING = 0.1;
  var ANGULAR_DAMPING = 0.6;
  var FLOOR_BOUNCE = 0.35;
  var WALL_BOUNCE = 0.5;
  var FRICTION = 0.5;
  var BOUNCE_FLOOR = 40;
  var SLEEP_SPEED = 6;
  var SLEEP_SPIN = 12 * Math.PI / 180;
  var SLEEP_TIME = 0.4;
  var WAKE_SPEED = 200;
  var NUDGE_FIRST = 2;
  var NUDGE_GROWTH = 1.5;
  var NUDGE_CAP = 6;
  var GROWN_AT = 10;
  var NUDGE_SPREAD = Math.PI / 6;
  var NUDGE_MIN_LIFT = 1;
  var NUDGE_HOP = 1.5;
  var NUDGE_SLIDE = 60;
  var MAX_NUDGES = 24;
  var TOUCH = 0.5;
  var PASSES = 16;
  var HINGE = 40;
  var GLASS_SPRING = 400;
  var GLASS_DRAG = 8;
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  var mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  var norm = (a) => Math.hypot(a[0], a[1], a[2]);
  function qmul(a, b) {
    return [
      a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
      a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
      a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
    ];
  }
  function turned(q2, w, dt) {
    const speed = norm(w);
    const angle = speed * dt;
    if (angle < 1e-14) return q2;
    const s = Math.sin(angle / 2) / speed;
    const r = qmul([Math.cos(angle / 2), w[0] * s, w[1] * s, w[2] * s], q2);
    const len = Math.hypot(r[0], r[1], r[2], r[3]);
    return [r[0] / len, r[1] / len, r[2] / len, r[3] / len];
  }
  function matrixOf(q2) {
    const [w, x, y, z] = q2;
    return [
      1 - 2 * (y * y + z * z),
      2 * (x * y - z * w),
      2 * (x * z + y * w),
      2 * (x * y + z * w),
      1 - 2 * (x * x + z * z),
      2 * (y * z - x * w),
      2 * (x * z - y * w),
      2 * (y * z + x * w),
      1 - 2 * (x * x + y * y)
    ];
  }
  var toWorld = (R, v) => [
    R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
    R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
    R[6] * v[0] + R[7] * v[1] + R[8] * v[2]
  ];
  var toBody = (R, v) => [
    R[0] * v[0] + R[3] * v[1] + R[6] * v[2],
    R[1] * v[0] + R[4] * v[1] + R[7] * v[2],
    R[2] * v[0] + R[5] * v[1] + R[8] * v[2]
  ];
  function invInertia(b, v) {
    const R = b.R;
    const I = b.shape.inertia;
    const l0 = (R[0] * v[0] + R[3] * v[1] + R[6] * v[2]) / I[0];
    const l1 = (R[1] * v[0] + R[4] * v[1] + R[7] * v[2]) / I[1];
    const l2 = (R[2] * v[0] + R[5] * v[1] + R[8] * v[2]) / I[2];
    return [R[0] * l0 + R[1] * l1 + R[2] * l2, R[3] * l0 + R[4] * l1 + R[5] * l2, R[6] * l0 + R[7] * l1 + R[8] * l2];
  }
  var pointOf = (b, local2) => add(b.pos, toWorld(b.R, local2));
  function boxShape(half, hinge) {
    const corners = [];
    for (let k = 0; k < 8; k++) corners.push([k & 4 ? half[0] : -half[0], k & 2 ? half[1] : -half[1], k & 1 ? half[2] : -half[2]]);
    const points = [...corners];
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) for (let k = 1; k < 6; k++) points.push([sx * half[0], -half[1] + k * 2 * half[1] / 6, sz * half[2]]);
      for (const sy of [-1, 1]) for (let k = 1; k < 3; k++) points.push([-half[0] + k * 2 * half[0] / 3, sy * half[1], sz * half[2]]);
    }
    const [w, h, d] = [half[0] * 2, half[1] * 2, half[2] * 2];
    const axes = () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    return {
      name: "box",
      points,
      corners,
      faces: axes(),
      edges: axes(),
      support: (v) => half[0] * Math.abs(v[0]) + half[1] * Math.abs(v[1]) + half[2] * Math.abs(v[2]),
      inertia: [(h * h + d * d) / 12, (w * w + d * d) / 12, (w * w + h * h) / 12],
      reach: Math.hypot(...half),
      hinge,
      sleepsUpright: false,
      restRise: 3 * 2 * half[2] + 2 * half[2] + 2 * 0.5,
      half
    };
  }
  function prismShape(radius, height, sides) {
    if (sides < 4 || sides % 2 !== 0) throw new Error(`a prism needs an even number of sides, at least 4 (got ${sides})`);
    const halfHeight = height / 2;
    const turn = 2 * Math.PI / sides;
    const rim = [];
    for (let k = 0; k < sides; k++) rim.push([radius * Math.cos(k * turn), radius * Math.sin(k * turn)]);
    const corners = [];
    for (const sy of [-1, 1]) for (const [x, z] of rim) corners.push([x, sy * halfHeight, z]);
    const points = [...corners];
    const row = (from, to) => {
      const n = Math.max(1, Math.round(norm(sub(to, from)) / 15));
      for (let k = 1; k < n; k++) points.push(add(from, mul(sub(to, from), k / n)));
    };
    for (let k = 0; k < sides; k++) {
      for (let e = 0; e < 2; e++) row(corners[e * sides + k], corners[e * sides + (k + 1) % sides]);
      row(corners[k], corners[sides + k]);
    }
    const faces = [], edges = [];
    for (let k = 0; k < sides / 2; k++) {
      const mid = (k + 0.5) * turn;
      faces.push([Math.cos(mid), 0, Math.sin(mid)]);
      const [x0, z0] = rim[k], [x1, z1] = rim[(k + 1) % sides];
      const len = Math.hypot(x1 - x0, z1 - z0);
      edges.push([(x1 - x0) / len, 0, (z1 - z0) / len]);
    }
    faces.push([0, 1, 0]);
    edges.push([0, 1, 0]);
    const thin = Math.min(2 * radius * Math.cos(turn / 2), height);
    return {
      name: `prism${sides}`,
      points,
      corners,
      faces,
      edges,
      support: (v) => {
        let best = -Infinity;
        for (const [x, z] of rim) best = Math.max(best, x * v[0] + z * v[2]);
        return best + halfHeight * Math.abs(v[1]);
      },
      inertia: [(3 * radius * radius + height * height) / 12, radius * radius / 2, (3 * radius * radius + height * height) / 12],
      reach: Math.hypot(radius, halfHeight),
      hinge: false,
      sleepsUpright: true,
      restRise: 4 * thin + 2 * 0.5
    };
  }
  var CHAIR = boxShape(HALF, true);
  function lyingThickness(shape) {
    return Math.min(...shape.faces.map((f) => 2 * shape.support(f)));
  }
  var CHAIR_THICKNESS = 2 * HALF[2];
  function restRiseOver(shape) {
    const lying = 2 * lyingThickness(shape);
    const standing = shape.sleepsUpright ? 2 * shape.support([0, 1, 0]) : 0;
    return 2 * CHAIR_THICKNESS + Math.max(lying, standing) + 2 * 0.5;
  }
  var CAN = prismShape(25, 84, 12);
  var LADDER = boxShape([15, 48, 6], true);
  var EXTINGUISHER = { ...prismShape(13.5, 90, 12), spout: [18, -39.6, 0] };
  var SHAPES = {
    chair: CHAIR,
    can: { ...CAN, restRise: restRiseOver(CAN) },
    ladder: { ...LADDER, restRise: restRiseOver(LADDER) },
    extinguisher: { ...EXTINGUISHER, restRise: restRiseOver(EXTINGUISHER) }
  };
  function cornersOf(b, shape = CHAIR) {
    const R = matrixOf([b.quaternion.w, b.quaternion.x, b.quaternion.y, b.quaternion.z]);
    const pos = [b.position.x, b.position.y, b.position.z];
    return shape.corners.map((c) => add(pos, toWorld(R, c)));
  }
  function createWorld(width, height, floorY) {
    return { width, height, floorY, list: [], nextId: 1, warm: /* @__PURE__ */ new Map(), warming: /* @__PURE__ */ new Map() };
  }
  var THROW_INSET_X = 0.15;
  var THROW_SPAN_X = 0.7;
  var THROW_INSET_Y = 0.15;
  var THROW_SPAN_Y = 0.45;
  function throwOf(rand, words, object = "chair") {
    const target = {
      x: words.left + words.width * (THROW_INSET_X + THROW_SPAN_X * rand()),
      y: words.top + words.height * (THROW_INSET_Y + THROW_SPAN_Y * rand())
    };
    const angle = rand() * Math.PI * 2;
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const diagonal = Math.hypot(words.width + 2 * words.left, words.height + 2 * words.top);
    const start = { x: target.x - direction.x * diagonal, y: target.y - direction.y * diagonal };
    const deg = Math.PI / 180;
    const spin = [(rand() * 2 - 1) * 600 * deg, (rand() * 2 - 1) * 600 * deg, (rand() * 2 - 1) * 600 * deg];
    const [u1, u2, u3] = [rand(), rand(), rand()];
    const orientation = [
      Math.sqrt(u1) * Math.cos(2 * Math.PI * u3),
      Math.sqrt(1 - u1) * Math.sin(2 * Math.PI * u2),
      Math.sqrt(1 - u1) * Math.cos(2 * Math.PI * u2),
      Math.sqrt(u1) * Math.sin(2 * Math.PI * u3)
    ];
    const kick = (rand() * 2 - 1) * 110;
    const spinAfter = [(rand() * 2 - 1) * 900 * deg, (rand() * 2 - 1) * 900 * deg, (rand() * 2 - 1) * 700 * deg];
    return { target, start, direction, speed: 1500, spin, orientation, scaleFrom: 2.2, kick, spinAfter, object };
  }
  function seedOf(th) {
    let h = 2166136261;
    for (const v of [th.target.x, th.target.y, ...th.orientation, th.kick, th.spinAfter[0]]) h = Math.imul(h ^ Math.floor(v * 1e6), 16777619);
    return h >>> 0;
  }
  function riseOf(world, b) {
    let top = Infinity;
    for (const corner of b.shape.corners) top = Math.min(top, pointOf(b, corner)[1]);
    return world.floorY - top;
  }
  var UPRIGHT = Math.cos(5 * Math.PI / 180);
  function onItsEnd(world, b) {
    if (!b.shape.sleepsUpright) return false;
    const axis = toWorld(b.R, [0, 1, 0]);
    if (Math.abs(axis[1]) < UPRIGHT) return false;
    const side = axis[1] > 0 ? 1 : -1;
    for (const corner of b.shape.corners) {
      if (corner[1] * side <= 0) continue;
      if (Math.abs(world.floorY - pointOf(b, corner)[1]) > TOUCH) return false;
    }
    return true;
  }
  function tooHigh(world, b) {
    return riseOf(world, b) > b.shape.restRise && !onItsEnd(world, b);
  }
  function nudge(world, b) {
    b.nudges++;
    b.quiet = 0;
    const thin = toWorld(b.R, [0, 0, 1]);
    const base = Math.hypot(thin[0], thin[2]) > 0.05 ? Math.atan2(thin[2], thin[0]) : 0;
    const side = b.luck() < 0.5 ? 0 : Math.PI;
    const angle = base + side + (b.luck() * 2 - 1) * Math.min(Math.PI, NUDGE_SPREAD * 3 ** (b.nudges - 1));
    const rate = NUDGE_FIRST * NUDGE_GROWTH ** Math.min(b.nudges - 1, GROWN_AT - 1);
    const d = [Math.cos(angle), 0, Math.sin(angle)];
    let lowY = -Infinity;
    for (const corner of b.shape.corners) lowY = Math.max(lowY, pointOf(b, corner)[1]);
    let pivot = b.pos, far = -Infinity;
    for (const corner of b.shape.corners) {
      const p = pointOf(b, corner);
      if (p[1] >= lowY - 1 && dot(p, d) > far) {
        far = dot(p, d);
        pivot = p;
      }
    }
    const axis = cross(d, [0, 1, 0]);
    const r = sub(b.pos, pivot);
    const across = norm(cross(r, axis));
    const barrier = Math.max(NUDGE_MIN_LIFT, across - (pivot[1] - b.pos[1]));
    const local2 = toBody(b.R, axis);
    const I = b.shape.inertia;
    const inertia = I[0] * local2[0] ** 2 + I[1] * local2[1] ** 2 + I[2] * local2[2] ** 2 + across ** 2;
    const spin = mul(axis, Math.min(NUDGE_CAP, Math.sqrt(2 * rate * GRAVITY * barrier / inertia)));
    b.w = add(b.w, spin);
    b.vel = add(b.vel, cross(spin, sub(b.pos, pivot)));
    if (b.nudges >= 2) {
      b.vel[1] -= Math.sqrt(2 * GRAVITY * NUDGE_HOP);
      b.vel = add(b.vel, mul(d, NUDGE_SLIDE * rate));
    }
  }
  function addThrow(world, th, id) {
    if (id !== void 0 && world.list.some((b) => b.id === id)) throw new Error(`a body with id ${id} is already in the world`);
    const use = id ?? world.nextId;
    world.nextId = Math.max(world.nextId, use + 1);
    const body = {
      id: use,
      th,
      shape: SHAPES[th.object],
      phase: "flying",
      pos: [th.start.x, th.start.y, 0],
      q: th.orientation,
      vel: [th.direction.x * th.speed, th.direction.y * th.speed, 0],
      w: [...th.spin],
      R: matrixOf(th.orientation),
      flown: 0,
      foldT: 0,
      scale: th.scaleFrom,
      asleep: false,
      quiet: 0,
      floored: false,
      peak: 0,
      pushes: 0,
      nudges: 0,
      wedged: false,
      luck: rng(seedOf(th))
    };
    world.list.push(body);
    return use;
  }
  var foldAt = (t) => (1 + HINGE * t) * Math.exp(-HINGE * t);
  function kineticOf(b) {
    const local2 = toBody(b.R, b.w);
    const I = b.shape.inertia;
    return 0.5 * dot(b.vel, b.vel) + 0.5 * (I[0] * local2[0] ** 2 + I[1] * local2[1] ** 2 + I[2] * local2[2] ** 2);
  }
  function energyOf(world, b) {
    const over = Math.max(Math.abs(b.pos[2]) - DEPTH, 0);
    return kineticOf(b) + GRAVITY * (world.floorY - b.pos[1]) + 0.5 * GLASS_SPRING * over * over;
  }
  function bodies(world) {
    return world.list.map((b) => ({
      id: b.id,
      position: { x: b.pos[0], y: b.pos[1], z: b.pos[2] },
      quaternion: { w: b.q[0], x: b.q[1], y: b.q[2], z: b.q[3] },
      fold: b.phase === "flying" || !b.shape.hinge ? 1 : foldAt(b.foldT),
      scale: b.scale,
      phase: b.phase,
      asleep: b.asleep,
      speed: norm(b.vel),
      omega: norm(b.w),
      omegaPeak: Math.max(b.peak, norm(b.w)),
      energy: energyOf(world, b),
      nudges: b.nudges,
      wedged: b.wedged
    }));
  }
  var STAGGER_STEPS = Math.round(0.35 / STEP);
  function step(world, dt) {
    const events = [];
    const fresh = /* @__PURE__ */ new Set();
    const woken = /* @__PURE__ */ new Set();
    const before = /* @__PURE__ */ new Map();
    for (const b of world.list) if (b.phase === "tumbling") before.set(b, energyOf(world, b));
    for (const b of world.list) {
      b.peak = b.asleep ? 0 : norm(b.w);
      if (b.asleep) continue;
      if (b.phase === "flying") {
        if (fly(b, dt, events)) fresh.add(b);
      } else accelerate(b, dt);
    }
    const moving = world.list.filter((b) => !b.asleep && b.phase === "tumbling" && !fresh.has(b));
    const awake = world.list.filter((b) => !b.asleep && b.phase === "tumbling");
    pooled = 0;
    const early = [];
    const surfaces = planes(world);
    for (const a of moving) {
      const reach = 3 * (norm(a.vel) + norm(a.w) * a.shape.reach) * dt + 1;
      const near = surfaces.map((plane) => plane.gap(a.pos) - a.shape.reach <= reach + 1e-6);
      for (const [ci, corner] of a.shape.corners.entries()) {
        const p = pointOf(a, corner);
        for (const [pi, plane] of surfaces.entries()) {
          if (!near[pi]) continue;
          const gap = Math.max(plane.gap(p), 0);
          if (gap > reach) continue;
          early.push(makeContact(a, null, p, plane.n, plane.e, plane.floor, dt, gap, `e${a.id}.${ci}.${pi}`));
        }
      }
    }
    const live = world.list.filter((b) => b.phase === "tumbling");
    const speed = new Map(live.map((b) => [b, norm(b.vel) + norm(b.w) * b.shape.reach]));
    for (const a of moving) {
      for (const b of live) {
        if (a === b) continue;
        const reach = 3 * (speed.get(a) + speed.get(b)) * dt + 1;
        if (norm(sub(a.pos, b.pos)) > a.shape.reach + b.shape.reach + reach) continue;
        const forth = !apart(a, b, reach);
        const back = b.asleep && !apart(b, a, reach);
        if (!forth && !back) continue;
        const pa = a.shape.points, pb = b.shape.points;
        for (let si = 0; si < Math.max(pa.length, pb.length); si++) {
          const near = forth && si < pa.length ? probeNear(a, pa[si], b, reach) : null;
          if (near) early.push(makeContact(a, b, near.p, near.n, FLOOR_BOUNCE, false, dt, near.gap, `s${a.id}.${b.id}.${si}`));
          const under = back && si < pb.length ? probeNear(b, pb[si], a, reach) : null;
          if (under) {
            const n = [-under.n[0], -under.n[1], -under.n[2]];
            const c = makeContact(a, null, under.p, n, FLOOR_BOUNCE, false, dt, under.gap, `t${a.id}.${b.id}.${si}`);
            c.sleeper = b;
            c.sleeperR[0] = under.p[0] - b.pos[0];
            c.sleeperR[1] = under.p[1] - b.pos[1];
            c.sleeperR[2] = under.p[2] - b.pos[2];
            early.push(c);
          }
        }
      }
    }
    reportFloor(early, events);
    solve(early, world);
    knock(early, woken);
    for (const b of moving) {
      limitLift(b, before.get(b) ?? 0, world, dt);
      move(b, dt);
    }
    const touching = late(world, awake, dt, events, woken);
    pushOut(world, awake);
    for (const group of touching.length > 0 ? groupsOf(awake, touching) : awake.map((b) => [b])) {
      let was = 0, now = 0, kinetic = 0;
      for (const b of group) {
        was += before.get(b) ?? energyOf(world, b);
        now += energyOf(world, b);
        kinetic += kineticOf(b);
      }
      const excess = now - was;
      if (excess <= 0) continue;
      const keep = kinetic > excess ? Math.sqrt((kinetic - excess) / kinetic) : 0;
      for (const b of group) {
        b.vel = mul(b.vel, keep);
        b.w = mul(b.w, keep);
      }
    }
    for (const b of woken) {
      b.asleep = false;
      b.quiet = 0;
    }
    world.warm = world.warming;
    world.warming = /* @__PURE__ */ new Map();
    for (const b of awake) {
      if (norm(b.vel) < SLEEP_SPEED && norm(b.w) < SLEEP_SPIN) b.quiet += dt;
      else b.quiet = 0;
      if (b.quiet >= SLEEP_TIME && tooHigh(world, b) && b.nudges < MAX_NUDGES) nudge(world, b);
      else if (b.quiet >= SLEEP_TIME) {
        if (tooHigh(world, b)) b.wedged = true;
        b.asleep = true;
        b.vel = [0, 0, 0];
        b.w = [0, 0, 0];
        events.push({ kind: "rest", id: b.id });
      }
    }
    return events;
  }
  function limitLift(b, start, world, dt) {
    const a = kineticOf(b);
    const lift = -b.vel[1] * dt * GRAVITY;
    const c = GRAVITY * (world.floorY - b.pos[1]) - start;
    if (a + lift + c <= 0) return;
    let s;
    if (a < 1e-12) s = lift > 0 ? Math.max(-c / lift, 0) : 1;
    else s = (-lift + Math.sqrt(lift * lift - 4 * a * c)) / (2 * a);
    s = Math.min(Math.max(s, 0), 1);
    b.vel = mul(b.vel, s);
    b.w = mul(b.w, s);
  }
  function fly(b, dt, events) {
    const { th } = b;
    const total = Math.hypot(th.target.x - th.start.x, th.target.y - th.start.y);
    const left = (th.target.x - b.pos[0]) * th.direction.x + (th.target.y - b.pos[1]) * th.direction.y;
    b.q = turned(b.q, b.w, dt);
    b.R = matrixOf(b.q);
    if (left <= th.speed * dt) {
      b.pos = [th.target.x, th.target.y, 0];
      b.phase = "tumbling";
      b.scale = 1;
      b.foldT = 0;
      const away = { x: -th.direction.x * 170, y: -th.direction.y * 170 };
      const side = { x: -th.direction.y * th.kick, y: th.direction.x * th.kick };
      b.vel = [away.x + side.x, away.y + side.y - 180, 0];
      b.w = [...th.spinAfter];
      events.push({ kind: "hit", id: b.id, at: { x: th.target.x, y: th.target.y } });
      return true;
    }
    b.pos = [b.pos[0] + th.direction.x * th.speed * dt, b.pos[1] + th.direction.y * th.speed * dt, 0];
    b.flown += th.speed * dt;
    b.scale = th.scaleFrom + (1 - th.scaleFrom) * Math.min(b.flown / total, 1);
    return false;
  }
  function accelerate(b, dt) {
    b.vel = [b.vel[0], b.vel[1] + GRAVITY * dt, b.vel[2]];
    const over = Math.abs(b.pos[2]) - DEPTH;
    if (over > 0) {
      b.vel[2] -= Math.sign(b.pos[2]) * GLASS_SPRING * over * dt;
      b.vel[2] *= Math.exp(-GLASS_DRAG * dt);
    }
    b.vel = mul(b.vel, Math.exp(-LINEAR_DAMPING * dt));
    b.w = mul(b.w, Math.exp(-ANGULAR_DAMPING * dt));
  }
  function move(b, dt) {
    b.peak = Math.max(b.peak, norm(b.w));
    b.pos = add(b.pos, mul(b.vel, dt));
    const l = toBody(b.R, b.w);
    const I = b.shape.inertia;
    const momentum = toWorld(b.R, [l[0] * I[0], l[1] * I[1], l[2] * I[2]]);
    b.q = turned(b.q, b.w, dt);
    b.R = matrixOf(b.q);
    b.w = invInertia(b, momentum);
    b.foldT += dt;
  }
  function planes(world) {
    return [
      { gap: (p) => world.floorY - p[1], n: [0, -1, 0], e: FLOOR_BOUNCE, floor: true },
      { gap: (p) => p[0], n: [1, 0, 0], e: WALL_BOUNCE, floor: false },
      { gap: (p) => world.width - p[0], n: [-1, 0, 0], e: WALL_BOUNCE, floor: false }
    ];
  }
  function applyImpulse(b, J, r) {
    b.vel = add(b.vel, J);
    b.w = add(b.w, invInertia(b, cross(r, J)));
  }
  var pool = [];
  var pooled = 0;
  function blankContact() {
    const v = () => [0, 0, 0];
    return {
      key: "",
      a: null,
      b: null,
      bMoves: false,
      floor: false,
      d: [v(), v(), v()],
      rxa: [v(), v(), v()],
      rxb: [v(), v(), v()],
      wa: [v(), v(), v()],
      wb: [v(), v(), v()],
      k: [0, 0, 0],
      closing: 0,
      reaches: false,
      target: 0,
      j: [0, 0, 0],
      total: [0, 0, 0],
      sleeper: null,
      sleeperR: v(),
      settled: false,
      seenA: 0,
      seenB: 0
    };
  }
  function crossInto(r0, r1, r2, d, out) {
    out[0] = r1 * d[2] - r2 * d[1];
    out[1] = r2 * d[0] - r0 * d[2];
    out[2] = r0 * d[1] - r1 * d[0];
  }
  function invInertiaInto(b, v, out) {
    const R = b.R;
    const I = b.shape.inertia;
    const l0 = (R[0] * v[0] + R[3] * v[1] + R[6] * v[2]) / I[0];
    const l1 = (R[1] * v[0] + R[4] * v[1] + R[7] * v[2]) / I[1];
    const l2 = (R[2] * v[0] + R[5] * v[1] + R[8] * v[2]) / I[2];
    out[0] = R[0] * l0 + R[1] * l1 + R[2] * l2;
    out[1] = R[3] * l0 + R[4] * l1 + R[5] * l2;
    out[2] = R[6] * l0 + R[7] * l1 + R[8] * l2;
  }
  function makeContact(a, b, p, n, e, floor, dt, gap, key) {
    if (pooled === pool.length) pool.push(blankContact());
    const c = pool[pooled++];
    const bMoves = b !== null && !b.asleep;
    c.key = key;
    c.a = a;
    c.b = b;
    c.bMoves = bMoves;
    c.floor = floor;
    const { d, rxa, rxb, wa, wb } = c;
    const d0 = d[0], d1 = d[1], d2 = d[2];
    d0[0] = n[0];
    d0[1] = n[1];
    d0[2] = n[2];
    const hx = Math.abs(n[0]) < 0.9 ? 1 : 0, hy = Math.abs(n[0]) < 0.9 ? 0 : 1;
    const t0 = n[1] * 0 - n[2] * hy, t1 = n[2] * hx - n[0] * 0, t2 = n[0] * hy - n[1] * hx;
    const l1 = Math.hypot(t0, t1, t2);
    d1[0] = t0 / l1;
    d1[1] = t1 / l1;
    d1[2] = t2 / l1;
    d2[0] = d0[1] * d1[2] - d0[2] * d1[1];
    d2[1] = d0[2] * d1[0] - d0[0] * d1[2];
    d2[2] = d0[0] * d1[1] - d0[1] * d1[0];
    const rax = p[0] - a.pos[0], ray = p[1] - a.pos[1], raz = p[2] - a.pos[2];
    const rbx = b ? p[0] - b.pos[0] : 0, rby = b ? p[1] - b.pos[1] : 0, rbz = b ? p[2] - b.pos[2] : 0;
    const k = c.k;
    for (let i = 0; i < 3; i++) {
      const di = d[i], xa = rxa[i], xb = rxb[i], ya = wa[i], yb = wb[i];
      crossInto(rax, ray, raz, di, xa);
      invInertiaInto(a, xa, ya);
      if (b) crossInto(rbx, rby, rbz, di, xb);
      else {
        xb[0] = 0;
        xb[1] = 0;
        xb[2] = 0;
      }
      if (bMoves) invInertiaInto(b, xb, yb);
      else {
        yb[0] = 0;
        yb[1] = 0;
        yb[2] = 0;
      }
      k[i] = 1 + dot(ya, xa) + (bMoves ? 1 + dot(yb, xb) : 0);
    }
    c.j[0] = 0;
    c.j[1] = 0;
    c.j[2] = 0;
    c.settled = false;
    c.total[0] = 0;
    c.total[1] = 0;
    c.total[2] = 0;
    c.sleeper = b && b.asleep ? b : null;
    c.sleeperR[0] = rbx;
    c.sleeperR[1] = rby;
    c.sleeperR[2] = rbz;
    const closing = -along(c, 0);
    c.closing = closing;
    c.reaches = closing * dt > gap;
    c.target = c.reaches && closing > BOUNCE_FLOOR ? e * closing : -gap / dt;
    return c;
  }
  function along(c, i) {
    const d = c.d[i], rxa = c.rxa[i], rxb = c.rxb[i];
    const { a, b } = c;
    let v = a.vel[0] * d[0] + a.vel[1] * d[1] + a.vel[2] * d[2] + a.w[0] * rxa[0] + a.w[1] * rxa[1] + a.w[2] * rxa[2];
    if (b) v -= b.vel[0] * d[0] + b.vel[1] * d[1] + b.vel[2] * d[2] + b.w[0] * rxb[0] + b.w[1] * rxb[1] + b.w[2] * rxb[2];
    return v;
  }
  function probe(owner, local2, box) {
    const R = owner.R, Q = box.R;
    const px = owner.pos[0] + R[0] * local2[0] + R[1] * local2[1] + R[2] * local2[2];
    const py = owner.pos[1] + R[3] * local2[0] + R[4] * local2[1] + R[5] * local2[2];
    const pz = owner.pos[2] + R[6] * local2[0] + R[7] * local2[1] + R[8] * local2[2];
    const dx = px - box.pos[0], dy = py - box.pos[1], dz = pz - box.pos[2];
    const L0 = Q[0] * dx + Q[3] * dy + Q[6] * dz;
    const L1 = Q[1] * dx + Q[4] * dy + Q[7] * dz;
    const L2 = Q[2] * dx + Q[5] * dy + Q[8] * dz;
    const { faces, support } = box.shape;
    let best = -1, depth = Infinity, sign = 1;
    for (let k = 0; k < faces.length; k++) {
      const f2 = faces[k];
      const l = f2[0] * L0 + f2[1] * L1 + f2[2] * L2;
      const r = support(f2) - Math.abs(l);
      if (r <= 0) return null;
      if (r < depth) {
        best = k;
        depth = r;
        sign = l >= 0 ? 1 : -1;
      }
    }
    const f = faces[best];
    const n = [(Q[0] * f[0] + Q[1] * f[1] + Q[2] * f[2]) * sign, (Q[3] * f[0] + Q[4] * f[1] + Q[5] * f[2]) * sign, (Q[6] * f[0] + Q[7] * f[1] + Q[8] * f[2]) * sign];
    return { p: [px, py, pz], n, depth };
  }
  function separation(a, b) {
    const A = a.R, B = b.R;
    tx = a.pos[0] - b.pos[0];
    ty = a.pos[1] - b.pos[1];
    tz = a.pos[2] - b.pos[2];
    sepDepth = Infinity;
    sepX = 0;
    sepY = 1;
    sepZ = 0;
    sepReach = 0;
    for (const f of a.shape.faces) {
      if (axisOverlap(a, b, A[0] * f[0] + A[1] * f[1] + A[2] * f[2], A[3] * f[0] + A[4] * f[1] + A[5] * f[2], A[6] * f[0] + A[7] * f[1] + A[8] * f[2], false) <= 0) return APART;
    }
    for (const f of b.shape.faces) {
      if (axisOverlap(a, b, B[0] * f[0] + B[1] * f[1] + B[2] * f[2], B[3] * f[0] + B[4] * f[1] + B[5] * f[2], B[6] * f[0] + B[7] * f[1] + B[8] * f[2], false) <= 0) return APART;
    }
    for (const e of a.shape.edges) {
      const ux = A[0] * e[0] + A[1] * e[1] + A[2] * e[2], uy = A[3] * e[0] + A[4] * e[1] + A[5] * e[2], uz = A[6] * e[0] + A[7] * e[1] + A[8] * e[2];
      for (const g of b.shape.edges) {
        const vx = B[0] * g[0] + B[1] * g[1] + B[2] * g[2], vy = B[3] * g[0] + B[4] * g[1] + B[5] * g[2], vz = B[6] * g[0] + B[7] * g[1] + B[8] * g[2];
        axisOverlap(a, b, uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx, true);
      }
    }
    return { n: [sepX, sepY, sepZ], depth: sepDepth, reach: sepReach };
  }
  var APART = { n: [0, 1, 0], depth: -1, reach: 0 };
  var tx = 0;
  var ty = 0;
  var tz = 0;
  var sepDepth = 0;
  var sepX = 0;
  var sepY = 0;
  var sepZ = 0;
  var sepReach = 0;
  var local = [0, 0, 0];
  function reachAlong(b, x, y, z) {
    const R = b.R;
    local[0] = R[0] * x + R[3] * y + R[6] * z;
    local[1] = R[1] * x + R[4] * y + R[7] * z;
    local[2] = R[2] * x + R[5] * y + R[8] * z;
    return b.shape.support(local);
  }
  function axisOverlap(a, b, x, y, z, edge) {
    const len = Math.hypot(x, y, z);
    if (len < 1e-6) return Infinity;
    const ax = x / len, ay = y / len, az = z / len;
    const ra = reachAlong(a, ax, ay, az);
    const rb = reachAlong(b, ax, ay, az);
    const dist = tx * ax + ty * ay + tz * az;
    const depth = ra + rb - Math.abs(dist);
    if (depth < sepDepth - (edge ? 1e-3 : 0)) {
      sepDepth = depth;
      const sign = dist >= 0 ? 1 : -1;
      sepX = ax * sign;
      sepY = ay * sign;
      sepZ = az * sign;
      sepReach = ra;
    }
    return depth;
  }
  function apart(owner, box, reach) {
    const Q = box.R;
    const dx = owner.pos[0] - box.pos[0], dy = owner.pos[1] - box.pos[1], dz = owner.pos[2] - box.pos[2];
    const limit = reach + 1e-6;
    const { faces } = box.shape;
    let sphere = 0, nearest = 0;
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const x = Q[0] * f[0] + Q[1] * f[1] + Q[2] * f[2], y = Q[3] * f[0] + Q[4] * f[1] + Q[5] * f[2], z = Q[6] * f[0] + Q[7] * f[1] + Q[8] * f[2];
      const c = Math.abs(x * dx + y * dy + z * dz);
      const held = box.shape.support(f);
      const out = c - reachAlong(owner, x, y, z) - held;
      if (out > limit) return true;
      const past = Math.max(c - held, 0);
      sphere += past * past;
      nearest = Math.max(nearest, past);
    }
    return (box.shape.half ? Math.sqrt(sphere) : nearest) - owner.shape.reach > limit;
  }
  function probeNear(owner, point, box, reach) {
    const R = owner.R, Q = box.R;
    const px = owner.pos[0] + R[0] * point[0] + R[1] * point[1] + R[2] * point[2];
    const py = owner.pos[1] + R[3] * point[0] + R[4] * point[1] + R[5] * point[2];
    const pz = owner.pos[2] + R[6] * point[0] + R[7] * point[1] + R[8] * point[2];
    const dx = px - box.pos[0], dy = py - box.pos[1], dz = pz - box.pos[2];
    const l0 = Q[0] * dx + Q[3] * dy + Q[6] * dz;
    const l1 = Q[1] * dx + Q[4] * dy + Q[7] * dz;
    const l2 = Q[2] * dx + Q[5] * dy + Q[8] * dz;
    const half = box.shape.half;
    if (!half) return probeNearConvex(px, py, pz, l0, l1, l2, box, reach);
    const o0 = l0 > half[0] ? l0 - half[0] : l0 < -half[0] ? l0 + half[0] : 0;
    const o1 = l1 > half[1] ? l1 - half[1] : l1 < -half[1] ? l1 + half[1] : 0;
    const o2 = l2 > half[2] ? l2 - half[2] : l2 < -half[2] ? l2 + half[2] : 0;
    const gap = Math.hypot(o0, o1, o2);
    if (gap > reach) return null;
    if (gap === 0) {
      const r0 = half[0] - Math.abs(l0), r1 = half[1] - Math.abs(l1), r2 = half[2] - Math.abs(l2);
      const depth = Math.min(r0, r1, r2);
      if (depth > TOUCH) return null;
      const axis = r0 <= r1 && r0 <= r2 ? 0 : r1 <= r2 ? 1 : 2;
      const l = axis === 0 ? l0 : axis === 1 ? l1 : l2;
      const sign = l >= 0 ? 1 : -1;
      return {
        p: [px, py, pz],
        n: [Q[axis] * sign, Q[3 + axis] * sign, Q[6 + axis] * sign],
        gap: 0
      };
    }
    const n0 = o0 / gap, n1 = o1 / gap, n2 = o2 / gap;
    return {
      p: [px, py, pz],
      n: [Q[0] * n0 + Q[1] * n1 + Q[2] * n2, Q[3] * n0 + Q[4] * n1 + Q[5] * n2, Q[6] * n0 + Q[7] * n1 + Q[8] * n2],
      gap
    };
  }
  function probeNearConvex(px, py, pz, l0, l1, l2, box, reach) {
    const Q = box.R;
    const { faces, support } = box.shape;
    let best = -1, over = -Infinity, sign = 1;
    for (let k = 0; k < faces.length; k++) {
      const f2 = faces[k];
      const l = f2[0] * l0 + f2[1] * l1 + f2[2] * l2;
      const o = Math.abs(l) - support(f2);
      if (o > over) {
        best = k;
        over = o;
        sign = l >= 0 ? 1 : -1;
      }
    }
    if (over > reach) return null;
    if (over <= 0 && -over > TOUCH) return null;
    const f = faces[best];
    return {
      p: [px, py, pz],
      n: [(Q[0] * f[0] + Q[1] * f[1] + Q[2] * f[2]) * sign, (Q[3] * f[0] + Q[4] * f[1] + Q[5] * f[2]) * sign, (Q[6] * f[0] + Q[7] * f[1] + Q[8] * f[2]) * sign],
      gap: Math.max(over, 0)
    };
  }
  function reportFloor(list, events) {
    const speeds = /* @__PURE__ */ new Map();
    for (const c of list) {
      if (c.floor && c.reaches && !c.a.floored && c.closing > 0) speeds.set(c.a, Math.max(speeds.get(c.a) ?? 0, c.closing));
    }
    for (const [body, speed] of speeds) {
      body.floored = true;
      events.push({ kind: "floor", id: body.id, speed });
    }
  }
  function late(world, awake, dt, events, woken) {
    const touching = [];
    const live = world.list.filter((b) => b.phase === "tumbling");
    pooled = 0;
    const list = [];
    const surfaces = planes(world);
    for (const a of awake) {
      const near = surfaces.map((plane) => plane.gap(a.pos) - a.shape.reach < 1e-6);
      for (const [ci, corner] of a.shape.corners.entries()) {
        const p = pointOf(a, corner);
        for (const [pi, plane] of surfaces.entries()) {
          if (near[pi] && plane.gap(p) < 0) list.push(makeContact(a, null, p, plane.n, plane.e, plane.floor, dt, 0, `p${a.id}.${ci}.${pi}`));
        }
      }
    }
    for (const a of awake) for (const b of live) {
      if (a === b || !b.asleep && b.id < a.id || norm(sub(a.pos, b.pos)) > a.shape.reach + b.shape.reach) continue;
      const sat = separation(a, b);
      if (sat.depth <= 0) continue;
      let any = false;
      const pa = a.shape.points, pb = b.shape.points;
      for (let si = 0; si < Math.max(pa.length, pb.length); si++) {
        const inA = si < pa.length ? probe(a, pa[si], b) : null;
        if (inA) {
          any = true;
          list.push(makeContact(a, b, inA.p, sat.n, FLOOR_BOUNCE, false, dt, 0, `b${a.id}.${b.id}.${si}`));
        }
        const inB = si < pb.length ? probe(b, pb[si], a) : null;
        if (inB) {
          any = true;
          list.push(makeContact(a, b, inB.p, sat.n, FLOOR_BOUNCE, false, dt, 0, `c${a.id}.${b.id}.${si}`));
        }
      }
      if (!any) {
        const p = [a.pos[0] - sat.n[0] * sat.reach, a.pos[1] - sat.n[1] * sat.reach, a.pos[2] - sat.n[2] * sat.reach];
        list.push(makeContact(a, b, p, sat.n, FLOOR_BOUNCE, false, dt, 0, `d${a.id}.${b.id}`));
      }
    }
    for (const c of list) if (c.b) touching.push([c.a, c.b]);
    reportFloor(list, events);
    solve(list, world);
    knock(list, woken);
    return touching;
  }
  function knock(list, woken) {
    const hit = /* @__PURE__ */ new Set();
    for (const c of list) if (c.sleeper && c.reaches && c.closing > WAKE_SPEED) hit.add(c.sleeper);
    if (hit.size === 0) return;
    for (const c of list) {
      if (!c.sleeper || !hit.has(c.sleeper)) continue;
      applyImpulse(c.sleeper, mul(c.total, -1), c.sleeperR);
      woken.add(c.sleeper);
    }
  }
  function groupsOf(awake, touching) {
    const root = new Map(awake.map((b) => [b, b]));
    const find = (b) => {
      let r = b;
      while (root.get(r) !== r) r = root.get(r);
      return r;
    };
    for (const [a, b] of touching) if (root.has(a) && root.has(b)) root.set(find(a), find(b));
    const groups = /* @__PURE__ */ new Map();
    for (const b of awake) {
      const r = find(b);
      groups.set(r, [...groups.get(r) ?? [], b]);
    }
    return [...groups.values()];
  }
  function pushOut(world, awake) {
    const live = world.list.filter((b) => b.phase === "tumbling");
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const a of awake) for (const b of live) {
        if (a === b || !b.asleep && b.id < a.id || norm(sub(a.pos, b.pos)) > a.shape.reach + b.shape.reach) continue;
        const sat = separation(a, b);
        if (sat.depth <= 0) continue;
        moved = true;
        a.pos = add(a.pos, mul(sat.n, sat.depth * (b.asleep ? 1 : 0.5)));
        if (!b.asleep) b.pos = sub(b.pos, mul(sat.n, sat.depth * 0.5));
      }
      for (const a of awake) {
        let floorPast = 0, left = 0, right = 0;
        for (const local2 of a.shape.corners) {
          const p = pointOf(a, local2);
          floorPast = Math.max(floorPast, p[1] - world.floorY);
          left = Math.max(left, -p[0]);
          right = Math.max(right, p[0] - world.width);
        }
        if (left === 0 && right === 0 && floorPast === 0) continue;
        moved = true;
        a.pos = [a.pos[0] + left - right, a.pos[1] - floorPast, a.pos[2]];
      }
      if (!moved) break;
    }
  }
  function solve(list, world) {
    for (const c of list) {
      const held = world.warm.get(c.key);
      if (!held || c.closing > BOUNCE_FLOOR) continue;
      for (let i = 0; i < 3; i++) {
        push(c, i, held[i]);
        c.j[i] = held[i];
      }
    }
    for (let pass = 0; pass < PASSES; pass++) {
      for (const c of list) {
        const { a, b } = c;
        if (c.settled && c.seenA === a.pushes && (!c.bMoves || c.seenB === b.pushes)) continue;
        const pushedA = a.pushes, pushedB = b ? b.pushes : 0;
        const limit = FRICTION * c.j[0];
        for (let i = 1; i < 3; i++) {
          const was = c.j[i];
          if (limit === 0 && was === 0) continue;
          const next2 = Math.max(-limit, Math.min(limit, was - along(c, i) / c.k[i]));
          push(c, i, next2 - was);
          c.j[i] = next2;
        }
        const next = Math.max(0, c.j[0] - (along(c, 0) - c.target) / c.k[0]);
        push(c, 0, next - c.j[0]);
        c.j[0] = next;
        c.settled = a.pushes === pushedA && (!b || b.pushes === pushedB);
        c.seenA = a.pushes;
        c.seenB = b ? b.pushes : 0;
      }
    }
    for (const c of list) world.warming.set(c.key, [c.j[0], c.j[1], c.j[2]]);
  }
  function push(c, i, s) {
    if (s === 0) return;
    const { a, b } = c;
    a.pushes++;
    const d = c.d[i], wa = c.wa[i];
    a.vel[0] += d[0] * s;
    a.vel[1] += d[1] * s;
    a.vel[2] += d[2] * s;
    a.w[0] += wa[0] * s;
    a.w[1] += wa[1] * s;
    a.w[2] += wa[2] * s;
    c.total[0] += d[0] * s;
    c.total[1] += d[1] * s;
    c.total[2] += d[2] * s;
    if (b && c.bMoves) {
      b.pushes++;
      const wb = c.wb[i];
      b.vel[0] -= d[0] * s;
      b.vel[1] -= d[1] * s;
      b.vel[2] -= d[2] * s;
      b.w[0] -= wb[0] * s;
      b.w[1] -= wb[1] * s;
      b.w[2] -= wb[2] * s;
    }
  }

  // instances/divided-world/ui/steel-chair/chair.ts
  var BOX = { width: 46, height: 90, depth: 8 };
  var HINGE_Y = BOX.height / 2 - 58;
  var SEAT_OPEN = 88;
  var REAR_OPEN = -32;
  var TUBE = 3;
  var IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function mul2(a, b) {
    const out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
        out[c * 4 + r] = sum;
      }
    }
    return out;
  }
  var translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  function rotateX(deg) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  }
  function rotateY(deg) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  }
  function rotateZ(deg) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }
  function piece(name, kind, width, height, matrix, extras = {}) {
    const x = matrix[8], y = matrix[9], z = matrix[10];
    const len = Math.hypot(x, y, z) || 1;
    return { name, kind, width, height, left: -width / 2, top: -height / 2, matrix, normal: [x / len, y / len, z / len], ...extras };
  }
  function tube(name, length, at, extras = {}, thick = TUBE) {
    return [piece(`${name}-a`, "tube", thick, length, at, extras), piece(`${name}-b`, "tube", thick, length, mul2(at, rotateY(90)), extras)];
  }
  function piecesOf(fold) {
    const f = Math.min(1, Math.max(0, fold));
    const hinge = (deg) => mul2(translate(0, HINGE_Y, 0), rotateX(deg * f));
    const seatAt = mul2(hinge(SEAT_OPEN), translate(0, 19, 2));
    const rearAt = mul2(hinge(REAR_OPEN), translate(0, 29, -2));
    const legX = BOX.width / 2 - TUBE / 2;
    const rearX = 42 / 2 - TUBE / 2;
    return [
      piece("back", "frame", BOX.width, BOX.height, IDENTITY),
      piece("backrest", "panel", 42, 26, translate(0, -BOX.height / 2 + 13, 1)),
      piece("seat", "panel", 42, 38, seatAt),
      piece("rear", "frame", 42, 58, rearAt),
      ...tube("back-leg-left", BOX.height, translate(-legX, 0, 0)),
      ...tube("back-leg-right", BOX.height, translate(legX, 0, 0)),
      ...tube("rear-leg-left", 58, mul2(rearAt, translate(-rearX, 0, 0))),
      ...tube("rear-leg-right", 58, mul2(rearAt, translate(rearX, 0, 0)))
    ];
  }
  var LADDER_HALF = [15, 48, 6];
  var YELLOW = [222, 168, 38];
  var YELLOW_TREAD = [236, 196, 74];
  var YELLOW_BRACE = [150, 104, 28];
  var GALVANIZED = [184, 190, 194];
  var GALVANIZED_DARK = [118, 124, 130];
  var RED = [196, 30, 28];
  var RED_DARK = [150, 30, 30];
  var BLACK = [44, 44, 48];
  var WHITE = [238, 238, 232];
  var FRONT_RAIL = 6;
  var REAR_RAIL = 5;
  var TREAD_DEPTH = 13;
  var TREAD_Y = [-30, -9, 12, 33];
  function ladderPiecesOf(fold) {
    const f = Math.min(1, Math.max(0, fold));
    const [hw, hh] = LADDER_HALF;
    const hingeY = -hh + 2;
    const rearOpen = -28;
    const rearAt = mul2(mul2(translate(0, hingeY, 0), rotateX(rearOpen * f)), translate(0, (hh * 2 - 4) / 2, -1.5));
    const braceAt = mul2(mul2(mul2(translate(0, hingeY, 0), rotateX(rearOpen * f / 2)), translate(0, 30, 0)), rotateX(90 * f));
    const rail = hw - FRONT_RAIL / 2;
    const rearRail = hw - 2 - REAR_RAIL / 2;
    const own = { color: YELLOW };
    const treadAt = (y) => mul2(mul2(translate(0, y, 2.5), rotateX(88 * f)), translate(0, TREAD_DEPTH / 2, 0));
    return [
      piece("front", "frame", hw * 2, hh * 2, IDENTITY, own),
      ...TREAD_Y.map((y, i) => piece(`tread-${i}`, "panel", hw * 2 - 8, TREAD_DEPTH, treadAt(y), { color: YELLOW_TREAD })),
      piece("rear", "frame", hw * 2 - 4, hh * 2 - 4, rearAt, own),
      piece("spreader", "panel", 20, 16, braceAt, { color: YELLOW_BRACE }),
      ...tube("rail-left", hh * 2, translate(-rail, 0, 0), own, FRONT_RAIL),
      ...tube("rail-right", hh * 2, translate(rail, 0, 0), own, FRONT_RAIL),
      ...tube("rear-rail-left", hh * 2 - 4, mul2(rearAt, translate(-rearRail, 0, 0)), own, REAR_RAIL),
      ...tube("rear-rail-right", hh * 2 - 4, mul2(rearAt, translate(rearRail, 0, 0)), own, REAR_RAIL)
    ];
  }
  function polygonOf(sides) {
    const points = [];
    for (let k = 0; k < sides; k++) {
      const t = k * 2 * Math.PI / sides;
      points.push(`${(50 + 50 * Math.cos(t)).toFixed(3)}% ${(50 + 50 * Math.sin(t)).toFixed(3)}%`);
    }
    return `polygon(${points.join(", ")})`;
  }
  function ringOf(name, radius, height, sides, y, extras = {}) {
    const turn = 2 * Math.PI / sides;
    const apothem = radius * Math.cos(turn / 2);
    const width = 2 * radius * Math.sin(turn / 2);
    const out = [];
    for (let k = 0; k < sides; k++) {
      const mid = (k + 0.5) * turn;
      const [c, s] = [Math.cos(mid), Math.sin(mid)];
      const m = [s, 0, -c, 0, 0, 1, 0, 0, c, 0, s, 0, apothem * c, y, apothem * s, 1];
      out.push(piece(`${name}-${k}`, "panel", width, height, m, extras));
    }
    return out;
  }
  function capOf(name, radius, sides, y, extras = {}) {
    return piece(name, "panel", 2 * radius, 2 * radius, mul2(translate(0, y, 0), rotateX(90)), { clip: polygonOf(sides), ...extras });
  }
  function prismPiecesOf(radius, height, sides, extras = {}) {
    return [
      ...ringOf("side", radius, height, sides, 0, extras),
      capOf("cap-top", radius, sides, -height / 2, extras),
      capOf("cap-bottom", radius, sides, height / 2, extras)
    ];
  }
  var CAN2 = { radius: 25, height: 84, sides: 12 };
  var LID_RADIUS = 27.3;
  var LID_TOP = -CAN2.height / 2 - 0.5;
  function canPiecesOf(lidOn) {
    const { radius, height, sides } = CAN2;
    const body = { color: GALVANIZED };
    const bands = { color: GALVANIZED_DARK };
    const barrel = radius - 0.6;
    const out = [
      ...prismPiecesOf(barrel, height, sides, body),
      ...[-32, 0, 32].flatMap((y, i) => ringOf(`band-${i}`, radius - 0.1, 4, sides, y, bands)),
      ...tube("handle-left", 20, mul2(translate(-radius, -17, 0), rotateZ(0)), { color: GALVANIZED_DARK }, 3),
      ...tube("handle-right", 20, mul2(translate(radius, -17, 0), rotateZ(0)), { color: GALVANIZED_DARK }, 3)
    ];
    if (lidOn) {
      const lid = { color: GALVANIZED, lid: true };
      const top = LID_TOP;
      out.push(
        { ...capOf("lid-cap", LID_RADIUS, sides, top, lid) },
        ...tube("lid-handle", 22, mul2(translate(0, top - 5, 0), rotateZ(90)), { color: BLACK, lid: true }, 4),
        ...tube("lid-post-left", 5, translate(-8, top - 2.5, 0), { color: BLACK, lid: true }, 3),
        ...tube("lid-post-right", 5, translate(8, top - 2.5, 0), { color: BLACK, lid: true }, 3)
      );
    }
    return out;
  }
  function extinguisherPiecesOf() {
    const radius = 13.5, height = 90, sides = 12;
    const half = height / 2;
    const red = { color: RED };
    const black = { color: BLACK };
    const shoulder = -25.2;
    const body = half - shoulder;
    const spout = SHAPES.extinguisher.spout;
    const reach = spout[0], at = spout[1];
    return [
      ...ringOf("side", radius - 0.4, body, sides, shoulder + body / 2, red),
      capOf("cap-top", radius - 0.4, sides, shoulder, { color: RED_DARK }),
      capOf("cap-bottom", radius - 0.4, sides, half, { color: [120, 28, 28] }),
      ...ringOf("label", radius - 0.05, 21.6, sides, 14.4, { color: WHITE }),
      ...ringOf("neck", 5.6, 19.8, 8, -35.1, black),
      piece("lever", "panel", 27, 6.3, mul2(translate(-1.8, -half, 0), rotateX(90)), black),
      ...tube("valve", 8, translate(0, -half - 1, 0), black, 5),
      ...tube("hose", reach - 4, mul2(translate((reach + 4) / 2, at, 0), rotateZ(90)), black, 4),
      piece("nozzle", "panel", 4.5, 5.4, mul2(translate(reach, at, 0), rotateZ(90)), { color: [200, 200, 205] }),
      piece("gauge", "panel", 9, 9, translate(0, -14, radius - 0.4), { clip: "circle(50%)", color: [236, 236, 228] })
    ];
  }
  function piecesFor(object, fold, lidOn) {
    switch (object) {
      case "chair":
        return piecesOf(fold);
      case "ladder":
        return ladderPiecesOf(fold);
      case "can":
        return canPiecesOf(lidOn);
      case "extinguisher":
        return extinguisherPiecesOf();
    }
  }
  function shadeOf(normal, color) {
    const b = Math.round(Math.min(235, Math.max(60, 150 + 70 * Math.abs(normal[2]) - 40 * normal[1])));
    if (color) {
      const [r, g, bl] = color.map((c) => Math.round(Math.min(255, c * b / 235)));
      return `rgb(${r}, ${g}, ${bl})`;
    }
    return `rgb(${b}, ${b + 6}, ${b + 16})`;
  }
  var FLOOR_DEPTH = 28;
  var GIVE = 12;
  var CHAIR_REACH = Math.hypot(...HALF);
  var Z_FRONT = DEPTH + GIVE + CHAIR_REACH;
  var K = FLOOR_DEPTH / (Z_FRONT - (-(DEPTH + GIVE) + HALF[0]));
  function project(p) {
    return { x: p.x, y: p.y - K * (Z_FRONT - p.z) };
  }
  var PERSPECTIVE = 1500;
  var REACH = CHAIR_REACH * CHAIR_REACH * (0.5 + K) / (PERSPECTIVE - CHAIR_REACH);
  var INSET = REACH;
  function transformOf(position, scale, rotation2) {
    const at = project(position);
    const n = (v) => v.toFixed(5);
    return `translate3d(${at.x.toFixed(2)}px, ${at.y.toFixed(2)}px, 0px) perspective(${PERSPECTIVE}px) matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, ${n(K)}, 1, 0, 0, 0, 0, 1) scale3d(${scale.toFixed(3)}, ${scale.toFixed(3)}, ${scale.toFixed(3)}) matrix3d(${rotation2.map(n).join(", ")})`;
  }
  function depthOf(z) {
    return Math.round((z + Z_FRONT) * 10);
  }

  // docs/research/2026-12-13-steel-chair-renders/mock/mock.ts
  var q = new URLSearchParams(location.search);
  var W = Number(q.get("w") ?? 560);
  var H = Number(q.get("h") ?? 420);
  var SHADOW = q.get("shadow") !== "0";
  var RIG = {
    chair: [["chair-back", null], ["chair-seat", "seat"], ["chair-rear", "rear"]],
    can: [["can-body", null], ["can-lid", null]],
    extinguisher: [["ext-body", null]],
    ladder: [["ladder-front", null], ["ladder-tread", "tread-0"], ["ladder-tread", "tread-1"], ["ladder-tread", "tread-2"], ["ladder-tread", "tread-3"], ["ladder-rear", "rear"], ["ladder-spreader", "spreader"]]
  };
  var IDENTITY2 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  var turned2 = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
  var rotation = (o) => {
    const { w, x, y, z } = o;
    return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  };
  var VERT = `
attribute vec3 aPos; attribute vec3 aNor; attribute float aMat; attribute float aEdge;
uniform mat4 uPart; uniform mat4 uRot; uniform float uScale; uniform vec3 uBody; uniform vec2 uSize; uniform vec4 uView; /* K, perspective, inset, floor */
uniform mediump vec4 uShadow; /* on, jitter x, jitter z, depth */
varying vec3 vNor; varying float vMat; varying float vFade; varying vec3 vAt;
void main() {
  vAt = aPos + 0.0 * aEdge;
  vec3 l = (uPart * vec4(aPos, 1.0)).xyz;
  vec3 r = (uRot * vec4(l, 0.0)).xyz * uScale;
  vMat = aMat; vFade = 1.0;
  vec2 px; float depth;
  if (uShadow.x > 0.5) {
    /* the shadow: the point carried down the light to the floor, softer and fainter the higher it was */
    vec3 p = uBody + r; float h = max(0.0, uView.w - p.y);
    vec3 s = vec3(p.x + 0.2 * h + uShadow.y * (1.0 + h / 22.0), uView.w, min(${Z_FRONT.toFixed(2)}, p.z - 0.3 * h + uShadow.z * (1.0 + h / 22.0)));
    px = vec2(s.x + uView.z, s.y - uView.x * (${Z_FRONT.toFixed(2)} - s.z));
    depth = uShadow.w; vFade = clamp(1.0 - h / 150.0, 0.0, 1.0);
  } else {
    /* chair.ts transformOf: the body's middle projected obliquely, then its own mild perspective, the depth lift, the scale and the turn */
    vec2 at = vec2(uBody.x + uView.z, uBody.y - uView.x * (${Z_FRONT.toFixed(2)} - uBody.z));
    float w = 1.0 - r.z / uView.y;
    px = at + vec2(r.x, r.y + uView.x * r.z) / w;
    depth = -(uBody.z + r.z) / 600.0;
    vec3 n = (uRot * vec4(mat3(uPart[0].xyz, uPart[1].xyz, uPart[2].xyz) * aNor, 0.0)).xyz;
    float a = atan(uView.x); /* the reader looks a little down on the floor */
    vNor = vec3(n.x, n.y * cos(a) + n.z * sin(a), n.z * cos(a) - n.y * sin(a));
  }
  gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, depth, 1.0);
}`;
  var FRAG = `
precision mediump float;
uniform sampler2D uCaps; uniform sampler2D uWearMap; uniform float uCount; uniform vec4 uShadow; uniform float uInk; uniform float uWear; uniform vec2 uUnder[20]; uniform vec4 uMap; uniform vec2 uMapBox;
varying vec3 vNor; varying float vMat; varying float vFade; varying vec3 vAt;
vec3 cap(float m, vec3 n) { return texture2D(uCaps, vec2((m + 0.5 + n.x * 0.47) / uCount, 0.5 + n.y * 0.47)).rgb; }
void main() {
  if (uShadow.x > 0.5) { float a = uInk * vFade * vFade; gl_FragColor = vec4(vec3(0.08, 0.11, 0.17) * a, a); return; }
  vec3 n = normalize(vNor); if (n.z < 0.0) n = -n;
  float m = floor(vMat + 0.5);
  /* the wear: the part's own picture, laid flat on it. Alpha is where the finish is worn through to the metal under it; the color is grime and scuffs */
  vec2 under = vec2(0.0); for (int i = 0; i < 20; i++) if (float(i) == m) under = uUnder[i];
  vec4 mark = uMap.z > 0.0 ? texture2D(uWearMap, uMap.xy + (vAt.xy / uMapBox + 0.5) * uMap.zw) : vec4(1.0, 1.0, 1.0, 0.0);
  vec3 color = mix(cap(m, n), cap(under.x, n), mark.a * uWear * step(0.01, under.y)) * mix(vec3(1.0), mark.rgb, uWear);
  gl_FragColor = vec4(color, 1.0);
}`;
  async function main() {
    const art = await (await fetch("art/meshes.json")).json();
    const caps = new Image();
    caps.src = "art/matcaps.webp";
    await caps.decode();
    const density = Math.min(2, devicePixelRatio || 1);
    const glCanvas = document.createElement("canvas");
    glCanvas.width = W * density;
    glCanvas.height = H * density;
    const gl = glCanvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, depth: true });
    const shown = document.querySelector("#solid canvas");
    shown.width = W * density;
    shown.height = H * density;
    shown.style.width = `${W}px`;
    shown.style.height = `${H}px`;
    const ctx = shown.getContext("2d");
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
    gl.useProgram(prog);
    const U = (name) => gl.getUniformLocation(prog, name);
    const meshes = /* @__PURE__ */ new Map();
    let triangles = 0;
    for (const [name, p] of Object.entries(art.parts)) {
      const n = p.mat.length, data = new Float32Array(n * 8);
      for (let i = 0; i < n; i++) data.set([p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2], p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2], p.mat[i], 0], i * 8);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      meshes.set(name, { buffer, count: n });
      triangles += n / 3;
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, caps);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const wearMap = new Image();
    wearMap.src = "art/wear-chair.png";
    await wearMap.decode();
    const rects = await (await fetch("art/wear-chair.json")).json();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wearMap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(U("uWearMap"), 1);
    gl.uniform1i(U("uCaps"), 0);
    const under = new Float32Array(40);
    art.under.forEach(([to, ready], i) => {
      under[i * 2] = to;
      under[i * 2 + 1] = ready;
    });
    gl.uniform2fv(U("uUnder[0]"), under);
    const wearAt = document.querySelector("#wear");
    wearAt.value = q.get("wear") ?? "1";
    const setWear = () => gl.uniform1f(U("uWear"), Number(wearAt.value));
    wearAt.addEventListener("input", setWear);
    setWear();
    gl.uniform1f(U("uCount"), art.materials.length);
    gl.uniform2f(U("uSize"), W, H);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const [aPos, aNor, aMat, aEdge] = ["aPos", "aNor", "aMat", "aEdge"].map((n) => gl.getAttribLocation(prog, n));
    for (const a of [aPos, aNor, aMat, aEdge]) gl.enableVertexAttribArray(a);
    const world = createWorld(W - 2 * INSET, H - INSET, H - INSET);
    gl.uniform4f(U("uView"), K, PERSPECTIVE, INSET, world.floorY);
    const drawn = /* @__PURE__ */ new Map();
    const today = document.getElementById("today");
    for (const s of document.querySelectorAll(".stage")) {
      s.style.width = `${W}px`;
      s.style.height = `${H}px`;
    }
    const rand = rng(Number(q.get("seed") ?? 7));
    function add2(thing) {
      const id = addThrow(world, throwOf(rand, { left: 30, top: 20, width: W - 2 * INSET - 60, height: H - 180 }, thing));
      const list = piecesFor(thing, 1, true);
      const group = document.createElement("div");
      group.className = "group";
      const nodes = list.map((p) => {
        const node = document.createElement("div");
        node.className = "piece";
        node.dataset.kind = p.kind;
        Object.assign(node.style, { width: `${p.width}px`, height: `${p.height}px`, left: `${p.left}px`, top: `${p.top}px` });
        if (p.clip) node.style.clipPath = p.clip;
        return group.appendChild(node);
      });
      today.querySelector(".layer").appendChild(group);
      drawn.set(id, { thing, group, nodes, list, fold: -1 });
    }
    function paint() {
      const views = bodies(world);
      for (const v of views) {
        const d = drawn.get(v.id);
        if (!d) continue;
        const m = rotation(v.quaternion);
        if (Math.abs(v.fold - d.fold) > 2e-3) {
          if (SHAPES[d.thing].hinge) d.list = piecesFor(d.thing, v.fold, true);
          d.fold = v.fold;
        }
        d.group.style.transform = transformOf({ x: v.position.x + INSET, y: v.position.y, z: v.position.z }, v.scale, m);
        d.group.style.zIndex = String(depthOf(v.position.z));
        d.list.forEach((p, i) => {
          const node = d.nodes[i];
          node.style.transform = `matrix3d(${p.matrix.map((n) => +n.toFixed(5)).join(", ")})`;
          const shade = shadeOf(turned2(m, p.normal), p.color);
          if (p.kind === "frame") node.style.borderColor = shade;
          else node.style.background = shade;
        });
      }
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const each = (shadow) => {
        gl.uniform4f(U("uShadow"), ...shadow);
        for (const v of views) {
          const d = drawn.get(v.id);
          if (!d) continue;
          if (shadow[0] && v.phase === "flying") continue;
          gl.uniformMatrix4fv(U("uRot"), false, rotation(v.quaternion));
          gl.uniform1f(U("uScale"), v.scale);
          gl.uniform3f(U("uBody"), v.position.x, v.position.y, v.position.z);
          for (const [mesh, piece2] of RIG[d.thing]) {
            const m = meshes.get(mesh);
            gl.uniformMatrix4fv(U("uPart"), false, piece2 ? d.list.find((p) => p.name === piece2).matrix : IDENTITY2);
            const r = rects[mesh];
            gl.uniform4f(U("uMap"), r?.[0] ?? 0, r?.[1] ?? 0, r?.[2] ?? 0, r?.[3] ?? 0);
            gl.uniform2f(U("uMapBox"), r?.[4] ?? 1, r?.[5] ?? 1);
            gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer);
            gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 32, 0);
            gl.vertexAttribPointer(aNor, 3, gl.FLOAT, false, 32, 12);
            gl.vertexAttribPointer(aMat, 1, gl.FLOAT, false, 32, 24);
            gl.vertexAttribPointer(aEdge, 1, gl.FLOAT, false, 32, 28);
            gl.drawArrays(gl.TRIANGLES, 0, m.count);
          }
        }
      };
      if (SHADOW) {
        const JITTER = [[0, 0], [1.6, 0.6], [-1.6, -0.6], [0.7, -1.8], [-0.7, 1.8], [2.6, -1.2], [-2.6, 1.2], [0, 2.8]];
        gl.uniform1f(U("uInk"), 0.4 / JITTER.length);
        JITTER.forEach(([x, z], j) => each([1, x, z * 3, 0.9 - j * 0.01]));
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      each([0, 0, 0, 0]);
      ctx.clearRect(0, 0, shown.width, shown.height);
      ctx.drawImage(glCanvas, 0, 0);
    }
    let last = 0, clock = 0, frames = 0, spent = 0;
    const until = q.has("t") ? Number(q.get("t")) / 1e3 : Infinity;
    const note = document.getElementById("note");
    function tick(t) {
      const dt = last ? Math.min(0.05, (t - last) / 1e3) : STEP;
      last = t;
      for (let left = dt; left > 0 && clock < until; left -= STEP, clock += STEP) step(world, STEP);
      const t0 = performance.now();
      paint();
      spent += performance.now() - t0;
      if (++frames % 30 === 0) {
        note.textContent = `${Math.round(triangles)} triangles in all the meshes; the solid side's frame costs ${(spent / 30).toFixed(2)} ms on the page's thread`;
        spent = 0;
      }
      requestAnimationFrame(tick);
    }
    for (const b of document.querySelectorAll("button[data-throw]")) b.addEventListener("click", () => add2(b.dataset.throw));
    document.getElementById("clear").addEventListener("click", () => location.assign(location.pathname));
    const first = (q.get("throw") ?? "chair").split(",").filter(Boolean);
    if (q.has("t")) {
      first.forEach((thing, i) => {
        while (clock < i * 0.35) {
          step(world, STEP);
          clock += STEP;
        }
        add2(thing);
      });
      while (clock < until) {
        step(world, STEP);
        clock += STEP;
      }
    } else first.forEach((thing, i) => setTimeout(() => add2(thing), i * 450));
    void cornersOf;
    void project;
    requestAnimationFrame(tick);
  }
  void main();
})();
