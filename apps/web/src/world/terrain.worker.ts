import { buildTerrainTileMesh } from '@phuot/shared';
import type { RoutePointLike, TerrainTile } from '@phuot/shared';
import { refineTerrain } from './refineTerrain';

let points: readonly RoutePointLike[] = [];
self.onmessage = (
  event: MessageEvent<{ points?: RoutePointLike[]; key?: string; tile?: TerrainTile }>,
) => {
  if (event.data.points) points = event.data.points;
  const { key, tile } = event.data;
  if (!tile || key === undefined) return;
  try {
    const mesh = refineTerrain(
      buildTerrainTileMesh(tile, { points, halfWidthM: 3.5, shoulderM: 4, blendM: 24, sinkM: 0.3 }),
      points,
    );
    self.postMessage(
      { key, mesh },
      {
        transfer: [
          mesh.positions.buffer,
          mesh.normals.buffer,
          mesh.indices.buffer,
          mesh.uvs.buffer,
        ],
      },
    );
  } catch (error) {
    self.postMessage({ key, error: String(error) });
  }
};
