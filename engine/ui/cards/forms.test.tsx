/**
 * The report form and the appeal form (the Mod Bots design, section 9; docs/research/2026-11-06-mod-bots/03-report.png): the one view of the Lens's panel, opened from "Report" in a post's
 * foot links and from "Appeal" in a filed visit's tab. Their words are the glass's plain voice; the Mod's own are quoted as its words.
 */
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { LoadedThread } from '../loaded.tsx';
import { AppealForm, banAppealTerms, ReportForm } from './Forms.tsx';
import { dayAndTime } from '../characters/format.ts';
import { landsOn, ok } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function world(instance?: Instance) {
  const fake = buildWorld({}, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.he });
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const mine = fake.seed.post(thread, pipe, 'post 3 is mine');
  const staffPost = fake.seed.staffPost(clerk, thread, 'post 4 is the Clerk\'s');
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, clerk, thread, second, mine, staffPost };
}
type World = ReturnType<typeof world>;
const open = (w: World, instance?: Instance) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, copy: { modRole: 'A Moderator' }, ...(instance ? { instance } : {}) });
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const reportLink = async (seq: number) => within(await article(seq)).queryByRole('button', { name: 'Report' });
const dialog = (name: string | RegExp) => screen.findByRole('dialog', { name });

/** The form's own status region, apart from the reading part's, which says the form's wait. */
const answer = (panel: HTMLElement) => within(panel.querySelector('form')!).getByRole('status');

describe('the Report link', () => {
  test('stands after History on another player\'s post', async () => {
    open(world());
    const foot = (await article(2)).querySelector('.kb-act-links')!;
    expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Quote', 'Spin thread', 'History', 'Report']);
  });

  test('is not on a staff post, and not on the current mask\'s own', async () => {
    open(world());
    await article(2);
    expect(await reportLink(3)).toBeNull();
    expect(await reportLink(4)).toBeNull();
    expect(await reportLink(2)).not.toBeNull();
    expect(await reportLink(1)).not.toBeNull();
  });

  test('is on the post of the reader\'s own other mask: a report across one\'s own masks is allowed', async () => {
    const w = world();
    const second = w.fake.seed.character(w.me, 'Second Mask', 'face');
    localStorage.setItem(`kb-hud:${w.me}`, second);
    open(w);
    expect(await within(await article(3)).findByRole('button', { name: 'Report' })).toBeInTheDocument();
  });

  test('is not offered to a visitor with no mask to report through', async () => {
    const w = world();
    w.fake.signInAs(null);
    open(w);
    await article(2);
    expect(await reportLink(2)).toBeNull();
  });
});

describe('the report form', () => {
  async function opened(w: World = world(), instance?: Instance) {
    open(w, instance);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: 'Report' }));
    const panel = await dialog('Report this post');
    return { w, panel };
  }

  test('opens the Lens\'s panel on the heading "Report post #2", the body focused, and says who judges it and the verdicts in plain words', async () => {
    const { panel } = await opened();
    expect(within(panel).queryAllByRole('tab')).toHaveLength(0);
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Report post #2');
    expect(within(panel).getByRole('region', { name: 'Report post #2' })).toHaveFocus();
    await waitFor(() => expect(panel).toHaveTextContent('Your report is public: it names Pipewrench, and anyone can react to it. The Clerk, on General\'s beat, judges it now: a visit, dismissed, or it backfires onto Pipewrench\'s latest post.'));
    expect(panel).toHaveTextContent('If the Mod cannot judge it, or judges it a visit and none can open, your Aura comes back.');
  });

  test('the body holds the Spinner while the read is out, none beside the heading, and none once it has landed, and never an All button, even where a row would overflow', async () => {
    const w = world();
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    let release!: () => void;
    const real = w.fake.reportsLeft.bind(w.fake);
    vi.spyOn(w.fake, 'reportsLeft').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    open(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: 'Report' }));
    const panel = await dialog('Report this post');
    const head = within(panel).getByRole('heading', { level: 2 });
    expect(head).toHaveClass('kb-lens-form-title', 'kb-glass-display');
    await waitFor(() => expect(panel.querySelector('.kb-lens-body .kb-spinner')).not.toBeNull());
    expect(head.parentElement!.querySelector('.kb-spinner')).toBeNull();
    expect(panel.querySelector('.kb-lens-all')).toBeNull();
    await act(async () => { release(); });
    await within(panel).findByRole('textbox');
    expect(panel.querySelector('.kb-lens-body .kb-reading-meter')).toBeNull();
    expect(panel.querySelector('.kb-lens-all')).toBeNull();
  });

  test('a judgment that failed says plainly that the Aura came back and the report can be made again, and keeps the reason', async () => {
    const { w, panel } = await opened();
    w.fake.seed.judging({ report: 'failed' });
    await userEvent.type(within(panel).getByRole('textbox'), 'it was rude');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent('The Mod could not hear this report. Your Aura has been refunded, and you can make it again.');
    expect(within(panel).getByRole('textbox')).toHaveValue('it was rude');
    expect(await w.fake.wallet()).toMatchObject({ balance: 500 });
    /* The refunded report does not use a slot: it can be made again. */
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 3 reports left today.'));
    w.fake.seed.judging({ report: 'dismissed' });
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    await waitFor(() => expect(answer(panel)).toHaveTextContent('heard and dismissed'));
  });

  test('the Report panel is busy while the quota and the judge are read; its form then enters whole, with both in its first render', async () => {
    const w = world();
    open(w);
    let release!: () => void;
    const real = w.fake.reportsLeft.bind(w.fake);
    vi.spyOn(w.fake, 'reportsLeft').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.click(await within(await article(2)).findByRole('button', { name: 'Report' }));
    const panel = await dialog('Report this post');
    expect(within(panel).getByRole('region', { name: /^(Report post #2|Appeal)$/u })).toHaveAttribute('aria-busy', 'true');
    expect(within(panel).queryByRole('textbox')).toBeNull();
    await act(async () => { release(); });
    await within(panel).findByRole('textbox');
    /* No wait after the form is there: the quota and the judge came with it. */
    expect(panel).toHaveTextContent('Pipewrench has 3 reports left today.');
    expect(panel).toHaveTextContent('The Clerk, on General\'s beat, judges it now');
    expect(within(panel).getByRole('region', { name: 'Report post #2' })).not.toHaveAttribute('aria-busy');
  });

  test('has the reason field with its count, the price from the settings, and the reports the mask has left today', async () => {
    const { panel } = await opened();
    const reason = within(panel).getByRole('textbox', { name: 'Why (shown with your report)' });
    expect(reason).toHaveAccessibleDescription('0 of 280');
    await userEvent.type(reason, 'it was rude');
    expect(reason).toHaveAccessibleDescription('11 of 280');
    expect(within(panel).getByRole('button', { name: 'Report · 0.25 Aura' })).toBeInTheDocument();
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 3 reports left today.'));
  });

  test('sends the report through the HUD\'s mask and lands the verdict as a line in a status region, then counts the mask\'s reports down', async () => {
    const { w, panel } = await opened();
    w.fake.seed.judging({ report: 'dismissed' });
    await userEvent.type(within(panel).getByRole('textbox'), 'it was rude');
    await userEvent.click(within(panel).getByRole('button', { name: 'Report · 0.25 Aura' }));
    await waitFor(() => expect(answer(panel)).toHaveTextContent('Your report was heard and dismissed. Your 0.25 Aura is spent.'));
    expect(answer(panel)).toHaveTextContent('A Moderator said: “Dismissed.');
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 2 reports left today.'));
    expect(within(panel).getByRole('textbox')).toHaveValue('');
    const report = (await w.fake.log()).reports[0]!;
    expect(report).toMatchObject({ character: w.pipe, verdict: 'dismissed', postSeq: 2 });
    expect(await w.fake.wallet()).toMatchObject({ balance: 475 });
  });

  test('Report is a busy button while the report is out: aria-busy, its name kept, and a second press reports once', async () => {
    const { w, panel } = await opened();
    w.fake.seed.judging({ report: 'dismissed' });
    let release!: () => void;
    const real = w.fake.fileReport.bind(w.fake);
    const file = vi.spyOn(w.fake, 'fileReport').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.type(within(panel).getByRole('textbox'), 'it was rude');
    const report = within(panel).getByRole('button', { name: 'Report · 0.25 Aura' });
    await userEvent.click(report);
    expect(report).toHaveAttribute('aria-busy', 'true');
    expect(within(panel).getByRole('button', { name: 'Report · 0.25 Aura' })).toBe(report);
    await userEvent.click(report);
    expect(file).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(answer(panel)).toHaveTextContent('Your report was heard and dismissed.'));
  });

  test('a visit judged while the post\'s author is veiled says no visit opened and the Aura came back, then the Mod\'s line, and the count of reports left is one less', async () => {
    /* A veil card in the instance, as the fake's own tests have one: the Mod's judging window is where it lands. */
    const whodunnit = { key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni' as const, rarity: 'rare' as const, reaches: ['post' as const], lasts: { unit: 'day' as const, count: 3 }, veil: 'author' as const, playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}), canApply: (t: Parameters<typeof landsOn>[1], e: Parameters<typeof landsOn>[2], _c?: unknown, now?: Date) => landsOn({ key: 'whodunnit', stack: 1, reaches: ['post'] }, t, e, now) };
    const instance: Instance = { ...testInstance, cards: [whodunnit], machine: [{ item: { card: 'whodunnit' }, availability: 'onSale' as const, price: 100 }] };
    const w = world(instance);
    const { panel } = await opened(w, instance);
    w.fake.seed.cards(w.me, { whodunnit: 3 });
    w.fake.seed.judging({ report: 'visit', meanwhile: () => { void w.fake.playCard('whodunnit', w.pipe, w.second, {}, ''); } });
    await userEvent.type(within(panel).getByRole('textbox'), 'a repeat');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    const status = answer(panel);
    await waitFor(() => expect(status).toHaveTextContent('Your report was judged a visit, but no visit opened: post #2\'s author is hidden right now. Your 0.25 Aura came back. It still counts toward Pipewrench\'s reports today.'));
    expect(status.textContent).not.toContain('is spent');
    expect(status.textContent).toMatch(/counts toward Pipewrench's reports today\. A Moderator said: /u);
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 2 reports left today.'));
  });

  test('a visit judged on a post already visited after a report on that charge says no visit opened and the Aura came back, then the Mod\'s line, and the count of reports left is one less', async () => {
    const w = world();
    /* An earlier visit on the post, charged for a report, has ended (filed, not reversed): a post is not charged twice for one breach. */
    const earlier = w.fake.seed.visit(w.clerk, w.second, { at: Date.now() - 7_200_000, charges: [{ cause: 'report' }] });
    w.fake.seed.visitEnd(earlier, { outcome: 'filed', line: 'Filed.', at: Date.now() - 3_600_000 });
    const { panel } = await opened(w);
    w.fake.seed.judging({ report: 'visit' });
    await userEvent.type(within(panel).getByRole('textbox'), 'a repeat');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    const status = answer(panel);
    await waitFor(() => expect(status).toHaveTextContent('Your report was judged a visit, but no visit opened: post #2 was already visited after a report on that charge. Your 0.25 Aura came back. It still counts toward Pipewrench\'s reports today.'));
    expect(status.textContent).not.toContain('is spent');
    expect(status.textContent).toMatch(/counts toward Pipewrench's reports today\. A Moderator said: /u);
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 2 reports left today.'));
  });

  test('says a visit is on its way, and that a backfire went to the reporter\'s latest post', async () => {
    const a = await opened();
    a.w.fake.seed.judging({ report: 'visit' });
    await userEvent.type(within(a.panel).getByRole('textbox'), 'it is a repeat');
    await userEvent.click(within(a.panel).getByRole('button', { name: /^Report ·/u }));
    await waitFor(() => expect(answer(a.panel)).toHaveTextContent('Your report was heard: a visit is on its way to post #2. Your 0.25 Aura is spent.'));
    await userEvent.type(within(a.panel).getByRole('textbox'), 'again');
    a.w.fake.seed.judging({ report: 'backfire' });
    await userEvent.click(within(a.panel).getByRole('button', { name: /^Report ·/u }));
    await waitFor(() => expect(answer(a.panel)).toHaveTextContent('Your report backfired: a visit is on its way to Pipewrench\'s latest post, for wasting the staff\'s time.'));
  });

  test('a backfire that opens no visit says so, and the next one that opens a visit says that instead', async () => {
    const w = world();
    /* The reporter's latest post has been visited on a backfire and the visit filed, so a second backfire has nothing to open. */
    const earlier = w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() - 7_200_000, charges: [{ cause: 'backfire' }] });
    w.fake.seed.visitEnd(earlier, { outcome: 'filed', line: 'Filed.', at: Date.now() - 3_600_000 });
    const { panel } = await opened(w);
    w.fake.seed.judging({ report: 'backfire' });
    await userEvent.type(within(panel).getByRole('textbox'), 'rude');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    const status = answer(panel);
    await waitFor(() => expect(status).toHaveTextContent('Your report backfired, but no visit opened. Your 0.25 Aura is spent. A Moderator said: '));
    expect(status.textContent).not.toContain('on its way to Pipewrench');
    w.fake.clock.advance(1000);
    w.fake.seed.post(w.thread, w.pipe, 'a fresh post');
    await userEvent.type(within(panel).getByRole('textbox'), 'again');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    await waitFor(() => expect(status).toHaveTextContent('Your report backfired: a visit is on its way to Pipewrench\'s latest post, for wasting the staff\'s time. Your 0.25 Aura is spent.'));
    expect(status.textContent).not.toContain('no visit opened');
  });

  test('a blank reason sends nothing, and one past 280 says so and keeps what was typed', async () => {
    const { w, panel } = await opened();
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    expect((await w.fake.log()).reports).toHaveLength(0);
    const reason = within(panel).getByRole('textbox');
    await userEvent.click(reason);
    await userEvent.paste('x'.repeat(281));
    expect(within(panel).getByRole('alert')).toHaveTextContent('A reason is at most 280 characters.');
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    expect((await w.fake.log()).reports).toHaveLength(0);
    expect(reason).toHaveValue('x'.repeat(281));
  });

  test('a refusal is shown in the server\'s words, and the reason stays', async () => {
    const w = world();
    const inf = w.fake.seed.infraction(w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() }), { points: 10 });
    w.fake.seed.ban(w.pipe, Date.now() + 86_400_000, { infraction: inf });
    const { panel } = await opened(w);
    await userEvent.type(within(panel).getByRole('textbox'), 'it was rude');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent(/This character is banned until/u);
    expect(within(panel).getByRole('textbox')).toHaveValue('it was rude');
  });

  test('after the quota is spent it says so plainly, and sends no more', async () => {
    const w = world();
    for (const reason of ['one', 'two', 'three']) await w.fake.fileReport(w.pipe, w.second, reason);
    const { panel } = await opened(w);
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 0 reports left today. Reports open again after midnight UTC.'));
    await userEvent.type(within(panel).getByRole('textbox'), 'a fourth');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    expect((await w.fake.log()).reports).toHaveLength(3);
  });

  test('says "1 report" in the singular, and closes by Esc with focus back on the Report link', async () => {
    const w = world();
    await w.fake.fileReport(w.pipe, w.second, 'one');
    await w.fake.fileReport(w.pipe, w.second, 'two');
    const { panel } = await opened(w);
    await waitFor(() => expect(panel).toHaveTextContent('Pipewrench has 1 report left today.'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull());
    expect(within(await article(2)).getByRole('button', { name: 'Report' })).toHaveFocus();
  });

  test('passes axe with its form open, and reached by keyboard alone', async () => {
    const { panel } = await opened();
    const bad = await axeViolations(panel);
    expect(bad, describeViolations(bad)).toEqual([]);
    expect(within(panel).getByRole('region', { name: 'Report post #2' })).toHaveFocus();
    await userEvent.tab();
    expect(within(panel).getByRole('textbox')).toHaveFocus();
  });
});

describe('the appeal form', () => {
  /** The Clerk's visit to Pipewrench's post 3, filed, with its infraction: the reader plays Pipewrench. */
  function filed(w: World = world()) {
    const visit = w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.' });
    const infraction = w.fake.seed.infraction(visit, { points: 2 });
    return { ...w, visit, infraction };
  }
  async function opened(w: ReturnType<typeof filed> = filed()) {
    open(w);
    await userEvent.click(await within(await article(3)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visitPanel = await dialog(/^Visit/u);
    await waitFor(() => expect(visitPanel.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
    await userEvent.click(await within(visitPanel).findByRole('button', { name: 'Appeal · 0.50 Aura' }));
    const panel = await dialog('Appeal on this post');
    return { w, panel };
  }

  test('is the same panel, headed "Appeal", the body focused, and says the punishment, the price and the terms', async () => {
    const { panel } = await opened();
    expect(within(panel).queryAllByRole('tab')).toHaveLength(0);
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Appeal');
    expect(within(panel).getByRole('region', { name: 'Appeal' })).toHaveFocus();
    await waitFor(() => expect(panel).toHaveTextContent('The punishment: Rule 2: No double posting, a minor breach, 2 points on Pipewrench\'s warn bar, dropping off'));
    expect(panel).toHaveTextContent('The Clerk hears it, or whoever has taken his place. It is refunded if overturned. It may be upheld, reduced, or increased by up to 2 warn points. One appeal per filing, and your plea is public.');
    expect(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' })).toBeInTheDocument();
    expect(within(panel).getByRole('textbox', { name: 'Your plea (public)' })).toHaveAccessibleDescription('0 of 1000');
  });

  test('the Appeal form is read before it shows: the punishment is in the first render of the form', async () => {
    const w = filed();
    open(w);
    await userEvent.click(await within(await article(3)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visitPanel = await dialog(/^Visit/u);
    await within(visitPanel).findByRole('button', { name: 'Appeal · 0.50 Aura' });
    let release!: () => void;
    const real = w.fake.act.bind(w.fake);
    vi.spyOn(w.fake, 'act').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.click(within(visitPanel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    const panel = await dialog('Appeal on this post');
    expect(within(panel).getByRole('region', { name: /^(Report post #2|Appeal)$/u })).toHaveAttribute('aria-busy', 'true');
    expect(panel).not.toHaveTextContent('Reading the punishment');
    await act(async () => { release(); });
    await within(panel).findByRole('textbox');
    expect(panel).toHaveTextContent('The punishment: Rule 2: No double posting');
    expect(panel.querySelector('[aria-busy="true"]')).toBeNull();
  });

  test('Appeal is a busy button while the appeal is out: aria-busy, its name kept, and a second press appeals once', async () => {
    const { w, panel } = await opened();
    w.fake.seed.judging({ appeal: 'upheld' });
    let release!: () => void;
    const real = w.fake.fileAppeal.bind(w.fake);
    const file = vi.spyOn(w.fake, 'fileAppeal').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.type(within(panel).getByRole('textbox'), 'It was a different changelog.');
    const appeal = within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' });
    await userEvent.click(appeal);
    expect(appeal).toHaveAttribute('aria-busy', 'true');
    expect(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' })).toBe(appeal);
    await userEvent.click(appeal);
    expect(file).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(answer(panel)).toHaveTextContent('The Clerk heard it and upheld it, so nothing changed.'));
  });

  test('sends the plea and lands the ruling in a status region; the Mod\'s line is quoted as its words', async () => {
    const { w, panel } = await opened();
    w.fake.seed.judging({ appeal: 'upheld' });
    await userEvent.type(within(panel).getByRole('textbox'), 'It was a different changelog.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await waitFor(() => expect(answer(panel)).toHaveTextContent('The Clerk heard it and upheld it, so nothing changed.'));
    const appeal = (await w.fake.log()).appeals[0]!;
    expect(appeal).toMatchObject({ character: w.pipe, punishment: w.infraction, punishmentKind: 'infraction', verdict: 'upheld', postSeq: 3 });
    expect(await w.fake.wallet()).toMatchObject({ balance: 450 });
  });

  test('an overturned appeal gets its price back; a second appeal of the same punishment is refused in the server\'s words', async () => {
    const { w, panel } = await opened();
    w.fake.seed.judging({ appeal: 'overturned' });
    await userEvent.type(within(panel).getByRole('textbox'), 'Please.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await waitFor(() => expect(answer(panel)).toHaveTextContent('The Clerk heard it and overturned it, so the points are gone.'));
    expect(await w.fake.wallet()).toMatchObject({ balance: 500 });
    await userEvent.type(within(panel).getByRole('textbox'), 'Again.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent('This punishment has already been appealed; each punishment is appealed once');
  });

  test('a plea past 1000 says so and sends nothing; a blank one sends nothing', async () => {
    const { w, panel } = await opened();
    await userEvent.click(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await userEvent.click(within(panel).getByRole('textbox'));
    await userEvent.paste('x'.repeat(1001));
    expect(within(panel).getByRole('alert')).toHaveTextContent('A plea is at most 1000 characters.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    expect((await w.fake.log()).appeals).toHaveLength(0);
  });

  test('passes axe with its form open', async () => {
    const { panel } = await opened();
    await waitFor(() => expect(panel).toHaveTextContent('The punishment:'));
    const bad = await axeViolations(panel);
    expect(bad, describeViolations(bad)).toEqual([]);
  });
});



describe('the appeal to the Boss of a ban (the design, section 5: "No player is ever stuck")', () => {
  /** Pipewrench, the reader's mask, is banned for a day after a filed visit's infraction filled the bar. */
  function banned() {
    const w = world();
    const visit = w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.' });
    const inf = w.fake.seed.infraction(visit, { points: 10, band: 'severe' });
    const ban = w.fake.seed.ban(w.pipe, Date.now() + 86_400_000, { infraction: inf, days: 1 });
    return { ...w, ban };
  }

  test('the banned composer offers "Appeal to the Boss · 0.50 Aura", which opens the form with the ban\'s end and terms, and sends it with the ban\'s Act', async () => {
    const w = banned();
    open(w);
    const entry = await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' });
    await userEvent.click(entry);
    const form = await screen.findByRole('dialog', { name: 'Appeal the ban' });
    expect(await within(form).findByRole('form', { name: 'Appeal' })).toHaveTextContent(/The punishment: a ban of 1 day, after Rule 2: No double posting\. It ends by itself .+\./u);
    expect(form).toHaveTextContent('The Boss hears it. It is refunded if overturned. It may be upheld, cut to half of its 1 day, or lengthened by half. One appeal per ban, and your plea is public.');
    w.fake.seed.judging({ appeal: 'upheld' });
    await userEvent.type(within(form).getByRole('textbox', { name: 'Your plea (public)' }), 'I have learned.');
    await userEvent.click(within(form).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('The Boss heard it and upheld it, so nothing changed.'));
    expect((await w.fake.log()).appeals[0]).toMatchObject({ punishment: w.ban, punishmentKind: 'ban', verdict: 'upheld', character: w.pipe });
    expect(await w.fake.wallet()).toMatchObject({ balance: 450 });
  });

  test('an overturned appeal of the ban ends it: the ban is no longer the mask\'s, and the composer lets it post', async () => {
    const w = banned();
    expect(await w.fake.myBan(w.pipe)).toMatchObject({ ban: w.ban });
    w.fake.seed.judging({ appeal: 'overturned' });
    await w.fake.fileAppeal(w.pipe, w.ban, 'Please.');
    expect(await w.fake.myBan(w.pipe)).toBeNull();
    expect((await w.fake.myCharacters())[0]?.bannedUntil).toBeUndefined();
  });

  test('is not offered to a mask that is not banned, nor on another player\'s screen', async () => {
    const w = banned();
    w.fake.signInAs(w.other);
    open(w);
    await article(2);
    expect(screen.queryByRole('button', { name: /^Appeal to the Boss/u })).toBeNull();
    expect(await w.fake.myBan(w.pipe)).toBeNull();
  });

  test('at full motion its close plays the exit: the form stays, inert and hidden from a reader, until the exit ends (layer.tsx)', async () => {
    const root = document.documentElement;
    root.setAttribute('data-kb-motion', 'full');
    try {
      const w = banned();
      open(w);
      await userEvent.click(await screen.findByRole('button', { name: /^Appeal to the Boss/u }));
      const form = await screen.findByRole('dialog', { name: 'Appeal the ban' });
      await userEvent.keyboard('{Escape}');
      const layer = form.closest('[data-kb-exiting]');
      expect(layer, 'the closed form is still on the page, leaving').not.toBeNull();
      expect(layer).toHaveAttribute('inert');
      expect(layer).toHaveAttribute('aria-hidden', 'true');
      await waitFor(() => expect(form.isConnected).toBe(false));
    } finally {
      root.removeAttribute('data-kb-motion');
    }
  });

  test('passes axe', async () => {
    const w = banned();
    open(w);
    await userEvent.click(await screen.findByRole('button', { name: /^Appeal to the Boss/u }));
    const form = await screen.findByRole('dialog', { name: 'Appeal the ban' });
    await within(form).findByRole('form', { name: 'Appeal' });
    const bad = await axeViolations(form);
    expect(bad, describeViolations(bad)).toEqual([]);
  });
});

describe('Spin thread on a form\'s answer', () => {
  test('a report form with onSpin shows Spin thread after the Mod\'s words, and calls it with the verdict\'s Act, its label and the button', async () => {
    const w = world();
    w.fake.seed.judging({ report: 'dismissed' });
    const onSpin = vi.fn();
    renderIn(w.fake, <ReportForm post={w.second} seq={2} ready={{ left: 3, judge: null }} onSpin={onSpin} />, { path: `/t/${w.thread}` });
    const form = await screen.findByRole('form', { name: 'Report post #2' });
    expect(within(form).queryByRole('button', { name: /^Spin a thread/u })).toBeNull();
    await userEvent.type(within(form).getByRole('textbox'), 'rude');
    await userEvent.click(within(form).getByRole('button', { name: /^Report ·/u }));
    const spin = await within(form).findByRole('button', { name: 'Spin thread from the verdict' });
    expect(spin).toHaveClass('kb-kit-tile', 'kb-glass-lit');
    expect(spin).toHaveTextContent('Spin thread');
    const verdict = (await w.fake.log()).reports[0]!;
    await userEvent.click(spin);
    expect(onSpin).toHaveBeenCalledWith(verdict.answer, 'the verdict', spin);
  });

  test('without onSpin, a report form shows no Spin thread', async () => {
    const w = world();
    w.fake.seed.judging({ report: 'dismissed' });
    renderIn(w.fake, <ReportForm post={w.second} seq={2} ready={{ left: 3, judge: null }} />, { path: `/t/${w.thread}` });
    const form = await screen.findByRole('form', { name: 'Report post #2' });
    await userEvent.type(within(form).getByRole('textbox'), 'rude');
    await userEvent.click(within(form).getByRole('button', { name: /^Report ·/u }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('heard and dismissed'));
    expect(within(form).queryByRole('button', { name: /Spin/u })).toBeNull();
  });

  test('a report whose judgment failed has no answer, so no Spin thread', async () => {
    const w = world();
    w.fake.seed.judging({ report: 'failed' });
    renderIn(w.fake, <ReportForm post={w.second} seq={2} ready={{ left: 3, judge: null }} onSpin={vi.fn()} />, { path: `/t/${w.thread}` });
    const form = await screen.findByRole('form', { name: 'Report post #2' });
    await userEvent.type(within(form).getByRole('textbox'), 'rude');
    await userEvent.click(within(form).getByRole('button', { name: /^Report ·/u }));
    await within(form).findByRole('alert');
    expect(within(form).queryByRole('button', { name: /Spin/u })).toBeNull();
  });

  test('an appeal form with onSpin shows Spin thread after the ruling, and calls it with the ruling\'s Act', async () => {
    const w = world();
    const visit = w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
    const inf = w.fake.seed.infraction(visit, { points: 2 });
    w.fake.seed.judging({ appeal: 'upheld' });
    const onSpin = vi.fn();
    renderIn(w.fake, <AppealForm infraction={inf} visit={undefined} nameOf={() => 'Pipewrench'} facts={{ character: w.pipe, band: 'minor', points: 2, expiresAt: '', ruleNumber: 2 }} onSpin={onSpin} />, { path: `/t/${w.thread}` });
    const form = await screen.findByRole('form', { name: 'Appeal' });
    await userEvent.type(within(form).getByRole('textbox'), 'Please.');
    await userEvent.click(within(form).getByRole('button', { name: /^Appeal ·/u }));
    const spin = await within(form).findByRole('button', { name: 'Spin thread from the ruling' });
    const ruling = (await w.fake.log()).appeals[0]!;
    await userEvent.click(spin);
    expect(onSpin).toHaveBeenCalledWith(ruling.answer, 'the ruling', spin);
  });

  test('through a post: the Lens closes, the post hosts the spin form, cancelling it returns focus to the Report link', async () => {
    const w = world();
    w.fake.seed.judging({ report: 'dismissed' });
    open(w);
    const report = await within(await article(2)).findByRole('button', { name: 'Report' });
    await userEvent.click(report);
    const panel = await dialog('Report this post');
    await userEvent.type(await within(panel).findByRole('textbox'), 'rude');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    await userEvent.click(await within(panel).findByRole('button', { name: 'Spin thread from The Clerk\'s verdict' }));
    const spin = await screen.findByRole('form', { name: /Spin/u });
    await userEvent.type(within(spin).getByRole('textbox', { name: 'Thread title' }), 'My draft');
    await userEvent.click(within(spin).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(report).toHaveFocus());
  });

  test('an appeal through a post (the Lens): Spin thread closes the Lens, the post hosts the spin form named for the hearer, and cancelling returns focus', async () => {
    const w = world();
    const visit = w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.' });
    w.fake.seed.infraction(visit, { points: 2 });
    w.fake.seed.judging({ appeal: 'upheld' });
    open(w);
    await userEvent.click(await within(await article(3)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visitPanel = await dialog(/^Visit/u);
    await userEvent.click(await within(visitPanel).findByRole('button', { name: 'Appeal · 0.50 Aura' }));
    const panel = await dialog('Appeal on this post');
    await userEvent.type(await within(panel).findByRole('textbox', { name: 'Your plea (public)' }), 'Please.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await userEvent.click(await within(panel).findByRole('button', { name: 'Spin thread from The Clerk\'s ruling' }));
    const spin = await screen.findByRole('form', { name: /The Clerk's ruling/u });
    await userEvent.click(within(spin).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.body).not.toHaveFocus());
    expect(screen.queryByRole('form', { name: /The Clerk's ruling/u })).toBeNull();
  });
});

/* A duel's ban broke no rule and filled no warn bar (the Loser Leaves Town plan, Task 10), so its appeal form names neither. */
describe('the appeal form of a duel\'s ban', () => {
  test('says the ban\'s length, its end and the Boss\'s terms, and names no rule', async () => {
    const w = world();
    const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
    renderIn(w.fake, <AppealForm infraction="ban1" visit={undefined} nameOf={() => ''} ban={{ ban: 'ban1', character: w.pipe, until, days: 3, rule: null }} />, { path: `/t/${w.thread}` });
    const form = await screen.findByRole('form', { name: 'Appeal' });
    expect(form).toHaveTextContent(`The punishment: a ban of 3 days. It ends by itself ${dayAndTime(until)}.${banAppealTerms(3)}`);
    expect(form).not.toHaveTextContent(/warn|rule/iu);
  });
});
