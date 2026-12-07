/**
 * A theme's banner toy, mounted over the banner while the theme is on and motion is not reduced (BannerToyProps, engine/ui/types.ts;
 * docs/plans/2026-12-07-fan-site-banner-design.md, section 6). The engine loads the toy's module, measures the layer and hands the toy a
 * source of chance; it names no game. A module that fails to load draws nothing, and the banner keeps its scene.
 */
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import type { BannerToyLoader, BannerToyProps } from '../types.ts';
import { seededRng } from '../chance.ts';
import { useKayfa } from '../context.tsx';

export function BannerToy({ load, onReady }: { readonly load: BannerToyLoader; readonly onReady: (ready: boolean) => void }) {
  const [Toy, setToy] = useState<ComponentType<BannerToyProps> | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const layer = useRef<HTMLDivElement>(null);
  /* The toy's own stream, seeded once a mount from the context's chance: fresh on each load for a player, the same each run in the end-to-end build, which seeds the context from the page's address. */
  const { chance } = useKayfa();
  const random = useMemo(() => seededRng(String(chance.seed())), [chance]);

  useEffect(() => {
    let live = true;
    load().then((m) => { if (live && m.default) setToy(() => m.default); }, () => { /* no toy: the banner keeps its scene */ });
    return () => { live = false; };
  }, [load]);

  useEffect(() => {
    onReady(Toy !== null);
    return () => onReady(false);
  }, [Toy, onReady]);

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const measure = () => setSize((was) => (was.width === el.clientWidth && was.height === el.clientHeight ? was : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return <div ref={layer} className="kb-banner-toy">{Toy && <Toy width={size.width} height={size.height} random={random} />}</div>;
}
