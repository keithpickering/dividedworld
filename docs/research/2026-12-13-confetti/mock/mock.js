"use strict";
(() => {
  // instances/divided-world/ui/its-curtains/tuning.ts
  var TUNING = {
    /** The halves leave over this long, on this ease. */
    openMs: 500,
    openEase: "cubic-bezier(.65,0,.35,1)",
    /** The whoosh plays this long after the halves start, and the tada this long before they are fully out. */
    whooshAfterMs: 0,
    tadaBeforeEndMs: 150,
    /** The curtain is taken off the post this long after the halves are out, so the last frame is drawn before it goes. */
    settleMs: 20,
    /** The drumroll's fade-out on leave, and when the press ends it. */
    drumFadeMs: 100,
    drumFadeOnOpenMs: 15,
    /** A click that moved the pointer farther than this many CSS px since it went down is the end of a drag, and opens nothing. */
    dragSlopPx: 10,
    /**
     * A swipe outward from the gap between the halves opens the curtain as a press does: it starts within `seamPercent` of the box's width either side of the middle,
     * goes at least `minPx` sideways, either way, and goes sideways more than `ratio` times as far as up or down (so a scroll is never a swipe).
     */
    swipe: {
      seamPercent: 12,
      minPx: 32,
      ratio: 1.5
    },
    spot: {
      /** One lap of the figure 8, in seconds. */
      lapSeconds: 2,
      /** The ellipse's size against the bench's default size. */
      size: 0.9,
      /** The brightness while the drumroll plays, and at rest. */
      bright: 0.75,
      rest: 0.28,
      /** Where the two sit at rest, as a share of the width. */
      restLeft: 0.3,
      restRight: 0.7
    },
    /** The reader's line on a touch screen, in percent of the space above the HUD, when the instance does not set `laughTrack.line`. */
    touchLine: 50,
    confetti: {
      count: 200,
      fallSeconds: 1.6,
      /** The throw starts this many percent of the way through the open. */
      startPercent: 40,
      spread: 1,
      power: 1,
      /** The throw's geometry is worked out against at most this much of the covered box's height: a tall post's confetti is not a mile high. */
      boxMaxPx: 900,
      /** How far past the box's top border a piece may fly, in px. */
      bleedPx: 80,
      /** The pieces' colors besides the fabric's light shade. */
      gold: "#e2ba00",
      white: "#ffffff"
    },
    shape: {
      pleatsPerHalf: 6,
      swags: 6,
      swagHeightPx: 64,
      /** Each half's width in percent of the box: they overlap in the middle, the right one over the left. */
      halfWidthPercent: 51,
      textureStrength: 0.35,
      /** The fabric's lag as the halves open: how far the pleats bunch and the hem trails. */
      fabricLag: 0.6
    }
  };

  // instances/divided-world/ui/its-curtains/confetti.ts
  function rng(seed2) {
    let a = seed2 | 0;
    return () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function confettiPieces(seed2, box, colors) {
    const C = TUNING.confetti;
    const R = rng(Math.imul(seed2, 7919) | 0);
    const W = box.w, H = box.h;
    const Hc = Math.min(H, C.boxMaxPx);
    const T = C.fallSeconds, terminal = Hc * 1.1 / (0.6 * T), gravity = Hc * 2 / (0.3 * T) ** 2 / 2;
    const out = [];
    for (let i = 0; i < C.count; i++) {
      const peak = Math.min(Hc + C.bleedPx * 0.9, Hc * (0.55 + R() * 0.75)) * C.power;
      const vy0 = -Math.sqrt(2 * gravity * peak);
      out.push({
        x: W * (0.5 + (R() - 0.5) * 0.8 * C.spread),
        y: H,
        vx: (R() - 0.5) * W * 0.55 * C.spread,
        vy: vy0 * (0.9 + R() * 0.2),
        w: 5 + R() * 5,
        h: 8 + R() * 6,
        r: R() * 6.28,
        vr: (R() - 0.5) * 14,
        color: colors[Math.floor(R() * colors.length)],
        phase: R() * 6.28,
        delayMs: R() * 120,
        fall: T,
        terminal,
        gravity
      });
    }
    return out;
  }
  var confettiColors = (light2) => [light2, TUNING.confetti.gold, TUNING.confetti.white];
  var canvas = null;
  var g = null;
  var list = [];
  var frame = 0;
  var last = 0;
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    list = [];
    canvas?.remove();
    canvas = null;
    g = null;
  }
  function fit() {
    if (!canvas || !g) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function tick(now) {
    frame = 0;
    if (!g || !canvas) return;
    fit();
    const dt = Math.min(0.05, (now - last) / 1e3);
    last = now;
    g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    list = list.filter((p) => {
      const el = (now - p.born) / 1e3;
      if (el < 0) return true;
      const a = p.anchor;
      if (a.el?.isConnected) {
        const rect = a.el.getBoundingClientRect();
        a.left = rect.left;
        a.top = rect.top;
        a.sx = window.scrollX;
        a.sy = window.scrollY;
      }
      const { piece } = p;
      p.vy = Math.min(piece.terminal, p.vy + piece.gravity * dt);
      if (p.vy > 0) p.vx *= 1 - 1.6 * dt;
      p.x += (p.vx + Math.sin(el * 5 + piece.phase) * 14) * dt;
      p.y += p.vy * dt;
      p.r += piece.vr * dt;
      if (p.y > p.floor + 14 || el > piece.fall + 0.9) return false;
      g.save();
      g.translate(a.left - (window.scrollX - a.sx) + p.x, a.top - (window.scrollY - a.sy) + p.y);
      g.rotate(p.r);
      g.scale(1, Math.cos(el * 9 + piece.phase));
      g.fillStyle = piece.color;
      g.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
      g.restore();
      return true;
    });
    if (list.length > 0) frame = requestAnimationFrame(tick);
    else stop();
  }
  function throwConfetti(box, pieces) {
    if (pieces.length === 0 || typeof document === "undefined") return;
    if (!canvas) {
      const made = document.createElement("canvas");
      made.className = "dw-confetti";
      made.setAttribute("aria-hidden", "true");
      Object.assign(made.style, { position: "fixed", top: "0px", left: "0px", zIndex: "70", pointerEvents: "none" });
      const ctx = made.getContext("2d");
      if (!ctx) return;
      canvas = made;
      g = ctx;
      fit();
      document.body.appendChild(made);
    }
    const rect = box?.getBoundingClientRect();
    const anchor = { el: box, left: rect?.left ?? 0, top: rect?.top ?? 0, sx: window.scrollX, sy: window.scrollY };
    const now = performance.now();
    for (const piece of pieces) list.push({ x: piece.x, y: piece.y, vx: piece.vx, vy: piece.vy, r: piece.r, piece, born: now + piece.delayMs, floor: piece.y, anchor });
    if (!frame) {
      last = now;
      frame = requestAnimationFrame(tick);
    }
  }

  // docs/research/2026-12-13-confetti/mock/confetti2.ts
  var NODES = 30;
  function rng2(seed2) {
    let a = seed2 | 0;
    return () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  var LIGHT = (() => {
    const v = [-0.45, -0.6, 0.66];
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  })();
  function makeThrow(seed2, box, colors, count = 170, onlyStreamers = false, from = null) {
    const R = rng2(seed2);
    const H = Math.min(box.h, 900);
    const G = 900, ps = [], ropes = [];
    for (let i = 0; i < count; i++) {
      const roll = onlyStreamers ? i < 8 ? 0 : 2 : R();
      if (roll > 1) continue;
      const kind = roll < 0.035 ? "streamer" : roll < 0.26 ? "disc" : "slip";
      const foil = kind !== "streamer" && R() < 0.3;
      const pal = foil ? colors.foil : colors.paper;
      const side = R() < 0.5 ? -1 : 1;
      const fromCorner = R() < 0.8;
      let x = fromCorner ? (side < 0 ? 0.04 : 0.96) * box.w : box.w * (0.15 + R() * 0.7);
      let ang = fromCorner ? -Math.PI / 2 + side * -(0.12 + R() * 0.75) : -Math.PI / 2 + (R() - 0.5) * 0.9;
      let y0 = box.h;
      if (from) {
        x = from.x + (R() - 0.5) * 30;
        y0 = from.y;
        ang = -Math.PI / 2 + (R() - 0.5) * 1.7;
      }
      const speed = (from ? Math.max(120, from.y) * 1.25 : H) * (1.5 + R() * 3.4) * (kind === "streamer" ? 0.75 : 1);
      if (kind === "streamer") {
        const v = (from ? Math.max(120, from.y) : H) * (2.1 + R() * 1.5), a = from ? ang : -Math.PI / 2 + (x < box.w / 2 ? 1 : -1) * (0.2 + R() * 0.55);
        ropes.push({
          x: Array(NODES).fill(x),
          y: Array(NODES).fill(y0 - 4),
          vx: Array(NODES).fill(Math.cos(a) * v),
          vy: Array(NODES).fill(Math.sin(a) * v),
          out: 1,
          seg: (110 + R() * 110) / NODES,
          gone: 0,
          face: hex(colors.paper[Math.floor(R() * colors.paper.length)]),
          born: R() * 0.14,
          rest: -1,
          phase: R() * 6.28,
          age: 0
        });
        continue;
      }
      const big = R();
      ps.push({
        kind,
        x,
        y: y0,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        w: kind === "disc" ? 6 + big * 4 : kind === "streamer" ? 4 : 4 + big * 5,
        h: kind === "disc" ? 6 + big * 4 : kind === "streamer" ? 4 : 9 + R() * 9,
        spin: R() * 6.28,
        vspin: (R() - 0.5) * 5,
        tilt: R() * 6.28,
        vtilt: (6 + R() * 12) * (R() < 0.5 ? -1 : 1),
        face: hex(pal[Math.floor(R() * pal.length)]),
        foil,
        born: R() * 0.14,
        rest: -1
      });
    }
    let clock = 0;
    const floor = box.h - 2;
    function rope(r, dt) {
      if (clock < r.born) return;
      if (r.rest >= 0) {
        r.rest += dt;
        return;
      }
      r.age += dt;
      const px = r.x.slice(), py = r.y.slice();
      const left = 1 - r.out / NODES;
      for (let i = 0; i < r.out; i++) {
        const roll = i === 0 && r.out < NODES;
        const drag = roll ? 1 + 0.5 * (1 - left) : 3.2, g3 = roll ? 480 : 300;
        const down = r.y[i] >= floor;
        r.vx[i] = r.vx[i] + (-r.vx[i] * (down ? 9 : drag) + (roll || down ? 0 : Math.sin(r.phase + i * 0.5 + r.age * 3.1) * 70)) * dt;
        r.vy[i] = r.vy[i] + (g3 - r.vy[i] * drag) * dt;
        r.x[i] = r.x[i] + r.vx[i] * dt;
        r.y[i] = r.y[i] + r.vy[i] * dt;
      }
      while (r.out < NODES) {
        const last3 = r.out - 1 === 0 ? -1 : r.out - 1;
        const far = last3 < 0 ? r.age * 400 : Math.hypot(r.x[0] - r.x[last3], r.y[0] - r.y[last3]);
        if (far < r.seg && r.y[0] < floor && r.age < 2.5) break;
        const i = r.out;
        r.x[i] = r.x[0];
        r.y[i] = r.y[0];
        r.vx[i] = r.vx[0] * 0.25;
        r.vy[i] = r.vy[0] * 0.25;
        px[i] = r.x[i];
        py[i] = r.y[i];
        r.out += 1;
      }
      const order = [0];
      for (let i = r.out - 1; i >= 1; i--) order.push(i);
      for (let pass = 0; pass < 4; pass++) for (let k = 1; k < order.length; k++) {
        const a = order[k - 1], b = order[k], dx = r.x[b] - r.x[a], dy = r.y[b] - r.y[a], d = Math.hypot(dx, dy);
        if (d <= r.seg || d === 0) continue;
        const wa = a === 0 && r.out < NODES ? 0.12 : 0.5, pull = (d - r.seg) / d;
        r.x[a] = r.x[a] + dx * pull * wa;
        r.y[a] = r.y[a] + dy * pull * wa;
        r.x[b] = r.x[b] - dx * pull * (1 - wa);
        r.y[b] = r.y[b] - dy * pull * (1 - wa);
      }
      let lying = r.out === NODES;
      for (let i = 0; i < r.out; i++) {
        if (r.y[i] > floor) r.y[i] = floor;
        r.vx[i] = (r.x[i] - px[i]) / dt;
        r.vy[i] = (r.y[i] - py[i]) / dt;
        if (r.y[i] < floor - 1.5) lying = false;
      }
      if (lying || r.age > 9) r.rest = 0;
    }
    function step(dt) {
      clock += dt;
      for (const r of ropes) rope(r, dt);
      for (const p of ps) {
        if (clock < p.born || p.rest >= 0) {
          if (p.rest >= 0) p.rest += dt;
          continue;
        }
        const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
        const speed = Math.hypot(p.vx, p.vy);
        const drag = p.kind === "streamer" ? 1.5 : 1.7 + 1.5 * Math.abs(c);
        p.vx += (-p.vx * drag + (p.kind === "streamer" ? 0 : Math.sin(2 * p.tilt) * Math.cos(p.spin) * 330 * Math.min(1, Math.max(0, p.vy) / 120 + 0.15))) * dt;
        p.vy += (G * (p.kind === "streamer" ? 0.5 : 0.36) - p.vy * drag) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.tilt += p.vtilt * dt * (0.55 + Math.min(1, speed / 240));
        p.spin += p.vspin * dt + s * c * dt * 1.5;
        if (p.y >= box.h - 2 && p.vy > 0) {
          p.y = box.h - 2 - (p.kind === "streamer" ? 0 : p.x * 7 % 3);
          p.rest = 0;
          p.tilt = Math.PI / 2 - 0.22 + p.x * 13 % 10 / 30;
        }
      }
    }
    const shade = (p) => {
      const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
      const n = [-s * Math.sin(p.spin), s * Math.cos(p.spin), c];
      const front = c >= 0, d = Math.abs(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      let [r, g3, b] = p.face;
      if (p.foil) {
        const k = 0.62 + 0.38 * d, flash = Math.pow(d, 18);
        r = r * k + (255 - r * k) * flash;
        g3 = g3 * k + (255 - g3 * k) * flash;
        b = b * k + (255 - b * k) * flash;
        if (!front) {
          r = r * 0.6 + 150 * 0.4;
          g3 = g3 * 0.6 + 155 * 0.4;
          b = b * 0.6 + 165 * 0.4;
        }
      } else {
        if (!front) {
          r += (255 - r) * 0.38;
          g3 += (255 - g3) * 0.38;
          b += (255 - b) * 0.38;
        }
        const k = 0.8 + 0.2 * d;
        r *= k;
        g3 *= k;
        b *= k;
        const lift = Math.pow(d, 6) * 0.22;
        r += (255 - r) * lift;
        g3 += (255 - g3) * lift;
        b += (255 - b) * lift;
      }
      return { rgb: [r, g3, b], flat: Math.max(0.07, Math.abs(c)) };
    };
    function draw(g3, ox, oy) {
      let live = false;
      g3.lineCap = "butt";
      g3.lineJoin = "round";
      for (const r of ropes) {
        if (clock < r.born) {
          live = true;
          continue;
        }
        const gone = r.rest < 0 ? 1 : 1 - Math.max(0, r.rest - 1.6) / 0.5;
        if (gone <= 0) continue;
        live = true;
        g3.globalAlpha = gone;
        const order = [0];
        for (let i = r.out - 1; i >= 1; i--) order.push(i);
        for (let k = 1; k < order.length; k++) {
          const a = order[k - 1], b = order[k], tw = Math.sin(order[k] * 0.62 + r.phase), k2 = 0.72 + 0.28 * Math.abs(tw), back = tw < 0 ? 0.38 : 0;
          const c = r.face.map((v) => (v + (255 - v) * back) * k2);
          g3.strokeStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
          g3.lineWidth = 1.3 + 3.4 * Math.abs(tw);
          g3.beginPath();
          g3.moveTo(ox + r.x[a], oy + r.y[a]);
          g3.lineTo(ox + r.x[b], oy + r.y[b]);
          g3.stroke();
        }
        if (r.out < NODES) {
          const c = r.face;
          g3.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
          g3.beginPath();
          g3.arc(ox + r.x[0], oy + r.y[0], 1.5 + 3 * (1 - r.out / NODES), 0, 6.2832);
          g3.fill();
        }
      }
      for (const p of ps) {
        if (clock < p.born) {
          live = true;
          continue;
        }
        const gone = p.rest < 0 ? 1 : 1 - Math.max(0, p.rest - 1.6) / 0.5;
        if (gone <= 0) continue;
        live = true;
        g3.globalAlpha = gone;
        const { rgb, flat } = shade(p);
        g3.save();
        g3.translate(ox + p.x, oy + p.y);
        g3.rotate(p.spin);
        g3.scale(1, flat);
        g3.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
        if (p.kind === "disc") {
          g3.beginPath();
          g3.arc(0, 0, p.w / 2, 0, 6.2832);
          g3.fill();
        } else g3.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g3.restore();
      }
      g3.globalAlpha = 1;
      return live;
    }
    return { step, draw };
  }

  // docs/research/2026-12-13-confetti/mock/mock.ts
  var q = new URLSearchParams(location.search || window.MOCK_QUERY || "");
  var at = Number(q.get("at") ?? -1);
  var LIGHTS = { red: "#f73434", blue: "#4a6bef", emerald: "#2fb37a" };
  var light = LIGHTS[q.get("fabric") ?? "red"];
  var today = document.getElementById("today");
  var draft = document.getElementById("draft");
  var canvas2 = document.getElementById("paper");
  var g2 = canvas2.getContext("2d");
  var run = null;
  var seed = 41;
  function fit2() {
    const d = devicePixelRatio || 1;
    canvas2.width = innerWidth * d;
    canvas2.height = innerHeight * d;
    canvas2.style.width = `${innerWidth}px`;
    canvas2.style.height = `${innerHeight}px`;
    g2.setTransform(d, 0, 0, d, 0, 0);
  }
  function fire() {
    seed += 1;
    const r = today.getBoundingClientRect();
    throwConfetti(today, confettiPieces(seed, { w: r.width, h: r.height }, confettiColors(light)));
    const d = draft.getBoundingClientRect();
    run = makeThrow(seed, { w: d.width, h: d.height }, { paper: q.get("only") === "streamers" ? [light, "#e2ba00", "#ffffff"] : [light, light, "#ffffff", "#f4e9c8", "#e2ba00"], foil: ["#e2ba00", "#f3d24a", "#d9dde6"] }, 170, q.get("only") === "streamers", q.get("from") === "box" ? { x: d.width * 0.5, y: d.height - 46 } : null);
    document.body.classList.toggle("gift", q.get("from") === "box");
    if (at >= 0) for (let t = 0; t < at; t += 1 / 120) run.step(1 / 120);
  }
  var last2 = 0;
  function tick2(now) {
    const dt = Math.min(0.05, (now - last2) / 1e3);
    last2 = now;
    fit2();
    g2.clearRect(0, 0, innerWidth, innerHeight);
    if (run) {
      if (at < 0) run.step(dt);
      const d = draft.getBoundingClientRect();
      if (!run.draw(g2, d.left, d.top)) run = null;
    }
    requestAnimationFrame(tick2);
  }
  document.getElementById("fire").addEventListener("click", fire);
  requestAnimationFrame((t) => {
    last2 = t;
    tick2(t);
  });
  setTimeout(fire, 300);
  if (q.get("loop") !== "0" && at < 0) setInterval(fire, 4200);
})();
