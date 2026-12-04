import { describe, expect, it, vi } from 'vitest';
import {
  AccountTransportError,
  type AccountErrorKind,
  type AccountSession,
  type AccountTransport,
} from '../lib/account-transport';
import { createAccountStore } from './account-store';

const A: AccountSession = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: null,
  isAnonymous: true,
};
const B: AccountSession = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'b@example.com',
  isAnonymous: false,
};
const EMAIL = 'a@example.com';
const PASSWORD = 'private-password-5a!';
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function harness(session: AccountSession | null = null) {
  let notify: (session: AccountSession | null) => void = () => {
    throw new Error('No auth subscription');
  };
  const unsubscribe = vi.fn();
  const transport = {
    currentSession: vi.fn<AccountTransport['currentSession']>().mockResolvedValue(session),
    ensureSession: vi.fn<AccountTransport['ensureSession']>().mockResolvedValue(A),
    upgrade: vi
      .fn<AccountTransport['upgrade']>()
      .mockResolvedValue({ ...A, email: EMAIL, isAnonymous: false }),
    setPassword: vi
      .fn<AccountTransport['setPassword']>()
      .mockRejectedValue(new AccountTransportError('unknown')),
    signIn: vi.fn<AccountTransport['signIn']>().mockResolvedValue(B),
    signOut: vi.fn<AccountTransport['signOut']>().mockResolvedValue(undefined),
    onSessionChange: vi.fn<AccountTransport['onSessionChange']>((listener) => {
      notify = listener;
      return unsubscribe;
    }),
  } satisfies AccountTransport;
  const passport = {
    setUser: vi.fn<(id: string | null, options?: { bindUnbound?: boolean }) => void>(),
  };
  const canSwitchAccount = vi.fn(() => true);
  const store = createAccountStore({ transport, passport, canSwitchAccount });
  return {
    store,
    transport,
    passport,
    canSwitchAccount,
    unsubscribe,
    emit: (value: AccountSession | null) => notify(value),
  };
}

describe('account store acceptance', () => {
  it.each([A, null])('init reads current session without creating a guest: %j', async (session) => {
    const h = harness(session);
    expect(h.store.getState().status).toBe('loading');
    const response = deferred<AccountSession | null>();
    h.transport.currentSession.mockReturnValue(response.promise);
    const init = h.store.getState().init();
    expect(h.store.getState().status).toBe('loading');
    response.resolve(session);
    await init;
    expect(h.store.getState()).toMatchObject({ session, status: 'ready', error: null });
    expect(h.transport.currentSession).toHaveBeenCalledTimes(1);
    expect(h.transport.ensureSession).not.toHaveBeenCalled();
    expect(h.passport.setUser.mock.calls).toEqual([[session?.userId ?? null]]);
  });
  it('init network failure does not clear passport or create a guest', async () => {
    const h = harness();
    h.transport.currentSession.mockRejectedValue(new AccountTransportError('network'));
    await h.store.getState().init();
    expect(h.store.getState().error).toBe('network');
    expect(h.passport.setUser).not.toHaveBeenCalled();
    expect(h.transport.ensureSession).not.toHaveBeenCalled();
  });
  it('ensureGuest explicitly binds unbound only for a newly created guest', async () => {
    const h = harness();
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    expect(await h.store.getState().ensureGuest()).toEqual(A);
    expect(h.transport.ensureSession).toHaveBeenCalledTimes(1);
    expect(h.store.getState().session).toEqual(A);
    expect(h.passport.setUser.mock.calls).toEqual([[A.userId, { bindUnbound: true }]]);
  });
  it('ensureGuest reuses the known session without binding unbound again', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    expect(await h.store.getState().ensureGuest()).toEqual(A);
    expect(h.transport.ensureSession).not.toHaveBeenCalled();
    expect(h.passport.setUser).not.toHaveBeenCalled();
  });
  it.each(['network', 'unconfigured'] satisfies AccountErrorKind[])(
    'ensureGuest tolerates %s, returns null and preserves unbound ownership',
    async (kind) => {
      const h = harness();
      await h.store.getState().init();
      h.passport.setUser.mockClear();
      h.transport.ensureSession.mockRejectedValue(new AccountTransportError(kind));
      expect(await h.store.getState().ensureGuest()).toBeNull();
      expect(h.store.getState()).toMatchObject({ error: kind, session: null });
      expect(h.passport.setUser).not.toHaveBeenCalled();
    },
  );
  it('upgrade is busy while pending, keeps the guest id and never stores the password', async () => {
    const h = harness(A);
    await h.store.getState().init();
    const response = deferred<AccountSession>();
    h.transport.upgrade.mockReturnValue(response.promise);
    const operation = h.store.getState().upgrade(EMAIL, PASSWORD);
    expect(h.store.getState().status).toBe('busy');
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
    expect(h.transport.upgrade).toHaveBeenCalledExactlyOnceWith(EMAIL, PASSWORD);
    const upgraded = { ...A, email: EMAIL, isAnonymous: false };
    response.resolve(upgraded);
    expect(await operation).toBe(true);
    expect(h.store.getState()).toMatchObject({ session: upgraded, status: 'ready', error: null });
    expect(h.transport.signOut).not.toHaveBeenCalled();
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
  });
  it.each([
    'emailTaken',
    'weakPassword',
    'network',
    'invalidEmail',
    'rateLimited',
  ] satisfies AccountErrorKind[])(
    'upgrade %s preserves the session and exposes the exact kind without password',
    async (kind) => {
      const h = harness(A);
      await h.store.getState().init();
      h.passport.setUser.mockClear();
      const response = deferred<AccountSession>();
      h.transport.upgrade.mockReturnValue(response.promise);
      const operation = h.store.getState().upgrade(EMAIL, PASSWORD);
      expect(h.store.getState().status).toBe('busy');
      response.reject(new AccountTransportError(kind));
      expect(await operation).toBe(false);
      expect(h.store.getState()).toMatchObject({ session: A, error: kind, status: 'ready' });
      expect(h.transport.signOut).not.toHaveBeenCalled();
      expect(h.passport.setUser).not.toHaveBeenCalled();
      expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
    },
  );
  it.each(['signIn', 'signOut'] as const)(
    '%s is locked during a ride or group room and calls no transport',
    async (action) => {
      const h = harness(A);
      await h.store.getState().init();
      h.passport.setUser.mockClear();
      h.canSwitchAccount.mockReturnValue(false);
      const result =
        action === 'signIn'
          ? await h.store.getState().signIn(EMAIL, PASSWORD)
          : await h.store.getState().signOut();
      expect(result).toBe(false);
      expect(h.store.getState()).toMatchObject({ session: A, error: 'locked' });
      expect(h.transport.signIn).not.toHaveBeenCalled();
      expect(h.transport.signOut).not.toHaveBeenCalled();
      expect(h.transport.ensureSession).not.toHaveBeenCalled();
      expect(h.passport.setUser).not.toHaveBeenCalled();
    },
  );
  it('signIn switches passport to the new account without binding unbound or storing password', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    const response = deferred<AccountSession>();
    h.transport.signIn.mockReturnValue(response.promise);
    const operation = h.store.getState().signIn(EMAIL, PASSWORD);
    expect(h.store.getState().status).toBe('busy');
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
    expect(h.transport.signIn).toHaveBeenCalledExactlyOnceWith(EMAIL, PASSWORD);
    response.resolve(B);
    expect(await operation).toBe(true);
    expect(h.store.getState()).toMatchObject({ session: B, status: 'ready', error: null });
    expect(h.passport.setUser.mock.calls).toEqual([[B.userId]]);
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
  });
  it('invalidCredentials preserves the old session and passport without storing password', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    h.transport.signIn.mockRejectedValue(new AccountTransportError('invalidCredentials'));
    expect(await h.store.getState().signIn(EMAIL, PASSWORD)).toBe(false);
    expect(h.store.getState()).toMatchObject({
      session: A,
      error: 'invalidCredentials',
      status: 'ready',
    });
    expect(h.passport.setUser).not.toHaveBeenCalled();
    expect(h.transport.signOut).not.toHaveBeenCalled();
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
  });
  it('signOut clears the account and passport after success', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    const response = deferred<void>();
    h.transport.signOut.mockReturnValue(response.promise);
    const operation = h.store.getState().signOut();
    expect(h.store.getState().session).toEqual(A);
    response.resolve(undefined);
    expect(await operation).toBe(true);
    expect(h.transport.signOut).toHaveBeenCalledTimes(1);
    expect(h.store.getState()).toMatchObject({ session: null, status: 'ready', error: null });
    expect(h.passport.setUser.mock.calls).toEqual([[null]]);
  });
  it('failed signOut retains the old account and exact error kind', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    h.transport.signOut.mockRejectedValue(new AccountTransportError('network'));
    expect(await h.store.getState().signOut()).toBe(false);
    expect(h.store.getState()).toMatchObject({ session: A, error: 'network' });
    expect(h.passport.setUser).not.toHaveBeenCalled();
  });
  it('auth events switch ids, avoid rebinding for token refresh and clear on null', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    expect(h.transport.onSessionChange).toHaveBeenCalledTimes(1);
    const refreshed = { ...A, email: EMAIL, isAnonymous: false };
    h.emit(refreshed);
    expect(h.store.getState().session).toEqual(refreshed);
    expect(h.passport.setUser).not.toHaveBeenCalled();
    h.emit(B);
    expect(h.store.getState().session).toEqual(B);
    expect(h.passport.setUser.mock.calls).toEqual([[B.userId]]);
    h.emit(null);
    expect(h.store.getState().session).toBeNull();
    expect(h.passport.setUser.mock.calls).toEqual([[B.userId], [null]]);
    h.store.getState().dispose();
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });
  it('dispose prevents late auth callbacks and pending signIn from updating passport or listeners', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    const response = deferred<AccountSession>();
    h.transport.signIn.mockReturnValue(response.promise);
    const operation = h.store.getState().signIn(EMAIL, PASSWORD);
    const listener = vi.fn();
    h.store.subscribe(listener);
    h.store.getState().dispose();
    listener.mockClear();
    const before = h.store.getState();
    h.emit(B);
    response.resolve(B);
    await operation;
    expect(h.store.getState()).toEqual(before);
    expect(h.passport.setUser).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('password completion in the account store', () => {
  it('keeps the linked email session and passwordNotSet error after a partial upgrade', async () => {
    const h = harness(A);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    const linked = { ...A, email: EMAIL, isAnonymous: false };
    h.transport.upgrade.mockImplementation(async () => {
      h.emit(linked);
      throw new AccountTransportError('passwordNotSet');
    });
    expect(await h.store.getState().upgrade(EMAIL, PASSWORD)).toBe(false);
    expect(h.store.getState()).toMatchObject({
      session: linked,
      status: 'ready',
      error: 'passwordNotSet',
    });
    expect(h.passport.setUser).not.toHaveBeenCalled();
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
  });

  it.each([true, false])('sets a password with canSwitchAccount = %s', async (canSwitch) => {
    const linked = { ...A, email: EMAIL, isAnonymous: false };
    const h = harness(linked);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    h.canSwitchAccount.mockReturnValue(canSwitch);
    h.store.setState({ error: 'passwordNotSet' });
    const response = deferred<AccountSession>();
    h.transport.setPassword.mockReturnValue(response.promise);
    const operation = h.store.getState().setPassword(PASSWORD);
    expect(h.store.getState()).toMatchObject({ status: 'busy', error: null, session: linked });
    expect(h.transport.setPassword).toHaveBeenCalledExactlyOnceWith(PASSWORD);
    expect(h.canSwitchAccount).not.toHaveBeenCalled();
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
    h.emit(linked);
    response.resolve(linked);
    expect(await operation).toBe(true);
    expect(h.store.getState()).toMatchObject({ status: 'ready', error: null, session: linked });
    expect(h.passport.setUser).not.toHaveBeenCalled();
    expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
  });

  it.each(['network', 'weakPassword', 'noSession', 'rateLimited'] satisfies AccountErrorKind[])(
    'exposes setPassword failure %s',
    async (kind) => {
      const linked = { ...A, email: EMAIL, isAnonymous: false };
      const h = harness(linked);
      await h.store.getState().init();
      h.transport.setPassword.mockRejectedValue(new AccountTransportError(kind));
      expect(await h.store.getState().setPassword(PASSWORD)).toBe(false);
      expect(h.transport.setPassword).toHaveBeenCalledExactlyOnceWith(PASSWORD);
      expect(h.store.getState()).toMatchObject({ status: 'ready', error: kind, session: linked });
      expect(JSON.stringify(h.store.getState())).not.toContain(PASSWORD);
    },
  );

  it('rejects a different user returned by setPassword', async () => {
    const linked = { ...A, email: EMAIL, isAnonymous: false };
    const h = harness(linked);
    await h.store.getState().init();
    h.passport.setUser.mockClear();
    h.transport.setPassword.mockResolvedValue(B);
    expect(await h.store.getState().setPassword(PASSWORD)).toBe(false);
    expect(h.transport.setPassword).toHaveBeenCalledExactlyOnceWith(PASSWORD);
    expect(h.store.getState()).toMatchObject({
      status: 'ready',
      error: 'userChanged',
      session: linked,
    });
    expect(h.passport.setUser).not.toHaveBeenCalled();
  });
});
