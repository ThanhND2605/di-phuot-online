import type { RoutePoint } from './schema.ts';

export const ROUTE_SMOOTH_MAX_TURN_DEG = 2;
export const ROUTE_SMOOTH_MAX_SEGMENT_M = 10;

export interface RouteSmoothOptions {
  maxTurnDeg?: number;
  maxSegmentM?: number;
}

type Vec = { x: number; y: number };
const delta = (a: Vec, b: Vec): Vec => ({ x: b.x - a.x, y: b.y - a.y });
const length = (v: Vec): number => Math.hypot(v.x, v.y);
const angle = (a: Vec, b: Vec): number =>
  Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));

// Cubic Hermite evaluation in difference form keeps constant elevations exact.
function hermite(a: number, b: number, ma: number, mb: number, t: number): number {
  return a + (b - a) * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * ma - t * mb);
}

/** Interpolate all original markers; geometry uses centripetal knots, elevation uses distance. */
export function smoothRoutePoints(
  points: readonly RoutePoint[],
  options: RouteSmoothOptions = {},
): RoutePoint[] {
  const maxTurn = ((options.maxTurnDeg ?? ROUTE_SMOOTH_MAX_TURN_DEG) * Math.PI) / 180;
  const maxSegment = options.maxSegmentM ?? ROUTE_SMOOTH_MAX_SEGMENT_M;
  if (
    points.length < 2 ||
    !Number.isFinite(maxTurn) ||
    maxTurn <= 0 ||
    !Number.isFinite(maxSegment) ||
    maxSegment <= 0
  )
    throw new RangeError('invalid smoothing limits');
  const at = (i: number): RoutePoint => {
    const p = points[i];
    if (!p) throw new RangeError('missing route point');
    return p;
  };
  const knots: number[] = [];
  const distances: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = at(i);
    if (!Object.values(p).every(Number.isFinite))
      throw new RangeError('route values must be finite');
    if (i === 0) continue;
    const a = at(i - 1);
    const d = p.distM - a.distM;
    const chord = length(delta(a, p));
    if (d <= 0 || chord === 0) throw new RangeError('route markers and positions must advance');
    knots.push(Math.sqrt(chord));
    distances.push(d);
    slopes.push((p.elevM - a.elevM) / d);
  }
  // Arrays below have one entry for each vertex/interval by construction.
  const knot = (i: number): number => knots[i] ?? 0;
  const span = (i: number): number => distances[i] ?? 0;
  const slope = (i: number): number => slopes[i] ?? 0;
  const tangents: Vec[] = [];
  const elevation: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const last = points.length - 1;
    const left = Math.max(0, i - 1);
    const right = Math.min(last - 1, i);
    const u = delta(at(left), at(left + 1));
    const v = delta(at(right), at(right + 1));
    const h = knot(left);
    const k = knot(right);
    let tangent: Vec;
    if (i > 0 && i < last) {
      tangent = {
        x: ((u.x * k) / h + (v.x * h) / k) / (h + k),
        y: ((u.y * k) / h + (v.y * h) / k) / (h + k),
      };
    } else {
      const j = i === 0 ? 0 : last - 1;
      const base = delta(at(j), at(j + 1));
      const near = i === 0 ? Math.min(1, last - 1) : Math.max(0, last - 2);
      const other = delta(at(near), at(near + 1));
      const a = knot(j);
      const b = knot(near);
      // Derivative of the quadratic through the endpoint and its two neighbours.
      tangent = {
        x: base.x / a + ((base.x / a - other.x / b) * a) / (a + b),
        y: base.y / a + ((base.y / a - other.y / b) * a) / (a + b),
      };
    }
    // A common scale at each vertex preserves direction continuity while bounding overshoot.
    const cap = 1.5 * Math.min(h, k);
    const scale = Math.min(1, cap / length(tangent));
    tangents.push({ x: tangent.x * scale, y: tangent.y * scale });
    const a = slope(left);
    const b = slope(right);
    if (a * b <= 0) elevation.push(0);
    else {
      const w1 = 2 * span(right) + span(left);
      const w2 = span(right) + 2 * span(left);
      elevation.push((w1 + w2) / (w1 / a + w2 / b));
    }
  }
  type Sample = { t: number; p: Vec };
  const intervals: {
    samples: Sample[];
    evaluate: (t: number) => Vec;
    derivative: (t: number) => Vec;
    insert: (t: number, p: Vec, fraction: number) => void;
  }[] = [];
  const result: RoutePoint[] = [at(0)];
  for (let i = 0; i < points.length - 1; i++) {
    const a = at(i);
    const b = at(i + 1);
    const ta = tangents[i];
    const tb = tangents[i + 1];
    if (!ta || !tb) throw new RangeError('missing tangent');
    const h = knot(i);
    const insert = (t: number, p: Vec, fraction: number): void => {
      if (t === 1) {
        result.push(b);
        return;
      }
      const elevM = hermite(
        a.elevM,
        b.elevM,
        (elevation[i] ?? 0) * span(i),
        (elevation[i + 1] ?? 0) * span(i),
        t,
      );
      const distM = a.distM + fraction * (b.distM - a.distM);
      if (distM <= (result.at(-1)?.distM ?? -Infinity) || distM >= b.distM)
        throw new RangeError('smoothing exceeds distance precision');
      result.push({
        ...p,
        distM,
        elevM: Math.max(Math.min(a.elevM, b.elevM), Math.min(Math.max(a.elevM, b.elevM), elevM)),
        lat: a.lat + t * (b.lat - a.lat),
        lon: a.lon + t * (b.lon - a.lon),
      });
    };
    const evaluate = (t: number): Vec => ({
      x: hermite(a.x, b.x, ta.x * h, tb.x * h, t),
      y: hermite(a.y, b.y, ta.y * h, tb.y * h, t),
    });
    const derivative = (t: number): Vec => ({
      x:
        6 * t * (1 - t) * (b.x - a.x) +
        (1 - 4 * t + 3 * t * t) * ta.x * h +
        (3 * t * t - 2 * t) * tb.x * h,
      y:
        6 * t * (1 - t) * (b.y - a.y) +
        (1 - 4 * t + 3 * t * t) * ta.y * h +
        (3 * t * t - 2 * t) * tb.y * h,
    });
    const samples: Sample[] = [{ t: 0, p: a }];
    let from = 0;
    let start: Vec = a;
    let steps = 0;
    while (from < 1) {
      const tangent = derivative(from);
      const acceptable = (to: number): boolean => {
        const chord = delta(start, evaluate(to));
        return (
          length(chord) <= maxSegment &&
          angle(chord, tangent) <= maxTurn / 2 &&
          angle(chord, derivative(to)) <= maxTurn / 2 &&
          angle(chord, derivative((from + to) / 2)) <= maxTurn / 2
        );
      };
      let to = 1;
      if (!acceptable(to)) {
        let upper = to;
        to = (from + to) / 2;
        let depth = 0;
        while (!acceptable(to)) {
          upper = to;
          to = (from + to) / 2;
          if (++depth >= 30) throw new RangeError('smoothing subdivision limit reached');
        }
        // Maximise the admissible step rather than rounding every step down to a power of two.
        for (let search = 0; search < 10; search++) {
          const mid = (to + upper) / 2;
          if (acceptable(mid)) to = mid;
          else upper = mid;
        }
      }
      start = to === 1 ? b : evaluate(to);
      samples.push({ t: to, p: start });
      from = to;
      if (++steps > 1_000_000) throw new RangeError('smoothing sample limit reached');
    }
    // Spread the remainder over several final steps. Check the same tangent
    // bounds before accepting a redistribution, rather than halving a nearly
    // admissible step and recreating a tiny endpoint segment.
    const lastStep = samples.at(-1);
    const beforeLast = samples.at(-2);
    const beforeTail = samples.at(-3);
    if (
      lastStep &&
      beforeLast &&
      beforeTail &&
      length(delta(beforeLast.p, lastStep.p)) < length(delta(beforeTail.p, beforeLast.p)) * 0.6
    ) {
      const tailStart = Math.max(0, samples.length - 5);
      const tail = samples[tailStart];
      if (!tail) throw new RangeError('missing smoothing tail');
      let count = samples.length - 1 - tailStart;
      for (;;) {
        const replacement: Sample[] = [];
        let previous = tail;
        let valid = true;
        for (let j = 1; j <= count; j++) {
          const t = j === count ? 1 : tail.t + ((1 - tail.t) * j) / count;
          const p = t === 1 ? b : evaluate(t);
          const chord = delta(previous.p, p);
          if (
            length(chord) > maxSegment ||
            [previous.t, t, (previous.t + t) / 2].some(
              (u) => angle(chord, derivative(u)) > maxTurn / 2,
            )
          ) {
            valid = false;
            break;
          }
          replacement.push({ t, p });
          previous = { t, p };
        }
        if (valid) {
          samples.splice(tailStart + 1, samples.length, ...replacement);
          break;
        }
        if (++count > 1_000_000) throw new RangeError('smoothing tail limit reached');
      }
    }
    intervals.push({ samples, evaluate, derivative, insert });
  }
  // Refine only the longer neighbour. Original markers stay fixed, including
  // when a change of curvature across a marker calls for a shorter approach.
  for (let pass = 0; ; pass++) {
    let changed = false;
    let previous:
      { interval: (typeof intervals)[number]; index: number; length: number } | undefined;
    const split = (interval: (typeof intervals)[number], index: number): void => {
      const a = interval.samples[index - 1];
      const b = interval.samples[index];
      if (!a || !b) throw new RangeError('missing smoothing step');
      const t = (a.t + b.t) / 2;
      interval.samples.splice(index, 0, { t, p: interval.evaluate(t) });
      changed = true;
    };
    for (const interval of intervals) {
      for (let j = 1; j < interval.samples.length; j++) {
        const a = interval.samples[j - 1];
        const b = interval.samples[j];
        if (!a || !b) throw new RangeError('missing smoothing step');
        const chord = delta(a.p, b.p);
        const size = length(chord);
        if (
          size > maxSegment ||
          [a.t, b.t, (a.t + b.t) / 2].some(
            (t) => angle(chord, interval.derivative(t)) > maxTurn / 2,
          )
        ) {
          split(interval, j);
          previous = undefined;
          j--;
          continue;
        }
        if (previous && Math.min(size, previous.length) < Math.max(size, previous.length) * 0.25) {
          if (size > previous.length) {
            split(interval, j);
            j--;
          } else {
            split(previous.interval, previous.index);
            if (previous.interval === interval) j++;
          }
          previous = undefined;
          continue;
        }
        previous = { interval, index: j, length: size };
      }
    }
    if (!changed) break;
    if (pass >= 100) throw new RangeError('smoothing spacing limit reached');
  }
  for (const interval of intervals) {
    const arcs = [0];
    let total = 0;
    for (let j = 1; j < interval.samples.length; j++) {
      const a = interval.samples[j - 1];
      const b = interval.samples[j];
      if (!a || !b) throw new RangeError('missing smoothing step');
      // Three-point Gauss-Legendre integration of the cubic's speed. The
      // heading-limited intervals make this accurate even at tight bends.
      const mid = (a.t + b.t) / 2;
      const half = (b.t - a.t) / 2;
      const offset = half * Math.sqrt(3 / 5);
      total +=
        (half *
          (5 * length(interval.derivative(mid - offset)) +
            8 * length(interval.derivative(mid)) +
            5 * length(interval.derivative(mid + offset)))) /
        9;
      arcs.push(total);
    }
    for (let j = 1; j < interval.samples.length; j++) {
      const sample = interval.samples[j];
      if (!sample) throw new RangeError('missing smoothing sample');
      interval.insert(sample.t, sample.p, (arcs[j] ?? 0) / total);
    }
  }
  return result;
}
