/**
 * Settings, on the glass, as the Settings board draws it (docs/research/2026-10-29-two-worlds/11-settings.html;
 * the glass plan, sections 7 and 8, and its choices 2, 3 and 4): the heading, a navigation of its
 * sections, Account, Accessibility, The board and Notifications (the board's Privacy and Export my data wait
 * for a design), and the section beside it.
 *
 * Accessibility: motion (its sentence naming the instance's own card, `InstanceUi.copy`), smoke, contrast, text size, Brighter effects, the post style and tilt, each a row of
 * skewed choices with its sentence. The board (?section=board): the theme, a preview and one tile per theme, and the mode, light, dark or the device's
 * (ThemePicker.tsx). Each is saved to the account the moment it is chosen and applied to the
 * page at once (applyAppearance): the theme and mode restyle the board only, the smoke, contrast and text
 * size the glass and the board together. The thread reads the post style when it opens, so a change
 * shows on the next thread view with no reload. Tips has a switch, Show tips again and Replay the HUD tour, each calling its own tips function; the next board
 * page shows the result.
 *
 * Every section's rail ends with Reach a person, a sibling right after the sections' navigation, ruled off under it (board 33); signed out, where there is no rail, it stands at the foot.
 *
 * Account: the address the session signed in with, plainly and not as a field (it is changed nowhere
 * here), the accounts connected to it where the instance lists providers (providers/Connected.tsx), the player's invites (Invites.tsx), and Sign out at its foot. `/invites`, the page invites
 * had before, opens this section (web/src/App.tsx).
 *
 * Notifications: one switch for each kind of alert, saved the moment it is flipped, for whether that kind also toasts (it counts and waits in Alerts
 * either way). A player who has not chosen sees the instance's defaults, said plainly, and "Reset to defaults" puts a choice back to them.
 *
 * The section is the address's `?section=`, so the menu bar's Settings stays current on both and the
 * page does not move its focus from the link the player chose. A press on a section changes the router's key and not the screen: the heading
 * and the rail stay where they are, and only the section enters, as a screen body (glass/ScreenBody.tsx) moving down or up the rail by the
 * section's place in it. Signed out there is no rail and no section to swap, so nothing is wrapped.
 */
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { Preferences } from '../data/api.ts';
import { ALERT_KINDS, type AlertKind } from '../../rules/alerts.ts';
import { toastDefaultKinds } from '../alerts/toast-kinds.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Tabs } from '../glass/Tabs.tsx';
import { ScreenBody } from '../glass/ScreenBody.tsx';
import { ReachAPerson } from '../contact/Contact.tsx';
import { useLocation } from '../router.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { settingsSection, type AccountDoc } from '../glass-docs.ts';
import { useBoot } from '../boot.tsx';
import { GlassLink } from '../glass/Link.tsx';
import { CaptionsRow, ChoiceRow, EffectsRow, MotionRow, SoundRow, Switch, TextSizeRow, TiltRow, TitleBarRow, type Option } from './appearanceRows.tsx';
import { ModeRow, ThemeRow } from './ThemePicker.tsx';
import { Invites } from './Invites.tsx';
import { Connected } from './providers/Connected.tsx';
import { connectsLit } from './providers/lit.ts';
import { usePreferenceSaves, type TipsChange } from './preferences.ts';
import { useSession } from './session.ts';
import { useSignOut } from './sign-out.tsx';
import './account.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';

const SMOKE: readonly Option<Preferences['smoke']>[] = [
  { value: 'full', label: 'Full' },
  { value: 'low', label: 'Low' },
  { value: 'off', label: 'Off' },
];
const CONTRAST: readonly Option<Preferences['contrast']>[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'high', label: 'High' },
];
const POSTBIT: readonly Option<Preferences['postbit']>[] = [
  { value: 'side', label: 'Side by side' },
  { value: 'stacked', label: 'Stacked' },
];

/**
 * Each kind of alert, in plain words: what it is called here and the event it tells of. These are the glass's own voice, out of character and
 * true; the in-character words of an alert are the instance's. Kinds the instance has no use for still have a switch, as the engine has them.
 */
const NOTIFICATIONS: readonly { readonly kind: AlertKind; readonly title: string; readonly sentence: string }[] = [
  { kind: 'quote', title: 'Quotes', sentence: 'A post quotes one of your characters, or a staff character replies to one.' },
  { kind: 'framed', title: 'Words put in your mouth', sentence: "A post quotes one of your characters with words that aren't in the post it points to." },
  { kind: 'mention', title: 'Mentions', sentence: 'A post names one of your characters.' },
  { kind: 'cardOnYours', title: 'Cards on yours', sentence: 'A card is played on one of your posts.' },
  { kind: 'cardEnded', title: 'Cards an admin ended', sentence: 'An admin ended a card one of your characters played.' },
  { kind: 'trapStruck', title: 'Traps that hit', sentence: 'A face-down card struck one of your posts, or a trap caught a card you cast.' },
  { kind: 'trapSprang', title: 'Traps you set', sentence: 'A card you set face down sprang.' },
  { kind: 'trophy', title: 'Trophies', sentence: 'One of your characters is given a trophy.' },
  { kind: 'beltLost', title: 'Belts lost', sentence: 'One of your characters loses a belt to another.' },
  { kind: 'beltBack', title: 'Belts back', sentence: 'One of your characters holds a belt again after an admin took a taker\'s award back.' },
  { kind: 'ruling', title: 'Rulings', sentence: 'A Mod Bot, the Boss or an admin rules on one of your characters, or on a letter you wrote.' },
  { kind: 'gift', title: 'Gifts', sentence: 'A gift is given to a drive on one of your characters\' posts.' },
  { kind: 'tradeTaken', title: 'Trade offers taken', sentence: 'One of your trade offers was taken.' },
  { kind: 'tradeExpired', title: 'Trade offers expired', sentence: 'One of your trade offers ran out its time, and its items are back in your hand.' },
  { kind: 'tradeClosed', title: 'Trade offers closed', sentence: 'An admin closed one of your trade offers, and its items are back in your hand.' },
  { kind: 'conduct', title: 'Code of conduct', sentence: 'An admin hides or brings back one of your posts.' },
  { kind: 'settlement', title: 'Settlements', sentence: 'A settlement is in and moved your characters.' },
  { kind: 'update', title: 'Updates', sentence: 'The developer posts an update.' },
  { kind: 'followed', title: 'Followed threads', sentence: 'A thread you follow has new posts.' },
  { kind: 'hint', title: 'Hints', sentence: 'A hint says one of your posts or cards is drawing a pattern of reactions.' },
  { kind: 'seasonNews', title: 'Season news', sentence: 'The season has news: final results, Turns, a new Boss.' },
];

type Section = 'account' | 'accessibility' | 'sound' | 'board' | 'notifications';
const SECTIONS: readonly { readonly key: Section; readonly label: string }[] = [
  { key: 'account', label: 'Account' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'sound', label: 'Sound' },
  { key: 'board', label: 'The board' },
  { key: 'notifications', label: 'Notifications' },
];
const sectionHref = (s: Section) => (s === 'accessibility' ? '/settings' : `/settings?section=${s}`);

/** One of the board's rows: its label in the 230px column, and what it holds with its sentence under it. */
function Row({ label, children, sentence, group = false }: { readonly label: string; readonly children: ReactNode; readonly sentence?: ReactNode; /** A group named by its label, for a row of several controls. */ readonly group?: boolean }) {
  const id = useId();
  return (
    <div className="kb-acct-row kb-glass-stat-row" {...(group ? { role: 'group', 'aria-labelledby': id } : {})}>
      <h3 id={id} className="kb-acct-row-label">{label}</h3>
      <div className="kb-acct-row-body">
        {children}
        {sentence && <p className="kb-acct-row-sentence">{sentence}</p>}
      </div>
    </div>
  );
}

/** One kind of alert: its name in the label column, and a switch (a checkbox read as one) with its sentence and what it does until a player chooses. */
function ToastSwitch({ title, sentence, byDefault, on, onChange }: {
  readonly title: string; readonly sentence: string; readonly byDefault: boolean; readonly on: boolean; readonly onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="kb-acct-row kb-glass-stat-row">
      <h3 id={`${id}-name`} className="kb-acct-row-label">{title}</h3>
      <div className="kb-acct-row-body">
        <Switch on={on} onChange={onChange} words={['Toasts', 'Quiet']} labelledBy={`${id}-name`} describedBy={`${id}-says`} />
        <p id={`${id}-says`} className="kb-acct-row-sentence">{sentence} {byDefault ? 'Toasts by default.' : 'Quiet by default.'}</p>
      </div>
    </div>
  );
}

/**
 * Tips: a switch for whether they show at all, and two buttons. In the glass's own voice, so it says plainly what each does and what it leaves
 * alone. The switch shows a click at once and goes back to what the account has if the change is refused.
 */
function TipsRow({ on, change }: { readonly on: boolean; readonly change: (how: TipsChange) => void }) {
  const id = useId();
  return (
    <div className="kb-acct-row kb-glass-stat-row">
      <h3 id={`${id}-name`} className="kb-acct-row-label">Tips</h3>
      <div className="kb-acct-row-body">
        <Switch on={on} onChange={(next) => change(next ? 'resume' : 'skip')} words={['On', 'Off']} labelledBy={`${id}-name`} describedBy={`${id}-says`} />
        <p id={`${id}-says`} className="kb-acct-row-sentence">
          Tips are the small notes that explain the board as you meet it: the HUD tour, the reaction grid, the ghost on your orbs and each card's marks. Off hides every tip and card note. On shows the ones you have not read yet.
          Show tips again also brings back the ones you have read, and turns tips on. Replay the HUD tour shows the tour again and turns tips on.
        </p>
        <ButtonRow>
          <GlassButton onClick={() => change('restore')}>Show tips again</GlassButton>
          <GlassButton onClick={() => change('replay')}>Replay the HUD tour</GlassButton>
        </ButtonRow>
      </div>
    </div>
  );
}

/** The Settings board's frame: the heading, the sections' navigation, and the section. */
function Frame({ section, children }: { readonly section: Section | null; readonly children: ReactNode }) {
  return (
    <div className="kb-acct kb-settings">
      <PageHead title="Settings" />
      <div className="kb-settings-body">
        {section && (
          <div className="kb-settings-rail">
            <Tabs as="nav" list direction="down" label="Settings sections" className="kb-settings-nav" current={section} items={SECTIONS.map((x) => ({ id: x.key, label: x.label, to: sectionHref(x.key) }))} />
            {/* Every screen of Settings says how to reach a person, under the sections, ruled off (board 33): /contact is readable signed out too. */}
            <CalmRegion as="p" className="kb-settings-rail-reach"><ReachAPerson /></CalmRegion>
          </div>
        )}
        {section && <ScreenBody at={SECTIONS.findIndex((x) => x.key === section)} axis="y">{children}</ScreenBody>}
        {!section && children}
      </div>
      {/* Signed out there is no rail to put it under, and the player who needs it may not be signed in. */}
      {!section && <CalmRegion as="p" className="kb-acct-text kb-settings-reach"><ReachAPerson /></CalmRegion>}
    </div>
  );
}

/**
 * The Settings page. Account is drawn from the invites and sign-in address its route loaded (`doc`; the marker, signed out); every other section has no document
 * and is drawn from boot and the player's session. The session is the player's, and the preferences are boot's while it has them.
 */
export function SettingsScreen({ doc }: { readonly doc?: ScreenDoc<AccountDoc> }) {
  const { settings, instance } = useKayfa();
  const providers = instance.providers ?? [];
  const session = useSession();
  const boot = useBoot();
  const { query } = useLocation();
  const section: Section = settingsSection(query);
  const account = session?.account ?? null;
  /* The preferences, saved as the welcome page's rows save them too (preferences.ts); boot's are the page's start, so none is read for them. */
  const { prefs, refusal, saved, change, changeTips } = usePreferenceSaves(account, boot ? boot.preferences : undefined);
  const signOut = useSignOut();
  /* A section takes the sign-out's question and failure with it as it is left: neither comes back without a press. */
  const { end: endSignOut, clear: clearSignOut, asking } = signOut;
  const drawn = useRef(section);
  useLayoutEffect(() => {
    if (drawn.current === section) return;
    drawn.current = section;
    endSignOut();
  }, [section, endSignOut]);
  /* A setting's refusal that arrives after the sign-out failed is the newer news (a save can be answered after the player has moved here). */
  useEffect(() => { if (refusal !== null && !asking) clearSignOut(); }, [refusal]); // eslint-disable-line react-hooks/exhaustive-deps

  if (session === null) return <div className="kb-acct" aria-busy="true" />;
  if (!session.signedIn || !account) {
    return <Frame section={null}><CalmRegion as="p" className="kb-acct-lead"><GlassLink to="/sign-in">Sign in</GlassLink> to change your settings.</CalmRegion></Frame>;
  }
  /* A sign-out's failure is told in the same place, on every section: the HUD's menu, where it was pressed, may have led to any of them. */
  const failed = signOut.refusal ?? refusal;
  if (prefs === null) {
    return <Frame section={section}><Pane className="kb-settings-section" aria-busy="true">{failed && <RefusalLine className="kb-acct-refusal">{failed}</RefusalLine>}</Pane></Frame>;
  }

  const said = (
    <>
      {failed && <RefusalLine className="kb-acct-refusal">{failed}</RefusalLine>}
      <p role="status" className="kb-acct-note" data-kb-enter="none">{saved && refusal === null ? 'Saved to your account.' : ''}</p>
    </>
  );

  if (section === 'account') {
    return (
      <Frame section={section}>
        <Pane as="section" className="kb-settings-section" aria-labelledby="kb-settings-account">
          <h2 id="kb-settings-account" className="kb-acct-section-title kb-glass-display">Account</h2>
          <p className="kb-acct-lead">Out of character: what you sign in with, and who you bring in.</p>
          <Row label="Sign-in address" sentence="The address the code and the link come to. It is not shown to anyone else.">
            <p className="kb-acct-value">{doc === undefined || isSignedOutDoc(doc) ? '' : doc.address ?? 'Your address could not be read right now. Reload the page to try again.'}</p>
          </Row>
          {connectsLit() && providers.length > 0 && (
            <Row label="Connected accounts" group sentence="Sign in with one of these instead of an emailed code. No other player can see them here.">
              {doc === undefined || isSignedOutDoc(doc) ? <div aria-busy="true" /> : <Connected connections={doc.connections} providers={providers} />}
            </Row>
          )}
          {/* The invites are the route's document; between a change of account and the read that follows it there is none to draw. */}
          <Row label="Invites">{doc === undefined || isSignedOutDoc(doc) ? <div className="kb-invites" aria-busy="true" /> : <Invites invites={doc.invites} />}</Row>
          {said}
          <Row label="Sign out" sentence="Ends this session on this device. Your characters and settings stay with your account.">
            <ButtonRow><GlassButton busy={signOut.busy} onClick={signOut.press}>Sign out</GlassButton></ButtonRow>
          </Row>
        </Pane>
        {signOut.question}
      </Frame>
    );
  }

  if (section === 'notifications') {
    const defaultKinds = toastDefaultKinds(settings.toastDefaults);
    const keptOn = prefs.toasts ?? defaultKinds;
    const flip = (kind: AlertKind, on: boolean) => change({ toasts: ALERT_KINDS.filter((k) => (k === kind ? on : keptOn.includes(k))) });
    return (
      <Frame section={section}>
        <Pane as="section" className="kb-settings-section" aria-labelledby="kb-settings-notifications">
          <h2 id="kb-settings-notifications" className="kb-acct-section-title kb-glass-display">Notifications</h2>
          <p className="kb-acct-lead">Every alert still counts and waits in Alerts. These switches choose which kinds also pop up as a toast while you read.</p>
          <div role="group" aria-label="Which alerts toast">
            {NOTIFICATIONS.map((n) => (
              <ToastSwitch key={n.kind} title={n.title} sentence={n.sentence} byDefault={defaultKinds.includes(n.kind)} on={keptOn.includes(n.kind)} onChange={(on) => flip(n.kind, on)} />
            ))}
          </div>
          <Row label="Defaults" sentence={prefs.toasts === null ? 'You have not chosen, so the defaults hold.' : 'You have chosen your own. This puts every switch back to this board\'s defaults.'}>
            <ButtonRow><GlassButton aria-disabled={prefs.toasts === null} onClick={() => { if (prefs.toasts !== null) change({ toasts: null }); }}>Reset to defaults</GlassButton></ButtonRow>
          </Row>
          {said}
          <p className="kb-acct-foot">Changes save as you make them.</p>
        </Pane>
      </Frame>
    );
  }

  if (section === 'sound') {
    return (
      <Frame section={section}>
        <Pane as="section" className="kb-settings-section" aria-labelledby="kb-settings-sound">
          <h2 id="kb-settings-sound" className="kb-acct-section-title kb-glass-display">Sound</h2>
          <SoundRow bus="game" value={prefs.gameSound} volume={prefs.gameVolume} onChange={(v) => change({ gameSound: v })} onVolume={(v) => change({ gameVolume: v })} />
          <SoundRow bus="interface" value={prefs.interfaceSound} volume={prefs.interfaceVolume} onChange={(v) => change({ interfaceSound: v })} onVolume={(v) => change({ interfaceVolume: v })} />
          <CaptionsRow value={prefs.captions} onChange={(v) => change({ captions: v })} />
          {said}
          <p className="kb-acct-foot">Changes save as you make them.</p>
        </Pane>
      </Frame>
    );
  }

  if (section === 'board') {
    return (
      <Frame section={section}>
        <Pane as="section" className="kb-settings-section" aria-labelledby="kb-settings-board">
          <h2 id="kb-settings-board" className="kb-acct-section-title kb-glass-display">The board</h2>
          {/* A theme alone and a mode alone, each its own save: choosing a theme keeps the player's mode, so the house theme returns them to it. */}
          <ThemeRow previewed value={prefs} onChange={(theme) => change({ theme })} />
          <ModeRow value={prefs} onChange={(mode) => change({ mode })} />
          <TitleBarRow start={prefs.titlebarFrom} end={prefs.titlebarTo} onFrom={(v) => change({ titlebarFrom: v })} onTo={(v) => change({ titlebarTo: v })} onDefault={() => change({ titlebarDefault: true })} />
          {said}
          <p className="kb-acct-foot">Changes save as you make them.</p>
        </Pane>
      </Frame>
    );
  }

  return (
    <Frame section={section}>
      <Pane as="section" className="kb-settings-section" aria-labelledby="kb-settings-accessibility">
        <h2 id="kb-settings-accessibility" className="kb-acct-section-title kb-glass-display">Accessibility</h2>
        <p className="kb-acct-lead">These change how the board and the glass look, read and move. They never change how hard a card is to get through.</p>
        <MotionRow value={prefs.motion} onChange={(v) => change({ motion: v })} />
        <ChoiceRow legend="Smoke" level={3} options={SMOKE} value={prefs.smoke} onChange={(v) => change({ smoke: v })}
          sentence="How much cloud sits behind the glass. Text is readable at every setting." />
        <ChoiceRow legend="Contrast" level={3} options={CONTRAST} value={prefs.contrast} onChange={(v) => change({ contrast: v })}
          sentence="High puts solid black behind every line of text on the glass and lifts it all to at least 7:1." />
        <TextSizeRow value={prefs.textSize} onChange={(v) => change({ textSize: v })} />
        <EffectsRow value={prefs.effects} onChange={(v) => change({ effects: v })} />
        <TiltRow value={prefs.tilt} onChange={(v) => change({ tilt: v })} />
        <ChoiceRow legend="Posts" level={3} options={POSTBIT} value={prefs.postbit} onChange={(v) => change({ postbit: v })}
          sentence="Side by side puts the character beside each post, as on a classic forum. Stacked puts it above each post, for narrow screens." />
        <TipsRow on={prefs.tips === 'on'} change={changeTips} />
        {said}
        <p className="kb-acct-foot">Changes save as you make them.</p>
      </Pane>
    </Frame>
  );
}
