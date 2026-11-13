import { parseRoute, smoothRoutePoints } from '@phuot/shared';
import type { Route } from '@phuot/shared';
import haGiangJson from '../routes/ha-giang.json';

// Validate once at import so malformed route data fails early; parsing takes only a few milliseconds.
const parsed = parseRoute(haGiangJson);
// Smooth polyline corners to prevent vehicle jolts; preserve distM so stop kilometres stay fixed.
export const haGiangRoute: Route = { ...parsed, points: smoothRoutePoints(parsed.points) };
