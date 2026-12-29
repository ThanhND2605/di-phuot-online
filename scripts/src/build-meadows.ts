import {
  GROUND_KINDS,
  GROUND_SIZE,
  groundFrame,
  MEADOW_ROAD_GAP_M,
  onGround,
  sampleRouteAt,
  type GroundFrame,
  type GroundKind,
  type OpenGround,
  type OpenGroundFile,
  type RoutePointLike,
  type Vec2,
} from '@phuot/shared';

type Side = 1 | -1;

export interface MeadowInput {
  readonly segments: readonly {
    readonly id: string;
    readonly lengthM: number;
    readonly points: readonly RoutePointLike[];
  }[];
  /** The ground as the game draws it, cut down for the roads; undefined beyond the map. */
  groundM(x: number, y: number): number | undefined;
  /** Metres to the nearest river bank, or null when there is none around. */
  riverM(x: number, y: number): number | null;
  /** Junctions, shops, sights and rails. */
  isClosed(segmentId: string, distM: number, side: Side): boolean;
}

/** One good place is worth more than three mediocre ones next to it. */
export const MEADOW_SPACING_M = 1200;

const STEP_M = 20;
const ROAD_STEP_M = 2;
const CELL_M = 32;
/** Past the kilometre stones, the posts and somebody strolling along the verge. */
const FRONT_GAP_M = 6.2;
/** Small scenes of another road stand up to ten metres beside it. */
const OTHER_ROAD_GAP_M = 14;
/** Further along its own road it is another road as well. */
const OWN_ROAD_M = 40;
const RIVER_GAP_M = 5;
/** Children in the middle of the meadow; further out they are too small to wave at. */
const MEADOW_SHIFTS_M = [0, 6, 12, 18, 24];
/** The camera of somebody who rides, and where on the way there. */
const EYE_M = 3;
const RIDERS_M = [40, 80, 150, 250];
const SIGHT_STEP_M = 5;

interface Limits {
  /** How much further its road may swing out than the straight front edge. */
  readonly bendM: number;
  /** Largest angle between the road in front of it and the front edge. */
  readonly turnDeg: number;
  /** Mean slope along the road, as a share. */
  readonly alongMax: number;
  /** Mean slope away from the road; positive rises. */
  readonly awayMin: number;
  readonly awayMax: number;
  /** Nine tenths of the ground are no steeper than this. */
  readonly steepMax: number;
  readonly lowM: number;
  readonly highM: number;
  readonly sightMin: number;
  /** How far any of it may stick out of the mean slope of the whole piece. */
  readonly knollM: number;
  /** Height of what riders look for. */
  readonly tallM: number;
  /** The best slope away from the road: a gentle rise shows all of it, like seats in a theatre. */
  readonly riseBest: number;
}
/**
 * Measured along all 337 km. Truly level valleys lie up to sixty kilometres apart, so a market may
 * stand on a gentle slope and a field is cut into terraces; with these limits hardly any trip has
 * further than four kilometres to the next place. Better ground nearby always wins.
 */
const LIMITS: Readonly<Record<GroundKind, Limits>> = {
  market: {
    bendM: 12,
    turnDeg: 30,
    alongMax: 0.09,
    awayMin: -0.1,
    awayMax: 0.2,
    steepMax: 0.28,
    lowM: -4,
    highM: 7,
    sightMin: 0.5,
    knollM: Infinity,
    tallM: 1.6,
    riseBest: 0.06,
  },
  field: {
    bendM: 16,
    // Any more, and half of the reapers are beside the picture for whoever rides up.
    turnDeg: 20,
    alongMax: 0.1,
    awayMin: -0.12,
    awayMax: 0.34,
    steepMax: 0.42,
    lowM: -6,
    highM: 14,
    sightMin: 0.5,
    // The terraces of a single steep corner pile up like a pyramid.
    knollM: 5,
    tallM: 1,
    riseBest: 0.1,
  },
  meadow: {
    bendM: 40,
    turnDeg: 30,
    alongMax: 0.16,
    awayMin: -0.12,
    awayMax: 0.26,
    steepMax: 0.3,
    lowM: -7,
    highM: 15,
    sightMin: 0.5,
    knollM: Infinity,
    tallM: 0.8,
    riseBest: 0.13,
  },
};

interface RoadPoint extends Vec2 {
  readonly road: number;
  readonly distM: number;
}
function indexRoads(segments: MeadowInput['segments']) {
  const cells = new Map<string, RoadPoint[]>();
  for (const [road, { points, lengthM }] of segments.entries())
    for (let distM = 0; distM <= lengthM; distM += ROAD_STEP_M) {
      const { x, y } = sampleRouteAt(points, distM);
      const key = `${Math.floor(x / CELL_M)},${Math.floor(y / CELL_M)}`;
      const cell = cells.get(key);
      if (cell) cell.push({ x, y, road, distM });
      else cells.set(key, [{ x, y, road, distM }]);
    }
  return ({ x, y }: Vec2, radiusM: number): RoadPoint[] => {
    const found: RoadPoint[] = [];
    const [reach, cx, cy] = [
      Math.ceil(radiusM / CELL_M),
      Math.floor(x / CELL_M),
      Math.floor(y / CELL_M),
    ];
    for (let i = -reach; i <= reach; i++)
      for (let j = -reach; j <= reach; j++) {
        const cell = cells.get(`${cx + i},${cy + j}`);
        if (cell) for (const point of cell) found.push(point);
      }
    return found;
  };
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** Height of the highest point above the plane that fits an even grid of heights best. */
function knollOf(heights: readonly (readonly number[])[]): number {
  const middleM = mean(heights.flat());
  const slope = (lines: readonly (readonly number[])[]): number => {
    const half = (lines.length - 1) / 2;
    const rise = lines.map((line, i) => (i - half) * (mean(line) - middleM));
    return mean(rise) / mean(lines.map((_, i) => (i - half) ** 2));
  };
  const across = heights[0]!.map((_, j) => heights.map((line) => line[j]!));
  const [alongM, awayM] = [slope(heights), slope(across)];
  const [halfI, halfJ] = [(heights.length - 1) / 2, (across.length - 1) / 2];
  const above = heights.map((line, i) =>
    Math.max(...line.map((h, j) => h - middleM - alongM * (i - halfI) - awayM * (j - halfJ))),
  );
  return Math.max(...above);
}

/** Walks along both sides of every road and keeps the best wide pieces of ground of each kind. */
export function buildMeadows(input: MeadowInput): OpenGroundFile['grounds'] {
  const { segments, groundM, riverM, isClosed } = input;
  const roadsNear = indexRoads(segments);

  /** Distance of the nearest other road, or undefined when its own one comes too close. */
  const roadGapM = (
    kind: GroundKind,
    frame: GroundFrame,
    road: number,
    distM: number,
    frontGapM: number,
  ): number | undefined => {
    const { alongM, deepM } = GROUND_SIZE[kind];
    const middle = onGround(frame, 0, deepM / 2);
    const [sin, cos] = [Math.sin(frame.headingRad), Math.cos(frame.headingRad)];
    let gap = Infinity;
    for (const p of roadsNear(middle, alongM / 2 + deepM / 2 + OTHER_ROAD_GAP_M)) {
      const [dx, dy] = [p.x - middle.x, p.y - middle.y];
      const away = Math.hypot(
        Math.max(0, Math.abs(dx * cos - dy * sin) - alongM / 2),
        Math.max(0, Math.abs(dx * sin + dy * cos) - deepM / 2),
      );
      const own = p.road === road && Math.abs(p.distM - distM) < alongM / 2 + OWN_ROAD_M;
      if (own && away < frontGapM - 0.3) return undefined;
      if (!own) gap = Math.min(gap, away);
    }
    return gap;
  };

  const sight = (
    kind: GroundKind,
    frame: GroundFrame,
    segment: MeadowInput['segments'][number],
    distM: number,
  ): number => {
    const { alongM, deepM } = GROUND_SIZE[kind];
    let [seen, all] = [0, 0];
    for (const aheadM of RIDERS_M.flatMap((value) => [value, -value])) {
      const eye = sampleRouteAt(
        segment.points,
        Math.max(0, Math.min(segment.lengthM, distM + aheadM)),
      );
      for (const right of [-0.3, 0, 0.3])
        for (const deep of [0.2, 0.75]) {
          const at = onGround(frame, right * alongM, deep * deepM);
          const targetM = (groundM(at.x, at.y) ?? -Infinity) + LIMITS[kind].tallM;
          const awayM = Math.hypot(at.x - eye.x, at.y - eye.y);
          let free = true;
          for (let m = SIGHT_STEP_M; free && m < awayM - 2; m += SIGHT_STEP_M) {
            const t = m / awayM;
            const ground = groundM(eye.x + (at.x - eye.x) * t, eye.y + (at.y - eye.y) * t);
            free = ground !== undefined && ground < (eye.elevM + EYE_M) * (1 - t) + targetM * t;
          }
          all++;
          if (free) seen++;
        }
    }
    return seen / all;
  };

  /** How good this piece is, or undefined when it will not do at all. */
  const judge = (
    kind: GroundKind,
    road: number,
    distM: number,
    side: Side,
    shiftM: number,
  ): { ground: OpenGround; score: number } | undefined => {
    const segment = segments[road]!;
    const limits = LIMITS[kind];
    const { alongM, deepM } = GROUND_SIZE[kind];
    const half = alongM / 2;
    // The front edge follows the chord of the road, at the same distance from its innermost bend.
    const a = sampleRouteAt(segment.points, distM - half);
    const b = sampleRouteAt(segment.points, distM + half);
    const chordRad = Math.atan2(b.x - a.x, b.y - a.y);
    const level = groundFrame(segment.points, { distM, side, outM: 5, turnDeg: 0 });
    const turnRad = chordRad - (side * Math.PI) / 2 - level.headingRad;
    const turnDeg = round((Math.atan2(Math.sin(turnRad), Math.cos(turnRad)) * 180) / Math.PI);
    if (Math.abs(turnDeg) > limits.turnDeg) return undefined;
    const middle = sampleRouteAt(segment.points, distM);
    const [awayX, awayY] = [side * Math.cos(chordRad), -side * Math.sin(chordRad)];
    let [nearest, furthest] = [Infinity, -Infinity];
    for (let m = -half; m <= half; m += ROAD_STEP_M) {
      const p = sampleRouteAt(segment.points, distM + m);
      const out = (p.x - middle.x) * awayX + (p.y - middle.y) * awayY;
      nearest = Math.min(nearest, out);
      furthest = Math.max(furthest, out);
    }
    if (furthest - nearest > limits.bendM) return undefined;
    const frontGapM = kind === 'meadow' ? MEADOW_ROAD_GAP_M + 0.5 : FRONT_GAP_M;
    const outM = round((furthest + frontGapM + shiftM) / Math.cos((turnDeg * Math.PI) / 180));
    if (outM > 60) return undefined;
    const ground: OpenGround = { segmentId: segment.id, distM, side, outM, turnDeg };
    const frame = groundFrame(segment.points, ground);
    const gap = roadGapM(kind, frame, road, distM, frontGapM);
    if (gap === undefined) return undefined;
    if (gap < (kind === 'meadow' ? frontGapM : OTHER_ROAD_GAP_M)) return undefined;

    const [columns, rows] = [Math.ceil(alongM / 5), Math.ceil(deepM / 5)];
    const heights: number[][] = [];
    for (let i = 0; i <= columns; i++) {
      const line: number[] = [];
      for (let j = 0; j <= rows; j++) {
        const at = onGround(frame, (i / columns - 0.5) * alongM, (j / rows) * deepM);
        const river = riverM(at.x, at.y);
        const height = groundM(at.x, at.y);
        if (height === undefined || (river !== null && river < RIVER_GAP_M)) return undefined;
        line.push(height - frame.roadM);
      }
      heights.push(line);
    }
    const along: number[] = [];
    const away: number[] = [];
    for (let i = 0; i <= columns; i++)
      for (let j = 0; j <= rows; j++) {
        if (i) along.push(((heights[i]![j]! - heights[i - 1]![j]!) * columns) / alongM);
        if (j) away.push(((heights[i]![j]! - heights[i]![j - 1]!) * rows) / deepM);
      }
    const steep = [...along, ...away].map(Math.abs).sort((p, q) => p - q);
    const steepest = steep[Math.floor(steep.length * 0.9)]!;
    const all = heights.flat();
    const [meanAlong, meanAway] = [Math.abs(mean(along)), mean(away)];
    if (
      steepest > limits.steepMax ||
      meanAlong > limits.alongMax ||
      meanAway < limits.awayMin ||
      meanAway > limits.awayMax ||
      Math.min(...all) < limits.lowM ||
      Math.max(...all) > limits.highM ||
      knollOf(heights) > limits.knollM
    )
      return undefined;
    const seen = sight(kind, frame, segment, distM);
    if (seen < limits.sightMin) return undefined;
    const score =
      seen -
      steepest -
      2 * meanAlong -
      2 * Math.abs(meanAway - limits.riseBest) -
      (kind === 'meadow' ? 0.012 * (outM - frontGapM) : 0.02 * (furthest - nearest));
    return { ground, score };
  };

  const search = (kind: GroundKind): OpenGround[] => {
    const kept: OpenGround[] = [];
    for (const [road, { id, lengthM }] of segments.entries()) {
      const found: { ground: OpenGround; score: number }[] = [];
      for (let distM = STEP_M; distM < lengthM; distM += STEP_M)
        for (const side of [1, -1] as const) {
          const half = GROUND_SIZE[kind].alongM / 2;
          if ([-half, 0, half].some((m) => isClosed(id, distM + m, side))) continue;
          for (const shiftM of kind === 'meadow' ? MEADOW_SHIFTS_M : [0]) {
            const candidate = judge(kind, road, distM, side, shiftM);
            if (candidate) found.push(candidate);
          }
        }
      found.sort((a, b) => b.score - a.score || a.ground.distM - b.ground.distM);
      const best: OpenGround[] = [];
      for (const { ground } of found)
        if (best.every(({ distM }) => Math.abs(distM - ground.distM) >= MEADOW_SPACING_M))
          best.push(ground);
      kept.push(...best.sort((a, b) => a.distM - b.distM));
    }
    return kept;
  };
  return Object.fromEntries(
    GROUND_KINDS.map((kind) => [kind, search(kind)]),
  ) as OpenGroundFile['grounds'];
}

const round = (value: number): number => Math.round(value * 10) / 10;
