import type { RoadCarveOptions } from '@phuot/shared';

export const TERRAIN_CARVE = {
  halfWidthM: 3.5,
  shoulderM: 4,
  blendM: 24,
  sinkM: 0.3,
} satisfies Omit<RoadCarveOptions, 'points'>;
