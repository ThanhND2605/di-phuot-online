import { buildWaterRibbon, type MeshData, type WaterPoint } from '@phuot/shared';

export const WATER_PIECE_SEGMENTS = 32;

/** Slice one ribbon so neighbouring pieces retain exactly the same boundary vertices. */
export function waterPieces(
  points: readonly WaterPoint[],
  widthM: number,
  maxSegments = WATER_PIECE_SEGMENTS,
): MeshData[] {
  if (!Number.isInteger(maxSegments) || maxSegments < 1)
    throw new RangeError('maxSegments must be an integer >= 1');
  const ribbon = buildWaterRibbon(points, widthM);
  const pieces: MeshData[] = [];
  for (let start = 0; start < points.length - 1; start += maxSegments) {
    const end = Math.min(start + maxSegments, points.length - 1);
    const indices = ribbon.indices.slice(start * 6, end * 6);
    for (let i = 0; i < indices.length; i++) indices[i] = indices[i]! - start * 2;
    pieces.push({
      anchor: { ...ribbon.anchor },
      positions: ribbon.positions.slice(start * 6, (end + 1) * 6),
      normals: ribbon.normals.slice(start * 6, (end + 1) * 6),
      uvs: ribbon.uvs.slice(start * 4, (end + 1) * 4),
      indices,
    });
  }
  return pieces;
}
