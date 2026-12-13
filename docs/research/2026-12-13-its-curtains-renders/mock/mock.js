"use strict";
(() => {
  // engine/rules/types.ts
  var isPost = (kind) => kind === "post" || kind === "spin";

  // engine/bbcode/video.ts
  var MAX_START = 24 * 60 * 60 * 7;

  // engine/rules/name-limit.ts
  var NAME_MAX_LENGTH = 40;

  // engine/bbcode/parse.ts
  var MAX_URL_LENGTH = 2048;
  var MAX_TAG = MAX_URL_LENGTH + 16;
  var MENTION_REST = `\\[([^\\]\\n\\r]{1,${NAME_MAX_LENGTH}})\\]\\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\\)`;
  var MENTION_AT = new RegExp(MENTION_REST, "uy");
  var MENTION_SCAN = new RegExp(`(?<![A-Za-z0-9])@${MENTION_REST}`, "gu");
  var BBCODE_TAGS = ["b", "i", "u", "s", "color", "size", "url", "img", "code", "quote", "list", "spoiler", "ispoiler", "video", "youtube", "center", "left", "right", "hr", "sub", "sup", "font", "marquee", "glow", "shadow", "rainbow", "highlight", "noparse"];
  var OPENERS = new Set(BBCODE_TAGS);

  // engine/rules/surface.ts
  var GRID = 100;
  var BYTES = GRID * GRID / 8;
  var POP = Uint8Array.from({ length: 256 }, (_, n) => {
    let c = 0;
    for (let v = n; v; v >>= 1) c += v & 1;
    return c;
  });

  // engine/rules/cards.ts
  var REACHES = Object.freeze(["post", "character", "thread", "board"]);
  var BEYOND_POST = Object.freeze(["character", "thread", "board"]);
  var GIMMICK_KINDS = Object.freeze(["ward", "earn", "price", "ride", "noQuote", "cushion", "pierce"]);
  var DISCIPLINE_KINDS = Object.freeze(["relief", "unban", "fall", "watch"]);
  var instant = (rules) => rules.discipline?.kind === "relief" || rules.discipline?.kind === "unban" || rules.cuts !== void 0;
  var RARITIES = Object.freeze(["common", "uncommon", "rare", "legendary"]);
  var PLAYS = Object.freeze(["cast", "use", "set", "keep"]);
  var TRIGGERS = Object.freeze(["cast", "visit"]);
  var isLive = (effect, now = /* @__PURE__ */ new Date()) => {
    if (effect.ends === void 0) return true;
    const ends = Date.parse(effect.ends);
    return Number.isNaN(ends) || ends > now.getTime();
  };
  function economyOf(settings, key) {
    const n = settings.economy[key];
    if (typeof n !== "number" || !Number.isFinite(n)) throw new Error(`economy "${key}" is not set`);
    return n;
  }
  var ok = (value) => ({ ok: true, value });
  var refuse = (why) => ({ ok: false, why });
  var reachesOf = (rules) => rules.reaches ?? ["post"];
  var refusalTime = (iso) => {
    const at = Date.parse(iso);
    return Number.isNaN(at) ? "it ends" : `${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  };
  var ARTICLE = { post: "a post", character: "a character", thread: "a thread", board: "a board" };
  var listed = (reaches) => {
    const said = reaches.map((r) => ARTICLE[r] ?? String(r));
    return said.length < 2 ? said.join("") : `${said.slice(0, -1).join(", ")} or ${said.at(-1)}`;
  };
  function landsOn(rules, target, effects, now = /* @__PURE__ */ new Date()) {
    const reaches = reachesOf(rules);
    if (!reaches.includes(target.reach)) return refuse(`this card lands on ${listed(reaches)}`);
    if (target.reach === "post" && !isPost(target.kind)) return refuse("a card lands on a post");
    if (instant(rules)) return ok(void 0);
    const here = effects.filter((e) => (e.reach ?? "post") === target.reach && isLive(e, now));
    if (target.reach === "board") {
      const held = here[0];
      if (held) return refuse(`this board already carries a board card until ${held.ends ? refusalTime(held.ends) : "it ends"}`);
    }
    const stack = rules.stack ?? 1;
    const final = rules.drawsEffect?.final === true;
    if (here.filter((e) => e.card === rules.key && !(final && e.cleared === true)).length >= stack) {
      if (rules.surface !== void 0 && target.reach === "post") return refuse("This post is already a wall. Draw on it instead.");
      const where = target.reach === "post" ? "this post" : `this ${target.reach}`;
      return refuse(stack === 1 ? `${where} already carries that card` : `${where} already carries ${stack} of that card, the most it takes`);
    }
    return ok(void 0);
  }

  // instances/divided-world/cards/seen-words.ts
  var who = (p) => typeof p.by === "string" && p.by.trim() !== "" ? p.by : "Someone";

  // instances/divided-world/cards/its-curtains.ts
  var FABRICS = {
    red: { name: "Red", dark: "#af0000", mid: "#ee0000", light: "#f73434" },
    "royal-blue": { name: "Royal Blue", dark: "#0a1f6b", mid: "#1f3fbf", light: "#4a6bef" },
    purple: { name: "Purple", dark: "#3b0a5c", mid: "#6a1b9a", light: "#9c4dcc" },
    emerald: { name: "Emerald", dark: "#04402a", mid: "#0b7a4b", light: "#2fb37a" },
    gold: { name: "Gold", dark: "#7a5a00", mid: "#c9a000", light: "#f2d24a" },
    black: { name: "Black", dark: "#050505", mid: "#1c1c1c", light: "#3a3a3a" }
  };
  var isFabric = (fabric2) => typeof fabric2 === "string" && Object.prototype.hasOwnProperty.call(FABRICS, fabric2);
  var itsCurtains = {
    key: "its-curtains",
    name: "It's Curtains",
    alignment: "pepperoni",
    rarity: "uncommon",
    reaches: ["post"],
    stack: 3,
    /** Its effect is drawn on the post, so each curtain counts toward the post's limit of drawn effects (`postEffects`). */
    drawsEffect: {},
    reads: [
      { key: "itsCurtains.secondAdd", whole: true, min: 0 },
      { key: "itsCurtains.thirdAdd", whole: true, min: 0 }
    ],
    staffConfigs: Object.keys(FABRICS).map((fabric2) => ({ fabric: fabric2 })),
    seen: (p) => `${who(p)} hid this post behind a curtain, ${p.ago}: each reader opens it with a press to see the post, and its author.`,
    playPrice: (settings, target, _config, effects) => {
      if (target.reach !== "post") return 0;
      const up = effects.filter((e) => (e.reach === void 0 || e.reach === "post") && e.card === "its-curtains" && isLive(e)).length;
      if (up === 0) return 0;
      return economyOf(settings, up === 1 ? "itsCurtains.secondAdd" : "itsCurtains.thirdAdd");
    },
    canApply: (target, effects, _config, now) => landsOn(itsCurtains, target, effects, now),
    /** The fabric is the caster's; a missing one is red, and anything else is refused. Nothing else is kept. */
    validateConfig: (config) => {
      const fabric2 = typeof config === "object" && config !== null ? config.fabric : void 0;
      if (fabric2 === void 0) return ok({ fabric: "red" });
      return isFabric(fabric2) ? ok({ fabric: fabric2 }) : refuse("the curtain is one of the listed fabrics");
    }
  };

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

  // instances/divided-world/ui/its-curtains/drawing.ts
  var r2 = (v) => Math.round(v * 100) / 100;
  var pt = (p) => `${r2(p[0])},${r2(p[1])}`;
  function cubicAt(c, t) {
    const m = 1 - t, a = m * m * m, b = 3 * m * m * t, d = 3 * m * t * t, e = t * t * t;
    return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]];
  }
  function swagCurves(x0, sw, h) {
    const P = (X, Y) => [x0 + sw * X / 100, h * Y / 60];
    return [[P(0, 12), P(1, 34), P(18, 58), P(50, 58)], [P(50, 58), P(82, 58), P(99, 34), P(100, 12)]];
  }
  function beadsOn(curves, spacing, off) {
    const pts = [];
    curves.forEach((c, ci) => {
      for (let k = ci ? 1 : 0; k <= 64; k++) pts.push(cubicAt(c, k / 64));
    });
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = len[len.length - 1], n = Math.max(2, Math.round(L / spacing)), out = [];
    let seg = 1;
    for (let j = 1; j < n; j++) {
      const s = L * j / n;
      while (len[seg] < s) seg++;
      const a = pts[seg - 1], b = pts[seg], f = (s - len[seg - 1]) / (len[seg] - len[seg - 1] || 1);
      const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
      out.push([a[0] + tx * f + -ty / tl * off, a[1] + ty * f + tx / tl * off]);
    }
    return out;
  }
  function swagArt(width, n, h) {
    const sw = width / n;
    const k = Math.max(0.75, Math.min(1.35, h / 64));
    const tw = 4.2 * k, br = 2.3 * k, jr = 3.6 * k;
    let shape = "", trim = "";
    const beads = [], specks = [];
    for (let i = 0; i < n; i++) {
      const x0 = i * sw, c = swagCurves(x0, sw, h);
      shape += `M${r2(x0)} 0H${r2(x0 + sw)}V${r2(c[1][3][1])}C${pt(c[1][2])} ${pt(c[1][1])} ${pt(c[1][0])}C${pt(c[0][2])} ${pt(c[0][1])} ${pt(c[0][0])}Z`;
      trim += `M${pt(c[0][0])}C${pt(c[0][1])} ${pt(c[0][2])} ${pt(c[0][3])}C${pt(c[1][1])} ${pt(c[1][2])} ${pt(c[1][3])}`;
      for (const [x, y] of beadsOn(c, 7.2 * k, tw / 2 + br * 0.55)) {
        beads.push({ x: r2(x), y: r2(y), r: r2(br) });
        specks.push({ x: r2(x - br * 0.3), y: r2(y - br * 0.35), r: r2(br * 0.5) });
      }
    }
    for (let i = 0; i <= n; i++) {
      const x = Math.min(width - jr * 0.6, Math.max(jr * 0.6, i * sw)), y = h * 12 / 60 + tw * 0.5 + jr * 0.5;
      beads.push({ x: r2(x), y: r2(y), r: r2(jr) });
      specks.push({ x: r2(x - jr * 0.3), y: r2(y - jr * 0.35), r: r2(jr * 0.5) });
    }
    return { width, height: h + 14, shape, trim, beads, specks, trimWidth: r2(tw), k, railHeight: r2(4.5 * k) };
  }
  var NOISE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="192"><filter id="w" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.85 0.028" numOctaves="3" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.8 0.8 0.8 0 -1.2"/></filter><filter id="d" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.85 0.028" numOctaves="3" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.8 -0.8 -0.8 0 1.2"/></filter><rect width="96" height="192" filter="url(#w)"/><rect width="96" height="192" filter="url(#d)"/></svg>';
  var NOISE_URI = `data:image/svg+xml,${encodeURIComponent(NOISE_SVG)}`;

  // docs/research/2026-12-13-its-curtains-renders/mock/mock.ts
  var q = new URLSearchParams(location.search);
  var fabric = q.get("fabric") ?? "red";
  var W = Number(q.get("w") ?? 1078);
  var H = Number(q.get("h") ?? 420);
  var show = q.get("show") ?? "both";
  var N = TUNING.shape.pleatsPerHalf;
  var SWAGS = TUNING.shape.swags;
  var SH = TUNING.shape.swagHeightPx;
  var GOLD = { light: "#fff2a8", body: "#e2ba00", dark: "#aa8c00", deep: "#5c4300", edge: "#4f3a00", stripe: "#e8c42a", body2: "#b08e00" };
  function box(label) {
    const f = FABRICS[fabric];
    const wrap = document.createElement("div");
    wrap.className = "wrap";
    wrap.innerHTML = `<p>${label}</p><div class="post" style="width:${W}px;height:${H}px"><div class="dw-curtain"><div class="dw-curtain-face dw-curtain-button" data-kb-over-ink
    style="--dw-dark:${f.dark};--dw-mid:${f.mid};--dw-light:${f.light};--dw-noise:url(&quot;${NOISE_URI}&quot;);--dw-swag-h:${SH}px;--dw-tex:${TUNING.shape.textureStrength};--dw-half:${TUNING.shape.halfWidthPercent}%">
    <span class="dw-curtain-art"></span></div></div></div>`;
    const face = wrap.querySelector(".dw-curtain-face");
    face.addEventListener("click", () => {
      if (face.hasAttribute("data-dw-opening")) face.removeAttribute("data-dw-opening");
      else face.setAttribute("data-dw-opening", "");
    });
    face.style.pointerEvents = "auto";
    document.body.append(wrap);
    return wrap.querySelector(".dw-curtain-art");
  }
  var pleats = (right, cls) => Array.from({ length: N }, (_, i) => `<i class="dw-curtain-pleat ${cls}" style="--i:${(right ? N : 0) + i};${right ? `z-index:${N - i}` : ""}"></i>`).join("");
  function today() {
    const art = box("Today"), a = swagArt(W, SWAGS, SH), tw = a.trimWidth, k = a.k, r = (v) => Math.round(v * 100) / 100;
    const circles = (l) => l.map((b) => `<circle cx="${b.x}" cy="${b.y}" r="${b.r}"/>`).join("");
    art.innerHTML = `<span class="dw-curtain-half dw-curtain-left">${pleats(false, "")}</span><span class="dw-curtain-half dw-curtain-right">${pleats(true, "")}</span>
  <span class="dw-curtain-swags"><svg class="dw-curtain-swags-main" width="${a.width}" height="${a.height}" viewBox="0 0 ${a.width} ${a.height}"><defs>
    <linearGradient id="f" x1="0" x2="1"><stop offset="0" style="stop-color:var(--dw-dark)"/><stop offset=".24" style="stop-color:var(--dw-mid)"/><stop offset=".5" style="stop-color:var(--dw-light)"/><stop offset=".75" style="stop-color:var(--dw-mid)"/><stop offset="1" style="stop-color:var(--dw-dark)"/></linearGradient>
    <linearGradient id="h" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
    <linearGradient id="rail" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${GOLD.light}"/><stop offset=".35" stop-color="${GOLD.body}"/><stop offset=".7" stop-color="${GOLD.dark}"/><stop offset="1" stop-color="${GOLD.deep}"/></linearGradient>
    <radialGradient id="b" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#fffbe2"/><stop offset=".22" stop-color="#f8de6a"/><stop offset=".6" stop-color="#c99a06"/><stop offset="1" stop-color="#5e4400"/></radialGradient>
    <pattern id="n" patternUnits="userSpaceOnUse" width="96" height="192"><image href="${NOISE_URI}" width="96" height="192"/></pattern><path id="t" d="${a.trim}"/></defs>
    <path d="${a.shape}" fill="url(#f)"/><path d="${a.shape}" fill="url(#h)"/><path d="${a.shape}" fill="url(#n)" style="opacity:var(--dw-tex)"/>
    <rect x="0" y="0" width="${a.width}" height="${a.railHeight}" fill="url(#rail)"/>
    <use href="#t" fill="none" stroke="${GOLD.edge}" stroke-width="${r(tw + 1.6)}"/><use href="#t" fill="none" stroke="${GOLD.body2}" stroke-width="${tw}"/>
    <use href="#t" fill="none" stroke="${GOLD.stripe}" stroke-width="${tw}" stroke-dasharray="${r(2.6 * k)} ${r(2.6 * k)}"/>
    <use href="#t" fill="none" stroke="#fff4c4" stroke-opacity=".8" stroke-width="${r(tw * 0.28)}" transform="translate(0 ${r(-tw * 0.26)})"/>
    <g fill="url(#b)" stroke="${GOLD.edge}" stroke-width=".5">${circles(a.beads)}</g></svg></span>`;
  }
  function rendered() {
    const art = box("Rendered"), a = swagArt(W, SWAGS, SH);
    const fringe = q.get("trim") === "fringe", k = a.k, sw = W / SWAGS;
    const beads = fringe ? Array.from({ length: SWAGS + 1 }, (_, i) => `<img src="art/tassel.webp" alt="" style="left:${Math.min(W - 6 * k, Math.max(-2 * k, i * sw - 8 * k))}px;top:${SH * 12 / 60 - 1}px;width:${16 * k}px;height:${32 * k}px">`).join("") : a.beads.map((b) => `<img src="art/bead.webp" alt="" style="left:${b.x - b.r * 1.15}px;top:${b.y - b.r * 1.15}px;width:${b.r * 2.3}px;height:${b.r * 2.3}px">`).join("");
    art.innerHTML = `<span class="dw-curtain-half dw-curtain-left">${pleats(false, "r-pleat")}</span><span class="dw-curtain-half dw-curtain-right">${pleats(true, "r-pleat")}</span>
  <span class="dw-curtain-swags r-swags" style="height:${a.height}px"><span class="r-swag-cloth"></span>${fringe ? '<span class="r-swag-fringe"></span>' : ""}<span class="r-swag-gold"></span>${beads}</span>`;
  }
  if (show !== "new") today();
  if (show !== "today") rendered();
})();
