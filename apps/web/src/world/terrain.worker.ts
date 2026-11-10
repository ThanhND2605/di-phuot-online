import { buildRefinedTerrainTileMesh } from '@phuot/shared';
import type { RoutePointLike, TerrainTile } from '@phuot/shared';
import { TERRAIN_CARVE } from './terrain-config';

let points: readonly RoutePointLike[] = [];
self.onmessage = (
  event: MessageEvent<{ points?: RoutePointLike[]; key?: string; tile?: TerrainTile }>,
) => {
  if (event.data.points) points = event.data.points;
  const { key, tile } = event.data;
  if (!tile || key === undefined) return;
  try {
    const mesh = buildRefinedTerrainTileMesh(
      tile,
      { points, ...TERRAIN_CARVE },
      { refineRadiusM: 64, maxDepth: 2 },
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
