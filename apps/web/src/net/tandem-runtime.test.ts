import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { difficulties } from '@phuot/content';
import {
  bikeShareOf,
  createInitialState,
  createTandemSession,
  parseTandemMessage,
  resolveRejoin,
  tandemFromSave,
  type NetRideState,
  type RideMotion,
  type RideSnapshot,
  type TandemCtx,
  type TandemRole,
  type TandemSave,
  type TandemSession,
  type TandemState,
} from '@phuot/shared';
import type { SimSession } from '../ride/sim-session';
import type { TandemBridge } from './group-ride-sync';
import { GroupRideSync } from './group-ride-sync';
import { createTandemStore, type TandemStoreState } from './tandem-store';
import { createRoomStore } from './room-store';
import type { RoomHandlers, RoomTransport, SignalKind } from './room-transport';

// The constructor contract has no room argument: runtime uses the shared room-client.
const roomRef = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createRoomStore> | undefined,
}));
vi.mock('./room-client', () => ({ getRoomStore: () => roomRef.current }));

type SimLike = Pick<
  SimSession,
  | 'state'
  | 'paused'
  | 'tandemRole'
  | 'setTandem'
  | 'applyTandemEffect'
  | 'partnerCrashed'
  | 'supportReady'
  | 'callSupport'
  | 'rentBikeHere'
  | 'restoredTandem'
> & { ride: NetRideState };
interface Runtime {
  attach(): void;
  detach(): void;
  frame(): RideMotion | null;
  callSupport(): ReturnType<SimSession['callSupport']>;
  rentHere(bikeId: string): ReturnType<SimSession['rentBikeHere']>;
  shareBikeChoice(bikeId: string): void;
  readonly pairBikeId: string | undefined;
  onPairBike(listener: (bikeId: string) => void): () => void;
  restoreTandem(saved: TandemSave | undefined, nowMs: number): TandemSession;
}
interface RuntimeModule {
  tandemBridge(store: StoreApi<TandemStoreState>): TandemBridge;
  tandemCtx(sim: SimLike, phase: 'lobby' | 'riding'): Omit<TandemCtx, 'nowMs'>;
  TandemRuntime: new (deps: {
    me: string;
    store: StoreApi<TandemStoreState>;
    sync: Pick<GroupRideSync, 'motionOf'>;
    sim: SimLike;
    now(): number;
  }) => Runtime;
  pairRentalShareVnd(rentalVnd: number, role: TandemRole): number;
}
function isRuntimeModule(value: unknown): value is RuntimeModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    'tandemBridge' in value &&
    typeof value.tandemBridge === 'function' &&
    'tandemCtx' in value &&
    typeof value.tandemCtx === 'function' &&
    'TandemRuntime' in value &&
    typeof value.TandemRuntime === 'function' &&
    'pairRentalShareVnd' in value &&
    typeof value.pairRentalShareVnd === 'function'
  );
}
async function api() {
  const path = './tandem-runtime';
  const value: unknown = await import(path);
  if (!isRuntimeModule(value)) throw new Error('Missing T31 D4a-2 tandem-runtime exports');
  return value;
}
const me = '11111111-1111-4111-8111-111111111111';
const partner = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
const paired = (role: TandemRole): TandemState => ({
  kind: 'paired',
  role,
  partnerId: partner,
  epoch: 3,
  partnerConnected: true,
  partnerLastSeenMs: 1000,
});
const position: NetRideState = {
  segmentId: 'main',
  distM: 123,
  dir: -1,
  lateralM: 0.4,
  speedMps: 7,
  leanRad: 0.1,
  odometerM: 456,
};
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  roomRef.current = undefined;
  vi.restoreAllMocks();
});
async function setup(initial: TandemState = paired('passenger')) {
  const module = await api();
  let now = 1000;
  const handlers: RoomHandlers[] = [];
  const transport: RoomTransport = {
    signIn: async () => me,
    createRoom: async () => ({
      code: 'ABC234',
      hostId: me,
      difficultyId: 'real',
      seed: 1,
      status: 'lobby',
    }),
    getRoom: async () => null,
    startRoom: async () => ({
      code: 'ABC234',
      hostId: me,
      difficultyId: 'real',
      seed: 1,
      status: 'riding',
    }),
    joinChannel: async (_code, _member, listener) => {
      handlers.push(listener);
      return { leave: async () => {}, sendStart: async () => {}, sendSignal: async () => {} };
    },
  };
  const room = createRoomStore(transport, () => now);
  roomRef.current = room;
  await room.getState().create('Minh', 'real');
  const channel = handlers[0];
  if (!channel) throw new Error('Expected joined room');
  channel.onMembers(
    [me, partner, other].map((userId) => ({
      userId,
      nickname: userId,
      joinedAt: 0,
      isHost: userId === me,
    })),
  );
  const signals = new Set<(kind: SignalKind, data: unknown) => void>();
  const sendSignal = vi.spyOn(room.getState(), 'sendSignal').mockResolvedValue(true);
  const originalOnSignal = room.getState().onSignal;
  room.setState({
    onSignal: (listener) => {
      signals.add(listener);
      const unsubscribe = originalOnSignal(listener);
      return () => {
        signals.delete(listener);
        unsubscribe();
      };
    },
  });
  const store = createTandemStore({
    me,
    room: room.getState(),
    now: () => now,
    newId: () => 'fixture-id',
    setInterval: () => 0,
    clearInterval: () => {},
    getCtx: () => ({ phase: 'riding', speedMps: 0, busy: false, share: null, pos: null }),
    initial: { ...createTandemSession(me), state: initial },
  });
  cleanups.push(
    () => store.getState().dispose(),
    () => {
      void room.getState().leave();
    },
  );
  const sim = {
    state: createInitialState(difficulties.real, 1, 0),
    paused: false,
    get tandemRole() {
      const state = store.getState().session.state;
      return state.kind === 'paired' ? state.role : state.kind === 'stranded' ? 'walker' : 'solo';
    },
    ride: { ...position },
    restoredTandem: undefined,
    supportReady: Boolean(false),
    setTandem: vi.fn<SimSession['setTandem']>(),
    applyTandemEffect: vi.fn<SimSession['applyTandemEffect']>(),
    partnerCrashed: vi.fn<SimSession['partnerCrashed']>(),
    callSupport: vi.fn<SimSession['callSupport']>().mockReturnValue({ status: 'unavailable' }),
    rentBikeHere: vi.fn<SimSession['rentBikeHere']>().mockReturnValue('unavailable'),
  } satisfies SimLike;
  const sync = new GroupRideSync(room, me, () => now, module.tandemBridge(store));
  cleanups.push(() => sync.dispose());
  const runtime = new module.TandemRuntime({ me, store, sync, sim, now: () => now });
  runtime.attach();
  cleanups.push(() => runtime.detach());
  return {
    module,
    runtime,
    store,
    sim,
    sync,
    sendSignal,
    signals,
    at: (value: number) => {
      now = value;
    },
    state: (state: TandemState) =>
      store.setState({ session: { ...store.getState().session, state } }),
    signal: (data: unknown, kind: SignalKind = 'tandem') => channel.onSignal?.(kind, data),
    snapshot: (
      seq: number,
      activity: RideSnapshot['activity'] = 'riding',
      userId = partner,
      extra: Partial<RideSnapshot> = {},
    ) => {
      // RideSnapshotSchema is strict and carries no odometer.
      const { segmentId, distM, dir, lateralM, speedMps, leanRad } = position;
      const motion = { segmentId, distM, dir, lateralM, speedMps, leanRad };
      channel.onRide?.({ ...motion, userId, seq, activity, ...extra });
    },
  };
}

describe('T31 D4a tandem runtime acceptance', () => {
  it('bridge reads live roles/epoch and delegates snapshots to the store', async () => {
    const h = await setup(paired('driver'));
    const bridge = h.module.tandemBridge(h.store);
    expect(bridge.snapshotFields()).toEqual({ passengerId: partner, tandemEpoch: 3 });
    expect(bridge.isPassenger()).toBe(false);
    h.state(paired('passenger'));
    expect(bridge.snapshotFields()).toEqual({ tandemEpoch: 3 });
    expect(bridge.isPassenger()).toBe(true);
    const note = vi.spyOn(h.store.getState(), 'notePartnerSnapshot');
    const snapshot = { userId: partner, passengerId: me, tandemEpoch: 4 };
    bridge.onSnapshot(snapshot);
    expect(note).toHaveBeenCalledExactlyOnceWith(snapshot);
    for (const state of [
      { kind: 'solo', status: 'riding' },
      { kind: 'stranded', status: 'walking' },
    ] as const) {
      h.state(state);
      expect(bridge.snapshotFields()).toEqual({});
      expect(bridge.isPassenger()).toBe(false);
    }
  });
  it.each(['solo', 'driver', 'passenger', 'walker'] as const)(
    'context for %s uses current speed, pause and bike ownership',
    async (role) => {
      const { tandemCtx } = await api();
      const h = await setup();
      const sim: SimLike = { ...h.sim, tandemRole: role, paused: true };
      const owns = role === 'solo' || role === 'driver';
      for (const phase of ['lobby', 'riding'] as const) {
        expect(tandemCtx(sim, phase)).toEqual({
          phase,
          speedMps: 7,
          busy: true,
          share: owns ? bikeShareOf(sim.state) : null,
          pos: owns ? { segmentId: 'main', distM: 123, dir: -1, lateralM: 0.4 } : null,
        });
      }
      sim.ride.speedMps = 0;
      expect(tandemCtx({ ...sim, paused: false }, 'riding')).toMatchObject({
        speedMps: 0,
        busy: false,
      });
    },
  );
  it('knows the bike of the driver from its state messages, and forgets it after the ride', async () => {
    const h = await setup();
    expect(h.runtime.pairBikeId).toBeUndefined();
    const message = {
      v: 1,
      id: 'bike-state',
      from: partner,
      to: me,
      type: 'bike-state',
      epoch: 3,
      share: bikeShareOf(h.sim.state),
      bikeId: 'exciter',
    };
    h.signal(message);
    h.runtime.frame();
    expect(h.runtime.pairBikeId).toBe('exciter');
    // Older versions send no name; the bike under the passenger did not change.
    h.signal({ ...message, id: 'bike-state-2', bikeId: undefined });
    expect(h.runtime.pairBikeId).toBe('exciter');

    h.state(paired('driver'));
    h.runtime.frame();
    h.state(paired('passenger'));
    expect(h.runtime.pairBikeId).toBeUndefined();
  });
  it('attach binds live state/publication and effects; detach removes subscriptions', async () => {
    const h = await setup(paired('driver'));
    const binding = h.sim.setTandem.mock.calls[0]?.[0];
    if (!binding) throw new Error('Expected setTandem binding');
    expect(binding.state()).toEqual(paired('driver'));
    const share = bikeShareOf(h.sim.state);
    const publish = vi.spyOn(h.store.getState(), 'publishBikeState');
    binding.publishBikeState(share);
    expect(publish).toHaveBeenCalledExactlyOnceWith(share);
    h.state(paired('passenger'));
    expect(binding.state()).toEqual(paired('passenger'));
    const message = {
      v: 1,
      id: 'bike-state',
      from: partner,
      to: me,
      type: 'bike-state',
      epoch: 3,
      share,
    };
    h.signal(message);
    expect(h.sim.applyTandemEffect).toHaveBeenCalledExactlyOnceWith({ type: 'bike-state', share });
    h.runtime.detach();
    expect(h.sim.setTandem).toHaveBeenLastCalledWith(undefined);
    h.signal(message);
    expect(h.sim.applyTandemEffect).toHaveBeenCalledTimes(1);
  });
  it('forwards a real handover effect with the complete bike and position to SimSession', async () => {
    const h = await setup();
    const share = bikeShareOf(h.sim.state);
    const pos = { segmentId: 'main', distM: 321, dir: -1 as const, lateralM: 0.5 };
    h.signal({
      v: 1,
      id: 'handover',
      from: partner,
      to: me,
      type: 'handover',
      epoch: 4,
      share,
      pos,
    });
    expect(h.sim.applyTandemEffect).toHaveBeenCalledExactlyOnceWith({
      type: 'become-driver',
      share,
      pos,
    });
    expect(h.store.getState().session.state).toMatchObject({
      kind: 'paired',
      role: 'driver',
      epoch: 4,
    });
  });
  it('frame follows motionOf only while passenger, including a missing driver track', async () => {
    const h = await setup();
    const motion = vi.spyOn(h.sync, 'motionOf');
    expect(h.runtime.frame()).toBeNull();
    expect(motion).toHaveBeenLastCalledWith(partner);
    h.snapshot(1);
    h.at(1300);
    expect(h.runtime.frame()).toEqual(h.sync.motionOf(partner));
    expect(h.runtime.frame()).not.toBeNull();
    for (const state of [
      paired('driver'),
      { kind: 'solo', status: 'riding' },
      { kind: 'stranded', status: 'walking' },
    ] satisfies TandemState[]) {
      h.state(state);
      motion.mockClear();
      expect(h.runtime.frame()).toBeNull();
      expect(motion).not.toHaveBeenCalled();
    }
  });
  it('applies each fresh partner crash transition once without draining HUD events', async () => {
    const h = await setup();
    const drain = vi.spyOn(h.sync, 'drainFriendEvents');
    h.snapshot(1);
    h.runtime.frame();
    h.snapshot(3, 'crash', partner, { crashTier: 'heavy' });
    h.runtime.frame();
    h.runtime.frame();
    h.snapshot(3, 'crash', partner, { crashTier: 'heavy' });
    h.snapshot(2, 'riding');
    h.snapshot(2, 'crash', partner, { crashTier: 'light' });
    h.snapshot(4, 'crash', partner, { crashTier: 'light' });
    h.runtime.frame();
    expect(h.sim.partnerCrashed).toHaveBeenCalledExactlyOnceWith('heavy');
    expect(drain).not.toHaveBeenCalled();
    expect(h.sync.drainFriendEvents()).toEqual([
      { userId: partner, nickname: partner, activity: 'crash', crashTier: 'heavy' },
    ]);
    h.snapshot(5);
    h.runtime.frame();
    h.snapshot(6, 'crash', partner, { crashTier: 'light' });
    h.runtime.frame();
    expect(h.sim.partnerCrashed).toHaveBeenNthCalledWith(2, 'light');
    expect(h.sim.partnerCrashed).toHaveBeenCalledTimes(2);
  });
  it('ignores initial crash presence, other riders and crashes while not passenger', async () => {
    const h = await setup();
    h.snapshot(1, 'crash', partner, { crashTier: 'light' });
    h.runtime.frame();
    h.snapshot(1, 'riding', other);
    h.snapshot(2, 'crash', other, { crashTier: 'heavy' });
    h.runtime.frame();
    h.state(paired('driver'));
    h.snapshot(2);
    h.snapshot(3, 'crash', partner, { crashTier: 'heavy' });
    h.runtime.frame();
    expect(h.sim.partnerCrashed).not.toHaveBeenCalled();
  });
  it('support arrival dispatches once only when waiting and ready', async () => {
    const h = await setup({ kind: 'stranded', status: 'waiting-support' });
    const dispatch = vi.spyOn(h.store.getState(), 'dispatch');
    h.runtime.frame();
    expect(dispatch).not.toHaveBeenCalled();
    h.sim.supportReady = true;
    h.runtime.frame();
    h.runtime.frame();
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'support-arrived' });
    expect(h.store.getState().session.state).toEqual({ kind: 'stranded', status: 'support-ride' });
    h.state({ kind: 'stranded', status: 'walking' });
    h.runtime.frame();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
  it.each(['unavailable', 'insufficientFunds', 'success'] as const)(
    'support and rental preserve %s and dispatch only after success',
    async (status) => {
      const h = await setup({ kind: 'stranded', status: 'walking' });
      const result: ReturnType<SimSession['callSupport']> =
        status === 'success'
          ? { status, fareVnd: 30000, waitMin: 12, rentalId: 'ha-giang' }
          : { status };
      h.sim.callSupport.mockImplementation(() => {
        expect(h.store.getState().session.state).toEqual({ kind: 'stranded', status: 'walking' });
        return result;
      });
      const dispatch = vi.spyOn(h.store.getState(), 'dispatch');
      expect(h.runtime.callSupport()).toBe(result);
      expect(h.sim.callSupport).toHaveBeenCalledTimes(1);
      expect(dispatch.mock.calls).toEqual(status === 'success' ? [[{ type: 'call-support' }]] : []);
      h.state({ kind: 'stranded', status: 'support-ride' });
      dispatch.mockClear();
      h.sim.rentBikeHere.mockReturnValue(status);
      expect(h.runtime.rentHere('wave')).toBe(status);
      expect(h.sim.rentBikeHere).toHaveBeenCalledExactlyOnceWith('wave');
      expect(dispatch.mock.calls).toEqual(status === 'success' ? [[{ type: 'rent' }]] : []);
    },
  );
  it('only paired driver sends a valid directed bike-choice', async () => {
    const h = await setup(paired('driver'));
    h.runtime.shareBikeChoice('wave');
    expect(h.sendSignal).toHaveBeenCalledTimes(1);
    const call = h.sendSignal.mock.calls[0];
    expect(call?.[0]).toBe('tandem');
    expect(parseTandemMessage(call?.[1])).toMatchObject({
      v: 1,
      from: me,
      to: partner,
      type: 'bike-choice',
      bikeId: 'wave',
    });
    for (const state of [
      paired('passenger'),
      { kind: 'solo', status: 'riding' },
      { kind: 'stranded', status: 'walking' },
    ] satisfies TandemState[]) {
      h.state(state);
      h.runtime.shareBikeChoice('wave');
    }
    expect(h.sendSignal).toHaveBeenCalledTimes(1);
  });
  it('bike choice parses messages, filters partner/recipient/channel and unsubscribes listeners', async () => {
    const h = await setup();
    const listener = vi.fn<(bikeId: string) => void>();
    const unsubscribe = h.runtime.onPairBike(listener);
    const message = {
      v: 1,
      id: 'choice',
      from: partner,
      to: me,
      type: 'bike-choice',
      bikeId: 'wave',
    };
    for (const data of [
      { ...message, from: other },
      { ...message, to: other },
      { ...message, bikeId: 'INVALID!' },
      { ...message, v: 2 },
    ])
      h.signal(data);
    h.signal(message, 'chat');
    expect(listener).not.toHaveBeenCalled();
    expect(h.runtime.pairBikeId).toBeUndefined();
    h.signal(message);
    expect(h.runtime.pairBikeId).toBe('wave');
    expect(listener).toHaveBeenCalledExactlyOnceWith('wave');
    unsubscribe();
    h.signal({ ...message, id: 'next', bikeId: 'winner' });
    expect(h.runtime.pairBikeId).toBe('winner');
    expect(listener).toHaveBeenCalledTimes(1);
    h.runtime.detach();
    h.signal(message);
    expect(h.runtime.pairBikeId).toBe('winner');
  });
  it.each([0, 100000, 100001])(
    'splits rental %i with odd dong paid by first driver',
    async (price) => {
      const module = await api();
      expect(module.pairRentalShareVnd(price, 'driver')).toBe(Math.ceil(price / 2));
      expect(module.pairRentalShareVnd(price, 'passenger')).toBe(Math.floor(price / 2));
    },
  );
  it.each([
    undefined,
    { status: 'walking' },
    { status: 'rented' },
    { status: 'waiting-support' },
  ] satisfies (TandemSave | undefined)[])(
    'restores save %j using tandemFromSave',
    async (saved) => {
      const h = await setup();
      const session = h.runtime.restoreTandem(saved, 5000);
      expect(session).toEqual({ ...createTandemSession(me), state: tandemFromSave(saved, 5000) });
      expect(h.store.getState().session).toEqual(session);
    },
  );
  it.each([me, other])(
    'resolves first partner snapshot once after restore (passengerId %s)',
    async (passengerId) => {
      const h = await setup();
      const saved: TandemSave = { status: 'riding', partnerId: partner, role: 'driver', epoch: 3 };
      const restored = h.runtime.restoreTandem(saved, 5000);
      expect(restored.state).toEqual(tandemFromSave(saved, 5000));
      h.snapshot(1, 'riding', other, { passengerId: me, tandemEpoch: 9 });
      h.runtime.frame();
      expect(h.store.getState().session.state).toEqual(restored.state);
      h.at(6000);
      h.snapshot(1, 'riding', partner, { passengerId, tandemEpoch: 4 });
      h.runtime.frame();
      expect(h.store.getState().session.state).toEqual(
        resolveRejoin(restored.state, me, { userId: partner, passengerId, tandemEpoch: 4 }, 6000),
      );
      // A later snapshot cannot rerun the restore decision and strand this new live driver.
      h.state(paired('driver'));
      h.snapshot(2, 'riding', partner, { passengerId: other, tandemEpoch: 5 });
      h.runtime.frame();
      expect(h.store.getState().session.state).toMatchObject({ kind: 'paired', role: 'driver' });
    },
  );
});
