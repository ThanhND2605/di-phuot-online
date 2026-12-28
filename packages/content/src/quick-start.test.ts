import { parsePrepChoice, quickStart } from '@phuot/shared';
import type { BikeOption, DifficultyId } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import {
  bikes,
  difficulties,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
  quickStartPreset,
} from './index.ts';

const input = {
  last: null,
  preset: quickStartPreset,
  seed: 1,
  startWeekday: 6,
  difficulties,
  bikes,
  catalog: items,
  limits: packLimits,
  maintenancePrices: maintenanceVnd,
};
const ids = Object.keys(difficulties) as DifficultyId[];

describe('quick start preset', () => {
  it('is the relaxed ride on the cheapest bike, with water, food, rain gear and a camera', () => {
    expect(parsePrepChoice(quickStartPreset)).toEqual(quickStartPreset);
    expect(quickStartPreset.difficultyId).toBe('relaxed');
    expect(quickStartPreset.bikeId).toBe('wave');
    expect(quickStartPreset.inventory.water).toBeGreaterThanOrEqual(1);
    expect(quickStartPreset.inventory['dry-food']).toBeGreaterThanOrEqual(1);
    expect(quickStartPreset.inventory.raincoat).toBe(1);
    expect(quickStartPreset.inventory.camera).toBe(1);
    expect(quickStart(input).choice).toEqual(quickStartPreset);
  });

  it.each(ids.flatMap((difficultyId) => bikes.map((bike) => [difficultyId, bike.id] as const)))(
    'starts on %s with %s without changing the bag',
    (difficultyId: DifficultyId, bikeId: BikeOption['id']) => {
      const last = { ...quickStartPreset, difficultyId, bikeId };
      const { choice, result } = quickStart({ ...input, last });
      expect(choice).toEqual(last);
      // Còn đủ tiền ăn ngủ dọc đường, không chỉ vừa đủ để xuất phát.
      expect(result.state.moneyVnd).toBeGreaterThanOrEqual(200_000);
    },
  );
});

it('the km stone on the title screen tells the truth about Meo Vac', () => {
  const stop = haGiangRoute.stops.find((entry) => entry.id === 'meo-vac');
  if (!stop) throw new Error('missing meo-vac');
  expect(Math.round(stop.distM / 1000)).toBe(166);
});
