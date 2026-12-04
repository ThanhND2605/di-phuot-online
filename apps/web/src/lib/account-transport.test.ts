import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountTransportError, type AccountErrorKind } from './account-transport';
import { RoomTransportError } from '../net/room-transport';
import {
  createSupabaseAccountTransport,
  createSupabaseRoomTransport,
  mapAuthError,
  type SupabaseAuthLike,
  type SupabaseUserLike,
  type AuthErrorLike,
  type SupabaseRoomClient,
} from './supabase';

const user: SupabaseUserLike = { id: '00000000-0000-4000-8000-000000000001', is_anonymous: true };
const email = 'rider@example.com';
const password = ' pass word ';
const upgraded = { ...user, email, is_anonymous: false };
function fakeAuth() {
  const unsubscribe = vi.fn();
  let callback: Parameters<SupabaseAuthLike['onAuthStateChange']>[0] = () => {};
  const auth = {
    getSession: vi
      .fn<SupabaseAuthLike['getSession']>()
      .mockResolvedValue({ data: { session: { user } }, error: null }),
    signInAnonymously: vi
      .fn<SupabaseAuthLike['signInAnonymously']>()
      .mockResolvedValue({ data: { user }, error: null }),
    updateUser: vi
      .fn<SupabaseAuthLike['updateUser']>()
      .mockResolvedValue({ data: { user: upgraded }, error: null }),
    signInWithPassword: vi
      .fn<SupabaseAuthLike['signInWithPassword']>()
      .mockResolvedValue({ data: { user: upgraded }, error: null }),
    signOut: vi.fn<SupabaseAuthLike['signOut']>().mockResolvedValue({ error: null }),
    onAuthStateChange: vi.fn<SupabaseAuthLike['onAuthStateChange']>((cb) => {
      callback = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
  } satisfies SupabaseAuthLike;
  return {
    auth,
    unsubscribe,
    emit: (session: { user: SupabaseUserLike } | null) => callback('SIGNED_IN', session),
  };
}
function roomWith(auth: SupabaseAuthLike) {
  return createSupabaseRoomTransport({
    auth,
    rpc: vi.fn<SupabaseRoomClient['rpc']>(),
    channel: vi.fn<SupabaseRoomClient['channel']>(),
    removeChannel: vi.fn<SupabaseRoomClient['removeChannel']>(),
  });
}
async function accountFailure(work: () => unknown, kind: AccountErrorKind) {
  let caught: unknown;
  try {
    await work();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AccountTransportError);
  expect(caught).toMatchObject({ kind });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('account sessions', () => {
  it('reuses a session without creating an anonymous user', async () => {
    const { auth } = fakeAuth();
    expect(await createSupabaseAccountTransport(auth).ensureSession()).toEqual({
      userId: user.id,
      email: null,
      isAnonymous: true,
    });
    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });
  it('creates exactly one anonymous user only after an empty session read', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    auth.signInAnonymously.mockImplementation(async () => {
      expect(auth.getSession).toHaveBeenCalledTimes(1);
      return { data: { user }, error: null };
    });
    expect(await createSupabaseAccountTransport(auth).ensureSession()).toEqual({
      userId: user.id,
      email: null,
      isAnonymous: true,
    });
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
  it('shares a single flight by auth object across account instances and the room, then reads again', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    let release: (
      result: Awaited<ReturnType<SupabaseAuthLike['signInAnonymously']>>,
    ) => void = () => {
      throw new Error('anonymous call not started');
    };
    auth.signInAnonymously.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = createSupabaseAccountTransport(auth);
    const second = createSupabaseAccountTransport(auth);
    const pending = Promise.all([
      first.ensureSession(),
      second.ensureSession(),
      first.ensureSession(),
      roomWith(auth).signIn(),
    ]);
    // Flush the async session reads while keeping anonymous sign-in unresolved.
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
    auth.getSession.mockResolvedValue({ data: { session: { user } }, error: null });
    release({ data: { user }, error: null });
    const results = await pending;
    expect(results.slice(0, 3)).toEqual(
      Array.from({ length: 3 }, () => ({ userId: user.id, email: null, isAnonymous: true })),
    );
    expect(results[3]).toBe(user.id);
    const reads = auth.getSession.mock.calls.length;
    await first.ensureSession();
    expect(auth.getSession).toHaveBeenCalledTimes(reads + 1);
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
  it.each(['error', 'reject', 'timeout'] as const)(
    'session %s never creates a replacement guest; room preserves its existing error code',
    async (mode) => {
      vi.useFakeTimers();
      const { auth } = fakeAuth();
      if (mode === 'error')
        auth.getSession.mockResolvedValue({
          data: { session: null },
          error: new Error('refresh failed'),
        });
      if (mode === 'reject') auth.getSession.mockRejectedValue(new TypeError('offline'));
      if (mode === 'timeout') auth.getSession.mockImplementation(() => new Promise(() => {}));
      const transport = createSupabaseAccountTransport(auth);
      const checks = [
        accountFailure(() => transport.ensureSession(), 'network'),
        accountFailure(() => transport.currentSession(), 'network'),
      ];
      const roomCheck = roomWith(auth)
        .signIn()
        .then(
          () => {
            throw new Error('room sign-in should fail');
          },
          (error: unknown) => {
            expect(error).toBeInstanceOf(RoomTransportError);
            expect(error).toMatchObject({ code: mode === 'timeout' ? 'network' : 'auth' });
          },
        );
      if (mode === 'timeout') await vi.advanceTimersByTimeAsync(10_000);
      await Promise.all([...checks, roomCheck]);
      expect(auth.signInAnonymously).not.toHaveBeenCalled();
    },
  );
  it.each([
    { message: 'limited', status: 429 },
    { message: 'limited', code: 'over_request_rate_limit' },
  ])('maps anonymous throttling %j', async (error) => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    auth.signInAnonymously.mockResolvedValue({ data: { user: null }, error });
    await accountFailure(() => createSupabaseAccountTransport(auth).ensureSession(), 'rateLimited');
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
  it('maps rejected anonymous sign-in to network', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    auth.signInAnonymously.mockRejectedValue(new TypeError('offline'));
    await accountFailure(() => createSupabaseAccountTransport(auth).ensureSession(), 'network');
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
  it('currentSession only reads, returning null for absence', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await createSupabaseAccountTransport(auth).currentSession()).toBeNull();
    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });
  it.each([undefined, '', null])(
    'normalizes email %s and missing anonymous flag',
    async (emptyEmail) => {
      const { auth } = fakeAuth();
      auth.getSession.mockResolvedValue({
        data: { session: { user: { id: user.id, email: emptyEmail } } },
        error: null,
      });
      expect(await createSupabaseAccountTransport(auth).currentSession()).toEqual({
        userId: user.id,
        email: null,
        isAnonymous: false,
      });
      expect(auth.signInAnonymously).not.toHaveBeenCalled();
    },
  );
});

describe('account upgrade', () => {
  it('requires an existing session', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    await accountFailure(
      () => createSupabaseAccountTransport(auth).upgrade(email, password),
      'noSession',
    );
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it('links trimmed email before setting the unchanged password on the same user', async () => {
    const { auth } = fakeAuth();
    auth.updateUser.mockImplementation(async (attrs) => {
      if ('password' in attrs) expect(auth.updateUser.mock.calls[0]).toEqual([{ email }]);
      return { data: { user: upgraded }, error: null };
    });
    expect(await createSupabaseAccountTransport(auth).upgrade(` ${email} `, password)).toEqual({
      userId: user.id,
      email,
      isAnonymous: false,
    });
    expect(auth.updateUser.mock.calls).toEqual([[{ email }], [{ password }]]);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it.each(['email', 'password'] as const)('rejects a changed id at the %s step', async (step) => {
    const { auth } = fakeAuth();
    const changed = {
      data: { user: { ...upgraded, id: '00000000-0000-4000-8000-000000000002' } },
      error: null,
    };
    if (step === 'password')
      auth.updateUser.mockResolvedValueOnce({ data: { user: upgraded }, error: null });
    auth.updateUser.mockResolvedValueOnce(changed);
    await accountFailure(
      () => createSupabaseAccountTransport(auth).upgrade(email, password),
      'userChanged',
    );
    expect(auth.updateUser).toHaveBeenCalledTimes(step === 'email' ? 1 : 2);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it.each([
    ['email_exists', 'emailTaken'],
    ['user_already_exists', 'emailTaken'],
    ['identity_already_exists', 'emailTaken'],
    ['email_address_invalid', 'invalidEmail'],
  ] satisfies [string, AccountErrorKind][])(
    'maps email step %s to %s without setting password or signing out',
    async (code, kind) => {
      const { auth } = fakeAuth();
      auth.updateUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'opaque', code },
      });
      await accountFailure(
        () => createSupabaseAccountTransport(auth).upgrade(email, password),
        kind,
      );
      expect(auth.updateUser.mock.calls).toEqual([[{ email }]]);
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(auth.signInAnonymously).not.toHaveBeenCalled();
    },
  );
  it('retries only password after a partially successful upgrade', async () => {
    const { auth } = fakeAuth();
    auth.updateUser
      .mockResolvedValueOnce({ data: { user: upgraded }, error: null })
      .mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'weak', code: 'weak_password' },
      });
    const transport = createSupabaseAccountTransport(auth);
    await accountFailure(() => transport.upgrade(email, password), 'weakPassword');
    expect(auth.updateUser.mock.calls).toEqual([[{ email }], [{ password }]]);
    auth.getSession.mockResolvedValue({ data: { session: { user: upgraded } }, error: null });
    expect(await transport.upgrade(` ${email} `, password)).toEqual({
      userId: user.id,
      email,
      isAnonymous: false,
    });
    expect(auth.updateUser.mock.calls).toEqual([[{ email }], [{ password }], [{ password }]]);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it.each([
    ['   ', password, 'invalidEmail'],
    [email, '', 'weakPassword'],
  ] satisfies [string, string, AccountErrorKind][])(
    'rejects invalid input before SDK calls',
    async (inputEmail, inputPassword, kind) => {
      const { auth } = fakeAuth();
      await accountFailure(
        () => createSupabaseAccountTransport(auth).upgrade(inputEmail, inputPassword),
        kind,
      );
      for (const method of Object.values(auth)) expect(method).not.toHaveBeenCalled();
    },
  );
});

describe('account login and lifecycle', () => {
  it('signs in with trimmed email and untouched password', async () => {
    const { auth } = fakeAuth();
    expect(await createSupabaseAccountTransport(auth).signIn(` ${email} `, password)).toEqual({
      userId: user.id,
      email,
      isAnonymous: false,
    });
    expect(auth.signInWithPassword.mock.calls).toEqual([[{ email, password }]]);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it.each([
    [{ message: 'bad', code: 'invalid_credentials' }, 'invalidCredentials'],
    [{ message: 'unconfirmed', code: 'email_not_confirmed' }, 'emailNotConfirmed'],
    [{ message: 'limited', status: 429 }, 'rateLimited'],
    [null, 'network'],
  ] satisfies [AuthErrorLike | null, AccountErrorKind][])(
    'login failure %j retains session',
    async (error, kind) => {
      const { auth } = fakeAuth();
      if (error) auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error });
      else auth.signInWithPassword.mockRejectedValue(new TypeError('offline'));
      await accountFailure(
        () => createSupabaseAccountTransport(auth).signIn(` ${email} `, password),
        kind,
      );
      expect(auth.signInWithPassword.mock.calls).toEqual([[{ email, password }]]);
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(auth.signInAnonymously).not.toHaveBeenCalled();
    },
  );
  it('signs out locally', async () => {
    const { auth } = fakeAuth();
    await createSupabaseAccountTransport(auth).signOut();
    expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]]);
  });
  it.each([
    [{ message: 'limited', status: 429 }, 'rateLimited'],
    [{ message: 'opaque', code: 'new_error' }, 'unknown'],
  ] satisfies [AuthErrorLike, AccountErrorKind][])(
    'maps sign-out error %j',
    async (error, kind) => {
      const { auth } = fakeAuth();
      auth.signOut.mockResolvedValue({ error });
      await accountFailure(() => createSupabaseAccountTransport(auth).signOut(), kind);
      expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]]);
    },
  );
  it('maps session events and unsubscribes', () => {
    const f = fakeAuth();
    const listener = vi.fn();
    const stop = createSupabaseAccountTransport(f.auth).onSessionChange(listener);
    f.emit({ user });
    f.emit({ user: upgraded });
    f.emit(null);
    expect(listener.mock.calls).toEqual([
      [{ userId: user.id, email: null, isAnonymous: true }],
      [{ userId: user.id, email, isAnonymous: false }],
      [null],
    ]);
    stop();
    expect(f.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
  });
  it.each([
    'currentSession',
    'ensureSession',
    'upgrade',
    'signIn',
    'signOut',
    'onSessionChange',
  ] as const)('missing configuration rejects %s', async (method) => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    await accountFailure(() => {
      const t = createSupabaseAccountTransport();
      if (method === 'upgrade' || method === 'signIn') return t[method](email, password);
      if (method === 'onSessionChange') return t.onSessionChange(vi.fn());
      return t[method]();
    }, 'unconfigured');
  });
});

describe('mapAuthError', () => {
  it.each([
    [{ code: 'email_exists' }, 'emailTaken'],
    [{ code: 'user_already_exists' }, 'emailTaken'],
    [{ code: 'identity_already_exists' }, 'emailTaken'],
    [{ code: 'email_address_invalid' }, 'invalidEmail'],
    [{ code: 'weak_password' }, 'weakPassword'],
    [{ code: 'invalid_credentials' }, 'invalidCredentials'],
    [{ code: 'email_not_confirmed' }, 'emailNotConfirmed'],
    [{ code: 'over_request_rate_limit' }, 'rateLimited'],
    [{ status: 429 }, 'rateLimited'],
    [{ name: 'AuthRetryableFetchError' }, 'network'],
    [{ status: 0 }, 'network'],
    [{ code: 'future_code' }, 'unknown'],
  ] satisfies [Omit<AuthErrorLike, 'message'>, AccountErrorKind][])(
    'maps %j to %s',
    (error, kind) => {
      expect(mapAuthError({ message: 'opaque SDK message', ...error })).toBe(kind);
    },
  );
});

describe('password completion after linking email', () => {
  it.each(['reject', 'error', 'timeout'] as const)(
    'reports passwordNotSet after email succeeds and password fails: %s',
    async (mode) => {
      const { auth } = fakeAuth();
      auth.updateUser.mockResolvedValueOnce({ data: { user: upgraded }, error: null });
      if (mode === 'reject') auth.updateUser.mockRejectedValueOnce(new TypeError('offline'));
      if (mode === 'error')
        auth.updateUser.mockResolvedValueOnce({
          data: { user: null },
          error: { message: 'offline', name: 'AuthRetryableFetchError' },
        });
      if (mode === 'timeout') {
        vi.useFakeTimers();
        auth.updateUser.mockImplementationOnce(() => new Promise(() => {}));
      }
      const check = accountFailure(
        () => createSupabaseAccountTransport(auth).upgrade(email, password),
        'passwordNotSet',
      );
      if (mode === 'timeout') await vi.advanceTimersByTimeAsync(10_000);
      await check;
      expect(auth.updateUser.mock.calls).toEqual([[{ email }], [{ password }]]);
    },
  );

  it('preserves network errors when the email step is skipped', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: { user: upgraded } }, error: null });
    auth.updateUser.mockRejectedValue(new TypeError('offline'));
    await accountFailure(
      () => createSupabaseAccountTransport(auth).upgrade(email, password),
      'network',
    );
    expect(auth.updateUser.mock.calls).toEqual([[{ password }]]);
  });
});

describe('setting a password while signed in', () => {
  it('updates only the unchanged password and returns the same email identity', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: { user: upgraded } }, error: null });
    expect(await createSupabaseAccountTransport(auth).setPassword(password)).toEqual({
      userId: user.id,
      email,
      isAnonymous: false,
    });
    expect(auth.getSession).toHaveBeenCalledExactlyOnceWith();
    expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password });
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it.each([null, user])('requires a session with an email: %j', async (current) => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({
      data: { session: current ? { user: current } : null },
      error: null,
    });
    await accountFailure(
      () => createSupabaseAccountTransport(auth).setPassword(password),
      'noSession',
    );
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('rejects a changed identity', async () => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: { user: upgraded } }, error: null });
    auth.updateUser.mockResolvedValue({
      data: { user: { ...upgraded, id: 'another-user' } },
      error: null,
    });
    await accountFailure(
      () => createSupabaseAccountTransport(auth).setPassword(password),
      'userChanged',
    );
    expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password });
  });

  it('rejects an empty password before calling the SDK', async () => {
    const { auth } = fakeAuth();
    await accountFailure(
      () => createSupabaseAccountTransport(auth).setPassword(''),
      'weakPassword',
    );
    for (const method of Object.values(auth)) expect(method).not.toHaveBeenCalled();
  });

  it.each([
    ['reject', 'network'],
    ['sync', 'network'],
    ['read', 'network'],
    ['weak_password', 'weakPassword'],
  ] satisfies [string, AccountErrorKind][])('maps %s failures to %s', async (mode, kind) => {
    const { auth } = fakeAuth();
    auth.getSession.mockResolvedValue({ data: { session: { user: upgraded } }, error: null });
    if (mode === 'reject') auth.updateUser.mockRejectedValue(new TypeError('offline'));
    else if (mode === 'sync')
      auth.updateUser.mockImplementation(() => {
        throw new TypeError('offline');
      });
    else if (mode === 'read') auth.getSession.mockRejectedValue(new TypeError('offline'));
    else
      auth.updateUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'weak', code: mode },
      });
    await accountFailure(() => createSupabaseAccountTransport(auth).setPassword(password), kind);
    if (mode === 'read') expect(auth.updateUser).not.toHaveBeenCalled();
    else expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password });
  });
});
