/**
 * "Describe your pictures" (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 4): the folded part the editor draws under its box when the draft holds a picture, with a box for each. The words go into the
 * draft itself, as `[img=words]address[/img]`, so a preview, a draft kept and an edit all hold them. The draft is written through `onChange` alone: the words box's own insertion would take the focus from the box
 * being typed in, at the cost of the words box's own undo.
 */
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { MAX_PICTURE_WORDS } from '../../bbcode/parse.ts';
import { picturesIn, withPictureWords } from '../../bbcode/picture-words.ts';
import { saidOf } from '../bbcode/picture-alt.ts';
import { usePicturesWords } from '../bbcode/picture-store.ts';

/** The most code points of a file's name a label shows, as the note a model reads does. */
const NAME_MOST = 60;
/** What would draw the label wrongly: format characters (zero-width, direction controls) and control characters. */
const UNSEEN = /[\p{Cf}\p{Cc}]/gu;
const LINE_BREAKS = /\r\n|[\r\n\u2028\u2029]/gu;

/** How long a draft's addresses stand still before they are asked about, so that one being typed is not asked at every key. */
const ASK_AFTER = 500;

/** `value` once it has stood for `ms`; the first one at once. */
function useStill(value: string, ms: number): string {
  const [still, setStill] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setStill(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return still;
}

/** A picture's file, decoded where that is whole and else as the address has it, or its host where the address names no file. */
export function pictureName(address: string): string {
  let url: URL | null = null;
  try { url = new URL(address); } catch { /* an address this reader does not take: as written */ }
  const segment = url === null ? address.split(/[?#]/u)[0]!.split('/').at(-1)! : url.pathname.split('/').at(-1)!;
  let file = segment;
  try { file = decodeURIComponent(segment); } catch { /* a broken escape: as written */ }
  const chars = [...file.replace(UNSEEN, '').trim()];
  if (chars.length === 0) return url?.hostname ?? address;
  return chars.length > NAME_MOST ? `${chars.slice(0, NAME_MOST).join('')}…` : chars.join('');
}

/** The box being typed in: which picture, what it shows, and the words the draft was given for it. While the draft still holds those, the box shows what was typed, a space at its end included; once it does not, the draft's. */
interface Typing { readonly at: number; readonly address: string; readonly text: string; readonly wrote: string }

export function PictureWords({ draft, onChange, onSubmit }: { readonly draft: string; readonly onChange: (draft: string) => void; readonly onSubmit?: (() => void) | undefined }) {
  const id = useId();
  const pictures = useMemo(() => picturesIn(draft), [draft]);
  const [typing, setTyping] = useState<Typing | null>(null);
  const machineOf = usePicturesWords(useStill(pictures.map((p) => p.address).join('\n'), ASK_AFTER));
  if (pictures.length === 0) return null;

  const write = (at: number, address: string, typed: string) => {
    const text = typed.replace(LINE_BREAKS, ' ');
    const next = withPictureWords(draft, at, text);
    setTyping({ at, address, text, wrote: picturesIn(next)[at]?.words ?? '' });
    if (next !== draft) onChange(next);
  };
  /* Enter alone adds no line and sends nothing; with Ctrl or Command it does what it does in the words box. */
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) onSubmit?.();
  };

  return (
    <details className="kb-picture-words">
      <summary>Describe your pictures</summary>
      <p className="kb-picture-words-hint kb-small kb-muted">For anyone who can't see them. A screen reader reads your words in place of the picture.</p>
      {pictures.map((p) => {
        const mine = typing !== null && typing.at === p.at && typing.address === p.address && typing.wrote === p.words;
        const machine = machineOf(p.address);
        return (
          <div key={p.at} className="kb-picture-words-one">
            <label htmlFor={`${id}-${p.at}`} className="kb-small">{`Picture ${p.at + 1}: ${pictureName(p.address)}`}</label>
            <textarea
              id={`${id}-${p.at}`}
              className="kb-textarea"
              rows={2}
              maxLength={MAX_PICTURE_WORDS}
              value={mine ? typing.text : p.words}
              onChange={(e) => write(p.at, p.address, e.target.value)}
              onKeyDown={keys}
              onBlur={() => setTyping(null)}
              aria-describedby={machine ? `${id}-${p.at}-said` : undefined}
            />
            {machine && <p id={`${id}-${p.at}-said`} className="kb-picture-words-said kb-small kb-muted">{`A machine's description: ${saidOf(machine)}`}</p>}
          </div>
        );
      })}
    </details>
  );
}
