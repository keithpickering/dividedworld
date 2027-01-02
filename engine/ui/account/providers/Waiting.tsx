/** The line that says a provider's account waits to be connected, and the way to drop it: on a shared computer, the last person's. */
import { flushSync } from 'react-dom';
import { PROVIDERS } from '../../../rules/providers.ts';
import { useKayfa } from '../../context.tsx';
import { ButtonRow, GlassButton } from '../../glass/Button.tsx';
import { forgetWaiting, useWaiting } from './waiting.ts';

/* Where the keyboard goes once the button is gone: the providers that came back, else the field of the step, else the page's next button. */
const NEXT = ['.kb-providers button', 'input:not([tabindex="-1"])', 'button'];

export function Waiting({ until, className }: { readonly until: 'code' | 'sign-in'; readonly className?: string }) {
  const { api } = useKayfa();
  const provider = useWaiting(api);
  if (provider === null) return null;
  const drop = (button: Element) => {
    const page = button.closest('.kb-acct');
    flushSync(() => forgetWaiting(api));
    for (const wanted of NEXT) {
      const found = page?.querySelector<HTMLElement>(wanted);
      if (found) { found.focus(); return; }
    }
  };
  const line = (
    <div className="kb-waiting">
      <p className="kb-acct-text">Your {PROVIDERS[provider].name} account will be connected once you {until === 'code' ? 'enter the code' : 'sign in'}.</p>
      <ButtonRow><GlassButton onClick={(e) => drop(e.currentTarget)}>Don't connect it</GlassButton></ButtonRow>
    </div>
  );
  return className ? <div className={className}>{line}</div> : line;
}
