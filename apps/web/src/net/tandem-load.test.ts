import { afterEach, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import {
  bikeShareOf,
  fuelUsedL,
  simInputFromRide,
  stepSim,
  tandemLoadKg,
  SYNC_HEARTBEAT_MS,
  type Quest,
  type RideSnapshot,
  type TandemState,
} from '@phuot/shared';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  seasonById,
} from '@phuot/content';
import { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { GroupRideSync } from './group-ride-sync';
import { createTandemStore } from './tandem-store';
import { TandemRuntime, tandemBridge, tandemCtx } from './tandem-runtime';
import type { RoomStoreState } from './room-store';
import type { SignalKind } from './room-transport';

vi.mock('./room-client', () => ({ getRoomStore: () => undefined }));
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  useGameStore.setState(null, true);
});
const cargo: Quest = {
  id: 'cargo',
  giver: { kind: 'stop', segmentId: haGiangRoute.id, id: 'giver' },
  steps: [
    {
      id: 'delivery',
      type: 'deliver',
      to: { kind: 'stop', segmentId: haGiangRoute.id, id: 'receiver' },
      cargo: [{ id: 'parcel', size: 'bulky', slots: 1, weightKg: 20 }],
    },
  ],
  rewardVnd: 50000,
  keepsakeIds: [],
};
function pairState(role: 'driver' | 'passenger', partnerId: string): TandemState {
  return {
    kind: 'paired',
    role,
    partnerId,
    epoch: 0,
    partnerConnected: true,
    partnerLastSeenMs: 1000,
  };
}
function roomPair() {
  let now = 1000;
  let phase: 'lobby' | 'riding' = 'lobby';
  const rideListeners = new Map<string, Set<(payload: unknown) => void>>();
  const signalListeners = new Map<string, Set<(kind: SignalKind, data: unknown) => void>>();
  function endpoint(me: string) {
    const rides = new Set<(payload: unknown) => void>();
    const signals = new Set<(kind: SignalKind, data: unknown) => void>();
    rideListeners.set(me, rides);
    signalListeners.set(me, signals);
    const sendRide = vi.fn<(s: RideSnapshot) => Promise<boolean>>(async (snapshot) => {
      for (const [id, listeners] of rideListeners)
        if (id !== me) for (const listener of listeners) listener(snapshot);
      return true;
    });
    const sendSignal = vi.fn(async (kind: SignalKind, data: unknown) => {
      for (const [id, listeners] of signalListeners)
        if (id !== me) for (const listener of listeners) listener(kind, data);
      return true;
    });
    const onSignal = (listener: (kind: SignalKind, data: unknown) => void) => {
      signals.add(listener);
      return () => {
        signals.delete(listener);
      };
    };
    const room = createStore<RoomStoreState>(() => ({
      status: 'started',
      userId: me,
      room: undefined,
      hostLeft: false,
      error: undefined,
      members: [A, B, C].map((userId) => ({
        userId,
        nickname: userId,
        joinedAt: 0,
        isHost: userId === A,
      })),
      create: vi.fn(),
      join: vi.fn(),
      rejoin: vi.fn(),
      start: vi.fn(),
      leave: vi.fn(),
      sendRide,
      sendSignal,
      onSignal,
      onRide: (listener) => {
        rides.add(listener);
        return () => {
          rides.delete(listener);
        };
      },
    }));
    const ride = {
      segmentId: haGiangRoute.id,
      dir: 1 as const,
      distM: 1000,
      odometerM: 0,
      lateralM: 0,
      speedMps: 0,
      leanRad: 0,
    };
    const sim = new SimSession(
      defaultMotorbike,
      { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
      new URLSearchParams('seed=1&weather=clear&season=summer'),
      ride,
      { economy, network: haGiangNetwork, haGiangPois, quests: [cargo] },
      haGiangRoute,
      { write: () => true },
      () => Date.UTC(2026, 11, 13),
    );
    sim.tripId = me;
    let id = 0;
    const store = createTandemStore({
      me,
      room: { sendSignal, onSignal },
      now: () => now,
      newId: () => `${me}-${++id}`,
      setInterval: () => 0,
      clearInterval: () => {},
      getCtx: () => tandemCtx(sim, phase),
    });
    const bridge = tandemBridge(store);
    const sync = new GroupRideSync(room, me, () => now, bridge);
    const runtime = new TandemRuntime({ me, store, sync, sim, now: () => now });
    runtime.attach();
    cleanups.push(() => {
      runtime.detach();
      sync.dispose();
      store.getState().dispose();
    });
    return {
      me,
      room,
      sim,
      store,
      bridge,
      sync,
      sendRide,
      sendSignal,
      receive: (packet: unknown) => {
        for (const listener of rides) listener(packet);
      },
    };
  }
  const a = endpoint(A);
  const b = endpoint(B);
  const pair = () => {
    a.store.getState().dispatch({ type: 'invite', to: B, driverId: A });
    b.store.getState().dispatch({ type: 'reply', accept: true });
    expect(a.sim.tandemRole).toBe('driver');
    expect(b.sim.tandemRole).toBe('passenger');
    phase = 'riding';
  };
  return {
    a,
    b,
    pair,
    // Unpairing is only allowed in the lobby.
    lobby: () => {
      phase = 'lobby';
    },
    at: (ms: number) => {
      now = ms;
    },
  };
}
type LoadState = { partnerLoadKg?: number };
function partnerLoad(h: ReturnType<typeof roomPair>['a']) {
  const state: ReturnType<typeof h.store.getState> & LoadState = h.store.getState();
  return state.partnerLoadKg;
}
function commit(h: ReturnType<typeof roomPair>['a']) {
  const prev = { ...h.sim.rideState, speedMps: 10 };
  const next = { ...prev, distM: prev.distM + 100, odometerM: prev.odometerM + 100 };
  const input = {
    ...simInputFromRide({
      prevDistM: prev.odometerM,
      nextDistM: next.odometerM,
      realDtS: 10,
      speedMps: 10,
      grade: 0.1,
      brake: 0,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: false,
      loadKg: tandemLoadKg(0, 20),
    }),
    coldStaminaMul: seasonById(h.sim.seasonId).coldStaminaMul,
  };
  const before = structuredClone(h.sim.state);
  h.sim.commit(prev, next, 10, 0.1, 0);
  return { before, input };
}
function packet(userId: string, seq: number, passengerLoadKg?: number) {
  return {
    userId,
    seq,
    distM: 1000,
    speedMps: 0,
    lateralM: 0,
    leanRad: 0,
    tandemEpoch: 0,
    ...(passengerLoadKg === undefined ? {} : { passengerLoadKg }),
  };
}
it('store starts with zero partner load', () => {
  const { a } = roomPair();
  expect(partnerLoad(a)).toBe(0);
});
it('two real sessions carry passenger cargo on periodic packets and burn the exact extra fuel', () => {
  const h = roomPair();
  h.pair();
  h.b.sim.questLog = { active: [{ questId: 'cargo', stepIndex: 0, damaged: false }], doneIds: [] };
  const signals = h.b.sendSignal.mock.calls.length;
  commit(h.b);
  h.b.sync.tick(h.b.sim.rideState, false);
  expect(h.b.sendRide).toHaveBeenCalledTimes(1);
  const firstPacket = h.b.sendRide.mock.calls[0]?.[0];
  if (firstPacket === undefined)
    throw new Error('Passenger did not send its first periodic packet');
  expect(firstPacket).toMatchObject({ passengerLoadKg: 20 });
  expect(partnerLoad(h.a)).toBe(20);
  const { before, input } = commit(h.a);
  expect(h.a.sim.state).toEqual(stepSim(before, input, h.a.sim.difficulty).state);
  expect(before.fuelL - h.a.sim.state.fuelL).toBeCloseTo(fuelUsedL(input, h.a.sim.difficulty), 12);
  expect(fuelUsedL(input, h.a.sim.difficulty)).toBeGreaterThan(
    fuelUsedL({ ...input, loadKg: tandemLoadKg(0, 0) }, h.a.sim.difficulty),
  );
  expect(h.b.sim.abandonQuest('cargo')).toBe('success');
  commit(h.b);
  for (const elapsed of [200, 1000, SYNC_HEARTBEAT_MS - 1]) {
    h.at(1000 + elapsed);
    h.b.sync.tick(h.b.sim.rideState, false);
  }
  expect(h.b.sendRide).toHaveBeenCalledTimes(1);
  h.at(1000 + SYNC_HEARTBEAT_MS);
  h.b.sync.tick(h.b.sim.rideState, false);
  expect(h.b.sendRide).toHaveBeenCalledTimes(2);
  const nextPacket = h.b.sendRide.mock.calls[1]?.[0];
  if (nextPacket === undefined) throw new Error('Passenger did not send its next heartbeat');
  expect(nextPacket).toMatchObject({ passengerLoadKg: 0 });
  expect(partnerLoad(h.a)).toBe(0);
  expect(h.b.sendSignal).toHaveBeenCalledTimes(signals);
});
it('accepted load reaches the bridge; strangers and replays cannot overwrite it; legacy packet clears it', () => {
  const h = roomPair();
  h.pair();
  const forwarded = vi.spyOn(h.a.bridge, 'onSnapshot');
  h.a.receive(packet(B, 2, 20));
  expect(forwarded).toHaveBeenCalledWith(
    expect.objectContaining({ userId: B, passengerLoadKg: 20 }),
  );
  expect(partnerLoad(h.a)).toBe(20);
  h.a.receive(packet(C, 3, 100));
  h.a.receive(packet('44444444-4444-4444-8444-444444444444', 3, 100));
  h.a.receive(packet(B, 1, 150));
  h.a.receive(packet(B, 2, 150));
  expect(partnerLoad(h.a)).toBe(20);
  h.at(20000);
  h.a.receive(packet(B, 2, 150));
  expect(partnerLoad(h.a)).toBe(20);
  expect(forwarded.mock.calls.filter(([s]) => s.userId === B)).toHaveLength(1);
  h.a.receive(packet(B, 3));
  expect(partnerLoad(h.a)).toBe(0);
});
it('unpair clears partner load and a different partner cannot inherit it', () => {
  const h = roomPair();
  h.pair();
  h.a.receive(packet(B, 0, 20));
  expect(partnerLoad(h.a)).toBe(20);
  h.lobby();
  h.a.store.getState().dispatch({ type: 'unpair' });
  expect(partnerLoad(h.a)).toBe(0);
  h.a.store.setState({
    session: { ...h.a.store.getState().session, state: pairState('driver', C) },
  });
  expect(partnerLoad(h.a)).toBe(0);
  h.a.receive(packet(B, 1, 30));
  expect(partnerLoad(h.a)).toBe(0);
  h.a.receive(packet(C, 0, 7));
  expect(partnerLoad(h.a)).toBe(7);
});
it('swapping drivers discards cargo reported in the previous passenger role', () => {
  const h = roomPair();
  h.pair();
  h.b.sim.questLog = { active: [{ questId: 'cargo', stepIndex: 0, damaged: false }], doneIds: [] };
  commit(h.b);
  h.b.sync.tick(h.b.sim.rideState, false);
  expect(partnerLoad(h.a)).toBe(20);
  // Stop at the same place so the public swap handshake is permitted.
  h.a.sim.rideState.speedMps = 0;
  h.b.sim.rideState.speedMps = 0;
  h.a.store.getState().dispatch({ type: 'request-swap' });
  h.b.store.getState().dispatch({ type: 'reply', accept: true });
  expect(h.a.sim.tandemRole).toBe('passenger');
  expect(h.b.sim.tandemRole).toBe('driver');
  expect(partnerLoad(h.a)).toBe(0);
  expect(partnerLoad(h.b)).toBe(0);
  expect(h.b.bridge.snapshotFields()).not.toHaveProperty('passengerLoadKg');
  h.a.receive({ ...packet(B, 10), passengerId: A, tandemEpoch: 1 });
  expect(partnerLoad(h.a)).toBe(0);
  commit(h.a);
  h.at(1000 + SYNC_HEARTBEAT_MS);
  h.a.sync.tick(h.a.sim.rideState, false);
  expect(partnerLoad(h.b)).toBe(0);
  const before = structuredClone(h.b.sim.state);
  const { input } = commit(h.b);
  // New driver carries the 20 kg parcel itself; its new passenger carries zero.
  expect(h.b.sim.state).toEqual(
    stepSim(before, { ...input, loadKg: tandemLoadKg(20, 0) }, h.b.sim.difficulty).state,
  );
  expect(bikeShareOf(h.b.sim.state).fuelL).toBeLessThan(before.fuelL);
});

// Local wire extension lets this suite compile before the production field is added.
function note(
  h: ReturnType<typeof roomPair>['a'],
  userId: string,
  passengerLoadKg?: number,
  passengerId?: string,
  tandemEpoch = 0,
) {
  const snapshot: {
    userId: string;
    tandemEpoch: number;
    passengerLoadKg?: number;
    passengerId?: string;
  } = {
    userId,
    tandemEpoch,
    ...(passengerLoadKg === undefined ? {} : { passengerLoadKg }),
    ...(passengerId === undefined ? {} : { passengerId }),
  };
  h.store.getState().notePartnerSnapshot(snapshot);
}
it('store accepts only its passenger partner load and resets on a legacy partner snapshot', () => {
  const h = roomPair();
  h.pair();
  note(h.a, C, 100);
  expect(partnerLoad(h.a)).toBe(0);
  note(h.a, B, 20);
  expect(partnerLoad(h.a)).toBe(20);
  note(h.a, C, 100);
  expect(partnerLoad(h.a)).toBe(20);
  note(h.a, B);
  expect(partnerLoad(h.a)).toBe(0);
});
it('store clears remembered load immediately on unpair', () => {
  const h = roomPair();
  h.pair();
  note(h.a, B, 20);
  expect(partnerLoad(h.a)).toBe(20);
  h.lobby();
  h.a.store.getState().dispatch({ type: 'unpair' });
  expect(partnerLoad(h.a)).toBe(0);
  expect(h.a.bridge.snapshotFields()).toEqual({});
});
it('store uses no load from a partner who is driving after a swap', () => {
  const h = roomPair();
  h.pair();
  note(h.a, B, 20);
  h.a.store.getState().dispatch({ type: 'request-swap' });
  h.b.store.getState().dispatch({ type: 'reply', accept: true });
  expect(h.a.sim.tandemRole).toBe('passenger');
  expect(h.b.sim.tandemRole).toBe('driver');
  expect(partnerLoad(h.a)).toBe(0);
  expect(partnerLoad(h.b)).toBe(0);
  note(h.a, B, 20);
  expect(partnerLoad(h.a)).toBe(0);
  note(h.b, A, 80);
  // Epoch 0 ended with the swap, so its delayed report is ignored.
  expect(partnerLoad(h.b)).toBe(0);
  note(h.b, A, 3, undefined, 1);
  expect(partnerLoad(h.b)).toBe(3);
});
