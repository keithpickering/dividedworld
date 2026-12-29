/**
 * What the page's one sign-out has come to, kept by the api and not by a control (docs/plans/2026-12-28-account-menu-design.md, section 5):
 * the HUD's menu goes with the board while its sign-out is out, and Settings then shows it is out, sends no second one and tells its failure.
 * A failure that comes where neither is drawn (My characters, say) waits for the next that is.
 *
 * It is told once: the control that tells it takes it (`told`), and no other draws it. It goes with the session it was about (`forget`, from
 * player.tsx), and a sign-out that fails after its session has ended says nothing.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { Id, KayfaApi } from './api.ts';

export interface Failure {
  /** Who pressed: another account never reads it. */
  readonly account: Id | null;
  /** The control that tells it, or null while none has. */
  readonly told: object | null;
}
export interface SigningOut {
  readonly out: boolean;
  readonly failed: Failure | null;
}

class Store {
  state: SigningOut = { out: false, failed: null };
  /** How many sessions have ended on this page. */
  private ended = 0;
  private readonly heard = new Set<() => void>();
  readonly subscribe = (hear: () => void) => { this.heard.add(hear); return () => { this.heard.delete(hear); }; };
  readonly read = () => this.state;
  private put(change: Partial<SigningOut>) {
    this.state = { ...this.state, ...change };
    for (const hear of [...this.heard]) hear();
  }
  /** Sends one, unless one is out. Answers whether it signed out; a failure is kept for whoever tells it. */
  async send(account: Id | null, signOut: () => Promise<void>): Promise<boolean> {
    if (this.state.out) return false;
    const session = this.ended;
    this.put({ out: true, failed: null });
    try {
      await signOut();
      this.put({ out: false });
      return true;
    } catch {
      this.put({ out: false, failed: session === this.ended ? { account, told: null } : null });
      return false;
    }
  }
  /** `teller` tells the failure that stands: from here it is nobody else's. */
  take(teller: object) {
    if (this.state.failed && this.state.failed.told === null) this.put({ failed: { ...this.state.failed, told: teller } });
  }
  /** Takes the failure down. */
  clear() {
    if (this.state.failed) this.put({ failed: null });
  }
  forget() {
    this.ended += 1;
    this.clear();
  }
}
export type { Store as SignOutStore };

const byApi = new WeakMap<KayfaApi, Store>();
export function signingOut(api: KayfaApi): Store {
  let store = byApi.get(api);
  if (store === undefined) { store = new Store(); byApi.set(api, store); }
  return store;
}

export function useSigningOut(api: KayfaApi): readonly [Store, SigningOut] {
  const store = signingOut(api);
  return [store, useSyncExternalStore(useCallback((hear) => store.subscribe(hear), [store]), store.read, store.read)];
}
