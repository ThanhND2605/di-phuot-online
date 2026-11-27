import { expect, it } from 'vitest';
import { branchLandmarks, haGiangNetwork, haGiangRoute, landmarks } from '@phuot/content';
import { createLocalProjection } from '@phuot/shared';
import { FOOTPRINT, ROAD_CLEAR_M, placeLandmarks } from './LandmarkLayer';
import { createLandmarkModel } from './landmark-models';

it('preserves all four placements exactly against the original main-road algorithm', () => {
  const projection = createLocalProjection(haGiangRoute.origin);
  const legacy = landmarks.map((def) => {
    const local = projection.toLocal(def);
    let nearest = haGiangRoute.points[0]!;
    let best = Infinity;
    for (const point of haGiangRoute.points) {
      const d = Math.hypot(point.x - local.x, point.y - local.y);
      if (d < best) [best, nearest] = [d, point];
    }
    const need = ROAD_CLEAR_M + FOOTPRINT[def.id]!.frontM;
    const scale = best > 0 && best < need ? need / best : 1;
    return {
      id: def.id,
      x: nearest.x + (local.x - nearest.x) * scale,
      y: nearest.y + (local.y - nearest.y) * scale,
      headingRad: (def.headingDeg * Math.PI) / 180,
      exclusionM: def.exclusionM,
      roadElevM: nearest.elevM,
    };
  });
  expect(placeLandmarks(haGiangNetwork, landmarks)).toEqual(legacy);
});

it('clears every real network edge and faces the parking area', () => {
  const p = placeLandmarks(haGiangNetwork, branchLandmarks)[0]!;
  const need = ROAD_CLEAR_M + FOOTPRINT[p.id]!.frontM;
  for (const segment of haGiangNetwork.segments)
    for (let i = 1; i < segment.points.length; i++) {
      const a = segment.points[i - 1]!,
        b = segment.points[i]!;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
      );
      expect(Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)).toBeGreaterThanOrEqual(
        need - 1e-6,
      );
    }
  const stop = createLocalProjection(haGiangNetwork.origin).toLocal(branchLandmarks[0]!);
  expect(
    Math.sin(p.headingRad) * (stop.x - p.x) - Math.cos(p.headingRad) * (stop.y - p.y),
  ).toBeGreaterThan(0);
});

it('merges the flag and summit into one vertex-colour mesh within budget', () => {
  for (const def of [...landmarks, ...branchLandmarks]) {
    const mesh = createLandmarkModel(def.id);
    const triangles = mesh.geometry.getAttribute('position').count / 3;
    console.info(def.id, triangles, 'triangles');
    expect(triangles).toBeLessThanOrEqual(3000);
    expect(mesh.geometry.groups).toHaveLength(0);
    expect(mesh.material.vertexColors).toBe(true);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
