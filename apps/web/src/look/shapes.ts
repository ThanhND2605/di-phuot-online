import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import type { EulerOrder, Shape } from 'three';

/** Rounded building blocks of every model. X right, Y up, forward is -Z, metres. */

export type Triple = readonly [number, number, number];
type Ring = Vector3[];

export const X_AXIS = new Vector3(1, 0, 0);
export const Y_AXIS = new Vector3(0, 1, 0);
export const Z_AXIS = new Vector3(0, 0, 1);

export const vec = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (value: number, low = 0, high = 1): number =>
  Math.max(low, Math.min(high, value));
export const smooth = (from: number, to: number, value: number): number => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

let fineness = 1;
export const currentFineness = (): number => fineness;
/** Builds the same shapes with fewer triangles: 1 is the player's own bike, friends use less. */
export function withFineness<T>(value: number, build: () => T): T {
  const before = fineness;
  fineness = value;
  try {
    return build();
  } finally {
    fineness = before;
  }
}
export const divide = (count: number, least = 6): number =>
  fineness === 1 ? count : Math.max(Math.min(least, count), Math.round(count * fineness));

/** Catmull-Rom through hand-placed stations, so a few of them give a smooth body. */
export function smoothStations<K extends string>(
  stations: readonly Record<K, number>[],
  steps = 4,
): Record<K, number>[] {
  const count = divide(steps, 1);
  const first = stations[0];
  if (!first) return [];
  const keys = Object.keys(first) as K[];
  const at = (index: number) => stations[clamp(index, 0, stations.length - 1)]!;
  const out: Record<K, number>[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < count; j++) {
      const t = j / count;
      const station = {} as Record<K, number>;
      for (const key of keys) {
        const [a, b, c, d] = [at(i - 1)[key], at(i)[key], at(i + 1)[key], at(i + 2)[key]];
        station[key] =
          0.5 *
          (2 * b +
            (c - a) * t +
            (2 * a - 5 * b + 4 * c - d) * t * t +
            (3 * b - a - 3 * c + d) * t ** 3);
      }
      out.push(station);
    }
  }
  out.push({ ...at(stations.length - 1) });
  return out;
}

const signedPower = (value: number, power: number) =>
  Math.sign(value) * Math.abs(value) ** (2 / power);

/** Superellipse cross section: power 2 is round, 3 to 5 is a square with soft corners. */
export function ring(
  center: Vector3,
  u: Vector3,
  v: Vector3,
  a: number,
  b: number,
  {
    power = 2,
    segments = 18,
    below = b,
  }: { power?: number; segments?: number; below?: number } = {},
): Ring {
  const count = divide(segments);
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2;
    const s = signedPower(Math.sin(t), power);
    return new Vector3()
      .copy(center)
      .addScaledVector(u, a * signedPower(Math.cos(t), power))
      .addScaledVector(v, (s > 0 ? b : below) * s);
  });
}

/** Turns the faces outwards, whichever way the rings were listed. */
function solid(position: number[], index: number[]): BufferGeometry {
  const at = (vertex: number) =>
    vec(position[vertex * 3]!, position[vertex * 3 + 1]!, position[vertex * 3 + 2]!);
  const center = new Vector3();
  const count = position.length / 3;
  for (let i = 0; i < count; i++) center.addScaledVector(at(i), 1 / count);
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = at(index[i]!).sub(center);
    volume += a.dot(
      at(index[i + 1]!)
        .sub(center)
        .cross(at(index[i + 2]!).sub(center)),
    );
  }
  if (volume < 0) flip(index);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
function flip(index: number[]): void {
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1]!, index[i]!];
}

/** Joins cross sections into a closed body. */
export function loft(
  rings: readonly Ring[],
  { capStart = true, capEnd = true }: { capStart?: boolean; capEnd?: boolean } = {},
): BufferGeometry {
  const width = rings[0]!.length;
  const position = rings.flatMap((points) => points.flatMap((p) => [p.x, p.y, p.z]));
  const index: number[] = [];
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < width; j++) {
      const a = i * width + j;
      const b = i * width + ((j + 1) % width);
      index.push(a, a + width, b, b, a + width, b + width);
    }
  const cap = (end: number, atStart: boolean) => {
    const middle = new Vector3();
    for (const p of rings[end]!) middle.addScaledVector(p, 1 / width);
    const k = position.length / 3;
    position.push(middle.x, middle.y, middle.z);
    for (let j = 0; j < width; j++) {
      const a = end * width + j;
      const b = end * width + ((j + 1) % width);
      if (atStart) index.push(a, b, k);
      else index.push(b, a, k);
    }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(rings.length - 1, false);
  return solid(position, index);
}

const centerOf = (points: Ring): Vector3 =>
  points.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(1 / points.length);

/** Rounds off both ends of a row of rings by the given bulge in metres. */
export function domed(rings: readonly Ring[], start = 0, end = start, steps = 4): Ring[] {
  const count = divide(steps, 1);
  const dome = (points: Ring, next: Ring, bulge: number): Ring[] => {
    const center = centerOf(points);
    const out = center.clone().sub(centerOf(next)).normalize();
    return Array.from({ length: count }, (_, i) => {
      const t = ((i + 1) / count) * Math.PI * 0.5;
      const shrink = Math.max(0.03, Math.cos(t));
      return points.map((p) =>
        p
          .clone()
          .sub(center)
          .multiplyScalar(shrink)
          .add(center)
          .addScaledVector(out, bulge * Math.sin(t)),
      );
    });
  };
  const last = rings.length - 1;
  return [
    ...(start ? dome(rings[0]!, rings[1]!, start).reverse() : []),
    ...rings,
    ...(end ? dome(rings[last]!, rings[last - 1]!, end) : []),
  ];
}

export type LatheStation = readonly [y: number, radius: number, radiusZ?: number, z?: number];
/** Body around the Y axis from [height, radius] stations. */
export function lathe(
  profile: readonly LatheStation[],
  {
    steps = 4,
    depth = 1,
    power = 2,
    segments = 20,
    start = 0,
    end = 0,
  }: {
    steps?: number;
    /** Radius along Z as a share of the one along X. */
    depth?: number;
    power?: number;
    segments?: number;
    start?: number;
    end?: number;
  } = {},
): BufferGeometry {
  const stations = smoothStations(
    profile.map(([y, radius, radiusZ = radius * depth, z = 0]) => ({ y, radius, radiusZ, z })),
    steps,
  );
  const rings = stations.map((s) =>
    ring(vec(0, s.y, s.z), X_AXIS, Z_AXIS, s.radius, s.radiusZ, { power, segments }),
  );
  return loft(domed(rings, start, end, 4));
}

/** Pipe along a curve through the points; the radius may change on the way. */
export function tube(
  points: Vector3[],
  radius: number | readonly number[] | ((t: number) => number),
  {
    closed = false,
    tension = 0.5,
    steps = Math.max(6, (points.length - 1) * 5),
    segments = 10,
    flatten = 1,
    power = 2,
    cap,
    capSteps = 3,
  }: {
    closed?: boolean;
    tension?: number;
    steps?: number;
    segments?: number;
    flatten?: number;
    power?: number;
    cap?: number;
    capSteps?: number;
  } = {},
): BufferGeometry {
  // three.js extrapolates both ends of a two-point curve into one shared vector.
  const [first, last] = points;
  const through =
    points.length === 2 && first && last ? [first, first.clone().lerp(last, 0.5), last] : points;
  const curve = new CatmullRomCurve3(through, closed, 'catmullrom', tension);
  const count = divide(steps, Math.max(2, points.length - 1));
  const radiusAt = (t: number): number => {
    if (typeof radius === 'number') return radius;
    if (typeof radius === 'function') return radius(t);
    const at = t * (radius.length - 1);
    const i = Math.max(0, Math.min(radius.length - 2, Math.floor(at)));
    return mix(radius[i]!, radius[i + 1]!, at - i);
  };
  const frames = curve.computeFrenetFrames(count, closed);
  const rings = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    return ring(
      curve.getPointAt(t),
      frames.normals[i]!,
      frames.binormals[i]!,
      radiusAt(t) * flatten,
      radiusAt(t),
      { power, segments },
    );
  });
  if (closed) return loft(rings, { capStart: false, capEnd: false });
  return loft(domed(rings, cap ?? radiusAt(0), cap ?? radiusAt(1), capSteps));
}

export const ellipsoid = (a: number, b = a, c = a, width = 18, height = 12): BufferGeometry =>
  new SphereGeometry(1, divide(width, 7), divide(height, 5)).scale(a, b, c);
export const torus = (radius: number, thick: number, around = 8, along = 24): BufferGeometry =>
  new TorusGeometry(radius, thick, divide(around, 5), divide(along, 12));
export const cylinder = (top: number, bottom: number, height: number, sides = 16): BufferGeometry =>
  new CylinderGeometry(top, bottom, height, divide(sides));

/** Box whose edges are really round, so that no edge is ever sharp. */
export function roundedBox(
  width: number,
  height: number,
  depth: number,
  radius = 0.04,
  steps = 3,
): BufferGeometry {
  const k = divide(steps, 1);
  const cells = k * 2 + 1;
  const geometry = new BoxGeometry(1, 1, 1, cells, cells, cells);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const half = [width / 2, height / 2, depth / 2];
  const r = Math.min(radius, ...half);
  const point = new Vector3();
  const core = new Vector3();
  const out = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const at = [position.getX(i), position.getY(i), position.getZ(i)].map((value, axis) => {
      const step = Math.round((value + 0.5) * cells);
      const inner = half[axis]! - r;
      return step <= k
        ? -inner - r * Math.cos((step / k) * Math.PI * 0.5)
        : inner + r * Math.cos(((cells - step) / k) * Math.PI * 0.5);
    }) as [number, number, number];
    const inside = at.map((value, axis) => clamp(value, r - half[axis]!, half[axis]! - r)) as [
      number,
      number,
      number,
    ];
    point.set(...at);
    core.set(...inside);
    out.copy(point).sub(core);
    if (out.lengthSq() < 1e-12) out.set(normal.getX(i), normal.getY(i), normal.getZ(i));
    out.normalize();
    // Flat faces stay flat; only the edges are pulled onto the round corner.
    if (at.filter((value, axis) => Math.abs(value) > half[axis]! - r + 1e-9).length > 1)
      point.copy(core).addScaledVector(out, r);
    position.setXYZ(i, point.x, point.y, point.z);
    normal.setXYZ(i, out.x, out.y, out.z);
  }
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Averages the normals of faces that meet at less than the given angle and keeps the rest sharp. */
export function creased(source: BufferGeometry, angleDeg = 32): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  const position = geometry.getAttribute('position');
  const cosine = Math.cos((angleDeg * Math.PI) / 180);
  const faces: Vector3[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    faces.push(b.clone().cross(c));
  }
  const keyOf = (i: number) =>
    [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => Math.round(value * 5e3))
      .join();
  const around = new Map<string, number[]>();
  for (let i = 0; i < position.count; i++) {
    const key = keyOf(i);
    const list = around.get(key);
    if (list) list.push(Math.floor(i / 3));
    else around.set(key, [Math.floor(i / 3)]);
  }
  const directions = faces.map((face) => face.clone().normalize());
  const normal = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const own = directions[Math.floor(i / 3)]!;
    const sum = new Vector3();
    for (const face of around.get(keyOf(i))!)
      if (own.dot(directions[face]!) > cosine) sum.add(faces[face]!);
    sum.normalize().toArray(normal, i * 3);
  }
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  return geometry;
}

/** Flat outline with thickness and bevelled edges, standing in the XY plane. */
export function plate(
  shape: Shape,
  thickness: number,
  bevel = 0.012,
  { steps = 2, curve = 14, crease = 32 }: { steps?: number; curve?: number; crease?: number } = {},
): BufferGeometry {
  const depth = Math.max(0.001, thickness - bevel * 2);
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: divide(steps, 1),
    curveSegments: divide(curve, 5),
    steps: 1,
  });
  geometry.translate(0, 0, -(thickness - bevel * 2) / 2);
  geometry.deleteAttribute('uv');
  return creased(geometry, crease);
}

type Outline = readonly (readonly [number, number])[];
export const oval = (a: number, b: number, points = 20, turn = 0): Outline => {
  const count = divide(points, 9);
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2;
    const [x, y] = [Math.cos(t) * a, Math.sin(t) * b];
    return [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  });
};

/** Open surface through rows of points, facing away from the given middle. */
export function sheet(rows: readonly (readonly Vector3[])[], middle: Vector3): BufferGeometry {
  const width = rows[0]!.length;
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < width - 1; j++) {
      const a = i * width + j;
      index.push(a, a + width, a + 1, a + 1, a + width, a + width + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      rows.flat().flatMap((p) => [p.x, p.y, p.z]),
      3,
    ),
  );
  return facing(geometry, index, middle, true);
}

/** Orders the triangles so that the surface looks away from the middle, or towards it. */
export function facing(
  geometry: BufferGeometry,
  index: number[],
  middle: Vector3,
  outwards: boolean,
): BufferGeometry {
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  const [p, n] = [new Vector3(), new Vector3()];
  let sum = 0;
  for (let i = 0; i < position.count; i++)
    sum += p.fromBufferAttribute(position, i).sub(middle).dot(n.fromBufferAttribute(normal, i));
  if (sum > 0 !== outwards) {
    flip(index);
    geometry.setIndex(index);
    geometry.computeVertexNormals();
  }
  return geometry;
}

/** Gives a thin sheet a second face, so that it needs no double-sided material. */
export function backed(source: BufferGeometry): BufferGeometry {
  const [position, normal] = [source.getAttribute('position'), source.getAttribute('normal')];
  const front = Array.from(source.index?.array ?? []);
  const back = front.map((vertex) => vertex + position.count);
  flip(back);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([...position.array, ...position.array], 3),
  );
  geometry.setAttribute(
    'normal',
    new Float32BufferAttribute([...normal.array, ...Array.from(normal.array, (n) => -n)], 3),
  );
  geometry.setIndex([...front, ...back]);
  source.dispose();
  return geometry;
}

/** Patch laid over a curved front: surface(x, y) gives the z it lies on, facing -Z. */
export function decal(
  cx: number,
  cy: number,
  outline: Outline,
  surface: (x: number, y: number) => number,
  lift = 0.006,
  rings = 3,
): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const put = (x: number, y: number) => position.push(x, y, surface(x, y) - lift);
  put(cx, cy);
  for (let r = 1; r <= rings; r++)
    for (const [dx, dy] of outline) put(cx + (dx * r) / rings, cy + (dy * r) / rings);
  const count = outline.length;
  for (let j = 0; j < count; j++) index.push(0, 1 + ((j + 1) % count), 1 + j);
  for (let r = 0; r < rings - 1; r++)
    for (let j = 0; j < count; j++) {
      const a = 1 + r * count + j;
      const b = 1 + r * count + ((j + 1) % count);
      index.push(a, b, a + count, b, b + count, a + count);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (geometry.getAttribute('normal').getZ(0) > 0) {
    flip(index);
    geometry.setIndex(index);
    geometry.computeVertexNormals();
  }
  return geometry;
}

export interface Placement {
  at?: Vector3 | Triple;
  turn?: Triple;
  spin?: Quaternion;
  scale?: number | Triple;
  order?: EulerOrder;
}
const triple = (value: Vector3 | Triple): Vector3 =>
  value instanceof Vector3 ? value : new Vector3(...value);

export function place(
  geometry: BufferGeometry,
  { at = [0, 0, 0], turn = [0, 0, 0], spin, scale = 1, order = 'XYZ' }: Placement,
): BufferGeometry {
  return geometry.applyMatrix4(
    new Matrix4().compose(
      triple(at),
      spin ?? new Quaternion().setFromEuler(new Euler(...turn, order)),
      triple(typeof scale === 'number' ? [scale, scale, scale] : scale),
    ),
  );
}

/** Moves a shape that stands on the origin along Y so that it points from a to b. */
export const between = (geometry: BufferGeometry, a: Vector3, b: Vector3): BufferGeometry =>
  place(geometry, {
    at: a,
    spin: new Quaternion().setFromUnitVectors(Y_AXIS, b.clone().sub(a).normalize()),
  });

export type Paint = string | ((x: number, y: number, z: number, vertex: number) => string);
export type BoneWeights = readonly (readonly [bone: number, weight: number])[];
export interface SculptOptions {
  /** Above 0: a lamp that brightens at night. Below 0: skin, warm on its shaded side. */
  glow?: number;
  bone?: number;
  weights?: (x: number, y: number, z: number) => BoneWeights;
  /** Loose cloth for the wind: which kind, and how far each vertex is from the fixed edge. */
  cloth?: { kind: number; along: readonly number[] };
}

/** Merges shapes into one geometry with colours at the vertices: one draw call per figure. */
export class Sculpt {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly glow: number[] = [];
  private readonly skinIndex: number[] = [];
  private readonly skinWeight: number[] = [];
  private readonly cloth: number[] = [];
  private readonly index: number[] = [];
  private bone = 0;

  get vertices(): number {
    return this.position.length / 3;
  }

  get triangles(): number {
    return this.index.length / 3;
  }

  /** Bone of everything added from here on. */
  onBone(bone: number): this {
    this.bone = bone;
    return this;
  }

  add(geometry: BufferGeometry, paint: Paint, options: SculptOptions = {}): this {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const base = this.position.length / 3;
    const color = new Color();
    if (typeof paint === 'string') color.set(paint);
    const fixed: BoneWeights = [[options.bone ?? this.bone, 1]];
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      this.position.push(x, y, z);
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (typeof paint !== 'string') color.set(paint(x, y, z, i));
      this.color.push(color.r, color.g, color.b);
      this.glow.push(options.glow ?? 0);
      this.cloth.push(options.cloth?.kind ?? 0, options.cloth?.along[i] ?? 0);
      const weights = options.weights?.(x, y, z) ?? fixed;
      for (let k = 0; k < 4; k++) {
        this.skinIndex.push(weights[k]?.[0] ?? 0);
        this.skinWeight.push(weights[k]?.[1] ?? 0);
      }
    }
    const { index } = geometry;
    const count = index?.count ?? position.count;
    for (let i = 0; i < count; i++) this.index.push(base + (index?.getX(i) ?? i));
    geometry.dispose();
    return this;
  }

  build(skinned = false): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.color, 3));
    geometry.setAttribute('glow', new Float32BufferAttribute(this.glow, 1));
    if (this.cloth.some((value) => value !== 0))
      geometry.setAttribute('cloth', new Float32BufferAttribute(this.cloth, 2));
    if (skinned) {
      geometry.setAttribute('skinIndex', new Uint16BufferAttribute(this.skinIndex, 4));
      geometry.setAttribute('skinWeight', new Float32BufferAttribute(this.skinWeight, 4));
    }
    geometry.setIndex(this.index);
    return geometry;
  }
}

/**
 * Rewrites the vertex colours as shares of one base colour. The material then carries the base,
 * so a dress can be recoloured while its seams and stripes keep their own paint.
 */
export function relativeTo(geometry: BufferGeometry, hex: string): BufferGeometry {
  const color = geometry.getAttribute('color');
  const base = new Color(hex);
  for (let i = 0; i < color.count; i++)
    color.setXYZ(
      i,
      color.getX(i) / Math.max(base.r, 0.004),
      color.getY(i) / Math.max(base.g, 0.004),
      color.getZ(i) / Math.max(base.b, 0.004),
    );
  return geometry;
}
