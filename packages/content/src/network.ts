import { parseRoadNetwork, smoothRoutePoints } from '@phuot/shared';
import { parseRoute } from '@phuot/shared';
import type { RoadNetwork, Route } from '@phuot/shared';
import haGiangJson from '../networks/ha-giang.json' with { type: 'json' };

const parsed = parseRoadNetwork(haGiangJson);
const mainSegment = parsed.segments.find((segment) => segment.id === 'ha-giang');
if (!mainSegment) throw new Error('Ha Giang network is missing its main segment');

const parsedMainRoute = parseRoute({
  id: mainSegment.id,
  name: mainSegment.name,
  schemaVersion: parsed.schemaVersion,
  attribution: parsed.attribution,
  origin: parsed.origin,
  generatedAt: parsed.generatedAt,
  lengthM: mainSegment.lengthM,
  stops: mainSegment.stops,
  points: mainSegment.points,
});
// Smooth the main segment once and share the same points array with the network.
export const haGiangRoute: Route = {
  ...parsedMainRoute,
  points: smoothRoutePoints(parsedMainRoute.points),
};

export const haGiangNetwork: RoadNetwork = {
  ...parsed,
  segments: parsed.segments.map((segment) => ({
    ...segment,
    points:
      segment.id === haGiangRoute.id ? haGiangRoute.points : smoothRoutePoints(segment.points),
  })),
};
