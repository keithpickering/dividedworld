import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { Throbber } from './Throbber.tsx';

/* The throbber reads only the instance's UI, so a context holding the one field is the whole world it needs. */
function drawn(busy: boolean, throbber?: { readonly strip: string; readonly frames: number }) {
  const kayfa = { ui: throbber ? { throbber } : {} } as unknown as Kayfa;
  return render(<KayfaProvider value={kayfa}><Throbber busy={busy} /></KayfaProvider>).container;
}

describe('Throbber', () => {
  test('a strip with ten frames sets the frame count, and the busy class shows only while busy', () => {
    const rest = drawn(false, { strip: '/flip.webp', frames: 10 });
    const strip = rest.querySelector<HTMLElement>('.kb-throbber-strip')!;
    expect(strip).toBeTruthy();
    expect(strip.style.getPropertyValue('--kb-throbber-frames')).toBe('10');
    expect(rest.querySelector('.kb-throbber-busy')).toBeNull();
    expect(rest.querySelector('svg')).toBeNull();
    const busy = drawn(true, { strip: '/flip.webp', frames: 10 });
    expect(busy.querySelector('.kb-throbber-busy')).toBeTruthy();
  });

  test('no strip draws the engine\'s globe and ring', () => {
    const c = drawn(true);
    expect(c.querySelector('.kb-throbber-strip')).toBeNull();
    expect(c.querySelector('svg .kb-throbber-ring')).toBeTruthy();
    expect(c.querySelector('svg .kb-throbber-meridian')).toBeTruthy();
  });

  test('the box is hidden from assistive technology', () => {
    expect(drawn(false, { strip: '/flip.webp', frames: 10 }).querySelector('.kb-throbber')!.getAttribute('aria-hidden')).toBe('true');
    expect(drawn(false).querySelector('.kb-throbber')!.getAttribute('aria-hidden')).toBe('true');
  });
});
