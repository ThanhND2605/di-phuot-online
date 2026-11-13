import { buildRoadRibbon } from '@phuot/shared';
import type { RoutePointLike } from '@phuot/shared';
import { beforeAll, describe, expect, it } from 'vitest';

import haGiangJson from '../routes/ha-giang.json';
import { haGiangRoute } from './routes.ts';

// RoadStreamer uses TERRAIN_CARVE.halfWidthM (terrain-config.ts) and liftM=0.15.
const options = { halfWidthM: 3.5, liftM: 0.15 };
const chunkLengthM = 500;
const configuredWidthM = 2 * options.halfWidthM;

function componentAt(positions: Float32Array, index: number): number {
  const value = positions[index];
  if (value === undefined || !Number.isFinite(value))
    throw new Error(`Invalid ribbon component ${index}`);
  return value;
}

function measureWidths(points: readonly RoutePointLike[], lengthM: number) {
  let minWidthM = Infinity;
  let stationCount = 0;
  let wideStationCount = 0;
  let belowOneMetreCount = 0;
  for (let fromDistM = 0; fromDistM < lengthM; fromDistM += chunkLengthM) {
    const mesh = buildRoadRibbon(
      points,
      fromDistM,
      Math.min(fromDistM + chunkLengthM, lengthM),
      options,
    );
    expect(mesh.positions.length % 6).toBe(0);
    expect(mesh.positions.length).toBeGreaterThanOrEqual(12);
    // writePair stores [leftX, leftY, leftZ, rightX, rightY, rightZ].
    // The shared anchor cancels; vertical elevation is excluded from horizontal width.
    // Include both seam pairs because each chunk renders its own copy.
    for (let offset = 0; offset < mesh.positions.length; offset += 6) {
      const widthM = Math.hypot(
        componentAt(mesh.positions, offset) - componentAt(mesh.positions, offset + 3),
        componentAt(mesh.positions, offset + 2) - componentAt(mesh.positions, offset + 5),
      );
      minWidthM = Math.min(minWidthM, widthM);
      stationCount++;
      if (widthM >= 0.9 * configuredWidthM) wideStationCount++;
      if (widthM < 1) belowOneMetreCount++;
    }
  }
  expect(stationCount).toBeGreaterThanOrEqual(points.length);
  return {
    minWidthM,
    stationCount,
    belowOneMetreCount,
    wideFraction: wideStationCount / stationCount,
  };
}

describe('Ha Giang road width across every 500 metre chunk', () => {
  let measurements: Record<'original' | 'smoothed', ReturnType<typeof measureWidths>>;

  beforeAll(() => {
    measurements = {
      original: measureWidths(haGiangJson.points, haGiangJson.lengthM),
      smoothed: measureWidths(haGiangRoute.points, haGiangRoute.lengthM),
    };
  });

  describe.each(['original', 'smoothed'] as const)('%s route', (source) => {
    it('keeps every horizontal ribbon cross-section at least 3 metres wide', () => {
      expect(measurements[source].minWidthM, JSON.stringify(measurements)).toBeGreaterThanOrEqual(
        3,
      );
    });

    it('keeps at least 99 percent of cross-sections at 90 percent of the configured 7 metre width', () => {
      expect(
        measurements[source].wideFraction,
        JSON.stringify(measurements),
      ).toBeGreaterThanOrEqual(0.99);
    });
  });
});
