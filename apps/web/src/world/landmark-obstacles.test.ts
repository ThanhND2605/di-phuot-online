import { expect, it } from 'vitest';
import { Box3 } from 'three';
import { haGiangNetwork, landmarks, stopLandmarks } from '@phuot/content';
import { insideObstacle, sweepObstacles } from '@phuot/shared';
import { LandmarkLayer, placeLandmarks } from './LandmarkLayer';
import { createLandmarkModel } from './landmark-models';

it.each(stopLandmarks.map((def) => [def.id, def] as const))(
  '%s blocks a centre sweep with the exact rotated model envelope',
  (id, def) => {
    // An oblique heading catches sign errors in the Three-to-route conversion.
    const placement = placeLandmarks(haGiangNetwork, [{ ...def, headingDeg: 37 }])[0];
    if (placement === undefined) throw new Error(`Missing ${id}`);
    const layer = new LandmarkLayer([placement]);
    const mesh = createLandmarkModel(id);
    const bounds = new Box3().setFromObject(mesh);
    const obstacles = layer.obstaclesNear(placement.x, placement.y, 50);
    expect(obstacles).toHaveLength(1);
    const obstacle = obstacles[0];
    if (obstacle === undefined || obstacle.shape !== 'box') throw new Error('Missing stop box');
    expect(obstacle.kind).toBe('house');
    expect(obstacle.halfWidthM * 2).toBeCloseTo(bounds.max.x - bounds.min.x, 6);
    expect(obstacle.halfLengthM * 2).toBeCloseTo(bounds.max.z - bounds.min.z, 6);
    const c = Math.cos(obstacle.headingRad),
      s = Math.sin(obstacle.headingRad);
    const point = (w: number, l: number) => ({
      x: obstacle.x + w * c + l * s,
      y: obstacle.y - w * s + l * c,
    });
    expect(insideObstacle(obstacle, obstacle.x, obstacle.y)).toBe(true);
    const outside = point(obstacle.halfWidthM + 2, 0);
    expect(insideObstacle(obstacle, outside.x, outside.y)).toBe(false);
    const start = point(0, -obstacle.halfLengthM - 2);
    const end = point(0, obstacle.halfLengthM + 2);
    const hit = sweepObstacles(obstacles, start.x, start.y, end.x, end.y);
    expect(hit).not.toBeNull();
    expect(hit?.t).toBeGreaterThan(0);
    expect(hit?.t).toBeLessThan(0.5);
    const a = point(obstacle.halfWidthM + 2, -obstacle.halfLengthM - 2);
    const b = point(obstacle.halfWidthM + 2, obstacle.halfLengthM + 2);
    expect(sweepObstacles(obstacles, a.x, a.y, b.x, b.y)).toBeNull();
    // Check the transformed vertices, including any asymmetric model centre.
    const vertices = mesh.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        z = vertices.getZ(i);
      const r = placement.headingRad;
      const wx = placement.x + Math.cos(r) * x + Math.sin(r) * z;
      const wy = placement.y + Math.sin(r) * x - Math.cos(r) * z;
      const dx = wx - obstacle.x,
        dy = wy - obstacle.y;
      expect(Math.abs(dx * c - dy * s)).toBeLessThanOrEqual(obstacle.halfWidthM + 1e-8);
      expect(Math.abs(dx * s + dy * c)).toBeLessThanOrEqual(obstacle.halfLengthM + 1e-8);
    }
    layer.group.visible = false;
    expect(layer.obstaclesNear(obstacle.x, obstacle.y, 0)).toEqual(obstacles);
    expect(layer.obstaclesNear(placement.x + 10000, placement.y, 1)).toEqual([]);
    mesh.geometry.dispose();
    mesh.material.dispose();
    layer.dispose();
    expect(layer.obstaclesNear(obstacle.x, obstacle.y, 0)).toEqual([]);
  },
);

it('preserves legacy landmarks without obstacles and appends existing obstacles', () => {
  const layer = new LandmarkLayer(placeLandmarks(haGiangNetwork, landmarks));
  const def = landmarks.find((p) => p.id === 'cong-troi-quan-ba');
  if (def === undefined) throw new Error('Missing legacy landmark');
  const placement = placeLandmarks(haGiangNetwork, [def])[0];
  if (placement === undefined) throw new Error('Missing legacy placement');
  const tree = { shape: 'circle' as const, kind: 'tree' as const, x: 0, y: 0, radiusM: 1 };
  expect(layer.obstaclesNear(placement.x, placement.y, 50)).toEqual([]);
  expect(layer.obstaclesNear(0, 0, 1, [tree])).toEqual([tree]);
  layer.dispose();
});
