import { afterEach, describe, expect, it } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
  seasonById,
} from '@phuot/content';
import {
  finalizePrep,
  parseSave,
  POI_KINDS,
  priceRangeVndSchema,
  serializeSave,
  stopPrices,
  timeOfDay,
  type Poi,
  type RideState,
  type StopPrices,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

// Same constructor/preparation/visit pattern as sim-session.season.test.ts.
function setup(query = '') {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  return new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
    () => Date.parse('2026-12-15T12:00:00Z'),
  );
}
function start(session: SimSession) {
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Thiếu xe Wave');
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: {},
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId: bike.id, seasonId: 'hoa-cai' });
  session.difficulty = { ...session.difficulty, failuresEnabled: false };
}
function visit(session: SimSession, kind: Poi['kind'] = 'food', id = 'food-a'): Poi {
  const poi: Poi = {
    id,
    osmId: 'node/1',
    kind,
    name: id,
    distM: 0,
    lat: 0,
    lon: 0,
    offsetM: 0,
  };
  session.menu = poi;
  return poi;
}
function menuPrices(session: SimSession): StopPrices {
  const prices = session.menuPrices;
  if (prices === undefined) throw new Error('Thiếu bảng giá');
  return prices;
}
function pricingEconomy() {
  // Runtime schema checks keep test-first compatible with the old content type.
  return {
    ...economy,
    meals: economy.meals.map((meal) => ({
      ...meal,
      priceRangeVnd: priceRangeVndSchema.parse(Reflect.get(meal, 'priceRangeVnd')),
    })),
    lodgingRangeVnd: priceRangeVndSchema.parse(Reflect.get(economy, 'lodgingRangeVnd')),
  };
}
function expectedPrices(
  session: SimSession,
  poi: Poi,
  day = timeOfDay(session.state.clockMin).day,
) {
  return stopPrices(pricingEconomy(), seasonById(session.seasonId), {
    seed: session.seed,
    stopId: poi.id,
    day,
  });
}

afterEach(() => {
  useGameStore.setState(null, true);
});

describe('SimSession stop prices (T27)', () => {
  it('has no prices before opening a menu or at a RouteStop', () => {
    const session = setup();
    start(session);
    expect(session.menuPrices).toBeUndefined();
    const stop = haGiangRoute.stops[0];
    if (stop === undefined) throw new Error('Thiếu điểm dừng');
    session.menu = stop;
    expect(session.menuPrices).toBeUndefined();
  });

  it.each(POI_KINDS)('prices every Poi kind using seed, stop id and day: %s', (kind) => {
    const session = setup('seed=777&skipPrep=0');
    start(session);
    const poi = visit(session, kind);
    expect(menuPrices(session)).toEqual(expectedPrices(session, poi));
    // A second stop checks that the key uses the menu id, including non-food menus.
    const otherPoi = visit(session, kind, 'food-b');
    expect(menuPrices(session)).toEqual(expectedPrices(session, otherPoi));
  });

  it('keeps the food prices when closing and reopening on the same day', () => {
    const session = setup();
    start(session);
    const poi = visit(session);
    const first = structuredClone(menuPrices(session));
    expect(first).toEqual(expectedPrices(session, poi));
    session.closeMenu();
    expect(session.menuPrices).toBeUndefined();
    visit(session);
    expect(menuPrices(session)).toEqual(first);
  });

  it('uses a shared seed across sessions and the supplied seed for another session', () => {
    const prices = [777, 777, 778].map((seed) => {
      const session = setup(`seed=${seed}&skipPrep=0`);
      start(session);
      expect(session.seed).toBe(seed);
      const poi = visit(session);
      const displayed = menuPrices(session);
      expect(displayed).toEqual(expectedPrices(session, poi));
      return displayed;
    });
    expect(prices[0]).toEqual(prices[1]);
  });

  it('uses the new in-game day after reopening a Poi', () => {
    const session = setup();
    start(session);
    const poi = visit(session);
    const day = timeOfDay(session.state.clockMin).day;
    expect(menuPrices(session)).toEqual(expectedPrices(session, poi, day));
    session.closeMenu();
    session.state.clockMin += 24 * 60;
    visit(session);
    expect(timeOfDay(session.state.clockMin).day).toBe(day + 1);
    expect(menuPrices(session)).toEqual(expectedPrices(session, poi, day + 1));
  });

  it('charges the displayed price for every meal', () => {
    const session = setup();
    start(session);
    const poi = visit(session);
    session.state.moneyVnd = 10_000_000;
    const displayed = menuPrices(session);
    expect(displayed).toEqual(expectedPrices(session, poi));
    expect(displayed.meals.map((meal) => meal.id)).toEqual(economy.meals.map((meal) => meal.id));
    for (const meal of displayed.meals) {
      const before = session.state.moneyVnd;
      expect(session.buyMeal(meal.id)).toBe('success');
      expect(before - session.state.moneyVnd).toBe(meal.priceVnd);
    }
  });

  it('charges lodging using the day before sleeping across midnight', () => {
    const session = setup();
    start(session);
    session.state.clockMin = 23 * 60;
    session.state.moneyVnd = 10_000_000;
    const poi = visit(session, 'lodging');
    const day = timeOfDay(session.state.clockMin).day;
    const displayed = menuPrices(session);
    expect(displayed).toEqual(expectedPrices(session, poi, day));
    const before = session.state.moneyVnd;
    expect(session.stayOvernight()).toBe('success');
    expect(before - session.state.moneyVnd).toBe(displayed.lodgingPerNightVnd);
    expect(timeOfDay(session.state.clockMin).day).toBe(day + 1);
    expect(menuPrices(session)).toEqual(expectedPrices(session, poi, day + 1));
  });

  it('preserves unavailable and insufficientFunds without charging money', () => {
    const session = setup();
    start(session);
    const before = session.state.moneyVnd;
    expect(session.buyMeal('com-pho')).toBe('unavailable');
    expect(session.stayOvernight()).toBe('unavailable');
    expect(session.state.moneyVnd).toBe(before);
    visit(session);
    expect(session.buyMeal('missing-meal')).toBe('unavailable');
    expect(session.stayOvernight()).toBe('unavailable');
    session.state.moneyVnd = 0;
    expect(session.buyMeal('com-pho')).toBe('insufficientFunds');
    expect(session.state.moneyVnd).toBe(0);
    visit(session, 'lodging');
    expect(session.buyMeal('com-pho')).toBe('unavailable');
    expect(session.stayOvernight()).toBe('insufficientFunds');
    expect(session.state.moneyVnd).toBe(0);
    expect(menuPrices(session).lodgingPerNightVnd).toBeGreaterThan(0);
  });

  it('loads the current save JSON twice without needing persisted price fields', () => {
    const source = setup();
    start(source);
    source.state.clockMin = 2 * 24 * 60 + 600;
    // serialize/parse is the existing save-test boundary; no new save field is introduced.
    const json = serializeSave(source.toSave(123456));
    const restoredPrices = [0, 1].map(() => {
      const parsed = parseSave(json);
      if (!parsed.ok) throw new Error('Save hiện tại không đọc được');
      expect(parsed.save).not.toHaveProperty('menuPrices');
      const restored = setup();
      expect(restored.resume(parsed.save)).toBe('success');
      const poi = visit(restored);
      const displayed = menuPrices(restored);
      expect(restored.seed).toBe(source.seed);
      expect(displayed).toEqual(expectedPrices(restored, poi));
      return displayed;
    });
    expect(restoredPrices[0]).toEqual(restoredPrices[1]);
  });

  it('keeps every displayed price on the 5,000 VND grid and above its range minimum', () => {
    const session = setup();
    start(session);
    visit(session);
    const prices = menuPrices(session);
    const ranges = pricingEconomy();
    expect(prices.meals).toHaveLength(ranges.meals.length);
    for (const meal of prices.meals) {
      const contentMeal = ranges.meals.find((entry) => entry.id === meal.id);
      if (contentMeal === undefined) throw new Error(`Thiếu khoảng giá: ${meal.id}`);
      expect(meal.priceVnd % 5_000).toBe(0);
      expect(meal.priceVnd).toBeGreaterThanOrEqual(contentMeal.priceRangeVnd[0]);
    }
    expect(prices.lodgingPerNightVnd % 5_000).toBe(0);
    expect(prices.lodgingPerNightVnd).toBeGreaterThanOrEqual(ranges.lodgingRangeVnd[0]);
  });
});
