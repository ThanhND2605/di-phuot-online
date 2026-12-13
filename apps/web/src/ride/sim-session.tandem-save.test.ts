import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
} from '@phuot/content';
import { initSteerRide, type TandemState, type BikeShare } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

interface TandemBinding {
  state(): TandemState;
  publishBikeState(share: BikeShare): void;
}
interface BindingApi {
  setTandem(binding: TandemBinding | undefined): void;
  readonly tandemRole: 'solo' | 'driver' | 'passenger' | 'walker';
}
function hasBinding(value: object): value is BindingApi {
  return 'setTandem' in value && typeof value.setTandem === 'function' && 'tandemRole' in value;
}
function bindingApi(session: SimSession): BindingApi {
  if (!hasBinding(session)) throw new Error('Missing D3c-4 setTandem/tandemRole');
  return session;
}
function paired(role: 'driver' | 'passenger'): TandemState {
  return {
    kind: 'paired',
    role,
    partnerId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    epoch: 3,
    partnerConnected: true,
    partnerLastSeenMs: 0,
  };
}
function setup(distM = 1000, query = 'seed=1&weather=clear&season=summer') {
  const ride = initSteerRide(haGiangNetwork, {
    segmentId: haGiangRoute.id,
    distM,
    dir: 1,
    lateralM: 0,
    speedMps: 10,
    leanRad: 0,
    odometerM: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois, network: haGiangNetwork },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
    () => Date.UTC(2026, 11, 13),
  );
  if (!session.preparing) session.tripId = 't31-acceptance';
  session.state.moneyVnd = 5_000_000;
  session.state.stamina = 80;
  return { session, ride };
}
function bind(session: SimSession, initial: TandemState) {
  const current = { state: initial };
  const publishBikeState = vi.fn<(share: BikeShare) => void>();
  bindingApi(session).setTandem({ state: () => current.state, publishBikeState });
  return { current, publishBikeState };
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

import {
  tandemToSave,
  parseSave,
  serializeSave,
  seasonForMonth,
  type TandemSave,
  type Room,
} from '@phuot/shared';
interface RestoredApi {
  readonly restoredTandem: TandemSave | undefined;
}
function restored(session: SimSession): TandemSave | undefined {
  if (!('restoredTandem' in session)) throw new Error('Missing D3c-4 restoredTandem');
  return (session as SimSession & RestoredApi).restoredTandem;
}
const states: TandemState[] = [
  paired('driver'),
  paired('passenger'),
  { kind: 'stranded', status: 'walking' },
  { kind: 'stranded', status: 'waiting-support' },
  { kind: 'stranded', status: 'support-ride' },
  { kind: 'solo', status: 'rented' },
  { kind: 'solo', status: 'riding' },
];
it('legacy saves omit tandem entirely and detached binding restores the old shape', () => {
  const { session } = setup();
  expect(session.toSave()).not.toHaveProperty('tandem');
  bind(session, paired('passenger'));
  bindingApi(session).setTandem(undefined);
  expect(session.toSave()).not.toHaveProperty('tandem');
});
it.each(states)('serializes live $kind/$status through tandemToSave without aliasing', (state) => {
  const { session } = setup();
  const { current } = bind(session, state);
  const save = session.toSave(42);
  expect(save.tandem).toEqual(tandemToSave(state));
  expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  current.state = { kind: 'stranded', status: 'waiting-support' };
  expect(session.toSave(42).tandem).toEqual(tandemToSave(current.state));
  expect(save.tandem).toEqual(tandemToSave(state));
});
it.each(['solo', 'group'] as const)(
  '%s resume exposes every saved tandem state and clears it when restoring legacy data',
  (mode) => {
    const source = setup().session.toSave(42);
    // Match the actual month used by the fresh session and group-room validation.
    source.seasonId = seasonForMonth(12);
    const room: Room = {
      code: 'ABC234',
      hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      difficultyId: source.difficultyId,
      seed: source.seed,
      status: 'riding',
      seasonId: source.seasonId,
    };
    for (const state of states) {
      const saved = tandemToSave(state);
      const save = { ...source, tandem: saved };
      const { session } = setup(1000, '');
      expect(restored(session)).toBeUndefined();
      expect(mode === 'solo' ? session.resume(save) : session.resumeGroup(room, save)).toBe(
        'success',
      );
      expect(restored(session)).toEqual(saved);
      // The adapter may later resolve rejoin; resume must retain the exact serialized metadata.
      saved.status = 'rented';
      expect(restored(session)).toEqual(tandemToSave(state));
    }
    const legacy = setup(1000, '').session;
    expect(mode === 'solo' ? legacy.resume(source) : legacy.resumeGroup(room, source)).toBe(
      'success',
    );
    expect(restored(legacy)).toBeUndefined();
  },
);
