import { expect, it } from 'vitest';
import { PhotoFrameSchema } from '@phuot/shared';
import { keepsakes, keepsakeFrames, photoOptions } from './index';
it('defines exactly the two earned frames separately from ordinary frames', () => {
  expect(keepsakeFrames).toHaveLength(2);
  expect(keepsakeFrames.map((frame) => frame.id).sort()).toEqual(
    keepsakes
      .filter((item) => item.kind === 'photo-frame')
      .map((item) => item.id)
      .sort(),
  );
  for (const frame of keepsakeFrames) {
    expect(PhotoFrameSchema.safeParse(frame).success).toBe(true);
    expect(photoOptions.frames.some((ordinary) => ordinary.id === frame.id)).toBe(false);
  }
});
