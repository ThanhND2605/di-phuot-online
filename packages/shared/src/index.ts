export { clamp } from './math/clamp.ts';
export { EARTH_RADIUS_M, createLocalProjection, haversineDistance } from './geo/projection.ts';
export type { LatLon, Vec2 } from './geo/projection.ts';
export {
  cumulativeDistances,
  polylineLength,
  projectOntoPolyline,
  smoothByDistance,
} from './geo/polyline.ts';
export { simplifyDouglasPeucker } from './geo/simplify.ts';
