import { describe, expect, it } from 'vitest';
import * as content from './index.ts';

const { allKeepsakes, haGiangNetwork, haGiangPois, keepsakes, miniGameKeepsakes, seasons } =
  content;

// Khai báo theo hợp đồng để file vẫn qua typecheck khi index chưa xuất các hằng này.
interface MiniGamePlaces {
  readonly KHEN_KEEPSAKE_ID: string;
  readonly KHEN_STOP_ID: string;
  readonly KHEN_HOMESTAY_IDS: readonly string[];
  readonly POUND_CAKE_PLACE_IDS: readonly string[];
  readonly SHUTTLECOCK_PLACE_IDS: readonly string[];
  readonly SHUTTLECOCK_SEASON_ID: string;
}
const places = content as typeof content & MiniGamePlaces;

const stopIds = haGiangNetwork.segments.flatMap((segment) => segment.stops.map((stop) => stop.id));
const poisWithId = (id: string) => haGiangPois.pois.filter((poi) => poi.id === id);

describe('mini game places', () => {
  it('names the stops from the contract', () => {
    expect(places.KHEN_STOP_ID).toBe('pho-co-dong-van');
    expect(places.POUND_CAKE_PLACE_IDS).toEqual(['meo-vac', 'du-gia']);
    expect(places.SHUTTLECOCK_PLACE_IDS).toEqual(['dinh-thu-ho-vuong', 'cot-co-lung-cu']);
  });

  it('uses only stops that exist exactly once in the road network', () => {
    for (const id of [
      places.KHEN_STOP_ID,
      ...places.POUND_CAKE_PLACE_IDS,
      ...places.SHUTTLECOCK_PLACE_IDS,
    ]) {
      expect(
        stopIds.filter((stopId) => stopId === id),
        id,
      ).toHaveLength(1);
    }
  });

  it('plays shuttlecock in a real season', () => {
    expect(places.SHUTTLECOCK_SEASON_ID).toBe('hoa-dao');
    expect(seasons.map((season) => season.id)).toContain(places.SHUTTLECOCK_SEASON_ID);
  });
});

describe('khen homestays', () => {
  it('points at real lodging called homestay, each id once', () => {
    expect(places.KHEN_HOMESTAY_IDS.length).toBeGreaterThan(0);
    expect(new Set(places.KHEN_HOMESTAY_IDS).size).toBe(places.KHEN_HOMESTAY_IDS.length);
    for (const id of places.KHEN_HOMESTAY_IDS) {
      const found = poisWithId(id);
      expect(found, id).toHaveLength(1);
      expect(found[0]?.kind, id).toBe('lodging');
      expect(found[0]?.name, id).toMatch(/homestay/i);
      expect(stopIds, id).not.toContain(id);
    }
  });

  it('misses no homestay, whatever the letter case', () => {
    const expected = haGiangPois.pois
      .filter((poi) => poi.kind === 'lodging' && poi.name.toLowerCase().includes('homestay'))
      .map((poi) => poi.id);
    expect([...places.KHEN_HOMESTAY_IDS].sort()).toEqual(expected.sort());
  });

  it('leaves out a restaurant that only has homestay in its name', () => {
    const diners = haGiangPois.pois.filter(
      (poi) => poi.kind !== 'lodging' && /homestay/i.test(poi.name),
    );
    expect(diners.length).toBeGreaterThan(0);
    for (const diner of diners) expect(places.KHEN_HOMESTAY_IDS).not.toContain(diner.id);
  });
});

describe('khen keepsake', () => {
  it('is a bag charm in the mini game list and in the full catalog', () => {
    expect(places.KHEN_KEEPSAKE_ID).toBe('khen-nho');
    const charm = { id: 'khen-nho', kind: 'bag-charm' };
    expect(miniGameKeepsakes.filter((entry) => entry.id === charm.id)).toEqual([charm]);
    expect(allKeepsakes.filter((entry) => entry.id === charm.id)).toEqual([charm]);
    expect(keepsakes.map((entry) => entry.id)).not.toContain(charm.id);
  });
});
