import type { Obstacle } from '@phuot/shared';
import type { SceneryModel } from './scenery-models';

export function sceneryObstacle(
  model: SceneryModel,
  x: number,
  y: number,
  rotationY: number,
  sx: number,
  sz: number,
): Obstacle {
  switch (model) {
    case 'tree':
      return { shape: 'circle', kind: 'tree', x, y, radiusM: 0.5 * sx };
    case 'shrub':
      return { shape: 'circle', kind: 'tree', x, y, radiusM: 0.9 * Math.max(sx, sz) };
    case 'karst':
    case 'spire':
      return { shape: 'circle', kind: 'rock', x, y, radiusM: Math.max(sx, sz) };
    default:
      // Three's local +Z becomes world (sin r, -cos r); box width can reverse sign.
      return {
        shape: 'box',
        kind: model,
        x,
        y,
        halfWidthM: model === 'terrace' ? 14 : 3.5 * sx,
        halfLengthM: model === 'terrace' ? 14 : (model === 'house' ? 2.5 : 3) * sz,
        headingRad: Math.PI - rotationY,
      };
  }
}

export type SceneryObstacleEntry = {
  obstacle: Obstacle;
  model: SceneryModel;
  ordinal: number;
};

type ObstacleFilter = (entry: SceneryObstacleEntry) => boolean;

type IndexedObstacle = SceneryObstacleEntry & {
  radiusM: number;
  cells: string[];
  owners: number;
  visited: number;
};

export function createObstacleIndex(cellM = 32) {
  if (!Number.isFinite(cellM) || cellM <= 0) throw new RangeError('Invalid obstacle cell size');
  const tiles = new Map<string, Set<IndexedObstacle>>();
  const entries = new Map<Obstacle, IndexedObstacle>();
  const cells = new Map<string, Set<IndexedObstacle>>();
  let queryId = 0;

  const remove = (key: string): void => {
    const tile = tiles.get(key);
    if (!tile) return;
    for (const entry of tile) {
      if (--entry.owners > 0) continue;
      entries.delete(entry.obstacle);
      for (const cellKey of entry.cells) {
        const bucket = cells.get(cellKey)!;
        bucket.delete(entry);
        if (!bucket.size) cells.delete(cellKey);
      }
    }
    tiles.delete(key);
  };

  return {
    add(key: string, obstacles: readonly SceneryObstacleEntry[]): void {
      remove(key);
      const tile = new Set<IndexedObstacle>();
      tiles.set(key, tile);
      for (const source of obstacles) {
        const { obstacle } = source;
        let entry = entries.get(obstacle);
        if (!entry) {
          const radiusM =
            obstacle.shape === 'circle'
              ? obstacle.radiusM
              : Math.hypot(obstacle.halfWidthM, obstacle.halfLengthM);
          entry = { ...source, radiusM, cells: [], owners: 0, visited: 0 };
          entries.set(obstacle, entry);
          // Cover the whole bounding circle so large footprints cross cell edges safely.
          for (
            let col = Math.floor((obstacle.x - radiusM) / cellM);
            col <= Math.floor((obstacle.x + radiusM) / cellM);
            col++
          ) {
            for (
              let row = Math.floor((obstacle.y - radiusM) / cellM);
              row <= Math.floor((obstacle.y + radiusM) / cellM);
              row++
            ) {
              const cellKey = `${col}:${row}`;
              let bucket = cells.get(cellKey);
              if (!bucket) cells.set(cellKey, (bucket = new Set()));
              bucket.add(entry);
              entry.cells.push(cellKey);
            }
          }
        }
        if (!tile.has(entry)) {
          tile.add(entry);
          entry.owners++;
        }
      }
    },
    remove,
    query(x: number, y: number, radiusM: number, keeps?: ObstacleFilter): Obstacle[] {
      if (![x, y, radiusM].every(Number.isFinite) || radiusM < 0)
        throw new RangeError('Invalid obstacle query');
      const result: Obstacle[] = [];
      queryId++;
      // A stamp avoids allocating a candidate Set on every simulation step. Cell order
      // and bucket insertion order make results deterministic without a sorting buffer.
      for (
        let col = Math.floor((x - radiusM) / cellM);
        col <= Math.floor((x + radiusM) / cellM);
        col++
      ) {
        for (
          let row = Math.floor((y - radiusM) / cellM);
          row <= Math.floor((y + radiusM) / cellM);
          row++
        ) {
          const bucket = cells.get(`${col}:${row}`);
          if (!bucket) continue;
          for (const entry of bucket) {
            if (entry.visited === queryId) continue;
            entry.visited = queryId;
            if (
              (!keeps || keeps(entry)) &&
              Math.hypot(entry.obstacle.x - x, entry.obstacle.y - y) <= entry.radiusM + radiusM
            )
              result.push(entry.obstacle);
          }
        }
      }
      return result;
    },
    size(keeps?: ObstacleFilter): number {
      if (!keeps) return entries.size;
      let count = 0;
      for (const entry of entries.values()) if (keeps(entry)) count++;
      return count;
    },
  };
}
