/** What both of Register's forms draw alike, the sign-in screen's (SignIn.tsx) and the application (Application.tsx): the invite's sentence and the honeypot. */

/** Under the invite: where a code comes from, or that the link filled it in. */
export function InviteHelp({ id, filled }: { readonly id: string; readonly filled: boolean }) {
  return (
    <p id={id} className="kb-acct-row-sentence">
      {filled ? 'Registration is by invite for now. Your invite link filled this in.' : 'Registration is by invite for now. A player gives you a link; its code is filled in for you.'}
    </p>
  );
}

/**
 * The honeypot: a field no player sees, reaches by Tab or hears. It is off-screen, not display:none, so a bot that fills every field fills it. Two risks, both held: a bot must
 * fill it, and a password manager or browser autofill must not (it would refuse a real person without a word), so it is named kb_xq7 (a meaningless name: browsers and password
 * managers key their autofill on names like website, url, company or address, so nothing recognizable is left to match; the wire key the door carries stays website), autocomplete
 * is off, and the managers' ignore hints are set.
 */
export function Honeypot({ value, onChange }: { readonly value: string; readonly onChange: (value: string) => void }) {
  return (
    <div aria-hidden="true" className="kb-door-pot">
      <input type="text" name="kb_xq7" tabIndex={-1} autoComplete="off" data-1p-ignore="" data-lpignore="true" data-bwignore="true" data-form-type="other" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
