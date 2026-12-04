import type { StoreApi } from 'zustand/vanilla';
import type { AccountStoreState } from './account-store';
import type { PassportStoreState } from './passport-store';

type RecoveryDeps = {
  account: Pick<
    StoreApi<Pick<AccountStoreState, 'session' | 'status' | 'ensureGuest'>>,
    'getState'
  >;
  passport: Pick<StoreApi<Pick<PassportStoreState, 'userId' | 'unbound'>>, 'getState'>;
  isOnline(): boolean;
};

export function createGuestRecovery({ account, passport, isOnline }: RecoveryDeps) {
  let pending: Promise<boolean> | undefined;
  return function recover(): Promise<boolean> {
    if (pending !== undefined) return pending;
    const auth = account.getState();
    const stamps = passport.getState();
    if (
      !isOnline() ||
      auth.session !== null ||
      auth.status !== 'ready' ||
      stamps.userId !== null ||
      stamps.unbound.length === 0
    ) {
      return Promise.resolve(false);
    }
    const run = async () => {
      try {
        return (await auth.ensureGuest()) !== null;
      } catch {
        return false;
      }
    };
    const operation = run().finally(() => {
      pending = undefined;
    });
    pending = operation;
    return operation;
  };
}

export function watchGuestRecovery(
  account: Pick<StoreApi<Pick<AccountStoreState, 'status'>>, 'subscribe'>,
  recover: () => Promise<boolean>,
) {
  // Mount/online recovery can run before init or an account operation finishes.
  return account.subscribe((state, previous) => {
    if (state.status === 'ready' && previous.status !== 'ready') void recover();
  });
}
