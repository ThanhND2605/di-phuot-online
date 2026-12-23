import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  items,
  seasonById,
} from '@phuot/content';
import {
  initSteerRide,
  packTotals,
  stepSim,
  fuelUsedL,
  tandemLoadKg,
  type Quest,
  simInputFromRide,
  type TandemState,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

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
    { economy, haGiangPois, network: haGiangNetwork, quests: [cargoQuest] },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
    () => Date.UTC(2026, 11, 13),
  );
  if (!session.preparing) session.tripId = 't31-acceptance';
  session.state.moneyVnd = 5_000_000;
  session.state.stamina = 80;
  return { session, ride };
}

const cargoQuest: Quest = {
  id: 'cargo',
  giver: { kind: 'stop', segmentId: haGiangRoute.id, id: 'giver' },
  steps: [
    {
      id: 'deliver',
      type: 'deliver',
      to: { kind: 'stop', segmentId: haGiangRoute.id, id: 'receiver' },
      cargo: [{ id: 'parcel', size: 'bulky', slots: 1, weightKg: 20 }],
    },
  ],
  rewardVnd: 50000,
  keepsakeIds: [],
};
type Binding = Parameters<SimSession['setTandem']>[0];
type LoadBinding = NonNullable<Binding> & {
  publishLoadKg?(kg: number): void;
  partnerLoadKg?(): number;
};
function loaded(session: SimSession) {
  session.inventory = { water: 2, raincoat: 1 };
  session.questLog = { active: [{ questId: 'cargo', stepIndex: 0, damaged: false }], doneIds: [] };
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});
it('passenger publishes only backpack plus 20 kg cargo on each commit', () => {
  const { session, ride } = setup();
  loaded(session);
  // Content weights: two water bottles at 1.6 kg and one raincoat at 0.5 kg.
  expect(packTotals(session.inventory, items).weightKg).toBe(2 * 1.6 + 0.5);
  const publishLoadKg = vi.fn<(kg: number) => void>();
  const binding: LoadBinding = {
    state: () => paired('passenger'),
    publishBikeState: vi.fn(),
    publishLoadKg,
  };
  session.setTandem(binding);
  publishLoadKg.mockClear();
  const next = { ...ride, distM: ride.distM + 100, odometerM: 100 };
  session.commit(ride, next, 10, 0.1, 0);
  expect(publishLoadKg).toHaveBeenCalledExactlyOnceWith(2 * 1.6 + 0.5 + 20);
  session.questLog.active = [];
  session.inventory = {};
  session.commit(next, { ...next, distM: next.distM + 100, odometerM: 200 }, 10, 0.1, 0);
  expect(publishLoadKg).toHaveBeenCalledTimes(2);
  expect(publishLoadKg).toHaveBeenLastCalledWith(0);
});
it.each([false, true])('driver uses reported partner load (legacy binding=%s)', (legacy) => {
  const { session, ride } = setup();
  loaded(session);
  const binding: LoadBinding = {
    state: () => paired('driver'),
    publishBikeState: vi.fn(),
    ...(legacy ? {} : { partnerLoadKg: () => 23.7 }),
  };
  session.setTandem(binding);
  const before = structuredClone(session.state);
  const next = { ...ride, distM: ride.distM + 100, odometerM: 100 };
  const input = {
    ...simInputFromRide({
      prevDistM: 0,
      nextDistM: 100,
      realDtS: 10,
      speedMps: 10,
      grade: 0.1,
      brake: 0,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: true,
      loadKg: tandemLoadKg(2 * 1.6 + 0.5 + 20, legacy ? 0 : 23.7),
    }),
    coldStaminaMul: seasonById(session.seasonId).coldStaminaMul,
  };
  const expected = stepSim(before, input, session.difficulty);
  const unloaded = stepSim(before, { ...input, loadKg: tandemLoadKg(23.7, 0) }, session.difficulty);
  session.commit(ride, next, 10, 0.1, 0);
  expect(session.state).toEqual(expected.state);
  expect(before.fuelL - session.state.fuelL).toBeCloseTo(fuelUsedL(input, session.difficulty), 12);
  expect(before.fuelL - session.state.fuelL).toBeCloseTo(before.fuelL - expected.state.fuelL, 12);
  if (!legacy) expect(session.state.fuelL).toBeLessThan(unloaded.state.fuelL);
});
it('passenger commit still works with a legacy binding', () => {
  const { session, ride } = setup();
  loaded(session);
  session.setTandem({ state: () => paired('passenger'), publishBikeState: () => {} });
  const fuel = session.state.fuelL;
  session.commit(ride, { ...ride, distM: ride.distM + 100, odometerM: 100 }, 10, 0.1, 0);
  expect(session.state.fuelL).toBe(fuel);
});
