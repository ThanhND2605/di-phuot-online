import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  eventDefs,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
  seasonById,
} from '@phuot/content';
import {
  finalizePrep,
  LODGING_ITEM_ID,
  priceRangeVndSchema,
  rollPriceVnd,
  timeOfDay,
  type RideState,
  type Room,
  type SeasonId,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

vi.mock('@phuot/content', async (importOriginal) => {
  const content = await importOriginal<typeof import('@phuot/content')>();
  // Tăng xác suất để kiểm tra bộ lọc mùa trên nhiều lần chọn, không phụ thuộc sự kiện hiếm.
  return { ...content, eventRatePerKm: { chill: 1, phuot: 1, real: 1 } };
});

const december = Date.parse('2026-12-15T12:00:00Z');
const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  difficultyId: 'phuot',
  seed: 777,
  status: 'riding',
};
function setup(now: () => number = () => december, query = '') {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 10, leanRad: 0 };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
    now,
  );
  return session;
}
function start(session: SimSession, seasonId?: SeasonId) {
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
  session.startPrepared(result, { bikeId: bike.id, seasonId });
  session.difficulty = { ...session.difficulty, failuresEnabled: false };
}
function drive(session: SimSession, fromM: number, toM: number, dtS = 1) {
  const prev: RideState = { distM: fromM, lateralM: 0, speedMps: 10, leanRad: 0 };
  session.commit(prev, { ...prev, distM: toM }, dtS, 0, 0);
}
function visit(session: SimSession, kind: 'food' | 'lodging') {
  session.menu = {
    id: kind,
    osmId: 'node/1',
    kind,
    name: kind,
    distM: 0,
    lat: 0,
    lon: 0,
    offsetM: 0,
  };
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it('saves the chosen season, or resolves the month from the injected clock at start', () => {
  const chosen = setup();
  start(chosen, 'lua-chin');
  expect(chosen.toSave().seasonId).toBe('lua-chin');
  let now = Date.parse('2026-09-15T12:00:00Z');
  const automatic = setup(() => now);
  now = december;
  start(automatic);
  expect(automatic.seasonId).toBe('hoa-cai');
  expect(automatic.toSave().seasonId).toBe('hoa-cai');
  expect(automatic.toSave().savedAt).toBe(december);
});

it('restores explicit seasons and migrates old solo saves using the current month', () => {
  const source = setup();
  start(source, 'lua-chin');
  const save = source.toSave();
  const explicit = setup();
  expect(explicit.resume(save)).toBe('success');
  expect(explicit.seasonId).toBe('lua-chin');
  delete save.seasonId;
  const legacy = setup();
  expect(legacy.resume(save)).toBe('success');
  expect(legacy.toSave().seasonId).toBe('hoa-cai');
});

it('keeps the room season through preparation, including the Vietnam month fallback', () => {
  const explicit = setup();
  expect(explicit.enterGroup({ ...room, seasonId: 'nuoc-do' })).toBe(true);
  start(explicit, 'hoa-dao');
  expect(explicit.seasonId).toBe('nuoc-do');
  expect(explicit.toSave().seasonId).toBe('nuoc-do');
  const fallback = setup(() => Date.parse('2026-11-30T18:00:00Z'));
  expect(fallback.enterGroup(room)).toBe(true);
  start(fallback);
  expect(fallback.seasonId).toBe('hoa-cai');
});

it('rejects a season mismatch before changing a rejoin and adopts room season for legacy saves', () => {
  const source = setup();
  source.enterGroup({ ...room, seasonId: 'lua-chin' });
  start(source);
  const save = source.toSave();
  const target = setup();
  const winterRoom = { ...room, seasonId: 'hoa-cai' as const };
  expect(target.resumeGroup(winterRoom, save)).toBe('unavailable');
  expect(target.group).toBeUndefined();
  expect(target.preparing).toBe(true);
  expect(target.tripId).toBe('');
  expect(setup().resumeGroup({ ...room, seasonId: 'lua-chin' }, save)).toBe('success');
  delete save.seasonId;
  expect(target.resumeGroup(winterRoom, save)).toBe('success');
  expect(target.toSave().seasonId).toBe('hoa-cai');
});

it.each(['hoa-cai', 'tam-giac-mach', 'nuoc-do'] satisfies SeasonId[])(
  'charges the displayed homestay price in %s',
  (season) => {
    const session = setup();
    start(session, season);
    visit(session, 'lodging');
    const poi = session.menu;
    if (poi === undefined) throw new Error('Thiếu homestay');
    const prices = session.menuPrices;
    if (prices === undefined) throw new Error('Thiếu bảng giá');
    const price = rollPriceVnd(
      priceRangeVndSchema.parse(Reflect.get(economy, 'lodgingRangeVnd')),
      {
        seed: session.seed,
        stopId: poi.id,
        day: timeOfDay(session.state.clockMin).day,
        itemId: LODGING_ITEM_ID,
      },
      seasonById(season).lodgingPriceMul,
    );
    const before = session.state.moneyVnd;
    expect(prices.lodgingPerNightVnd).toBe(price);
    expect(session.stayOvernight()).toBe('success');
    expect(before - session.state.moneyVnd).toBe(prices.lodgingPerNightVnd);
  },
);

it.each(['hoa-dao', 'lua-chin'] satisfies SeasonId[])(
  'charges the displayed meal price in %s',
  (season) => {
    const session = setup();
    start(session, season);
    visit(session, 'food');
    const poi = session.menu;
    if (poi === undefined) throw new Error('Thiếu quán ăn');
    const prices = session.menuPrices;
    if (prices === undefined) throw new Error('Thiếu bảng giá');
    const meal = prices.meals.find((entry) => entry.id === 'com-pho');
    if (meal === undefined) throw new Error('Thiếu cơm/phở');
    const contentMeal = economy.meals.find((entry) => entry.id === meal.id);
    if (contentMeal === undefined) throw new Error('Thiếu khoảng giá cơm/phở');
    const price = rollPriceVnd(
      priceRangeVndSchema.parse(Reflect.get(contentMeal, 'priceRangeVnd')),
      {
        seed: session.seed,
        stopId: poi.id,
        day: timeOfDay(session.state.clockMin).day,
        itemId: meal.id,
      },
      seasonById(season).mealPriceMul,
    );
    const before = session.state.moneyVnd;
    expect(meal.priceVnd).toBe(price);
    expect(session.buyMeal(meal.id)).toBe('success');
    expect(before - session.state.moneyVnd).toBe(meal.priceVnd);
    expect(session.economy.fuelPricePerL).toBe(economy.fuelPricePerL);
    expect(session.economy.repairPriceVnd).toEqual(economy.repairPriceVnd);
    expect(session.economy.nhoQueBoatVnd).toBe(economy.nhoQueBoatVnd);
    expect(session.economy.rescueFuelVnd).toBe(economy.rescueFuelVnd);
    expect(session.economy.scenicRestMinutes).toBe(economy.scenicRestMinutes);
  },
);

it('multiplies driving stamina loss by 1.2 in winter without reaching a clamp', () => {
  const losses = (['hoa-cai', 'lua-chin'] as const).map((season) => {
    const session = setup(() => december, 'seed=123&skipPrep=0&weather=clear');
    start(session, season);
    session.state.stamina = 80;
    const before = session.state.stamina;
    drive(session, 0, 100, 10);
    expect(session.state.stamina).toBeGreaterThan(0);
    return before - session.state.stamina;
  });
  const [winter, autumn] = losses;
  if (winter === undefined || autumn === undefined) throw new Error('Thiếu số đo');
  expect(autumn).toBeGreaterThan(0);
  expect(winter / autumn).toBeCloseTo(seasonById('hoa-cai').coldStaminaMul, 10);
});

it('produces more summer rain than winter over 500 two-hour seeded frames', () => {
  const rainyFrames = (season: SeasonId) => {
    const session = setup(() => december, 'seed=123&skipPrep=0');
    start(session, season);
    let count = 0;
    for (let frame = 0; frame < 500; frame += 1) {
      session.event = undefined;
      session.state.clockMin = 360 + frame * 120;
      drive(session, 0, 0, 0);
      if (session.weather.raining) count += 1;
    }
    return count;
  };
  expect(rainyFrames('he-lua-xanh')).toBeGreaterThan(rainyFrames('hoa-cai'));
});

it.each(['nuoc-do', 'hoa-dao'] satisfies SeasonId[])(
  'only schedules seasonal events eligible for %s over many seeded trips',
  (season) => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed += 1) {
      const session = setup(() => december, `seed=${seed}&skipPrep=0&weather=clear`);
      start(session, season);
      for (let step = 0; step < 30; step += 1) {
        session.event = undefined;
        session.state.stamina = 100;
        session.state.fuelL = 4;
        drive(session, step * 5000, (step + 1) * 5000, 0);
        const event = session.event as (typeof eventDefs)[number] | undefined;
        if (event === undefined) continue;
        seen.add(event.id);
        if (event.seasons !== undefined) expect(event.seasons).toContain(season);
      }
    }
    const seasonal = eventDefs.filter((event) => event.seasons?.includes(season));
    expect(seasonal.some((event) => seen.has(event.id))).toBe(true);
    // Since T39 10.1 a market or a stall waits beside the road instead of stopping the bike.
    const roadside = eventDefs.filter((event) => event.roadside);
    expect(roadside.map(({ id }) => id)).toContain('cho-tet');
    for (const { id } of roadside) expect(seen.has(id), id).toBe(false);
  },
);
