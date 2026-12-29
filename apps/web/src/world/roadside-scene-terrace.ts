import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { seeded } from '../look/seeded';
import { Sculpt, sheet } from '../look/shapes';
import { VILLAGE } from '../look/village';

/** One cross-section of a terrace: its upper edges next to the road and next to the drop. */
export interface TerraceStation {
  readonly inner: Vector3;
  readonly outer: Vector3;
  /** Lowest ground under this cross-section. */
  readonly footM: number;
}

const COURSE_M = 0.6;
/** Riders see the top of the wall; below it the bank is a plain slope down to the ground. */
const COURSES = 4;
const STONE_M = 1.05;
const BULGE_M = 0.09;
/** Every course stands out a little further than the one above, as dry stone walls are built. */
const BATTER_M = 0.07;
const BURIED_M = 0.4;
const EARTH = '#b9986c';
const EARTH_DARK = '#a5855c';
const STONES = [VILLAGE.stone, '#b8b6c3', VILLAGE.stoneDark, VILLAGE.stoneLight] as const;

/**
 * Where the ground falls away beside the road, a level piece of packed earth behind a dry stone
 * wall carries the whole scene, like the terraces of the hills around it.
 */
export function createTerraceGeometry(
  stations: readonly TerraceStation[],
  seed: number,
): BufferGeometry {
  const s = new Sculpt();
  const random = seeded(seed);
  const [first, last] = [stations[0]!, stations.at(-1)!];
  const middle = new Vector3();
  for (const { inner, outer } of stations) middle.add(inner).add(outer);
  middle.divideScalar(stations.length * 2);
  const below = middle.clone().setY(middle.y - 5);

  const share = (a: Vector3, b: Vector3, t: number) => a.clone().lerp(b, t);
  s.add(
    sheet(
      stations.map(({ inner, outer }) => [0, 0.5, 1].map((t) => share(inner, outer, t))),
      below,
    ),
    (_x, _y, _z, i) => (Math.floor(i / 3) % 3 && i % 3 === 1 ? EARTH_DARK : EARTH),
  );

  // Three walls: both ends and the long side over the drop.
  const walls = [
    { top: [first.inner, first.outer], foot: [first.footM, first.footM] },
    { top: stations.map(({ outer }) => outer), foot: stations.map(({ footM }) => footM) },
    { top: [last.outer, last.inner], foot: [last.footM, last.footM] },
  ];
  for (const { top, foot } of walls) {
    const lengths = [0];
    for (let i = 1; i < top.length; i++)
      lengths.push(lengths[i - 1]! + top[i]!.distanceTo(top[i - 1]!));
    const total = lengths.at(-1)!;
    const at = (alongM: number, dropM: number, outM: number): Vector3 => {
      const clamped = Math.max(0, Math.min(total, alongM));
      let i = 1;
      while (i < top.length - 1 && lengths[i]! < clamped) i++;
      const [a, b] = [top[i - 1]!, top[i]!];
      const p = share(
        a,
        b,
        (clamped - lengths[i - 1]!) / Math.max(1e-6, lengths[i]! - lengths[i - 1]!),
      );
      const out = outwards(a, b, middle);
      p.addScaledVector(out, outM);
      p.y -= dropM;
      return p;
    };
    const depthAt = (alongM: number): number => {
      const i = Math.max(
        1,
        lengths.findIndex((value) => value >= Math.min(alongM, total)),
      );
      return at(alongM, 0, 0).y - Math.min(foot[i - 1]!, foot[i]!) + BURIED_M;
    };
    const columns = Math.max(1, Math.round(total / STONE_M));
    for (let course = 0; course < COURSES; course++) {
      const [y0, y1] = [course * COURSE_M, (course + 1) * COURSE_M];
      const out = course * BATTER_M;
      const joints = Array.from({ length: columns + 1 }, (_, i) =>
        i === 0 || i === columns
          ? (i / columns) * total
          : ((i + (course % 2 ? 0.5 : 0) + (random() - 0.5) * 0.3) / columns) * total,
      ).map((value) => Math.min(total, value));
      for (let i = 0; i < columns; i++) {
        const [from, to] = [joints[i]!, joints[i + 1]!];
        const paint = STONES[Math.floor(random() * STONES.length)]!;
        if (to - from < 0.1 || depthAt((from + to) / 2) < y0) continue;
        s.add(
          stone(
            [
              at(from, y0, out),
              at(to, y0, out),
              at(to, y1, out + BATTER_M),
              at(from, y1, out + BATTER_M),
            ],
            outwards(at(from, 0, 0), at(to, 0, 0), middle),
          ),
          paint,
        );
      }
    }
    // The plain foot of the wall; it follows the ground without any holes.
    const out = COURSES * BATTER_M;
    const steps = Math.max(1, Math.round(total / 2.2));
    const row = (deep: boolean) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const alongM = (i / steps) * total;
        const depth = Math.max(COURSES * COURSE_M, depthAt(alongM));
        const lower = deep ? depth : COURSES * COURSE_M;
        return at(alongM, lower, out + (lower - COURSES * COURSE_M) * 0.12);
      });
    s.add(
      sheet([row(false), row(true)], below.clone().setY(middle.y - COURSES * COURSE_M)),
      VILLAGE.stoneDark,
    );
  }
  return s.build();
}

function outwards(a: Vector3, b: Vector3, middle: Vector3): Vector3 {
  const out = new Vector3(b.z - a.z, 0, a.x - b.x).normalize();
  return out.dot(new Vector3().copy(a).sub(middle)) < 0 ? out.negate() : out;
}

/** A block with a face that stands out from its joints. */
function stone(
  corners: readonly [Vector3, Vector3, Vector3, Vector3],
  out: Vector3,
): BufferGeometry {
  const centre = new Vector3();
  for (const corner of corners) centre.addScaledVector(corner, 0.25);
  const front = corners.map((corner) =>
    corner.clone().lerp(centre, 0.1).addScaledVector(out, BULGE_M),
  );
  const position: number[] = [];
  const face = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => {
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    const towards = a.clone().add(c).multiplyScalar(0.5).sub(centre).addScaledVector(out, 0.02);
    const points = normal.dot(towards) > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    for (const { x, y, z } of points) position.push(x, y, z);
  };
  face(front[0]!, front[1]!, front[2]!, front[3]!);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    face(corners[i]!, corners[next]!, front[next]!, front[i]!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return geometry;
}
