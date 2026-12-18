import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import {
  createTandemSession,
  reduceTandem,
  TANDEM_PROTOCOL,
  type BikeShare,
  type TandemAction,
  type TandemCtx,
  type TandemEffect,
  type TandemSession,
  type TandemMessage,
} from '@phuot/shared';
import type { SignalKind as ExistingSignalKind } from './room-transport';

type SignalKind = ExistingSignalKind | 'tandem';
type WithoutId<T> = T extends { id: string } ? Omit<T, 'id'> : T;
type TandemActionInput = WithoutId<TandemAction>;
interface TandemStoreDeps {
  me: string;
  room: {
    sendSignal(kind: SignalKind, data: unknown): Promise<boolean>;
    onSignal(listener: (kind: SignalKind, data: unknown) => void): () => void;
  };
  now(): number;
  newId(): string;
  setInterval(cb: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
  getCtx(): Omit<TandemCtx, 'nowMs'>;
  initial?: TandemSession;
}
interface TandemStoreState {
  session: TandemSession;
  lastBikeState: BikeShare | null;
  directionHint: { dir: string; from: string; atMs: number } | null;
  emotes: { emote: string; from: string; atMs: number }[];
  dispatch(action: TandemActionInput): void;
  notePartnerSnapshot(s: { userId: string; passengerId?: string; tandemEpoch?: number }): void;
  publishBikeState(share: BikeShare): void;
  onEffect(listener: (e: TandemEffect) => void): () => void;
  dispose(): void;
}
type Factory = (deps: TandemStoreDeps) => StoreApi<TandemStoreState>;
function hasFactory(mod: unknown): mod is { createTandemStore: Factory } {
  return (
    typeof mod === 'object' &&
    mod !== null &&
    'createTandemStore' in mod &&
    typeof mod.createTandemStore === 'function'
  );
}
async function factory(): Promise<Factory> {
  // Nonliteral import allows this acceptance suite to typecheck before the module exists.
  const path = './tandem-store';
  const mod: unknown = await import(path);
  if (!hasFactory(mod)) throw new Error('Expected createTandemStore function');
  return mod.createTandemStore;
}
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const share: BikeShare = {
  fuelL: 2,
  bike: { tyre: 80, brake: 81, chain: 82, oil: 83 },
  faults: [],
};
const pos = { segmentId: 'ha-giang', distM: 20, dir: -1 as const, lateralM: -0.2 };
function paired(role: 'driver' | 'passenger' = 'passenger'): TandemSession {
  return {
    ...createTandemSession(A),
    state: {
      kind: 'paired',
      partnerId: B,
      role,
      epoch: 0,
      partnerConnected: true,
      partnerLastSeenMs: 100,
    },
  };
}
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
async function setup(initial?: TandemSession, me = A) {
  const create = await factory();
  let now = 100;
  let ctx: Omit<TandemCtx, 'nowMs'> = { phase: 'lobby', speedMps: 0, busy: false, share, pos };
  const listeners = new Set<(kind: SignalKind, data: unknown) => void>();
  const sendSignal = vi.fn<TandemStoreDeps['room']['sendSignal']>().mockResolvedValue(true);
  const off = vi.fn(() => listeners.clear());
  const onSignal = vi.fn<TandemStoreDeps['room']['onSignal']>((listener) => {
    listeners.add(listener);
    return off;
  });
  const timers: (() => void)[] = [];
  const token = { timer: 1 };
  const setInterval = vi.fn<TandemStoreDeps['setInterval']>((cb) => {
    timers.push(cb);
    return token;
  });
  const clearInterval = vi.fn<TandemStoreDeps['clearInterval']>();
  let id = 0;
  const newId = vi.fn(() => `id-${++id}`);
  const store = create({
    me,
    room: { sendSignal, onSignal },
    now: () => now,
    newId,
    setInterval,
    clearInterval,
    getCtx: () => ctx,
    initial,
  });
  cleanups.push(() => store.getState().dispose());
  return {
    store,
    sendSignal,
    off,
    onSignal,
    setInterval,
    clearInterval,
    token,
    newId,
    at: (value: number) => {
      now = value;
    },
    context: (patch: Partial<typeof ctx>) => {
      ctx = { ...ctx, ...patch };
    },
    receive: (kind: SignalKind, data: unknown) => {
      for (const listener of listeners) listener(kind, data);
    },
    fire: () => {
      const cb = timers[0];
      if (cb === undefined) throw new Error('Missing tick interval');
      cb();
    },
  };
}
function message(body: TandemMessage): TandemMessage {
  return body;
}

describe('T31 client tandem store', () => {
  it('uses the supplied session or creates a solo session for me', async () => {
    const solo = await setup();
    expect(solo.store.getState().session).toEqual(createTandemSession(A));
    expect(solo.store.getState().lastBikeState).toBeNull();
    expect(solo.store.getState().directionHint).toBeNull();
    expect(solo.store.getState().emotes).toEqual([]);
    const initial = paired();
    expect((await setup(initial)).store.getState().session).toEqual(initial);
  });
  it('fills IDs and passes current context/time to the reducer', async () => {
    const h = await setup();
    h.at(900);
    const action = { type: 'invite' as const, to: B, driverId: A };
    const expected = reduceTandem(
      createTandemSession(A),
      { ...action, id: 'id-1' },
      { phase: 'lobby', speedMps: 0, busy: false, share, pos, nowMs: 900 },
    );
    h.store.getState().dispatch(action);
    expect(h.store.getState().session).toEqual(expected.session);
    expect(h.sendSignal.mock.calls).toEqual(expected.send.map((m) => ['tandem', m]));
    expect(h.newId).toHaveBeenCalledTimes(1);
    h.at(1000);
    h.context({ phase: 'riding', busy: true });
    h.store.getState().dispatch({ type: 'tick' });
    expect(h.newId).toHaveBeenCalledTimes(1);
  });
  it('sends swap reply before handover and emits reducer effects to every subscribed listener in order', async () => {
    const initial = paired('driver');
    initial.incoming = { type: 'swap', id: 'swap', peerId: B, atMs: 100 };
    const h = await setup(initial);
    h.context({ phase: 'riding' });
    const one = vi.fn<(e: TandemEffect) => void>();
    const two = vi.fn<(e: TandemEffect) => void>();
    const off = h.store.getState().onEffect(one);
    h.store.getState().onEffect(two);
    const expected = reduceTandem(
      initial,
      { type: 'reply', accept: true, id: 'id-1' },
      { phase: 'riding', speedMps: 0, busy: false, share, pos, nowMs: 100 },
    );
    h.store.getState().dispatch({ type: 'reply', accept: true });
    expect(h.store.getState().session).toEqual(expected.session);
    expect(h.sendSignal.mock.calls).toEqual(expected.send.map((m) => ['tandem', m]));
    expect(expected.send.map((m) => m.type)).toEqual(['swap-reply', 'handover']);
    expect(one.mock.calls).toEqual(expected.effects.map((e) => [e]));
    expect(two.mock.calls).toEqual(one.mock.calls);
    off();
    h.receive('tandem', { v: 1, id: 'e', from: B, type: 'emote', emote: 'wave' });
    expect(one).toHaveBeenCalledTimes(expected.effects.length);
    expect(two).toHaveBeenLastCalledWith({ type: 'emote', emote: 'wave', from: B });
  });
  it('delivers paired then become-passenger effects to all listeners', async () => {
    const initial = createTandemSession(A);
    initial.incoming = { type: 'invite', id: 'invite', peerId: B, driverId: B, atMs: 100 };
    const h = await setup(initial);
    const one = vi.fn();
    const two = vi.fn();
    h.store.getState().onEffect(one);
    h.store.getState().onEffect(two);
    h.store.getState().dispatch({ type: 'reply', accept: true });
    const expected = [
      [{ type: 'paired', partnerId: B, role: 'passenger' }],
      [{ type: 'become-passenger', driverId: B }],
    ];
    expect(one.mock.calls).toEqual(expected);
    expect(two.mock.calls).toEqual(expected);
  });
  it('parses tandem messages, ignores invalid data and other kinds without throwing', async () => {
    const h = await setup();
    const listener = vi.fn();
    h.store.getState().onEffect(listener);
    const invite = message({ v: 1, id: 'invite', from: B, to: A, driverId: B, type: 'invite' });
    for (const invalid of [null, {}, { ...invite, v: 2 }, { ...invite, extra: true }])
      expect(() => h.receive('tandem', invalid)).not.toThrow();
    for (const kind of ['chat', 'photo', 'pose'] as const) h.receive(kind, invite);
    expect(h.store.getState().session).toEqual(createTandemSession(A));
    expect(listener).not.toHaveBeenCalled();
    h.receive('tandem', invite);
    expect(h.store.getState().session.incoming).toEqual({
      type: 'invite',
      id: 'invite',
      peerId: B,
      driverId: B,
      atMs: 100,
    });
    expect(listener).toHaveBeenCalledExactlyOnceWith({ type: 'request', kind: 'invite', from: B });
  });
  it('stores received bike state and uses it for null-share promotion while preserving null position', async () => {
    const h = await setup(paired());
    const effects = vi.fn();
    h.store.getState().onEffect(effects);
    h.receive('tandem', { v: 1, id: 'bike', from: B, to: A, type: 'bike-state', epoch: 0, share });
    expect(h.store.getState().lastBikeState).toEqual(share);
    expect(effects).toHaveBeenLastCalledWith({ type: 'bike-state', share });
    h.at(10101);
    h.fire();
    expect(effects).toHaveBeenLastCalledWith({ type: 'become-driver', share, pos: null });
  });
  it('keeps null share if no bike state was received before promotion', async () => {
    const h = await setup(paired());
    const effects = vi.fn();
    h.store.getState().onEffect(effects);
    h.at(10101);
    h.fire();
    expect(effects).toHaveBeenLastCalledWith({ type: 'become-driver', share: null, pos: null });
  });
  it('stores direction with receive time and keeps only the latest ten emotes', async () => {
    const h = await setup(paired('driver'));
    h.at(300);
    h.receive('tandem', { v: 1, id: 'dir', from: B, to: A, type: 'direction', dir: 'left' });
    expect(h.store.getState().directionHint).toEqual({ dir: 'left', from: B, atMs: 300 });
    for (let i = 0; i < 12; i++) {
      h.at(400 + i);
      h.receive('tandem', {
        v: 1,
        id: `e-${i}`,
        from: B,
        type: 'emote',
        emote: i % 2 ? 'wave' : 'heart',
      });
    }
    expect(h.store.getState().emotes).toEqual(
      Array.from({ length: 10 }, (_, n) => ({
        emote: (n + 2) % 2 ? 'wave' : 'heart',
        from: B,
        atMs: 402 + n,
      })),
    );
  });
  it('ticks every 1000ms and makes dispose stop interval, subscription and queued actions', async () => {
    const h = await setup();
    expect(h.setInterval).toHaveBeenCalledExactlyOnceWith(expect.any(Function), 1000);
    h.store.getState().dispatch({ type: 'invite', to: B, driverId: A });
    h.at(100 + TANDEM_PROTOCOL.requestTtlMs + 1);
    h.fire();
    expect(h.store.getState().session.outgoing).toBeNull();
    const queued = h.onSignal.mock.calls[0]?.[0];
    if (queued === undefined) throw new Error('Missing signal subscription');
    h.store.getState().dispose();
    expect(h.clearInterval).toHaveBeenCalledExactlyOnceWith(h.token);
    expect(h.off).toHaveBeenCalledTimes(1);
    const before = h.store.getState();
    const sends = h.sendSignal.mock.calls.length;
    h.store.getState().dispatch({ type: 'invite', to: B, driverId: A });
    queued('tandem', { v: 1, id: 'e', from: B, type: 'emote', emote: 'wave' });
    h.fire();
    h.store.getState().publishBikeState(share);
    h.store.getState().notePartnerSnapshot({ userId: B, passengerId: A });
    expect(h.store.getState()).toEqual(before);
    expect(h.sendSignal).toHaveBeenCalledTimes(sends);
  });
  it.each([undefined, 4])('maps partner-driving snapshots with epoch %s', async (epoch) => {
    const h = await setup(paired('driver'));
    h.at(200);
    h.store.getState().notePartnerSnapshot({ userId: B, passengerId: A, tandemEpoch: epoch });
    const expected = reduceTandem(
      paired('driver'),
      { type: 'partner-driving', epoch: epoch ?? 0 },
      { nowMs: 200, phase: 'lobby', speedMps: 0, busy: false, share, pos },
    );
    expect(h.store.getState().session).toEqual(expected.session);
  });
  it('only notes the paired partner, treating absence or another passenger as partner-seen', async () => {
    const h = await setup(paired());
    h.at(200);
    h.store.getState().notePartnerSnapshot({ userId: C, passengerId: A, tandemEpoch: 9 });
    expect(h.store.getState().session).toEqual(paired());
    for (const passengerId of [undefined, C]) {
      h.store.getState().notePartnerSnapshot({ userId: B, passengerId, tandemEpoch: 9 });
      expect(h.store.getState().session.state).toEqual({
        ...paired().state,
        partnerLastSeenMs: 200,
      });
    }
    const solo = await setup();
    solo.store.getState().notePartnerSnapshot({ userId: B, passengerId: A });
    expect(solo.store.getState().session).toEqual(createTandemSession(A));
  });
  it.each(['solo', 'passenger'] as const)('does not publish bike state as %s', async (role) => {
    const h = await setup(role === 'solo' ? undefined : paired());
    h.store.getState().publishBikeState(share);
    expect(h.sendSignal).not.toHaveBeenCalled();
    expect(h.newId).not.toHaveBeenCalled();
  });
  it('publishes exact bike-state envelopes at throttle, delta and heartbeat boundaries', async () => {
    const initial = paired('driver');
    if (initial.state.kind !== 'paired') throw new Error('Expected pair');
    initial.state.epoch = 3;
    const h = await setup(initial);
    const publish = (at: number, value: BikeShare) => {
      h.at(at);
      h.store.getState().publishBikeState(value);
    };
    publish(100, share);
    const changed = { ...share, fuelL: 1.9 };
    publish(1099, changed);
    expect(h.sendSignal).toHaveBeenCalledTimes(1);
    publish(1100, changed);
    expect(h.sendSignal).toHaveBeenCalledTimes(2);
    publish(2100, changed);
    publish(6099, changed);
    expect(h.sendSignal).toHaveBeenCalledTimes(2);
    publish(6100, changed);
    expect(h.sendSignal.mock.calls).toEqual(
      [share, changed, changed].map((s, i) => [
        'tandem',
        { v: 1, id: `id-${i + 1}`, from: A, to: B, type: 'bike-state', epoch: 3, share: s },
      ]),
    );
    expect(h.newId).toHaveBeenCalledTimes(3);
  });
  it.each(['false', 'reject'] as const)(
    'keeps session updates when sendSignal returns %s',
    async (failure) => {
      const h = await setup();
      if (failure === 'false') h.sendSignal.mockResolvedValue(false);
      else h.sendSignal.mockRejectedValue(new Error('offline'));
      expect(() =>
        h.store.getState().dispatch({ type: 'invite', to: B, driverId: A }),
      ).not.toThrow();
      await Promise.resolve();
      await Promise.resolve();
      expect(h.store.getState().session.outgoing).toEqual({
        type: 'invite',
        id: 'id-1',
        peerId: B,
        driverId: A,
        atMs: 100,
      });
    },
  );
  it('connects two stores: lobby invitation, stopped swap, driver dismount transfers bike and position', async () => {
    const a = await setup();
    const b = await setup(undefined, B);
    // Deliver immediately: catches sending before local state is committed.
    a.sendSignal.mockImplementation(async (kind, data) => {
      b.receive(kind, data);
      return true;
    });
    b.sendSignal.mockImplementation(async (kind, data) => {
      a.receive(kind, data);
      return true;
    });
    a.store.getState().dispatch({ type: 'invite', to: B, driverId: A });
    b.store.getState().dispatch({ type: 'reply', accept: true });
    expect(a.store.getState().session.state).toMatchObject({
      kind: 'paired',
      partnerId: B,
      role: 'driver',
      epoch: 0,
    });
    expect(b.store.getState().session.state).toMatchObject({
      kind: 'paired',
      partnerId: A,
      role: 'passenger',
      epoch: 0,
    });
    a.context({ phase: 'riding' });
    b.context({ phase: 'riding' });
    a.store.getState().dispatch({ type: 'request-swap' });
    b.store.getState().dispatch({ type: 'reply', accept: true });
    expect(a.store.getState().session.state).toMatchObject({
      kind: 'paired',
      role: 'passenger',
      epoch: 1,
    });
    expect(b.store.getState().session.state).toMatchObject({
      kind: 'paired',
      role: 'driver',
      epoch: 1,
    });
    const effects = vi.fn();
    a.store.getState().onEffect(effects);
    b.store.getState().dispatch({ type: 'dismount' });
    expect(a.store.getState().session.state).toEqual({ kind: 'solo', status: 'riding' });
    expect(b.store.getState().session.state).toEqual({ kind: 'stranded', status: 'walking' });
    expect(effects).toHaveBeenCalledExactlyOnceWith({ type: 'become-driver', share, pos });
  });
});
