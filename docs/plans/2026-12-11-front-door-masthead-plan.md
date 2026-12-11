Record, written 2026-12-11.

# The front door's masthead: plan

Carries out `docs/plans/2026-12-11-front-door-masthead-design.md` (#1568, #1569). One PR from `main`. Its acceptance
pack is `docs/plans/2026-12-11-front-door-masthead-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-front-door-masthead-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node tools/test-e2e.mjs <spec>`). Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Both tasks are engine. The clears are each theme's tokens, read by name; no instance is named.

## Task 1. The phone front door counts the scene's clear

Model: inline

**Files:** `engine/ui/front-door/front-door.css` (the `.kb-frame:has(.kb-front-door) .kb-banner` rule inside
`@media (max-width: 40em)`), `e2e/front-door-banner.spec.ts` (if the builder adds cases of its own).

The rule's foot padding becomes
`calc(var(--kb-glass-space-m) + max(var(--kb-banner-art-clear, 0px), var(--kb-banner-scene-clear)))`, the same `max`
every banner rule in `engine/ui/frame/frame.css` adds. Its comment says so.

Boundary: engine/ui/front-door/front-door.css

Spec: the front-door stories, as `e2e/front-door-banner.spec.ts` opens them
(`/?fixture=boards&story=boards-00-front-door--front-door-phone` at 390x844 and at 320x700,
`/?fixture=boards&story=boards-00-front-door--front-door` at 1440x1000), with the tokens set on the root
(`document.documentElement.style.setProperty`) after `.kb-front-door` is visible. The foot is `.kb-banner`'s bottom; the
words are the bottoms of `.kb-banner .kb-logo` and `.kb-banner .kb-tagline` where drawn (height above 0).

| width | tokens set | the foot, against the same story with none set |
| --- | --- | --- |
| 390 | `--kb-banner-scene-clear: 44px` | 44px lower (within 0.5px) |
| 320 | `--kb-banner-scene-clear: 44px` | 44px lower |
| 390 | `--kb-banner-art-clear: 30px`, `--kb-banner-scene-clear: 44px` | 44px lower |
| 390 | `--kb-banner-art-clear: 60px`, `--kb-banner-scene-clear: 44px` | 60px lower (`[holds]`) |
| 1440 | `--kb-banner-scene-clear: 44px` | 44px lower (`[holds]`) |

The fourth row holds on main, where the art's clear alone is counted; the last holds because a desk uses `frame.css`'s rule. In every row with a scene
clear set, each word's bottom is at or above the foot less 1px (the border) less the larger clear. With neither set the
banner is as on main.

Acceptance: `e2e/front-door-masthead.acceptance.spec.ts`

The owner also checks by eye: the front door on a phone (or at 390px) in Fan Site and Midnight, signed out, with the
name above the scene and Fan Site's toy clear of it.

## Task 2. The logo is text on the page it would link to

Model: inline

**Files:** `engine/ui/frame/Frame.tsx` (the masthead's `.kb-logo`), `engine/ui/frame/Frame.test.tsx` (the logo's test
looks for a link at `/`; it is moved to a page off `/` and a case added at `/`).

At `path === '/'` (from the `useLocation` the frame already reads) the name is a `<span className="kb-logo">` holding
the same `logoWords(...)`; elsewhere it is the `<Link to="/" className="kb-logo">` it is now. `.kb-logo`'s rules are
by class, so its look is unchanged. The comment above it says why.

Boundary: web/src/App.tsx, engine/ui/data/fake.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts, web/src/data/settings.ts, web/src/demo.ts

Spec: `<App api={fake} />`, the address set by `window.history.pushState` before the render, the fake built with
`createFake({ instance, settings: fallbackSettings })`. Signed in is the fake after `seedDemo(fake)`; signed out is a
fake never signed in. The logo is the element with class `kb-logo` inside the `banner` landmark that holds one (each Act's header is a
`banner` in jsdom too).

| session | address | the logo |
| --- | --- | --- |
| signed out | `/` | not a link: no `link` named `Divided World` in the banner; an element with class `kb-logo` whose text is `Divided World`, whose children are the words `Divided` and `World` |
| signed out | `/?theme=midnight` | not a link, as above |
| signed in | `/` | not a link, as above |
| signed in | `/b/general` | a link named `Divided World` with `href="/"` and class `kb-logo` (`[holds]`) |
| signed out | `/t/anything` | a link named `Divided World` with `href="/"` (`[holds]`) |

And over time, signed in at `/b/general`: pressing the logo moves to `/`, where it is no longer a link; a move back to
`/b/general` (`history.back()`) shows the link again.

Acceptance: `web/src/App.front-door-masthead.acceptance.test.tsx`

## Review focus

- Focus after the logo is pressed: the link the reader pressed is replaced by text on arrival at `/`. Check the router's
  move puts focus where every other move does, and not on `body` because the pressed element went away.
- Any other place that reads `.kb-logo` as an `a` (a selector, a test, the theme picker's preview, `e2e/load.spec.ts`'s
  still-boxes list) still finds it at `/`.
