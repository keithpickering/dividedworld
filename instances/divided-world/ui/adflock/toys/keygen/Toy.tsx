/**
 * The keygen (docs/plans/2026-12-19-adflock-toys-design.md, section 5.2): a cracked-software window whose GENERATE crawls a log a line at a time to an error, and opens another ad.
 * The name typed into its field lives in this component's state and goes nowhere: the toy makes no request. The clock is one timer set to the next step's moment (a busy thread holds
 * many flocks, so nothing here runs a frame loop), cleared when the toy goes. In a version's still no clock runs and GENERATE does nothing; a run in flight
 * when the toy turns still ends where it stands.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useSound } from '../../../../../../engine/ui/audio/sound.ts';
import type { Toy } from '../../ads.ts';
import type { ToyProps } from '../types.ts';
import { STEP_MS, keygenAt } from './model.ts';

export default function KeygenToy({ toy, ad, reduced, still, spawn, setCta }: ToyProps<Extract<Toy, { kind: 'keygen' }>>) {
  const ids = useId();
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const spawnRef = useRef(spawn);
  spawnRef.current = spawn;
  const lines = toy.log.length;
  const [name, setName] = useState('');
  const [view, setView] = useState({ shown: 0, progress: 0 });
  const run = useRef<{ startedAt: number | null; shown: number; done: boolean; timer: ReturnType<typeof setTimeout> | null }>({ startedAt: null, shown: 0, done: true, timer: null });

  /* Shows what the run is at now, plays each step it reached (the last one's is the error, and opens an ad once), and sets the timer for the next. */
  const tick = useCallback((): void => {
    const r = run.current;
    r.timer = null;
    const m = keygenAt(r.startedAt, Date.now(), lines);
    for (let step = r.shown + 1; step <= m.shown; step++) {
      void soundRef.current.play(step === lines ? 'adflock.error' : 'adflock.blip');
      if (step === lines) spawnRef.current();
    }
    r.shown = m.shown;
    r.done = m.done;
    setView({ shown: m.shown, progress: m.progress });
    if (!m.done && r.startedAt !== null) r.timer = setTimeout(tick, Math.max(0, r.startedAt + m.shown * STEP_MS - Date.now()));
  }, [lines]);

  const generate = useCallback((): void => {
    const r = run.current;
    if (still || lines === 0 || !r.done) return;
    r.startedAt = Date.now();
    r.shown = 0;
    r.done = false;
    tick();
  }, [still, lines, tick]);

  useEffect(() => {
    setCta({ words: ad.cta, press: generate });
    return () => setCta(null);
  }, [setCta, ad.cta, generate]);
  /* A run belongs to the toy as it was drawn: when it turns still, its log changes or it goes, the run ends where it stands, with no step, sound or ad after. */
  useEffect(() => () => {
    const r = run.current;
    if (r.timer !== null) clearTimeout(r.timer);
    run.current = { startedAt: null, shown: 0, done: true, timer: null };
  }, [still, lines]);
  useEffect(() => { setView({ shown: 0, progress: 0 }); }, [still, lines]);

  const nameId = `${ids}-name`;
  const auraId = `${ids}-aura`;
  const logoId = `${ids}-logo`;
  return (
    <div className="dw-ad-stage dw-ad-kg">
      <div className="dw-ad-kg-logo" id={logoId}>{toy.logo}</div>
      <div className="dw-ad-kg-sub">{toy.byline}</div>
      <div className={`dw-ad-kg-scroll${reduced || still ? ' is-still' : ''}`}><span>{toy.scroller}</span></div>
      <div className="dw-ad-kg-row">
        <label htmlFor={nameId}>{toy.nameLabel}</label>
        <input id={nameId} type="text" value={name} placeholder={toy.namePlaceholder} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="dw-ad-kg-row">
        <label htmlFor={auraId}>{toy.auraLabel}</label>
        <input id={auraId} type="text" value={toy.aura} readOnly />
      </div>
      <div className="dw-ad-kg-bar" role="progressbar" aria-labelledby={logoId} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(view.progress * 100)}>
        <i style={{ width: `${view.progress * 100}%` }} />
      </div>
      <div className="dw-ad-kg-log" role="log" aria-labelledby={logoId}>{toy.log.slice(0, view.shown).map((line, i) => <div key={i}>{line}</div>)}</div>
    </div>
  );
}
