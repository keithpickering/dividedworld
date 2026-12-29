/**
 * Remembering the colors the splash paints: once a theme is on the page, the engine writes the eight splash tokens
 * (stored.ts) to storage, so the next first load can paint them before the app is there (boot.ts reads them).
 * The write is best effort: storage can be blocked or full, and a failure is silent because the stylesheet's
 * fallback holds.
 */
import type { Appearance } from '../../appearance.ts';
import { titlebarDefaults } from '../titlebar-colors.ts';
import { SPLASH_KEY, isThemeKey, remOf, SPLASH_TOKENS, parseStored, type SplashToken, type Stored } from './stored.ts';

/**
 * A token's color as the browser resolves it. getComputedStyle on a custom property returns its substituted text, not a
 * color: a theme's `color-mix(in srgb, var(--kb-bg) 80%, black)` reads back as that text, which parseStored rightly
 * rejects, so the theme would never be remembered. So the text is set as `color` on a probe element and read back
 * from its computed style, which a browser serializes as rgb(), rgba() or color(srgb ...). A value the browser
 * does not accept as a color is dropped by the assignment, leaves the probe's color empty, and counts as missing.
 */
function resolved(view: Window, probe: HTMLElement, text: string): string | null {
  probe.style.color = '';
  probe.style.color = text;
  if (probe.style.color === '') return null;
  const color = view.getComputedStyle(probe).color.trim();
  return color === '' ? null : color;
}

/**
 * Writes the splash's eight tokens, as the page shows them now, to `storage` for the next first load.
 *
 * `dark` is the device's color scheme, used only when `appearance.mode` is null (the mode follows the device); a fixed
 * mode is stored as it is. Best effort: nothing is written unless all eight tokens resolve to colors parseStored
 * accepts, and a missing or failing storage is silent.
 */
export function rememberSplash(doc: Document, appearance: Appearance, storage: Pick<Storage, 'setItem'> | null, dark: boolean): void {
  if (!storage) return;
  const view = doc.defaultView;
  const host = doc.body ?? doc.documentElement;
  if (!view || !host) return;
  const probe = doc.createElement('span');
  probe.hidden = true;
  try {
    host.append(probe);
    const style = view.getComputedStyle(doc.documentElement);
    const tokens = {} as Record<SplashToken, string>;
    for (const name of SPLASH_TOKENS) {
      const text = style.getPropertyValue(name).trim();
      const color = text === '' ? null : resolved(view, probe, text);
      if (color === null) return;
      tokens[name] = color;
    }
    const defaults = titlebarDefaults(doc);
    const stored: Stored = {
      v: 2,
      mode: appearance.mode ?? (dark ? 'dark' : 'light'),
      fixed: appearance.mode !== null,
      motion: appearance.motion,
      tokens,
      /* applyAppearance has put the player's two colors on the root, or taken them off: the defaults stand for none. */
      titlebarFrom: doc.documentElement.style.getPropertyValue('--kb-titlebar-from').trim() || defaults.start,
      titlebarTo: doc.documentElement.style.getPropertyValue('--kb-titlebar-to').trim() || defaults.end,
      /* The player's text size sits on the root (base.css); a size the reader would refuse is the default it would read back. */
      rem: remOf(parseFloat(style.fontSize)),
      ...(isThemeKey(appearance.key) ? { theme: appearance.key } : {}),
    };
    const text = JSON.stringify(stored);
    /* The same gate the reader applies: never write what parseStored would refuse. */
    if (parseStored(text) === null) return;
    storage.setItem(SPLASH_KEY, text);
  } catch { /* blocked or full storage, or no styles to read: the fallback holds */ }
  finally { probe.remove(); }
}
