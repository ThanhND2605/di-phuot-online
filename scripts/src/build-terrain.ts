import {
  blockCoordOf,
  blockKey,
  corridorTiles,
  createLocalProjection,
  heightToDm,
  TERRAIN_GRID_SIZE,
  tileGridPoint,
  tileKey,
  type LatLon,
  type TerrainTile,
  type TileCoord,
  type Vec2,
} from '@phuot/shared';

export interface TerrainBlock {
  key: string;
  coord: TileCoord;
  tiles: TerrainTile[];
}

export interface BuildTerrainInput {
  points: readonly Vec2[];
  extraPolylines?: readonly (readonly Vec2[])[];
  origin: LatLon;
  radiusM: number;
  sampleElevations: (points: readonly LatLon[]) => Promise<number[]>;
  batchSize?: number; // Defaults to 50_000.
}

export async function buildTerrainBlocks(input: BuildTerrainInput): Promise<TerrainBlock[]> {
  const batchSize = input.batchSize ?? 50_000;
  if (!Number.isFinite(input.radiusM) || input.radiusM < 0) {
    throw new RangeError('radiusM must be finite and nonnegative');
  }
  if (!Number.isSafeInteger(batchSize) || batchSize <= 0) {
    throw new RangeError('batchSize must be a positive safe integer');
  }
  const sampleCount = TERRAIN_GRID_SIZE * TERRAIN_GRID_SIZE;
  // Union independent corridors so disconnected roads never create artificial connectors.
  const coords = new Map<string, TileCoord>();
  for (const points of [input.points, ...(input.extraPolylines ?? [])]) {
    for (const coord of corridorTiles(points, input.radiusM)) coords.set(tileKey(coord), coord);
  }
  const tiles = [...coords.values()]
    .sort((a, b) => a.iy - b.iy || a.ix - b.ix)
    .map((coord) => ({
      coord,
      heightsDm: new Int16Array(sampleCount),
    }));
  const projection = createLocalProjection(input.origin);
  const totalSamples = tiles.length * sampleCount;
  // Flatten tile grids so batches can cross tile boundaries without changing sample order.
  // Only one batch of geographic points is retained for long corridors.
  for (let start = 0; start < totalSamples; start += batchSize) {
    const end = Math.min(start + batchSize, totalSamples);
    const points: LatLon[] = [];
    for (let index = start; index < end; index += 1) {
      const tile = tiles[Math.floor(index / sampleCount)]!;
      const vertex = index % sampleCount;
      points.push(
        projection.toLatLon(
          tileGridPoint(
            tile.coord,
            vertex % TERRAIN_GRID_SIZE,
            Math.floor(vertex / TERRAIN_GRID_SIZE),
          ),
        ),
      );
    }
    const heights = await input.sampleElevations(points);
    if (heights.length !== points.length) {
      throw new Error(
        `Elevation sample count: expected ${points.length}, received ${heights.length}`,
      );
    }
    for (const [offset, height] of heights.entries()) {
      if (!Number.isFinite(height)) throw new Error('Elevation samples must be finite');
      const index = start + offset;
      tiles[Math.floor(index / sampleCount)]!.heightsDm[index % sampleCount] = heightToDm(height);
    }
  }

  const blocks = new Map<string, TerrainBlock>();
  for (const tile of tiles) {
    const coord = blockCoordOf(tile.coord);
    const key = blockKey(coord);
    let block = blocks.get(key);
    if (block === undefined) {
      block = { key, coord, tiles: [] };
      blocks.set(key, block);
    }
    // corridorTiles is already sorted by iy then ix, preserving order within each block.
    block.tiles.push(tile);
  }
  return [...blocks.values()].sort((a, b) => a.coord.iy - b.coord.iy || a.coord.ix - b.coord.ix);
}
