import { roadSign, stripHeights, stripWindow } from '@phuot/shared';
import { expect, it } from 'vitest';
import { haGiangNetwork, haGiangTrip } from './index.ts';

const sign = (segmentId: string, distM: number, dir: 1 | -1 = 1) => {
  const found = roadSign(haGiangNetwork, { segmentId, distM, dir }, haGiangTrip.mainSegmentId);
  return found && [found.stop.id, Math.round(found.distM / 100) / 10];
};

it('points to the right places on the real roads', () => {
  expect(sign('ha-giang', 149_500)).toEqual(['ma-pi-leng', 4.7]);
  expect(sign('ha-giang', 111_700)).toEqual(['dinh-thu-ho-vuong', 17.2]);
  expect(sign('ha-giang', 149_500, -1)).toEqual(['pho-co-dong-van', 6.4]);
  // Past the last stop the loop begins, and at its end lies the town where the trip started.
  expect(sign('ha-giang', 165_600)).toEqual(['du-gia', 69.8]);
  expect(sign('vong-du-gia', 100_000)).toEqual(['tp-ha-giang', 37.9]);
  // Both ways up lead to the flag tower, and back down to the main road.
  expect(sign('lung-cu-sa-phin', 0)).toEqual(['cot-co-lung-cu', 27]);
  expect(sign('lung-cu-ma-le', 0)).toEqual(['cot-co-lung-cu', 23.2]);
  expect(sign('lung-cu-cot-co', 0, -1)).toEqual(['pho-co-dong-van', 9.4]);
});

it('draws a strip with real heights at every place of every road, both ways', () => {
  for (const segment of haGiangNetwork.segments)
    for (let distM = 0; distM <= segment.lengthM; distM += 997)
      for (const dir of [1, -1] as const) {
        const strip = stripWindow(segment, distM, dir);
        const where = `${segment.id} ${distM} ${dir}`;
        expect((strip.toM - strip.fromM) * dir, where).toBeGreaterThan(0);
        expect(strip.rider, where).toBeGreaterThanOrEqual(0);
        expect(strip.rider, where).toBeLessThanOrEqual(1);
        expect(strip.stops.length, where).toBeLessThanOrEqual(3);
        for (const height of stripHeights(segment, strip, 60)) {
          expect(height, where).toBeGreaterThan(50);
          expect(height, where).toBeLessThan(1700);
        }
      }
});
