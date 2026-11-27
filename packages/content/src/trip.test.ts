import { expect, it } from 'vitest';
import { validateTrip } from '@phuot/shared';
import { haGiangNetwork, haGiangTrip } from './index.ts';

it('validates the Ha Giang trip against its network and exports it for World content', () => {
  expect(() => validateTrip(haGiangTrip, haGiangNetwork)).not.toThrow();
  expect(haGiangNetwork.segments.some((segment) => segment.id === haGiangTrip.loopSegmentId)).toBe(
    true,
  );
});
