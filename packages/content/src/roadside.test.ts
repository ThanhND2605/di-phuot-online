import { createGuardRailLookup, sampleRouteAt } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { haGiangGuardRails } from './guardrails.ts';
import { haGiangLifeInput } from './life.ts';
import { haGiangNetwork } from './network.ts';
import { haGiangRoadside, haGiangRoadSigns } from './roadside.ts';

const sites = { buildings: [], landmarks: [], signs: [] };
const roadside = haGiangRoadside(sites);
const lengthOf = (id: string) => haGiangNetwork.segments.find((entry) => entry.id === id)!.lengthM;
const stonesOf = (id: string) => roadside.stones.filter((stone) => stone.segmentId === id);

describe('kilometre stones of the real roads', () => {
  it('name the next town and the rest of the way in both directions', () => {
    const at = (id: string, km: number) =>
      stonesOf(id).find((stone) => Math.abs(stone.distM - km * 1000) <= 30);
    expect(at('ha-giang', 46)).toMatchObject({
      road: 'QL4C',
      ahead: { name: 'Yên Minh', km: 51 },
      behind: { name: 'Quản Bạ', km: 1 },
    });
    expect(at('ha-giang', 150)).toMatchObject({
      ahead: { name: 'Mèo Vạc', km: 16 },
      behind: { name: 'Đồng Văn', km: 7 },
    });
    expect(at('lung-cu-cot-co', 6)).toMatchObject({
      road: 'ĐT.182B',
      ahead: { name: 'Lũng Cú', km: 10 },
      behind: { name: 'Đồng Văn', km: 15 },
    });
    expect(at('vong-du-gia', 100)).toMatchObject({ road: 'ĐT.176' });
    expect(at('vong-du-gia', 120)).toMatchObject({
      road: 'QL34',
      ahead: { name: 'Hà Giang', km: 18 },
      behind: { name: 'Du Già', km: 50 },
    });
  });

  it('stand at nearly every kilometre of every road', () => {
    for (const { id, lengthM } of haGiangNetwork.segments) {
      const expected = Math.floor((lengthM - 100) / 1000);
      expect(stonesOf(id).length).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
      expect(stonesOf(id).length).toBeLessThanOrEqual(expected);
    }
  });

  it('keep out of the road and off the guard rails', () => {
    const hasRail = createGuardRailLookup(haGiangGuardRails);
    for (const stone of roadside.stones) {
      const { points } = haGiangNetwork.segments.find((entry) => entry.id === stone.segmentId)!;
      const road = sampleRouteAt(points, stone.distM);
      expect(Math.hypot(stone.x - road.x, stone.y - road.y)).toBeGreaterThan(4.6);
      expect(hasRail(stone.segmentId, stone.distM, stone.side)).toBe(false);
    }
  });

  it('are known to the people beside the road', () => {
    const { obstacles } = haGiangLifeInput(1, sites);
    for (const { x, y } of roadside.stones.slice(0, 20))
      expect(obstacles.some((entry) => entry.x === x && entry.y === y)).toBe(true);
  });
});

describe('verges of the real roads', () => {
  it('have posts in the bends and plants all along', () => {
    let posts = 0;
    let plants = 0;
    const chunks = Math.floor(lengthOf('ha-giang') / 12);
    let sampled = 0;
    for (let index = 0; index < chunks; index += 23) {
      posts += roadside.posts('ha-giang', index).length;
      plants += roadside.plants('ha-giang', index).length;
      sampled++;
    }
    // Per kilometre: a mountain road has bends everywhere, but posts must not become a fence.
    const km = (sampled * 12) / 1000;
    expect(posts / km).toBeGreaterThan(15);
    expect(posts / km).toBeLessThan(120);
    expect(plants / sampled).toBeGreaterThan(60);
  });

  it('only names roads that exist', () => {
    const ids = new Set(haGiangNetwork.segments.map((entry) => entry.id));
    expect(haGiangRoadSigns.every((sign) => ids.has(sign.segmentId))).toBe(true);
    expect(new Set(haGiangRoadSigns.map((sign) => sign.segmentId))).toEqual(ids);
  });
});
