/**
 * The honeypot: a field no player sees, reaches by Tab or hears. It is off-screen, not display:none, so a bot that fills every field fills it. Two risks: a bot must
 * fill it, and a password manager or browser autofill must not (it would refuse a real person without a word), so it is named kb_xq7 (a meaningless name: browsers and password
 * managers key their autofill on names like website, url, company or address, so nothing recognizable is left to match; the door carries its value as website), autocomplete
 * is off, and the managers' ignore hints are set. Something filled it for a real person all the same, so the live client does not send what it holds (#3104): until #3103 settles the
 * field's future, it traps nothing that fills in this form.
 */
export function Honeypot({ value, onChange }: { readonly value: string; readonly onChange: (value: string) => void }) {
  return (
    <div aria-hidden="true" className="kb-door-pot">
      <input type="text" name="kb_xq7" tabIndex={-1} autoComplete="off" data-1p-ignore="" data-lpignore="true" data-bwignore="true" data-form-type="other" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
