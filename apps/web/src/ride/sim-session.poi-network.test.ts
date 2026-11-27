import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
} from '@phuot/content';
import type { NetRideState, Poi } from '@phuot/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const loop = 'vong-du-gia';
const fuel = haGiangPois.pois.find((poi) => poi.id === 'fuel-node-11882919770')!;

function setup(segmentId: string, distM: number, dir: 1 | -1 = 1, pois = haGiangPois.pois) {
  const ride: NetRideState = {
    segmentId,
    distM,
    dir,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  return new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    ride,
    { economy, network: haGiangNetwork, haGiangPois: { ...haGiangPois, pois } },
    haGiangRoute,
    { write: () => true },
  );
}

afterEach(() => useGameStore.setState(null, true));

describe('POIs across the real Ha Giang network', () => {
  it.each([1, -1] as const)('finds and opens loop fuel 50 m away in direction %s', (dir) => {
    expect(fuel.segmentId).toBe(loop);
    const session = setup(loop, fuel.distM + 50, dir);
    expect(useGameStore.getState()?.nearbyPoi).toEqual(fuel);
    session.openMenu(fuel);
    expect(session.menu).toEqual(fuel);
    expect(useGameStore.getState()?.menu).toEqual(fuel);
  });

  it('rejects a main-road POI at the exact same local distance on the loop', () => {
    const mainPoi = haGiangPois.pois.find((poi) => poi.segmentId === undefined)!;
    // Copy a real main-road POI onto this local distance to force a cross-segment collision.
    const collision: Poi = { ...mainPoi, distM: fuel.distM + 50 };
    const session = setup(loop, collision.distM, 1, [collision, ...haGiangPois.pois]);
    expect(useGameStore.getState()?.nearbyPoi).toEqual(fuel);
    session.openMenu(collision);
    expect(session.menu).toBeUndefined();
    session.openMenu(fuel);
    expect(session.menu).toEqual(fuel);
  });

  it('announces lower-distance loop POIs ahead only when travelling backwards', () => {
    setup(loop, fuel.distM + 200, -1);
    expect(useGameStore.getState()?.upcomingPoi).toEqual(fuel);
    expect(useGameStore.getState()?.nearbyPoi).toBeUndefined();
    setup(loop, fuel.distM + 200, 1);
    expect(useGameStore.getState()?.upcomingPoi?.id).not.toBe(fuel.id);
  });

  it('preserves the inclusive 120 m visit radius on the loop', () => {
    const inside = setup(loop, fuel.distM + 120);
    expect(useGameStore.getState()?.nearbyPoi).toEqual(fuel);
    inside.openMenu(fuel);
    expect(inside.menu).toEqual(fuel);
    const outside = setup(loop, fuel.distM + 121);
    expect(useGameStore.getState()?.nearbyPoi).toBeUndefined();
    outside.openMenu(fuel);
    expect(outside.menu).toBeUndefined();
  });

  it('still finds and opens a legacy POI on the main road', () => {
    const mainPoi = haGiangPois.pois.find((poi) => poi.segmentId === undefined)!;
    const session = setup(haGiangRoute.id, mainPoi.distM);
    expect(useGameStore.getState()?.nearbyPoi).toEqual(mainPoi);
    session.openMenu(mainPoi);
    expect(session.menu).toEqual(mainPoi);
  });
});
