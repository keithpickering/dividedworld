"use strict";
(() => {
  // instances/divided-world/ui/heads-will-roll/orbit.ts
  var ORBIT = {
    /** The settings' defaults (as in `settings.ts`'s `cardSettings`). */
    defaults: { overMass: 2, suns: 2, mostTurns: 0.5, reelBase: 0.8, reelPerSpeed: 0.12 },
    least: 26,
    perRoot: 11,
    share: 0.34,
    reactSize: 36,
    /** A sun's drift, in px a second in the space. */
    drift: 26,
    /** How hard a sun steers home; the bench's 0.8. */
    home: 0.8,
    tiltDegrees: 22,
    perspective: 0.55,
    /** The space's height as a share of the area's, and its depth as a share of its width. */
    heightShare: 0.8,
    depthShare: 0.9,
    ringGap: 26,
    wobbleDegrees: 12,
    /** A ring's pace multiplier. */
    pace: 1,
    /** The roll's spin (turns of a rolling ball, 0.6 of them), and how fast it eases. */
    spin: 0.6,
    ease: 3,
    /** The most a satellite travels round its ring, px a second in the space; and the most a sun is pushed apart in one step, px. */
    mostRingSpeed: 80,
    mostPush: 0.8,
    /** The most a step may be, in seconds (a tab left alone for a while must not throw the heads). */
    mostStep: 0.05,
    /** How far a satellite may be from its ring, as a share of the ring, in the tests: the ring's own wobble out of its plane. */
    ringTolerance: 0.03
  };
  function headMass(head, settings) {
    if (head.react === true) return 0;
    return Math.max(1, head.count) * (head.local === true ? settings.overMass : 1);
  }
  function headSize(mass, react, width) {
    const cap = ORBIT.share * Math.max(0, width);
    return Math.min(cap, react ? ORBIT.reactSize : ORBIT.least + ORBIT.perRoot * Math.sqrt(Math.max(0, mass)));
  }
  function byMass(a, b) {
    return (a.react ? 1 : 0) - (b.react ? 1 : 0) || b.mass - a.mass || (a.id < b.id ? -1 : 1);
  }
  function mulberry32(seed2) {
    let a = seed2 >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var EASE = 160;
  var EASE_REACH = 40;
  var TILT = ORBIT.tiltDegrees * Math.PI / 180;
  var WOBBLE = Math.sin(ORBIT.wobbleDegrees * Math.PI / 180);
  function createOrbit(initial, options = {}) {
    const rand = mulberry32(options.seed ?? 1);
    let box2 = initial;
    let settings = { ...ORBIT.defaults, ...options.settings };
    let sims = [];
    let fit = { fx: 1, fy: 1, F: 1 };
    const space = () => ({ w: Math.max(1, box2.width), h: Math.max(80, box2.height * ORBIT.heightShare), d: Math.max(1, box2.width * ORBIT.depthShare) });
    const depthOf = (Y, Z) => Z * Math.cos(TILT) - Y * Math.sin(TILT);
    const upOf = (Y, Z) => Y * Math.cos(TILT) + Z * Math.sin(TILT);
    const factorAt = (depth) => fit.F / (fit.F + depth);
    function fitView() {
      const B = space();
      const F = Math.max(B.w, B.d) / ORBIT.perspective;
      let fNear = 0, maxUp = 1e-4;
      for (const y of [-B.h / 2, B.h / 2]) for (const z of [-B.d / 2, B.d / 2]) {
        const f = F / (F + depthOf(y, z));
        fNear = Math.max(fNear, f);
        maxUp = Math.max(maxUp, Math.abs(upOf(y, z)) * f);
      }
      const fx = Math.min(1, 1 / fNear);
      const half = Math.max(0, ...sims.map((s) => s.size)) / 2;
      const fy = Math.max(0, Math.min(fx, (box2.height / 2 - half * fNear * fx - 2) / maxUp));
      fit = { fx, fy, F };
    }
    const stateOf = (h) => {
      const mass = headMass(h, settings);
      return { mass, size: headSize(mass, h.react === true, box2.width) };
    };
    function spawn(h) {
      const B = space();
      const { mass, size } = stateOf(h);
      const a = rand() * Math.PI * 2;
      const dir = { x: Math.cos(a), y: (rand() - 0.5) * 0.3, z: Math.sin(a) };
      const len = Math.hypot(dir.x, dir.y, dir.z);
      return {
        id: h.id,
        react: h.react === true,
        local: h.local === true,
        count: h.count,
        mass,
        size,
        X: (rand() - 0.5) * Math.max(0, B.w - size) * 0.8,
        Y: (rand() - 0.5) * Math.max(0, B.h - size) * 0.5,
        Z: (rand() - 0.5) * Math.max(0, B.d - size) * 0.8,
        vx: dir.x / len,
        vy: dir.y / len,
        vz: dir.z / len,
        sun: null,
        ring: { r: 0, phase: rand() * Math.PI * 2, tiltA: (rand() - 0.5) * 2, tiltB: rand() * Math.PI * 2 },
        fitR: 0,
        base: 0,
        dr: 0,
        dy: 0,
        fresh: true,
        reach: size / 2,
        reachY: size / 2,
        rc: size / 2,
        sx: 0,
        sy: 0,
        scale: 1,
        depth: 0,
        rank: 0,
        angle: 0,
        omega: 0,
        speed: 0
      };
    }
    function layout(resized = false) {
      const B = space();
      const wasSun = new Set(sims.filter((s) => s.sun === null && !s.fresh));
      sims.sort(byMass);
      const kinds = sims.filter((s) => !s.react);
      const sunCount = Math.min(Math.max(1, Math.round(settings.suns)), kinds.length);
      const suns = kinds.length === 0 ? sims.slice(0, 1) : kinds.slice(0, sunCount);
      const loads = new Map(suns.map((s) => [s, []]));
      for (const s of sims) {
        if (suns.includes(s)) {
          s.sun = null;
          continue;
        }
        let best = suns[0], bd = Infinity;
        for (const u of suns) {
          const d = (u.X - s.X) ** 2 + (u.Y - s.Y) ** 2 + (u.Z - s.Z) ** 2 + loads.get(u).length * u.size * u.size;
          if (d < bd) {
            bd = d;
            best = u;
          }
        }
        loads.get(best).push(s);
        s.sun = best;
      }
      const limit = Math.max(1, Math.min(B.w, B.d) / 2 - 2) / (1 + 0.5 * (suns.length - 1));
      for (const [sun, list] of loads) {
        let r = sun.size / 2;
        for (const s of list) {
          r += s.size / 2 + ORBIT.ringGap;
          s.ring.r = r;
          r += s.size / 2;
        }
        let f = 1;
        for (const s of list) {
          f = Math.min(f, (limit - s.size / 2) / s.ring.r, (B.h / 2 - s.size / 2) / (WOBBLE * s.ring.r));
        }
        f = Math.max(0, f);
        sun.reach = sun.size / 2;
        sun.reachY = sun.size / 2;
        for (const s of list) {
          s.fitR = s.ring.r * f;
          sun.reach = Math.max(sun.reach, s.fitR + s.size / 2);
          sun.reachY = Math.max(sun.reachY, s.fitR * WOBBLE + s.size / 2);
        }
        sun.reach = Math.min(sun.reach, Math.max(limit, sun.size / 2));
      }
      for (const s of suns) {
        s.sun = null;
        s.fitR = 0;
        s.rc = resized || s.fresh ? s.reach : wasSun.has(s) ? Math.min(s.rc, s.reach) : s.size / 2;
        s.rc = Math.min(s.reach, Math.max(s.rc, s.size / 2));
      }
      for (const s of suns) shape(s);
      walls(suns);
      for (const s of sims) {
        const u = s.sun;
        if (!u) {
          s.dr = 0;
          s.dy = 0;
          s.fresh = false;
          continue;
        }
        if (!s.fresh) {
          const ox = s.X - u.X, oz = s.Z - u.Z, rr = Math.hypot(ox, oz);
          if (rr > 1e-6) s.ring.phase = Math.atan2(oz, ox);
          s.dr = rr - s.base;
          s.dy = s.Y - (u.Y + Math.sin(s.ring.phase + s.ring.tiltB) * WOBBLE * s.ring.tiltA * rr);
        } else {
          s.dr = 0;
          s.dy = 0;
        }
        s.fresh = false;
      }
      fitView();
      place();
      refresh();
    }
    function shape(sun) {
      sun.reachY = sun.size / 2;
      for (const s of sims) {
        if (s.sun !== sun) continue;
        s.base = Math.min(s.fitR, Math.max(0, sun.rc - s.size / 2));
        sun.reachY = Math.max(sun.reachY, s.base * WOBBLE + s.size / 2);
      }
    }
    const sunsNow = () => sims.filter((s) => s.sun === null);
    function walls(list) {
      const B = space();
      const room = (half, r) => Math.max(0, half - r);
      for (const s of list) {
        const rx = room(B.w / 2, s.rc), ry = room(B.h / 2, s.reachY), rz = room(B.d / 2, s.rc);
        if (s.X > rx) {
          s.X = rx;
          s.vx = -Math.abs(s.vx);
        } else if (s.X < -rx) {
          s.X = -rx;
          s.vx = Math.abs(s.vx);
        }
        if (s.Y > ry) {
          s.Y = ry;
          s.vy = -Math.abs(s.vy);
        } else if (s.Y < -ry) {
          s.Y = -ry;
          s.vy = Math.abs(s.vy);
        }
        if (s.Z > rz) {
          s.Z = rz;
          s.vz = -Math.abs(s.vz);
        } else if (s.Z < -rz) {
          s.Z = -rz;
          s.vz = Math.abs(s.vz);
        }
      }
    }
    function place() {
      const B = space();
      for (const s of sims) {
        const u = s.sun;
        if (!u) continue;
        const R = Math.max(0, s.base + s.dr);
        const wob = WOBBLE * s.ring.tiltA;
        const yRoom = Math.max(0, B.h / 2 - s.size / 2);
        s.X = u.X + Math.cos(s.ring.phase) * R;
        s.Z = u.Z + Math.sin(s.ring.phase) * R;
        s.Y = Math.max(-yRoom, Math.min(yRoom, u.Y + Math.sin(s.ring.phase + s.ring.tiltB) * wob * R + s.dy));
      }
    }
    function refresh() {
      for (const s of sims) {
        const f = factorAt(depthOf(s.Y, s.Z));
        s.depth = depthOf(s.Y, s.Z);
        s.scale = f * fit.fx;
        s.sx = box2.width / 2 + s.X * s.scale;
        s.sy = box2.height / 2 - upOf(s.Y, s.Z) * f * fit.fy;
      }
      [...sims].sort((a, b) => b.depth - a.depth || (a.id < b.id ? -1 : 1)).forEach((s, i) => {
        s.rank = i;
      });
    }
    function step(dtIn) {
      const dt = Math.max(0, Math.min(ORBIT.mostStep, dtIn));
      if (dt === 0) return;
      const B = space();
      const ss = sunsNow();
      for (const a of ss) if (a.rc < a.reach) {
        a.rc = Math.min(a.reach, a.rc + EASE_REACH * dt);
        shape(a);
      }
      for (const a of ss) {
        let ax = -a.X / (B.w / 2) * ORBIT.home, ay = -a.Y / (B.h / 2) * ORBIT.home, az = -a.Z / (B.d / 2) * ORBIT.home;
        for (const b of ss) {
          if (a === b) continue;
          const similar = Math.min(a.mass, b.mass) / Math.max(1, a.mass, b.mass);
          const range = (a.rc + b.rc) * (1 + similar);
          const dx = a.X - b.X, dy = a.Y - b.Y, dz = a.Z - b.Z, d = Math.hypot(dx, dy, dz) || 0.01;
          if (d < range) {
            const k = (range - d) / range * 6 * (0.2 + 0.8 * similar);
            ax += dx / d * k;
            ay += dy / d * k;
            az += dz / d * k;
          }
        }
        a.vx += ax * dt;
        a.vy += ay * dt;
        a.vz += az * dt;
        const v = Math.hypot(a.vx, a.vy, a.vz) || 1;
        a.vx /= v;
        a.vy /= v;
        a.vz /= v;
        a.X += a.vx * ORBIT.drift * dt;
        a.Y += a.vy * ORBIT.drift * dt;
        a.Z += a.vz * ORBIT.drift * dt;
      }
      for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
        const a = ss[i], b = ss[j];
        const similar = Math.min(a.mass, b.mass) / Math.max(1, a.mass, b.mass);
        const least = (a.size + b.size) / 2 * (1 + similar);
        const dx = a.X - b.X, dy = a.Y - b.Y, dz = a.Z - b.Z, d = Math.hypot(dx, dy, dz) || 0.01;
        if (d >= least) continue;
        const push = Math.min(ORBIT.mostPush, (least - d) / 2);
        a.X += dx / d * push;
        a.Y += dy / d * push;
        a.Z += dz / d * push;
        b.X -= dx / d * push;
        b.Y -= dy / d * push;
        b.Z -= dz / d * push;
      }
      walls(ss);
      for (const s of sims) {
        const u = s.sun;
        if (!u || s.fitR <= 0) continue;
        const w = ORBIT.pace * Math.sqrt(Math.max(1, u.mass) * 4e4 / Math.pow(s.ring.r, 3));
        s.ring.phase += Math.min(w, ORBIT.mostRingSpeed / s.fitR) * dt;
        const off = Math.hypot(s.dr, s.dy);
        if (off > 0) {
          const k = Math.max(0, off - EASE * dt) / off;
          s.dr *= k;
          s.dy *= k;
        }
      }
      place();
      const before = sims.map((s) => [s.sx, s.sy]);
      refresh();
      const cap = settings.mostTurns * 2 * Math.PI;
      sims.forEach((s, i) => {
        const [px, py] = before[i];
        const dx = s.sx - px, dy = s.sy - py;
        const shown = s.size * s.scale;
        const want = Math.max(-cap, Math.min(cap, dx / dt / Math.max(6, shown / 2) * ORBIT.spin));
        s.omega += (want - s.omega) * Math.min(1, dt * ORBIT.ease);
        s.angle += s.omega * dt;
        const now = Math.hypot(dx, dy) / dt / Math.max(1, shown);
        s.speed += (now - s.speed) * Math.min(1, dt / 0.5);
      });
    }
    function paceOf(s) {
      const u = s.sun;
      if (!u || s.fitR <= 0) return ORBIT.drift;
      const w = ORBIT.pace * Math.sqrt(Math.max(1, u.mass) * 4e4 / Math.pow(s.ring.r, 3));
      return Math.min(w, ORBIT.mostRingSpeed / s.fitR) * Math.max(0, s.base + s.dr);
    }
    function setHeads(heads2) {
      const was = new Map(sims.map((s) => [s.id, s]));
      sims = heads2.map((h) => {
        const old = was.get(h.id);
        if (!old) return spawn(h);
        const { mass, size } = stateOf(h);
        Object.assign(old, { mass, size, count: h.count, local: h.local === true, react: h.react === true });
        return old;
      });
      layout();
    }
    const tabOrder = () => [...sims].sort(byMass);
    return {
      setHeads,
      setBox(next) {
        box2 = next;
        for (const s of sims) s.size = headSize(s.mass, s.react, box2.width);
        layout(true);
      },
      setSettings(next) {
        settings = { ...settings, ...next };
        for (const s of sims) {
          s.mass = headMass({ id: s.id, count: s.count, local: s.local, react: s.react }, settings);
          s.size = headSize(s.mass, s.react, box2.width);
        }
        layout();
      },
      step,
      project: () => tabOrder().map((s) => ({ id: s.id, mass: s.mass, react: s.react, local: s.local, size: s.size, x: s.sx, y: s.sy, scale: s.scale, depth: s.depth, rank: s.rank, angle: s.angle, speed: s.speed })),
      bodies: () => tabOrder().map((s) => ({ id: s.id, mass: s.mass, size: s.size, X: s.X, Y: s.Y, Z: s.Z, sun: s.sun?.id ?? null, ring: s.fitR, pace: paceOf(s) }))
    };
  }

  // docs/research/2026-12-13-heads-will-roll-gravity/mock/gravity.ts
  function rng(seed2) {
    let a = seed2 >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function kepler(a, e, M) {
    let E = M;
    for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    return { x: a * (Math.cos(E) - e), z: a * Math.sqrt(1 - e * e) * Math.sin(E) };
  }
  function createGravity(box2, heads2, options = {}) {
    const rand = rng(options.seed ?? 1);
    const tilt2 = (options.tiltDegrees ?? ORBIT.tiltDegrees) * Math.PI / 180;
    const B = { w: Math.max(1, box2.width), h: Math.max(80, box2.height * ORBIT.heightShare), d: Math.max(1, box2.width * ORBIT.depthShare) };
    const top = Math.max(1, ...heads2.map((h) => headMass(h, { overMass: options.overMass ?? 2 })));
    const side = Math.min(box2.width, box2.height);
    const sizing = options.sizing ?? "today";
    const sizeOf = (mass, react) => {
      if (sizing === "today") return headSize(mass, react, box2.width);
      const big = side * (sizing === "jupiter" ? 0.56 : 0.4), power = sizing === "jupiter" ? 0.8 : 0.62, least = sizing === "jupiter" ? 18 : 22;
      if (react) return sizing === "jupiter" ? 26 : 30;
      return Math.max(least, big * Math.pow(mass / top, power));
    };
    const gs = heads2.map((h) => {
      const mass = headMass(h, { overMass: options.overMass ?? 2 });
      return {
        id: h.id,
        react: h.react === true,
        local: h.local === true,
        mass,
        size: sizeOf(mass, h.react === true),
        sun: null,
        el: { a: 0, e: 0, turn: 0, m0: 0, n: 0, inc: 0, node: 0 },
        share: 0,
        X: 0,
        Y: 0,
        Z: 0,
        sx: 0,
        sy: 0,
        scale: 1,
        depth: 0,
        angle: 0,
        omega: 0
      };
    }).sort(byMass);
    const kinds = gs.filter((g) => !g.react);
    const suns = kinds.length === 0 ? gs.slice(0, 1) : kinds.slice(0, Math.min(options.suns ?? 2, kinds.length));
    const rest = gs.filter((g) => !suns.includes(g));
    const SIN = Math.sin(ORBIT.wobbleDegrees * Math.PI / 180);
    const total = suns.reduce((m, s) => m + Math.max(1, s.mass), 0);
    const es = suns.length === 1 ? 0.5 : 0.28;
    const near = suns.length === 1 ? suns[0].size * 0.35 : suns.reduce((m, s) => m + s.size, 0) / suns.length + 10;
    const A = near / (1 - es);
    let r = 0;
    suns.forEach((s, i) => {
      s.share = suns.length === 1 ? 1 : 1 - Math.max(1, s.mass) / total;
      s.el = { a: A * s.share, e: es, turn: i * Math.PI * 2 / suns.length, m0: 0, n: 2 * Math.PI / 16, inc: 0.1, node: 0 };
      r = Math.max(r, s.el.a * (1 + es) + s.size / 2);
    });
    const far = (g) => g.el.a * (1 + g.el.e);
    const roomX = (g) => Math.max(1, box2.width / 2 - g.size * 0.62 - 2);
    rest.forEach((g, i) => {
      g.sun = suns[0];
      const inner = r + g.size / 2 + 8;
      const Q = Math.max(inner, options.fill === true ? inner + (roomX(g) - inner) * Math.pow((i + 1) / rest.length, 0.75) : Math.min(roomX(g), inner + (i + 1) * (g.size + ORBIT.ringGap)));
      const e = Math.min(0.1 + rand() * 0.3, (Q - inner) / (Q + inner));
      const a = Math.min(Q, roomX(g)) / (1 + e);
      g.el = { a, e, turn: rand() * Math.PI * 2, m0: rand() * Math.PI * 2, n: 0, inc: (rand() - 0.5) * 2 * SIN, node: rand() * Math.PI * 2 };
      g.el.n = Math.min(ORBIT.pace * Math.sqrt(total * 4e4 / Math.pow(a, 3)) * (sizing === "today" ? 1 : 1.8), ORBIT.mostRingSpeed * 1.4 / Math.max(1, a));
    });
    const fs = Math.min(1, ...suns.map((g) => roomX(g) / Math.max(1, far(g))));
    for (const g of suns) g.el.a *= fs;
    const open = options.tiltDegrees !== void 0 ? Math.sin(tilt2) : Math.max(0.14, Math.min(0.62, ...gs.map((g) => (box2.height / 2 - g.size * 0.62 - 2) / Math.max(1, far(g) * 1.12))));
    const lift = Math.sqrt(1 - open * open);
    const limit = Math.max(...gs.map(far), 1);
    const F = Math.max(box2.width, limit * 2.2) / ORBIT.perspective;
    const fx = (F - limit) / F;
    let clock = 0;
    function at(g, t, about) {
      const p = kepler(g.el.a, g.el.e, g.el.m0 + g.el.n * t);
      const c = Math.cos(g.el.turn), s = Math.sin(g.el.turn);
      const x = p.x * c - p.z * s, z = p.x * s + p.z * c;
      g.X = x;
      g.Z = z;
      g.Y = (x * Math.cos(g.el.node) + z * Math.sin(g.el.node)) * g.el.inc * (about ? 1 : 0.6);
    }
    function step(dt) {
      clock += dt;
      for (const s of suns) at(s, clock, false);
      for (const g of rest) at(g, clock, true);
      const cap = 0.5 * 2 * Math.PI;
      for (const g of gs) {
        const d = g.Z * lift - g.Y * open, ff = F / (F + d);
        const px = g.sx;
        g.depth = d;
        g.scale = ff * fx;
        g.sx = box2.width / 2 + g.X * g.scale;
        g.sy = box2.height / 2 - (g.Z * open + g.Y * lift) * g.scale;
        if (dt > 0) {
          const want = Math.max(-cap, Math.min(cap, (g.sx - px) / dt / Math.max(6, g.size * g.scale / 2) * ORBIT.spin));
          g.omega += (want - g.omega) * Math.min(1, dt * ORBIT.ease);
          g.angle += g.omega * dt;
        }
      }
    }
    step(0);
    function project() {
      const far2 = [...gs].sort((a, b) => b.depth - a.depth);
      return gs.map((g) => ({ id: g.id, x: g.sx, y: g.sy, size: g.size, scale: g.scale, rank: far2.indexOf(g), angle: g.angle, react: g.react, local: g.local, sun: suns.includes(g) }));
    }
    return { step, project };
  }

  // docs/research/2026-12-13-heads-will-roll-gravity/mock/mock.ts
  var q = new URLSearchParams(location.search || window.MOCK_QUERY || "");
  var W = Number(q.get("w") ?? 640);
  var H = Number(q.get("h") ?? 250);
  var tilt = q.get("tilt") === null ? void 0 : Number(q.get("tilt"));
  var fast = Number(q.get("fast") ?? 0);
  var trailSeconds = Number(q.get("trail") ?? 14);
  var seed = Number(q.get("seed") ?? 7);
  var FACES = { laugh: "\u{1F602}", skull: "\u{1F480}", up: "\u{1F44D}", fire: "\u{1F525}", cry: "\u{1F62D}", clown: "\u{1F921}", eyes: "\u{1F440}", react: "+" };
  var few = q.get("few") === "1";
  var heads = few ? [{ id: "laugh", count: 3 }, { id: "skull", count: 1 }, { id: "react", count: 0, react: true }] : [{ id: "laugh", count: 9 }, { id: "skull", count: 5 }, { id: "up", count: 3 }, { id: "fire", count: 2, local: true }, { id: "cry", count: 1 }, { id: "clown", count: 1 }, { id: "eyes", count: 1 }, { id: "react", count: 0, react: true }];
  var WORDS = "I have said it before and I will say it again: the board was better when nobody could find the search box. You all know I am right. Look at this thread. Look at what you have done to it.";
  function stage(title, note, make) {
    const wrap = document.createElement("section");
    wrap.innerHTML = `<h2>${title}</h2><p class="note">${note}</p><div class="post" style="width:${W}px;height:${H}px"><canvas width="${W * 2}" height="${H * 2}"></canvas><div class="words">${WORDS}</div><div class="heads"></div></div>`;
    document.body.append(wrap);
    const layer = wrap.querySelector(".heads"), canvas = wrap.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    const s = make();
    const nodes = /* @__PURE__ */ new Map();
    const trails = /* @__PURE__ */ new Map();
    let clock = 0;
    return (dt, draw) => {
      s.step(dt);
      clock += dt;
      const all = s.shown();
      for (const p of all) {
        const tr = trails.get(p.id) ?? [];
        trails.set(p.id, tr);
        tr.push({ x: p.x, y: p.y, t: clock });
        while (tr.length > 0 && clock - tr[0].t > trailSeconds) tr.shift();
      }
      if (!draw) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (trailSeconds > 0) for (const p of all) {
        const tr = trails.get(p.id);
        for (let i = 1; i < tr.length; i++) {
          const a = 1 - (clock - tr[i].t) / trailSeconds;
          ctx.strokeStyle = p.sun ? `rgba(255,214,120,${a * 0.75})` : `rgba(150,200,255,${a * 0.6})`;
          ctx.lineWidth = p.sun ? 3 : 2;
          ctx.beginPath();
          ctx.moveTo(tr[i - 1].x * 2, tr[i - 1].y * 2);
          ctx.lineTo(tr[i].x * 2, tr[i].y * 2);
          ctx.stroke();
        }
      }
      for (const p of all) {
        let el = nodes.get(p.id);
        if (!el) {
          el = document.createElement("div");
          el.className = "head" + (p.react ? " react" : "") + (p.local ? " local" : "");
          el.innerHTML = `<span>${FACES[p.id] ?? "?"}</span>`;
          el.style.width = el.style.height = `${p.size}px`;
          el.style.fontSize = `${Math.max(9, p.size * 0.82)}px`;
          layer.append(el);
          nodes.set(p.id, el);
        }
        el.style.transform = `translate(${p.x - p.size / 2}px, ${p.y - p.size / 2}px) scale(${p.scale})`;
        el.style.zIndex = String(p.rank);
        if (!p.react) el.firstElementChild.style.transform = `rotate(${p.angle}rad)`;
      }
    };
  }
  var box = { width: W, height: H };
  if (q.get("sky") === "1") document.body.classList.add("sky");
  var which = q.get("only");
  var stages = [];
  if (which !== "gravity") stages.push(stage("Today", "Suns drift in straight lines at one speed and turn at the walls; the rest go round them in circles at one speed.", () => {
    const o = createOrbit(box, { seed });
    o.setHeads(heads);
    const sunIds = () => new Set(o.bodies().filter((b) => b.sun === null).map((b) => b.id));
    return { step: (dt) => o.step(dt), shown: () => {
      const ss = sunIds();
      return o.project().map((p) => ({ ...p, sun: ss.has(p.id) }));
    } };
  }));
  var NAMES = { today: "Gravity, today's sizes", mid: "Gravity, larger", jupiter: "Gravity, a planet and its moons" };
  if (which !== "today") for (const sizing of (q.get("sizes") ?? "today").split(",")) stages.push(stage(NAMES[sizing] ?? sizing, q.get("note") ?? "Every path is an ellipse: a head speeds up as it falls toward the middle and slows as it climbs away.", () => {
    const g = createGravity(box, heads, { seed, tiltDegrees: tilt, sizing, fill: q.get("fill") === "1", suns: Number(q.get("suns") ?? 2) });
    return { step: (dt) => g.step(dt), shown: () => g.project() };
  }));
  for (let t = 0; t < fast; t += 1 / 60) for (const s of stages) s(1 / 60, false);
  var last = null;
  var still = q.get("still") === "1";
  function tick(t) {
    const dt = last === null ? 0 : Math.min(0.05, (t - last) / 1e3);
    last = t;
    for (const s of stages) s(still ? 0 : dt, true);
    if (!still) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
