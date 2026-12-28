import { buildRefinedTerrainTileMesh } from '@phuot/shared';
import type { RoutePointLike, TerrainTile } from '@phuot/shared';
import { TERRAIN_CARVE } from './terrain-config';

let carve = { polylines: [] as readonly (readonly RoutePointLike[])[], ...TERRAIN_CARVE };
self.onmessage = (
  event: MessageEvent<{
    points?: readonly RoutePointLike[];
    polylines?: readonly (readonly RoutePointLike[])[];
    key?: string;
    tile?: TerrainTile;
  }>,
) => {
  if (event.data.polylines !== undefined || event.data.points !== undefined) {
    carve = { polylines: event.data.polylines ?? [event.data.points ?? []], ...TERRAIN_CARVE };
  }
  const { key, tile } = event.data;
  if (!tile || key === undefined) return;
  try {
    const mesh = buildRefinedTerrainTileMesh(tile, carve, { refineRadiusM: 64, maxDepth: 2 });
    self.postMessage(
      { key, mesh },
      {
        transfer: [
          mesh.positions.buffer,
          mesh.normals.buffer,
          mesh.indices.buffer,
          mesh.uvs.buffer,
          mesh.nearRoad.buffer,
        ],
      },
    );
  } catch (error) {
    self.postMessage({ key, error: String(error) });
  }
};
