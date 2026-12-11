/** The tips store's notifications (docs/plans/2026-11-02-onboarding-plan.md, Task 4): a withdrawal that changes nothing tells nobody. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Modal } from '../modal.tsx';
import { createTipsStore } from './store.ts';

afterEach(() => { cleanup(); document.body.innerHTML = ''; });

describe('withdrawing a request', () => {
  test('one that was dropped already, with nothing queued or showing for it, notifies no one', () => {
    const el = document.createElement('button');
    document.body.append(el);
    const store = createTipsStore({ see: async () => {}, skip: async () => {} });
    store.load({ tips: 'on', seen: [] });
    store.want({ key: 'grid', target: () => el });
    const dropped = store.want({ key: 'ghost', target: () => el });
    const heard = vi.fn();
    store.subscribe(heard);
    dropped();
    expect(heard).not.toHaveBeenCalled();
  });

  test('the showing tip going notifies', () => {
    const el = document.createElement('button');
    document.body.append(el);
    const store = createTipsStore({ see: async () => {}, skip: async () => {} });
    store.load({ tips: 'on', seen: [] });
    const withdraw = store.want({ key: 'grid', target: () => el });
    const heard = vi.fn();
    store.subscribe(heard);
    withdraw();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.active()).toBeNull();
  });
});

describe('a tip and the modal layer', () => {
  const store = () => {
    const s = createTipsStore({ see: async () => {}, skip: async () => {} });
    s.load({ tips: 'on', seen: [] });
    return s;
  };
  const openModal = () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    render(<Modal title="Picker" onClose={() => {}}><button type="button" id="inside">Grid</button></Modal>);
    return { outside, inside: document.getElementById('inside')! };
  };

  test('a modal that is not the tip\'s own drops it: the target stands outside the top modal', () => {
    const { outside } = openModal();
    const s = store();
    s.want({ key: 'ghost', target: () => outside });
    expect(s.active()).toBeNull();
  });

  test('a tip whose target stands inside the top modal shows over it', () => {
    const { inside } = openModal();
    const s = store();
    s.want({ key: 'grid', target: () => inside });
    expect(s.active()?.key).toBe('grid');
  });

  test('a hold wins over the top modal: a target inside it is dropped while a game effect holds the screen', () => {
    const { inside } = openModal();
    const s = store();
    s.hold('stick-around', true);
    s.want({ key: 'grid', target: () => inside });
    s.hold('stick-around', false);
    expect(s.active()).toBeNull();
  });
});

describe('unseen', () => {
  const make = () => createTipsStore({ see: async () => {}, skip: async () => {} });

  test('is false before load, and with the tips off', () => {
    const store = make();
    expect(store.unseen('staff')).toBe(false);
    store.load({ tips: 'off', seen: [] });
    expect(store.unseen('staff')).toBe(false);
  });

  test('is true for a key the account has not seen, and false for one it has', () => {
    const store = make();
    store.load({ tips: 'on', seen: ['staff'] });
    expect(store.unseen('staff')).toBe(false);
    expect(store.unseen('grid')).toBe(true);
  });
});

describe('the cues join the tips', () => {
  const make = () => createTipsStore({ see: async () => {}, skip: async () => {} });

  test('a cue may show with the tips on, and for a visitor with no account, and not with them off', () => {
    const store = make();
    expect(store.cueOpen()).toBe(true);
    store.load({ tips: 'on', seen: [] });
    expect(store.cueOpen()).toBe(true);
    store.skip();
    expect(store.cueOpen()).toBe(false);
  });

  test('while a signed-in page waits for the account\'s tips no cue is open, and a read that never lands keeps it so', () => {
    const store = make();
    store.wait();
    expect(store.cueOpen()).toBe(false);
    store.load({ tips: 'off', seen: [] });
    expect(store.cueOpen()).toBe(false);
    const on = make();
    on.wait();
    on.load({ tips: 'on', seen: [] });
    expect(on.cueOpen()).toBe(true);
  });

  test('a game effect that holds the screen keeps a cue off, and it may show when the hold lets go', () => {
    const store = make();
    store.load({ tips: 'on', seen: [] });
    store.hold('stick-around', true);
    expect(store.cueOpen()).toBe(false);
    store.hold('stick-around', false);
    expect(store.cueOpen()).toBe(true);
  });

  test('the first cue spends the page\'s budget for the group `cue`: more cues may show, and no spotlight after it', () => {
    const store = make();
    store.load({ tips: 'on', seen: [] });
    store.spend('cue');
    expect(store.cueOpen()).toBe(true);
    const target = document.body.appendChild(document.createElement('button'));
    store.want({ key: 'grid', target: () => target });
    expect(store.active()).toBeNull();
  });

  test('a spotlight spends the budget first: no cue after it, whether it is showing or only wanted', () => {
    const store = make();
    store.load({ tips: 'on', seen: [] });
    const target = document.body.appendChild(document.createElement('button'));
    store.want({ key: 'grid', target: () => target });
    expect(store.active()?.key).toBe('grid');
    expect(store.cueOpen()).toBe(false);
    store.see();
    expect(store.cueOpen()).toBe(false);
  });
});
