import { buildRoadRibbon } from '@phuot/shared';
import type { RoutePointLike } from '@phuot/shared';
import { describe, expect, it } from 'vitest';

import haGiangJson from '../routes/ha-giang.json';
import { haGiangRoute } from './routes.ts';

// RoadStreamer uses TERRAIN_CARVE.halfWidthM (terrain-config.ts) and liftM=0.15.
const options = { halfWidthM: 3.5, liftM: 0.15 };

// A triangle facing down means the left and right road edges crossed (a fold in the ribbon).
function foldedTriangles(points: readonly RoutePointLike[], lengthM: number): string[] {
  const folds: string[] = [];
  for (let fromDistM = 0; fromDistM < lengthM; fromDistM += 500) {
    const mesh = buildRoadRibbon(points, fromDistM, Math.min(fromDistM + 500, lengthM), options);
    const p = mesh.positions;
    for (let o = 0; o < mesh.indices.length; o += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (mesh.indices[o + k] ?? 0) * 3) as [
        number,
        number,
        number,
      ];
      const crossY =
        ((p[b + 2] ?? 0) - (p[a + 2] ?? 0)) * ((p[c] ?? 0) - (p[a] ?? 0)) -
        ((p[b] ?? 0) - (p[a] ?? 0)) * ((p[c + 2] ?? 0) - (p[a + 2] ?? 0));
      if (!(crossY > 0)) folds.push(`chunk ${fromDistM} triangle ${o / 3}`);
    }
  }
  return folds;
}

describe('Ha Giang road ribbon has no folded triangles on the full route', () => {
  it('source polyline', () => {
    expect(foldedTriangles(haGiangJson.points, haGiangJson.lengthM)).toEqual([]);
  });

  it('smoothed runtime route', () => {
    expect(foldedTriangles(haGiangRoute.points, haGiangRoute.lengthM)).toEqual([]);
  });
});
