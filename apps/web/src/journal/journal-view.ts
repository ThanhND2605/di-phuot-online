import {
  journalCoverage,
  riddenParts,
  rideProfile,
  sampleRouteAt,
  tripDays,
  tripFalls,
  tripSummary,
  type FinishedTrip,
  type RoadNetwork,
} from '@phuot/shared';

export const MAP_WIDTH = 332;
export const MAP_HEIGHT = 416;
const MAJOR_STOPS = new Set([
  'tp-ha-giang',
  'cong-troi-quan-ba',
  'yen-minh',
  'pho-co-dong-van',
  'ma-pi-leng',
  'meo-vac',
  'cot-co-lung-cu',
  'du-gia',
]);

export interface Point {
  x: number;
  y: number;
}
export interface LabelBox extends Point {
  width: number;
  height: number;
}
export interface JournalPlace {
  segmentId: string;
  distM: number;
  stopId?: string;
  name?: string;
}

const rounded = (n: number) => Math.round(n * 10) / 10;
export const svgPath = (points: readonly Point[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${rounded(p.x)},${rounded(p.y)}`).join('');

/** Ramer–Douglas–Peucker in display pixels: keep bends and both exact endpoints. */
export function simplify(points: readonly Point[], tolerance = 0.65): Point[] {
  if (points.length <= 2) return [...points];
  const first = points[0]!;
  const last = points.at(-1)!;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const square = dx * dx + dy * dy;
  let farthest = tolerance * tolerance;
  let split = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const t = square
      ? Math.max(0, Math.min(1, ((p.x - first.x) * dx + (p.y - first.y) * dy) / square))
      : 0;
    const distance = (p.x - first.x - t * dx) ** 2 + (p.y - first.y - t * dy) ** 2;
    if (distance > farthest) {
      farthest = distance;
      split = i;
    }
  }
  return split
    ? [
        ...simplify(points.slice(0, split + 1), tolerance).slice(0, -1),
        ...simplify(points.slice(split), tolerance),
      ]
    : [first, last];
}

export function overlaps(a: LabelBox, b: LabelBox): boolean {
  return (
    a.x < b.x + b.width + 3 &&
    a.x + a.width + 3 > b.x &&
    a.y < b.y + b.height + 3 &&
    a.y + a.height + 3 > b.y
  );
}

/** A view of a saved trip only; no session, storage, DOM, or translated global state. */
export function journalView(
  trip: FinishedTrip,
  network: RoadNetwork,
  labelText: Readonly<Record<string, string>> = {},
) {
  const segments = new Map(network.segments.map((s) => [s.id, s]));
  const all = network.segments.flatMap((s) => s.points);
  const { minX, maxX, minY, maxY } = all.reduce(
    (bounds, p) => ({
      minX: Math.min(bounds.minX, p.x),
      maxX: Math.max(bounds.maxX, p.x),
      minY: Math.min(bounds.minY, p.y),
      maxY: Math.max(bounds.maxY, p.y),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  );
  const scale = Math.min(
    (MAP_WIDTH - 42) / Math.max(1, maxX - minX),
    (MAP_HEIGHT - 64) / Math.max(1, maxY - minY),
  );
  const project = (p: Point): Point => ({
    x: (MAP_WIDTH - (maxX - minX) * scale) / 2 + (p.x - minX) * scale,
    y: 32 + (maxY - p.y) * scale,
  });
  const place = (segmentId: string, distM: number): JournalPlace => {
    const segment = segments.get(segmentId);
    const stop = segment?.stops.reduce<(typeof segment.stops)[number] | undefined>(
      (best, next) =>
        !best || Math.abs(next.distM - distM) < Math.abs(best.distM - distM) ? next : best,
      undefined,
    );
    return {
      segmentId,
      distM,
      ...(stop && Math.abs(stop.distM - distM) < 1500 ? { stopId: stop.id, name: stop.name } : {}),
    };
  };
  const journal = trip.stats.journal;
  const parts = riddenParts(journal);
  const pathBetween = (segmentId: string, fromM: number, toM: number) => {
    const segment = segments.get(segmentId);
    if (!segment || fromM === toM) return '';
    const low = Math.min(fromM, toM);
    const high = Math.max(fromM, toM);
    const points = [
      sampleRouteAt(segment.points, low),
      ...segment.points.filter((p) => p.distM > low && p.distM < high),
      sampleRouteAt(segment.points, high),
    ];
    if (toM < fromM) points.reverse();
    return svgPath(simplify(points.map(project)));
  };
  // Never put two ridden parts into one polyline, including gaps on the same road.
  const ridden = parts
    .map((part) => ({ ...part, d: pathBetween(part.segmentId, part.fromM, part.toM) }))
    .filter((p) => p.d);
  const roads = network.segments.map((s) => ({
    id: s.id,
    d: svgPath(simplify(s.points.map(project))),
  }));
  const legs = (journal?.legs ?? []).filter((leg) => segments.has(leg.segmentId));
  let elapsedM = 0;
  const replay = legs.flatMap((leg) => {
    const lengthM = Math.abs(leg.toM - leg.fromM);
    const startM = elapsedM;
    elapsedM += lengthM;
    const d = pathBetween(leg.segmentId, leg.fromM, leg.toM);
    return d ? [{ d, startM, lengthM }] : [];
  });
  const main = segments.get('ha-giang') ?? network.segments[0]!;
  const first = legs[0];
  const last = legs.at(-1);
  const origin = place(first?.segmentId ?? main.id, first?.fromM ?? 0);
  // Old archives have no final position. Only infer the two unambiguous normal endings.
  const end =
    trip.stats.finishKind === 'loop'
      ? place(main.id, 0)
      : last
        ? place(last.segmentId, last.toM)
        : !trip.endedByCliff && !trip.stranded
          ? place(main.id, main.lengthM)
          : undefined;
  const pin =
    end && segments.has(end.segmentId)
      ? project(sampleRouteAt(segments.get(end.segmentId)!.points, end.distM))
      : undefined;
  const occupied: LabelBox[] = pin ? [{ x: pin.x - 13, y: pin.y - 44, width: 26, height: 44 }] : [];
  // Give the ending label its place first, so it stays beside the pin.
  const candidatesStops = network.segments.flatMap((segment) =>
    segment.stops.filter((stop) => MAJOR_STOPS.has(stop.id)).map((stop) => ({ segment, stop })),
  );
  const stops = candidatesStops
    .sort((a, b) => Number(b.stop.id === end?.stopId) - Number(a.stop.id === end?.stopId))
    .map(({ segment, stop }) => {
      const point = project(sampleRouteAt(segment.points, stop.distM));
      const visited = parts.some(
        (p) =>
          p.segmentId === segment.id && stop.distM >= p.fromM - 100 && stop.distM <= p.toM + 100,
      );
      const text = labelText[stop.id] ?? stop.name;
      // Conservative text bounds include the paper halo and work with fallback fonts too.
      const width = Math.min(MAP_WIDTH - 8, Array.from(text).length * 8.2 + 6);
      const height = 21;
      const preferred =
        stop.id === 'meo-vac' || (stop.id === 'tp-ha-giang' && trip.stats.finishKind === 'loop')
          ? [[point.x - width / 2, point.y + 12]]
          : point.x > MAP_WIDTH * 0.7
            ? [
                [point.x - width - 28, point.y - 24],
                [point.x - width - 28, point.y - 4],
              ]
            : [];
      const candidates = [
        ...preferred,
        [point.x + 10, point.y - 4],
        [point.x - width - 10, point.y - 4],
        [point.x - width / 2, point.y + 12],
        [point.x - width / 2, point.y - 31],
        ...Array.from({ length: 34 }, (_, i) => [
          point.x - width / 2,
          point.y + (i % 2 ? -1 : 1) * (32 + Math.floor(i / 2) * 24),
        ]),
      ];
      const boxes = candidates.map(([x, y]) => ({
        x: Math.max(4, Math.min(MAP_WIDTH - width - 4, x!)),
        y: Math.max(4, Math.min(MAP_HEIGHT - height - 4, y!)),
        width,
        height,
      }));
      const box = boxes.find((b) => occupied.every((o) => !overlaps(b, o))) ?? boxes[0]!;
      occupied.push(box);
      return { id: stop.id, name: stop.name, point, visited, text, box };
    });
  const profile = rideProfile(
    journal,
    (id, distM) => {
      const road = segments.get(id);
      return road ? sampleRouteAt(road.points, distM).elevM : undefined;
    },
    250,
  );
  const samples = profile.flat();
  const high = samples.reduce<(typeof samples)[number] | undefined>(
    (best, p) => (!best || p.elevM > best.elevM ? p : best),
    undefined,
  );
  const low = Math.min(0, ...samples.map((p) => p.elevM));
  const totalM = samples.at(-1)?.rideM ?? 1;
  const profilePoint = (p: (typeof samples)[number]) => ({
    x: (p.rideM / Math.max(1, totalM)) * 508,
    y: 48 - ((p.elevM - low) / Math.max(1, (high?.elevM ?? 1) - low)) * 32,
  });
  return {
    roads,
    ridden,
    replay: replay.map((p) => ({
      d: p.d,
      delay: (p.startM / elapsedM) * 3,
      duration: (p.lengthM / elapsedM) * 3,
    })),
    stops,
    pin,
    origin,
    end,
    coverage: journalCoverage(journal, trip.sim.odometerM),
    falls: tripFalls(journal, trip.sim.odometerM),
    days: tripDays({ startClockMin: trip.stats.startClockMin, clockMin: trip.sim.clockMin }),
    summary: tripSummary(trip.stats, trip.sim),
    profile: profile.map((piece) => {
      const points = simplify(piece.map(profilePoint), 0.35);
      const d = svgPath(points);
      return { d, area: `${d}L${rounded(points.at(-1)!.x)},52L${rounded(points[0]!.x)},52Z` };
    }),
    high: high ? { ...profilePoint(high), elevM: Math.round(high.elevM) } : undefined,
  };
}

export type JournalView = ReturnType<typeof journalView>;
