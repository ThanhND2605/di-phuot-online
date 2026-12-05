import { seasonById } from '@phuot/content';
import { describe, expect, it } from 'vitest';
import { createSceneryModel } from './scenery-models';

describe('seasonal field render budget', () => {
  it.each(['hoa-cai', 'tam-giac-mach'] as const)('%s keeps the scenery geometry budget', (id) => {
    const { geometry, material } = createSceneryModel('corn', seasonById(id));
    try {
      // Ruộng được nhân bản nhiều lần; ngân sách phải áp dụng cả biến thể theo mùa.
      expect(
        (geometry.index?.count ?? geometry.getAttribute('position').count) / 3,
      ).toBeLessThanOrEqual(400);
      expect(geometry.groups).toHaveLength(0);
      geometry.computeBoundingBox();
      // Bán kính bông 0,53 m ở mép luống nhô 5 mm, như footprint cũ.
      expect(geometry.boundingBox!.min.x).toBeGreaterThanOrEqual(-3.51);
      expect(geometry.boundingBox!.max.x).toBeLessThanOrEqual(3.51);
      expect(geometry.boundingBox!.min.z).toBeGreaterThanOrEqual(-3);
      expect(geometry.boundingBox!.max.z).toBeLessThanOrEqual(3);
    } finally {
      geometry.dispose();
      material.dispose();
    }
  });
});
