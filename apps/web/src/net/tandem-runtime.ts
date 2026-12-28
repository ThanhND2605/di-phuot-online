import {
  bikeShareOf,
  createTandemSession,
  parseTandemMessage,
  resolveRejoin,
  RideSnapshotSchema,
  splitRental,
  tandemFromSave,
  type NetRideState,
  type RideMotion,
  type TandemCtx,
  type TandemRole,
  type TandemSave,
  type TandemState,
} from '@phuot/shared';
import type { StoreApi } from 'zustand/vanilla';
import type { SimSession } from '../ride/sim-session';
import type { GroupRideSync, TandemBridge } from './group-ride-sync';
import { getRoomStore } from './room-client';
import type { TandemStoreState } from './tandem-store';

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
> &
  ({ readonly ride: NetRideState } | { readonly rideState: NetRideState }) &
  Partial<Pick<SimSession, 'saveNow'>>;

export function tandemBridge(store: StoreApi<TandemStoreState>): TandemBridge {
  return {
    snapshotFields: () => {
      const data = store.getState();
      const state = data.session.state;
      const passengerLoadKg = data.passengerLoadKg();
      return state.kind !== 'paired'
        ? {}
        : state.role === 'driver'
          ? { passengerId: state.partnerId, tandemEpoch: state.epoch }
          : {
              tandemEpoch: state.epoch,
              ...(passengerLoadKg === undefined ? {} : { passengerLoadKg }),
            };
    },
    isPassenger: () => {
      const state = store.getState().session.state;
      return state.kind === 'paired' && state.role === 'passenger';
    },
    onSnapshot: (snapshot) => store.getState().notePartnerSnapshot(snapshot),
  };
}

export function tandemCtx(sim: SimLike, phase: 'lobby' | 'riding'): Omit<TandemCtx, 'nowMs'> {
  const ride = 'rideState' in sim ? sim.rideState : sim.ride;
  const owns = sim.tandemRole === 'driver' || sim.tandemRole === 'solo';
  const { segmentId, distM, dir, lateralM } = ride;
  return {
    phase,
    speedMps: ride.speedMps,
    busy: sim.paused,
    share: owns ? bikeShareOf(sim.state) : null,
    pos: owns ? { segmentId, distM, dir, lateralM } : null,
  };
}

export function pairRentalShareVnd(rentalVnd: number, role: TandemRole): number {
  const split = splitRental(rentalVnd);
  return role === 'driver' ? split.firstDriverVnd : split.passengerVnd;
}

export class TandemRuntime {
  private cleanups: (() => void)[] = [];
  private attached = false;
  private bikeId: string | undefined;
  private readonly listeners = new Set<(bikeId: string) => void>();
  private readonly snapshots = new Map<
    string,
    { seq: number; activity?: RideMotion['activity'] }
  >();
  private rejoining: TandemState | undefined;

  private readonly deps: {
    me: string;
    store: StoreApi<TandemStoreState>;
    sync: Pick<GroupRideSync, 'motionOf'>;
    sim: SimLike;
    now(): number;
  };

  constructor(deps: TandemRuntime['deps']) {
    this.deps = deps;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    const { sim, store, me, now } = this.deps;
    sim.setTandem({
      state: () => store.getState().session.state,
      publishBikeState: (share) => store.getState().publishBikeState(share),
      publishLoadKg: (kg) => store.getState().publishLoadKg(kg),
      partnerLoadKg: () => store.getState().partnerLoadKg,
    });
    this.cleanups.push(
      store.getState().onEffect((effect) => {
        // Also tells whoever gets on during the trip, or comes back to it, which bike this is.
        if (effect.type === 'bike-state' && effect.bikeId) this.bikeId = effect.bikeId;
        sim.applyTandemEffect(effect);
      }),
    );
    const room = getRoomStore();
    if (!room) return;
    this.cleanups.push(
      room.getState().onSignal((kind, data) => {
        if (kind !== 'tandem') return;
        const message = parseTandemMessage(data);
        const state = store.getState().session.state;
        if (
          message?.type !== 'bike-choice' ||
          message.to !== me ||
          state.kind !== 'paired' ||
          message.from !== state.partnerId
        )
          return;
        this.bikeId = message.bikeId;
        for (const listener of this.listeners) listener(message.bikeId);
      }),
      // HUD owns drainFriendEvents. Observe accepted snapshot transitions independently
      // so crashes remain available to both the simulation and HUD notifications.
      room.getState().onRide((payload) => {
        const parsed = RideSnapshotSchema.safeParse(payload);
        if (!parsed.success) return;
        const snapshot = parsed.data;
        if (!room.getState().members.some((member) => member.userId === snapshot.userId)) return;
        const previous = this.snapshots.get(snapshot.userId);
        if (previous && snapshot.seq <= previous.seq) return;
        this.snapshots.set(snapshot.userId, snapshot);
        if (this.rejoining?.kind === 'paired' && snapshot.userId === this.rejoining.partnerId) {
          const state = resolveRejoin(this.rejoining, me, snapshot, now());
          this.rejoining = undefined;
          store.setState({ session: { ...store.getState().session, state } });
        }
        const state = store.getState().session.state;
        if (
          state.kind === 'paired' &&
          state.role === 'passenger' &&
          snapshot.userId === state.partnerId &&
          previous !== undefined &&
          previous.activity !== 'crash' &&
          snapshot.activity === 'crash' &&
          snapshot.crashTier !== undefined
        )
          sim.partnerCrashed(snapshot.crashTier);
      }),
    );
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.deps.sim.setTandem(undefined);
    this.snapshots.clear();
    this.listeners.clear();
  }

  frame(): RideMotion | null {
    const { store, sim, sync } = this.deps;
    const state = store.getState().session.state;
    if (state.kind === 'stranded' && state.status === 'waiting-support' && sim.supportReady)
      store.getState().dispatch({ type: 'support-arrived' });
    if (state.kind === 'paired' && state.role === 'passenger')
      return sync.motionOf(state.partnerId);
    // Whatever the last driver rode says nothing about the next one.
    this.bikeId = undefined;
    return null;
  }

  callSupport(): ReturnType<SimSession['callSupport']> {
    const result = this.deps.sim.callSupport();
    if (result.status === 'success') this.deps.store.getState().dispatch({ type: 'call-support' });
    return result;
  }

  rentHere(bikeId: string): ReturnType<SimSession['rentBikeHere']> {
    const result = this.deps.sim.rentBikeHere(bikeId);
    if (result === 'success') {
      // Save only after the binding reads 'rented', so reload cannot restore a stranded rider.
      this.deps.store.getState().dispatch({ type: 'rent' });
      this.deps.sim.saveNow?.();
    }
    return result;
  }

  shareBikeChoice(bikeId: string): void {
    const state = this.deps.store.getState().session.state;
    if (state.kind !== 'paired' || state.role !== 'driver') return;
    const message = parseTandemMessage({
      v: 1,
      id: crypto.randomUUID(),
      from: this.deps.me,
      to: state.partnerId,
      type: 'bike-choice',
      bikeId,
    });
    if (message)
      void getRoomStore()
        ?.getState()
        .sendSignal('tandem', message)
        .catch(() => {});
  }

  /** Bike of the driver in front; unknown until the driver has told. */
  get pairBikeId(): string | undefined {
    return this.bikeId;
  }

  onPairBike(listener: (bikeId: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  restoreTandem(saved: TandemSave | undefined, nowMs: number) {
    const session = { ...createTandemSession(this.deps.me), state: tandemFromSave(saved, nowMs) };
    this.rejoining = session.state.kind === 'paired' ? session.state : undefined;
    this.deps.store.setState({ session });
    return session;
  }
}
