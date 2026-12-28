import { STANDING } from '@phuot/shared';
import { Mesh } from 'three';
import type { BufferGeometry } from 'three';
import { place, roundedBox, Sculpt } from '../look/shapes';
import { seeded } from '../look/seeded';
import { ToonMaterial } from '../look/toon';
import { VILLAGE } from '../look/village';

const COURSE_M = 0.55;
/** From just inside the asphalt to a step behind the person. */
const INNER_M = 3.45;
const OUTER_M = STANDING.lateralM + 1.05;
const LENGTH_M = 1.9;
const STONES = [VILLAGE.stone, '#B8B6C3', VILLAGE.stoneDark] as const;

/** Stone footing for a place where the ground lies far below the road; the origin is the
 * person's feet, forward is the road. */
export function createLedge(depthM: number, seed: number): Mesh<BufferGeometry, ToonMaterial> {
  const sculpt = new Sculpt();
  const random = seeded(seed);
  const width = OUTER_M - INNER_M;
  const middle = (OUTER_M + INNER_M) / 2 - STANDING.lateralM;
  sculpt.add(
    place(roundedBox(LENGTH_M, 0.18, width, 0.04, 1), { at: [0, -0.09, middle] }),
    VILLAGE.stoneLight,
  );
  const courses = Math.ceil((depthM + 0.3) / COURSE_M);
  for (let i = 0; i < courses; i++) {
    // Wider towards the foot, as dry stone walls are built.
    const spread = 0.05 * i;
    const y = -0.16 - (i + 0.5) * COURSE_M;
    const joint = (random() - 0.5) * 0.7;
    const half = (LENGTH_M + spread) / 2;
    for (const [from, to] of [
      [-half, joint],
      [joint, half],
    ] as const)
      sculpt.add(
        place(roundedBox(to - from - 0.03, COURSE_M - 0.03, width - 0.08 + spread, 0.05, 1), {
          at: [(from + to) / 2, y, middle],
        }),
        STONES[Math.floor(random() * STONES.length)]!,
      );
  }
  const mesh = new Mesh(sculpt.build(), new ToonMaterial({ vertexColors: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
