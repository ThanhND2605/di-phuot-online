import { expect, it } from 'vitest';
import { branchLandmarks, landmarks, LandmarkSchema } from './landmarks';
import { haGiangNetwork } from './network';

it('sources the branch landmark from its network stop without extending the legacy list', () => {
  expect(landmarks).toHaveLength(4);
  const def = branchLandmarks.find((l) => l.id === 'cot-co-lung-cu')!;
  const stop = haGiangNetwork.segments
    .find((s) => s.id === 'lung-cu-cot-co')!
    .stops.find((s) => s.id === def.stopId)!;
  expect(LandmarkSchema.safeParse(def).success).toBe(true);
  expect([def.lat, def.lon]).toEqual([stop.lat, stop.lon]);
  expect(def.source.length).toBeGreaterThan(0);
});
