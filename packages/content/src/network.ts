import { parseRoadNetwork, smoothRoutePoints } from '@phuot/shared';
import type { RoadNetwork } from '@phuot/shared';
import haGiangJson from '../networks/ha-giang.json';
import { haGiangRoute } from './routes.ts';

const parsed = parseRoadNetwork(haGiangJson);
export const haGiangNetwork: RoadNetwork = {
  ...parsed,
  segments: parsed.segments.map((segment) => ({
    ...segment,
    // Reuse the rendered main road so smoothing twice cannot change its geometry.
    // Branch smoothing preserves distM so junctions and stops keep their chainages.
    points:
      segment.id === haGiangRoute.id ? haGiangRoute.points : smoothRoutePoints(segment.points),
  })),
};
