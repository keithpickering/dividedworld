/**
 * Bluesky's one step, the same for everyone (the connected accounts design, section 1): the handle, or on to Bluesky's own server
 * with none. The field takes the keyboard as it stands.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Refusal } from '../../data/api.ts';
import { ButtonRow, GlassButton } from '../../glass/Button.tsx';
import { RefusalLine } from '../../glass/RefusalLine.tsx';

export function HandleStep({ busy, refusal, onHandle, onType, onCancel }: {
  readonly busy: boolean;
  readonly refusal: Refusal | null;
  readonly onHandle: (handle: string | null) => void;
  /** Typing clears the refusal. */
  readonly onType: () => void;
  readonly onCancel: () => void;
}) {
  const [typed, setTyped] = useState('');
  /* Which of the two ways on was pressed, so only that one waits. */
  const [without, setWithout] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const errId = useId();
  const marked = refusal?.field === 'handle';
  useEffect(() => { field.current?.focus(); }, []);
  const go = (handle: string | null) => { setWithout(handle === null); onHandle(handle); };
  const submit = (e: FormEvent) => { e.preventDefault(); go(typed); };
  return (
    <form className="kb-handle-step" aria-label="Your Bluesky handle" noValidate onSubmit={submit}>
      <label className="kb-acct-field">
        <span className="kb-acct-field-label">Your handle</span>
        <input ref={field} className="kb-acct-input" type="text" name="handle" placeholder="name.bsky.social" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          readOnly={busy} value={typed} onChange={(e) => { setTyped(e.target.value); onType(); }} aria-invalid={marked ? true : undefined} aria-describedby={marked ? errId : undefined} />
      </label>
      {refusal && <RefusalLine id={errId} className="kb-acct-refusal">{refusal.error}</RefusalLine>}
      <ButtonRow>
        <GlassButton type="submit" kind="primary" busy={busy && !without} held={busy && without}>Continue</GlassButton>
        <GlassButton onClick={onCancel}>Cancel</GlassButton>
      </ButtonRow>
      <p className="kb-acct-text">Don't know your handle?</p>
      <ButtonRow><GlassButton busy={busy && without} held={busy && !without} onClick={() => go(null)}>Go to Bluesky</GlassButton></ButtonRow>
    </form>
  );
}
