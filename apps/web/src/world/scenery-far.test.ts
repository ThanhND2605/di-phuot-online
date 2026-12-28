import { seasonById } from '@phuot/content';
import { describe, expect, it } from 'vitest';
import { createSceneryModel, FAR_SCENERY } from './scenery-models';

describe('scenery seen from far away', () => {
  const season = seasonById('tam-giac-mach');
  it.each([...FAR_SCENERY])('%s keeps its size on screen with far fewer triangles', (kind) => {
    const near = createSceneryModel(kind, season);
    const far = createSceneryModel(kind, season, true);
    const triangles = ({ geometry }: typeof near) => geometry.index!.count / 3;
    expect(triangles(far)).toBeLessThanOrEqual(Math.min(48, triangles(near) * 0.4));
    near.geometry.computeBoundingBox();
    far.geometry.computeBoundingBox();
    const [a, b] = [near.geometry.boundingBox!, far.geometry.boundingBox!];
    expect(Math.abs(a.max.y - b.max.y)).toBeLessThan(0.12 * a.max.y + 0.1);
    for (const axis of ['x', 'z'] as const)
      expect(Math.abs(a.max[axis] - b.max[axis])).toBeLessThan(0.25 * a.max[axis]);
    expect(b.min.y).toBeLessThan(0.1);
    // The same shaders read both, so they need the same inputs.
    expect(Object.keys(far.geometry.attributes).sort()).toEqual(
      Object.keys(near.geometry.attributes).sort(),
    );
    for (const { geometry, material } of [near, far]) {
      geometry.dispose();
      material.dispose();
    }
  });
});
