import { describe, expect, it } from 'vitest';
import { buildWaterRibbon, type MeshData, type WaterPoint } from '@phuot/shared';
import { waterPieces } from './water-pieces';

const straight: WaterPoint[] = Array.from({ length: 100 }, (_, i) => ({
  x: 42_000 + i * 16,
  y: 81_000,
  levelM: 450,
}));

function worldVertex(mesh: MeshData, vertex: number): number[] {
  return [
    mesh.anchor.x + mesh.positions[vertex * 3]!,
    mesh.anchor.y + mesh.positions[vertex * 3 + 1]!,
    mesh.anchor.z + mesh.positions[vertex * 3 + 2]!,
  ];
}

function closeVertex(a: number[], b: number[]) {
  for (let axis = 0; axis < 3; axis++) expect(Math.abs(a[axis]! - b[axis]!)).toBeLessThan(1e-3);
}

function verifyRibbon(points: WaterPoint[], maxSegments = 32) {
  const original = buildWaterRibbon(points, 20);
  const pieces = waterPieces(points, 20, maxSegments);
  let start = 0;
  for (const [index, piece] of pieces.entries()) {
    const segments = Math.min(maxSegments, points.length - 1 - start);
    const vertices = (segments + 1) * 2;
    expect(piece.positions).toHaveLength(vertices * 3);
    expect(piece.indices).toHaveLength(segments * 6);
    expect(piece.normals).toHaveLength(vertices * 3);
    expect(piece.uvs).toEqual(original.uvs.slice(start * 4, (start + segments + 1) * 4));
    for (let vertex = 0; vertex < vertices; vertex++) {
      closeVertex(worldVertex(piece, vertex), worldVertex(original, start * 2 + vertex));
      expect(Array.from(piece.normals.slice(vertex * 3, vertex * 3 + 3))).toEqual([0, 1, 0]);
    }
    for (const vertex of piece.indices) expect(vertex).toBeLessThan(vertices);
    for (let i = 0; i < piece.indices.length; i += 3) {
      const a = worldVertex(piece, piece.indices[i]!);
      const b = worldVertex(piece, piece.indices[i + 1]!);
      const c = worldVertex(piece, piece.indices[i + 2]!);
      const up = (b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!);
      expect(up).toBeGreaterThan(0);
    }
    if (index > 0) {
      const previous = pieces[index - 1]!;
      for (let side = 0; side < 2; side++)
        closeVertex(
          worldVertex(previous, previous.positions.length / 3 - 2 + side),
          worldVertex(piece, side),
        );
    }
    start += segments;
  }
  expect(start).toBe(points.length - 1);
  return pieces;
}

describe('waterPieces', () => {
  it('splits 99 straight segments into 32, 32, 32, 3, preserving the complete ribbon', () => {
    const pieces = verifyRibbon(straight);
    expect(pieces.map((piece) => piece.indices.length / 6)).toEqual([32, 32, 32, 3]);
  });

  it('keeps curved joins seamless on a 200 m radius arc', () => {
    const arc = straight.map((point, i) => ({
      x: 42_000 + 200 * Math.cos(i * 0.02),
      y: 81_000 + 200 * Math.sin(i * 0.02),
      levelM: point.levelM,
    }));
    expect(verifyRibbon(arc)).toHaveLength(4);
  });

  it('makes one piece for two points', () => {
    expect(verifyRibbon(straight.slice(0, 2))).toHaveLength(1);
  });

  it('can split every segment', () => {
    expect(verifyRibbon(straight, 1)).toHaveLength(straight.length - 1);
  });

  it.each([0, -1, 1.5, NaN, Infinity, -Infinity])('rejects maxSegments = %s', (maxSegments) => {
    expect(() => waterPieces(straight, 20, maxSegments)).toThrow(RangeError);
  });

  it('propagates the ribbon error for one point', () => {
    expect(() => waterPieces(straight.slice(0, 1), 20)).toThrow(RangeError);
  });
});
