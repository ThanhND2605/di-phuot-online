import type { StoreApi } from 'zustand/vanilla';
import type { AccountTransport, AccountSession, AccountErrorKind } from '../lib/account-transport';

export interface AccountStoreDeps {
  transport: AccountTransport;
  passport: { setUser(userId: string | null, options?: { bindUnbound?: boolean }): void };
  canSwitchAccount(): boolean;
}
export interface AccountStoreState {
  session: AccountSession | null;
  status: 'loading' | 'ready' | 'busy';
  error: AccountErrorKind | 'locked' | null;
  init(): Promise<void>;
  ensureGuest(): Promise<AccountSession | null>;
  upgrade(email: string, password: string): Promise<boolean>;
  signIn(email: string, password: string): Promise<boolean>;
  signOut(): Promise<boolean>;
  dispose(): void;
}
export function createAccountStore(deps: AccountStoreDeps): StoreApi<AccountStoreState> {
  void deps;
  throw new Error('not implemented');
}
