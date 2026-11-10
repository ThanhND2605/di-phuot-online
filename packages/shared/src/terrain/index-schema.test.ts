import { describe, expect, it } from 'vitest';
import { parseTerrainIndex, type TerrainIndex } from './index-schema.ts';

function validIndex(): TerrainIndex {
  return {
    schemaVersion: 1,
    routeId: 'ha-giang-meo-vac',
    tileSizeM: 512,
    gridSize: 33,
    radiusM: 1000,
    attribution: ['AWS Terrain Tiles'],
    blocks: ['b_-1_0', 'b_0_0'],
  };
}

describe('parseTerrainIndex', () => {
  it('parses a valid index including a negative block coordinate', () => {
    const index = validIndex();
    expect(parseTerrainIndex(index)).toEqual(index);
  });

  it.each([
    { label: 'unsupported schema version', change: { schemaVersion: 2 }, path: 'schemaVersion' },
    { label: 'incorrect tile size', change: { tileSizeM: 256 }, path: 'tileSizeM' },
    { label: 'incorrect grid size', change: { gridSize: 32 }, path: 'gridSize' },
    { label: 'zero radius', change: { radiusM: 0 }, path: 'radiusM' },
    { label: 'negative radius', change: { radiusM: -1 }, path: 'radiusM' },
    { label: 'empty attribution', change: { attribution: [] }, path: 'attribution' },
    { label: 'incomplete block key', change: { blocks: ['b_-1_0', 'b_1'] }, path: 'blocks.1' },
    { label: 'incorrect block prefix', change: { blocks: ['b_-1_0', 'x_1_2'] }, path: 'blocks.1' },
    {
      label: 'fractional block coordinate',
      change: { blocks: ['b_-1_0', 'b_1.5_2'] },
      path: 'blocks.1',
    },
    { label: 'duplicate block key', change: { blocks: ['b_0_0', 'b_0_0'] }, path: 'blocks.1' },
    { label: 'unknown field', change: { unexpected: true }, path: '(root)' },
    { label: 'route ID outside slug format', change: { routeId: 'Ha Giang' }, path: 'routeId' },
  ])('rejects $label and includes the issue path', ({ change, path }) => {
    expect(() => parseTerrainIndex({ ...validIndex(), ...change })).toThrow(Error);
    expect(() => parseTerrainIndex({ ...validIndex(), ...change })).toThrow(path);
  });
});
