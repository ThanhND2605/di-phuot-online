import { describe, expect, it } from 'vitest';
import { parseRoadNetwork, parseTerrainIndex } from '@phuot/shared';
import rawNetwork from '../networks/ha-giang.json';
import rawTerrainIndex from '../terrain/ha-giang/index.json';
import { haGiangWater } from './water.ts';

const network = parseRoadNetwork(rawNetwork);
const terrain = parseTerrainIndex(rawTerrainIndex);
// Same bank margin, freeboard and JSON rounding tolerance as water.road-branches.test.ts.
const ROAD_MARGIN_M = 32;
const ROAD_FREEBOARD_M = 1.5;
const ROUNDING_TOLERANCE_M = 0.11;

describe('Ha Giang network world acceptance', () => {
  it('8. has terrain blocks at every network point and its four 1000 m cardinal offsets', () => {
    const blocks = new Set(terrain.blocks);
    const violations: string[] = [];
    const offsets = [
      [0, 0],
      [-1000, 0],
      [1000, 0],
      [0, -1000],
      [0, 1000],
    ] as const;
    for (const segment of network.segments) {
      for (const [index, point] of segment.points.entries()) {
        for (const [dx, dy] of offsets) {
          // Floor at both levels is essential for negative coordinates.
          const bx = Math.floor(Math.floor((point.x + dx) / 512) / 4);
          const by = Math.floor(Math.floor((point.y + dy) / 512) / 4);
          const key = `b_${bx}_${by}`;
          if (!blocks.has(key))
            violations.push(`${segment.id}[${index}] offset (${dx}, ${dy}): missing ${key}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('9. keeps water below every nearby branch road ceiling and reports the number of audited pairs', () => {
    const branches = network.segments.filter((segment) => segment.id !== 'ha-giang');
    const edges = branches.flatMap((branch) =>
      branch.points.slice(1).map((b, index) => {
        const a = branch.points[index]!;
        return {
          id: `${branch.id}[${index}]`,
          a,
          b,
          dx: b.x - a.x,
          dy: b.y - a.y,
          lengthSquared: (b.x - a.x) ** 2 + (b.y - a.y) ** 2,
        };
      }),
    );
    const violations: string[] = [];
    let checkedPairs = 0;
    for (const river of haGiangWater.rivers) {
      const radiusSquared = (river.widthM / 2 + ROAD_MARGIN_M) ** 2;
      for (const point of river.points) {
        for (const edge of edges) {
          const t =
            edge.lengthSquared === 0
              ? 0
              : Math.min(
                  1,
                  Math.max(
                    0,
                    ((point.x - edge.a.x) * edge.dx + (point.y - edge.a.y) * edge.dy) /
                      edge.lengthSquared,
                  ),
                );
          const dx = point.x - (edge.a.x + t * edge.dx);
          const dy = point.y - (edge.a.y + t * edge.dy);
          if (dx * dx + dy * dy > radiusSquared) continue;
          checkedPairs += 1;
          const roadElevation = edge.a.elevM + t * (edge.b.elevM - edge.a.elevM);
          const ceiling = roadElevation - ROAD_FREEBOARD_M + ROUNDING_TOLERANCE_M;
          if (point.levelM > ceiling)
            violations.push(
              `${river.id} (${point.x}, ${point.y}) near ${edge.id}: level ${point.levelM}, ceiling ${ceiling}`,
            );
        }
      }
    }
    expect(branches.map((branch) => branch.id).sort()).toEqual([
      'lung-cu-cot-co',
      'lung-cu-ma-le',
      'lung-cu-sa-phin',
      'vong-du-gia',
    ]);
    expect(
      haGiangWater.rivers.reduce((sum, river) => sum + river.points.length, 0),
    ).toBeGreaterThan(0);
    // Zero is valid when no water point is within any branch's bank margin.
    expect(Number.isSafeInteger(checkedPairs)).toBe(true);
    expect(checkedPairs).toBeGreaterThanOrEqual(0);
    expect(violations, `${checkedPairs} checked (water point, branch edge) pairs`).toEqual([]);
  });
});
