import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  rentalPoints,
} from '@phuot/content';
import { createTandemSession, initSteerRide, type SaveGame } from '@phuot/shared';
import { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { createTandemStore } from './tandem-store';
import * as runtime from './tandem-runtime';

vi.mock('./room-client', () => ({ getRoomStore: () => undefined }));
afterEach(() => {
  vi.restoreAllMocks();
  useGameStore.setState(null, true);
});
it('R7 successful rent persists the rented tandem status after dispatch', () => {
  const rental = rentalPoints.find((p) => p.stopId === 'yen-minh');
  if (!rental) throw new Error('Missing Yen Minh rental');
  const ride = initSteerRide(haGiangNetwork, {
    ...rental,
    dir: 1,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  const sim = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1'),
    ride,
    { economy, haGiangPois, network: haGiangNetwork },
    haGiangRoute,
    { write: () => true },
  );
  sim.state.moneyVnd = 5_000_000;
  const me = '11111111-1111-4111-8111-111111111111';
  const store = createTandemStore({
    me,
    room: { sendSignal: async () => true, onSignal: () => () => {} },
    now: () => 100,
    newId: () => 'id',
    setInterval: () => 0,
    clearInterval: () => {},
    getCtx: () => runtime.tandemCtx(sim, 'riding'),
    initial: { ...createTandemSession(me), state: { kind: 'stranded', status: 'walking' } },
  });
  const instance = new runtime.TandemRuntime({
    me,
    store,
    sim,
    sync: { motionOf: () => null },
    now: () => 100,
  });
  const saves: SaveGame[] = [];
  vi.spyOn(sim, 'saveNow').mockImplementation(() => {
    saves.push(sim.toSave());
    return true;
  });
  instance.attach();
  try {
    expect(instance.rentHere('exciter')).toBe('success');
    expect(store.getState().session.state).toEqual({ kind: 'solo', status: 'rented' });
    expect(sim.toSave().tandem).toEqual({ status: 'rented' });
    expect(saves.length).toBeGreaterThan(0);
    expect(saves.at(-1)?.tandem).toEqual({ status: 'rented' });
    expect(saves.at(-1)?.bikeId).toBe('exciter');
  } finally {
    instance.detach();
    store.getState().dispose();
  }
});
