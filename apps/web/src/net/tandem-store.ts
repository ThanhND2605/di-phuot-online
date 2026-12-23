import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  createTandemSession,
  parseTandemMessage,
  reduceTandem,
  shouldSendBikeState,
  type BikeShare,
  type TandemAction,
  type TandemCtx,
  type TandemEffect,
  type TandemMessage,
  type TandemSession,
} from '@phuot/shared';
import type { SignalKind } from './room-transport';

type WithoutId<T> = T extends { id: string } ? Omit<T, 'id'> : T;
export type TandemActionInput = WithoutId<TandemAction>;
export interface TandemStoreDeps {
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
export interface TandemStoreState {
  session: TandemSession;
  lastBikeState: BikeShare | null;
  partnerLoadKg: number;
  passengerLoadKg(): number | undefined;
  publishLoadKg(kg: number): void;
  directionHint: { dir: string; from: string; atMs: number } | null;
  emotes: { emote: string; from: string; atMs: number }[];
  dispatch(action: TandemActionInput): void;
  notePartnerSnapshot(s: {
    userId: string;
    passengerId?: string;
    tandemEpoch?: number;
    passengerLoadKg?: number;
  }): void;
  publishBikeState(share: BikeShare): void;
  onEffect(listener: (e: TandemEffect) => void): () => void;
  dispose(): void;
}

function withId(action: TandemActionInput, newId: () => string): TandemAction {
  switch (action.type) {
    case 'invite':
    case 'reply':
    case 'unpair':
    case 'request-swap':
    case 'dismount':
    case 'offer-board':
    case 'direction':
    case 'emote':
      return { ...action, id: newId() };
    default:
      return action;
  }
}

export function createTandemStore(deps: TandemStoreDeps): StoreApi<TandemStoreState> {
  let disposed = false;
  let lastSent: { atMs: number; share: BikeShare } | null = null;
  // Frame updates are wire data, so keep them outside reactive HUD state.
  let passengerLoadKg: number | undefined;
  const listeners = new Set<(effect: TandemEffect) => void>();
  const send = (message: TandemMessage) => {
    // Transport failure must not roll back authority or retry transient messages indefinitely.
    void deps.room.sendSignal('tandem', message).catch(() => {});
  };
  const store = createStore<TandemStoreState>((set, get) => ({
    session: deps.initial ?? createTandemSession(deps.me),
    lastBikeState: null,
    partnerLoadKg: 0,
    passengerLoadKg: () => passengerLoadKg,
    publishLoadKg: (kg) => {
      if (disposed) return;
      const state = get().session.state;
      if (state.kind !== 'paired' || state.role !== 'passenger') return;
      passengerLoadKg = Number.isFinite(kg) ? Math.max(0, Math.min(200, kg)) : 0;
    },
    directionHint: null,
    emotes: [],
    dispatch: (input) => {
      if (disposed) return;
      const nowMs = deps.now();
      const result = reduceTandem(get().session, withId(input, deps.newId), {
        ...deps.getCtx(),
        nowMs,
      });
      const patch: Partial<TandemStoreState> = { session: result.session };
      for (const effect of result.effects) {
        if (effect.type === 'bike-state') patch.lastBikeState = effect.share;
        if (effect.type === 'direction')
          patch.directionHint = { dir: effect.dir, from: effect.from, atMs: nowMs };
        if (effect.type === 'emote')
          patch.emotes = [
            ...(patch.emotes ?? get().emotes),
            { emote: effect.emote, from: effect.from, atMs: nowMs },
          ].slice(-10);
      }
      // Delivery may synchronously dispatch a peer reply. Commit all local state first.
      if (
        Object.entries(patch).some(([key, value]) => get()[key as keyof TandemStoreState] !== value)
      )
        set(patch);
      for (const effect of result.effects) {
        const delivered =
          effect.type === 'become-driver' && effect.share === null
            ? { ...effect, share: get().lastBikeState }
            : effect;
        for (const listener of listeners) listener(delivered);
      }
      for (const message of result.send) {
        if (disposed) break;
        send(message);
      }
    },
    notePartnerSnapshot: (snapshot) => {
      if (disposed) return;
      const state = get().session.state;
      if (state.kind !== 'paired' || snapshot.userId !== state.partnerId) return;
      get().dispatch({
        type: 'partner-state',
        passengerId: snapshot.passengerId,
        tandemEpoch: snapshot.tandemEpoch,
      });
      get().dispatch(
        snapshot.passengerId === deps.me
          ? { type: 'partner-driving', epoch: snapshot.tandemEpoch ?? 0 }
          : { type: 'partner-seen' },
      );
      const current = get().session.state;
      const partnerLoadKg =
        current.kind === 'paired' &&
        current.role === 'driver' &&
        current.partnerId === snapshot.userId &&
        snapshot.passengerId === undefined &&
        // A delayed packet from an earlier pairing must not load the current bike.
        snapshot.tandemEpoch === current.epoch
          ? (snapshot.passengerLoadKg ?? 0)
          : 0;
      if (get().partnerLoadKg !== partnerLoadKg) set({ partnerLoadKg });
    },
    publishBikeState: (share) => {
      if (disposed) return;
      const state = get().session.state;
      if (state.kind !== 'paired' || state.role !== 'driver') return;
      const atMs = deps.now();
      if (!shouldSendBikeState(lastSent, atMs, share)) return;
      // Commit throttle before delivery too; failed sends still consume broadcast quota.
      lastSent = { atMs, share };
      send({
        v: 1,
        id: deps.newId(),
        from: deps.me,
        to: state.partnerId,
        type: 'bike-state',
        epoch: state.epoch,
        share,
        ...(deps.getCtx().bikeId === undefined ? {} : { bikeId: deps.getCtx().bikeId }),
      });
    },
    onEffect: (listener) => {
      if (!disposed) listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      deps.clearInterval(timer);
      unsubscribe();
      unsubscribePair();
      listeners.clear();
    },
  }));
  const unsubscribePair = store.subscribe((current, previous) => {
    const before = previous.session.state;
    const after = current.session.state;
    if (
      before.kind === 'paired' &&
      after.kind === 'paired' &&
      before.partnerId === after.partnerId &&
      before.role === after.role &&
      before.epoch === after.epoch
    )
      return;
    // Cargo reports belong to one pairing and role, including after handover.
    passengerLoadKg = undefined;
    if (current.partnerLoadKg !== 0) store.setState({ partnerLoadKg: 0 });
  });
  const unsubscribe = deps.room.onSignal((kind, data) => {
    if (disposed || kind !== 'tandem') return;
    const message = parseTandemMessage(data);
    if (message !== null) store.getState().dispatch({ type: 'receive', message });
  });
  const timer = deps.setInterval(() => store.getState().dispatch({ type: 'tick' }), 1000);
  return store;
}
