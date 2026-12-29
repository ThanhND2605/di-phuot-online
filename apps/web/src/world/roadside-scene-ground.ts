import { tileCoordAt, tileKey } from '@phuot/shared';
import type { Vec2 } from '@phuot/shared';
import type { TerrainStreamer } from './streamers';
import { hasSurfaceSampler, surfaceSamplerOf } from './surface-sampler';

export type SceneTerrain = Pick<TerrainStreamer, 'meshes'>;

/** Height of the drawn ground, once its tile is loaded and has been read for the first time. */
export function groundAt(terrain: SceneTerrain, at: Vec2): number | undefined {
  const mesh = terrain.meshes.get(tileKey(tileCoordAt(at)));
  return mesh && hasSurfaceSampler(mesh) ? surfaceSamplerOf(mesh)(at.x, -at.y) : undefined;
}

/** Waits for the ground under all these places. Reading a tile is work, so one per step. */
export function* groundReady(
  terrain: () => SceneTerrain,
  places: Iterable<Vec2>,
): Generator<undefined, void> {
  for (const at of places) {
    const key = tileKey(tileCoordAt(at));
    for (;;) {
      const mesh = terrain().meshes.get(key);
      if (mesh && hasSurfaceSampler(mesh)) break;
      if (mesh) surfaceSamplerOf(mesh);
      yield;
    }
  }
}

const CELL_M = 1;
/** Samples per step, about a millisecond on a phone. */
const ROWS_PER_STEP = 4;

/** Heights all over a wide scene, read once: x along the road, z away from it. */
export class HeightGrid {
  private readonly heights: Float32Array;
  private readonly columns: number;
  private readonly rows: number;
  private readonly halfM: number;
  private readonly fromM: number;

  constructor(halfM: number, fromM: number, toM: number) {
    this.halfM = halfM;
    this.fromM = fromM;
    this.columns = Math.ceil((2 * halfM) / CELL_M) + 1;
    this.rows = Math.ceil((toM - fromM) / CELL_M) + 1;
    this.heights = new Float32Array(this.columns * this.rows);
  }

  *fill(heightM: (x: number, z: number) => number): Generator<undefined, void> {
    const { columns, rows, heights } = this;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++)
        heights[j * columns + i] = heightM(i * CELL_M - this.halfM, j * CELL_M + this.fromM);
      if (j % ROWS_PER_STEP === ROWS_PER_STEP - 1) yield;
    }
  }

  at(x: number, z: number): number {
    const { columns, rows, heights } = this;
    const u = Math.max(0, Math.min(columns - 1.001, (x + this.halfM) / CELL_M));
    const v = Math.max(0, Math.min(rows - 1.001, (z - this.fromM) / CELL_M));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const at = j * columns + i;
    return (
      (heights[at]! * (1 - s) + heights[at + 1]! * s) * (1 - t) +
      (heights[at + columns]! * (1 - s) + heights[at + columns + 1]! * s) * t
    );
  }

  /** The highest of the points around a place, so that nothing pokes through what lies there. */
  topAt(x: number, z: number, reachM: number): number {
    return Math.max(
      this.at(x, z),
      this.at(x - reachM, z),
      this.at(x + reachM, z),
      this.at(x, z - reachM),
      this.at(x, z + reachM),
    );
  }
}
