import {
  createLocalProjection,
  cumulativeDistances,
  parseRoute,
  projectOntoPolyline,
  simplifyDouglasPeucker,
  smoothByDistance,
  type LatLon,
  type Route,
  type Vec2,
} from '@phuot/shared';
import type { RouteConfig } from './route-config.ts';

type ProfilePoint = LatLon & Vec2 & { elevM: number; profileDistance: number };

const round = (value: number, places: number): number => Number(value.toFixed(places));

function elevationAt(
  distance: number,
  distances: readonly number[],
  elevations: readonly number[],
): number {
  let low = 0;
  let high = distances.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (distances[middle]! < distance) low = middle + 1;
    else high = middle;
  }
  if (low === 0) return elevations[0]!;
  const before = low - 1;
  const fraction = (distance - distances[before]!) / (distances[low]! - distances[before]!);
  return elevations[before]! + fraction * (elevations[low]! - elevations[before]!);
}

export async function buildRoute(input: {
  path: LatLon[];
  config: RouteConfig;
  sampleElevations: (points: readonly LatLon[]) => Promise<number[]>;
  generatedAt: string;
  origin?: LatLon;
}): Promise<Route> {
  const { path, config } = input;
  const origin = input.origin ?? path[0];
  if (origin === undefined) throw new Error('Route path needs at least two distinct points');
  const projection = createLocalProjection(origin);

  // OSM ways can repeat nodes at joins; remove zero-length segments before sampling.
  const unique: Array<LatLon & Vec2> = [];
  for (const point of path) {
    const local = projection.toLocal(point);
    const previous = unique.at(-1);
    if (previous && Math.hypot(local.x - previous.x, local.y - previous.y) < 0.01) continue;
    unique.push({ ...point, ...local });
  }
  if (unique.length < 2) throw new Error('Route path needs at least two distinct points');

  // Sample the DEM densely so a long straight road segment cannot skip a hill.
  const dense: Array<LatLon & Vec2> = [unique[0]!];
  for (let index = 1; index < unique.length; index++) {
    const a = unique[index - 1]!;
    const b = unique[index]!;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / config.densifyMaxSegmentM);
    for (let step = 1; step < steps; step++) {
      const local = {
        x: a.x + ((b.x - a.x) * step) / steps,
        y: a.y + ((b.y - a.y) * step) / steps,
      };
      dense.push({ ...projection.toLatLon(local), ...local });
    }
    dense.push(b);
  }
  const denseDistances = cumulativeDistances(dense);
  const rawElevations = await input.sampleElevations(dense);
  if (
    rawElevations.length !== dense.length ||
    rawElevations.some((value) => !Number.isFinite(value))
  ) {
    throw new Error('Elevation sampler returned an incorrect count or non-finite value');
  }
  // Distance-window smoothing suppresses DEM noise beside cut mountain roads.
  const elevations = smoothByDistance(
    rawElevations,
    denseDistances,
    config.elevationSmoothingWindowM,
  );
  const profile: ProfilePoint[] = dense.map((point, index) => ({
    ...point,
    elevM: elevations[index]!,
    profileDistance: denseDistances[index]!,
  }));

  // Simplify only in the road plane; retain original objects and their profile distances.
  const simplified = simplifyDouglasPeucker(profile, config.simplifyToleranceM);
  const output: ProfilePoint[] = [simplified[0]!];
  for (let index = 1; index < simplified.length; index++) {
    const a = simplified[index - 1]!;
    const b = simplified[index]!;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / config.outputMaxSegmentM);
    // Refill long chords; elevation comes from the smoothed dense profile, not chord endpoints.
    for (let step = 1; step < steps; step++) {
      const fraction = step / steps;
      const local = { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
      const profileDistance =
        a.profileDistance + (b.profileDistance - a.profileDistance) * fraction;
      output.push({
        ...projection.toLatLon(local),
        ...local,
        profileDistance,
        elevM: elevationAt(profileDistance, denseDistances, elevations),
      });
    }
    output.push(b);
  }

  // Recompute game distance on the final geometry, including simplified chords.
  const distances = cumulativeDistances(output);
  const roundedPoints = output.map((point, index) => ({
    lat: round(point.lat, 6),
    lon: round(point.lon, 6),
    x: round(point.x, 1),
    y: round(point.y, 1),
    elevM: round(point.elevM, 1),
    distM: round(distances[index]!, 1),
  }));
  // Rounding may merge very close distances; always retain the final endpoint.
  const points = [roundedPoints[0]!];
  for (let index = 1; index < roundedPoints.length; index++) {
    const point = roundedPoints[index]!;
    if (index === roundedPoints.length - 1) {
      while (points.length > 1 && points.at(-1)!.distM >= point.distM) points.pop();
      if (point.distM <= points.at(-1)!.distM) throw new Error('Route is too short after rounding');
      points.push(point);
    } else if (point.distM > points.at(-1)!.distM) {
      points.push(point);
    }
  }
  const lengthM = points.at(-1)!.distM;

  // Landmark coordinates are approximate; snap them to the final road and reject distant ones.
  const stops = config.stops.map((stop) => {
    const projected = projectOntoPolyline(output, projection.toLocal(stop));
    if (projected.offset > config.maxStopOffsetM) {
      throw new Error(`Stop ${stop.name} is ${projected.offset.toFixed(0)} m from the route`);
    }
    return {
      id: stop.id,
      name: stop.name,
      kind: stop.kind,
      lat: round(stop.lat, 6),
      lon: round(stop.lon, 6),
      distM: round(projected.distanceAlong, 1),
      offsetM: round(projected.offset, 1),
    };
  });
  stops.sort((a, b) => a.distM - b.distM);
  return parseRoute({
    schemaVersion: 1,
    id: config.id,
    name: config.name,
    attribution: config.attribution,
    generatedAt: input.generatedAt,
    origin: { lat: round(origin.lat, 6), lon: round(origin.lon, 6) },
    lengthM,
    points,
    stops,
  });
}
