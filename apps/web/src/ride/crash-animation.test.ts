import { describe, expect, it } from 'vitest';
import { crashPose } from './crash-animation';
import { CRASH_RECOVERY_MS } from './sim-session';

const tiers = ['light', 'scrape', 'heavy'] as const;
describe('crashPose', () => {
  for (const tier of tiers) {
    it(`${tier}: boundaries, finite values, fade bounds and exact recovery`, () => {
      const duration = CRASH_RECOVERY_MS[tier] / 1000;
      const rest = crashPose(tier, duration);
      expect(rest).toEqual({
        bikeRollRad: -0,
        bikeSlideM: 0,
        riderOffset: { right: 0, up: 0, forward: 0 },
        riderSpinRad: 0,
        shakeM: 0,
        fade: 0,
        done: true,
      });
      expect(crashPose(tier, 0)).toEqual({ ...rest, done: false });
      expect(crashPose(tier, duration + 100)).toEqual(rest);
      for (let frame = 0; frame <= duration * 60; frame++) {
        const pose = crashPose(tier, frame / 60);
        for (const value of [
          pose.bikeRollRad,
          pose.bikeSlideM,
          pose.riderSpinRad,
          pose.shakeM,
          pose.fade,
          ...Object.values(pose.riderOffset),
        ]) {
          expect(Number.isFinite(value)).toBe(true);
        }
        expect(pose.fade).toBeGreaterThanOrEqual(0);
        expect(pose.fade).toBeLessThanOrEqual(tier === 'light' ? 0.2 : 1);
        expect(pose.done).toBe(frame >= duration * 60);
      }
    });
  }
  it('orders severity at every sampled wall time', () => {
    for (let frame = 0; frame <= 420; frame++) {
      const poses = tiers.map((tier) => crashPose(tier, frame / 60));
      for (let i = 1; i < poses.length; i++) {
        const smaller = poses[i - 1]!;
        const larger = poses[i]!;
        for (const key of ['riderSpinRad', 'shakeM', 'fade', 'bikeSlideM'] as const)
          expect(larger[key]).toBeGreaterThanOrEqual(smaller[key]);
        for (const key of ['right', 'up', 'forward'] as const)
          expect(larger.riderOffset[key]).toBeGreaterThanOrEqual(smaller.riderOffset[key]);
      }
    }
  });
  it('rejects invalid times and supports a reusable output buffer', () => {
    for (const time of [-1, NaN, Infinity, -Infinity])
      expect(() => crashPose('heavy', time)).toThrow(RangeError);
    const buffer = crashPose('light', 0);
    expect(crashPose('heavy', 1.5, buffer)).toBe(buffer);
    expect(buffer).toEqual(crashPose('heavy', 1.5));
  });
});
