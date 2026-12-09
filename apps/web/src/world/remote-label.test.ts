import { describe, expect, it } from 'vitest';
import { remoteLabelScale } from './remote-label';

describe('remote label size', () => {
  it('uses bounded, nondecreasing world widths', () => {
    expect(remoteLabelScale(0)).toBe(0.5);
    expect(remoteLabelScale(10)).toBeCloseTo(1.1);
    expect(remoteLabelScale(100)).toBe(11);
    expect(remoteLabelScale(1000)).toBe(32);
    let previous = 0;
    for (let distance = 0; distance <= 1000; distance++) {
      const scale = remoteLabelScale(distance);
      expect(scale).toBeGreaterThanOrEqual(previous);
      expect(scale).toBeGreaterThanOrEqual(0.5);
      expect(scale).toBeLessThanOrEqual(32);
      previous = scale;
    }
  });
  it('keeps a 22–28 pixel sprite at 768px and FOV 65 from 5 to 150 metres', () => {
    for (let distance = 5; distance <= 150; distance++) {
      const pixels =
        (remoteLabelScale(distance) * (192 / 512) * 768) /
        (2 * distance * Math.tan((65 * Math.PI) / 360));
      expect(pixels).toBeGreaterThanOrEqual(22);
      expect(pixels).toBeLessThanOrEqual(28);
    }
  });
});
