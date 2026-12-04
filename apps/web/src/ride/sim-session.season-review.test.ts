import { afterEach, expect, it, vi } from 'vitest';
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
  seededWeather,
  type RideState,
  type Room,
  type SaveGame,
  type SeasonId,
} from '@phuot/shared';
import * as weather from '../lib/weather';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const december = Date.parse('2026-12-15T12:00:00Z');
const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  difficultyId: 'phuot',
  seed: 777,
  status: 'riding',
  seasonId: 'lua-chin',
};
function setup(query = '') {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const writeGroup = vi.fn<(code: string, save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois },
    haGiangRoute,
    { write, writeGroup },
    () => december,
  );
  return { session, write, writeGroup };
}
function start(session: SimSession, seasonId?: SeasonId, realWeather = false) {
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
  session.startPrepared(result, { bikeId: bike.id, seasonId, realWeather });
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it('blocks debug-season resume and writes so an autumn save cannot become winter', () => {
  const source = setup();
  start(source.session, 'lua-chin');
  const save = source.session.toSave();
  const debug = setup('season=hoa-cai');
  // URL debug phải bị chặn trước khi nó có thể ghi đè chuyến đang tiếp tục.
  expect(debug.session.resume(save)).toBe('unavailable');
  expect(debug.session.persistent).toBe(false);
  expect(debug.session.saveNow()).toBe(false);
  expect(debug.write).not.toHaveBeenCalled();
  expect(save.seasonId).toBe('lua-chin');
  const resumed = setup();
  expect(resumed.session.resume(save)).toBe('success');
  expect(resumed.session.seasonId).toBe('lua-chin');
  expect(resumed.session.saveNow()).toBe(true);
  expect(resumed.write).toHaveBeenCalledWith(expect.objectContaining({ seasonId: 'lua-chin' }));
});

it('uses debug season only as the fallback for a new solo trip', () => {
  const debug = setup('season=hoa-dao');
  // Chuyến mở thẳng bằng ?km= không qua màn chuẩn bị nên mùa debug phải có hiệu lực ngay.
  expect(debug.session.seasonId).toBe('hoa-dao');
  start(debug.session);
  expect(debug.session.seasonId).toBe('hoa-dao');
  expect(debug.session.saveNow()).toBe(false);
  expect(debug.write).not.toHaveBeenCalled();
  const selected = setup('season=hoa-cai');
  start(selected.session, 'lua-chin');
  expect(selected.session.seasonId).toBe('lua-chin');
});

it('blocks debug-season group resume and writes without overriding the room season', () => {
  const source = setup();
  expect(source.session.enterGroup(room)).toBe(true);
  start(source.session);
  const debug = setup('net=local&season=hoa-cai');
  expect(debug.session.resumeGroup(room, source.session.toSave())).toBe('unavailable');
  expect(debug.session.groupPersistent).toBe(false);
  expect(debug.session.enterGroup(room)).toBe(true);
  start(debug.session, 'hoa-dao');
  expect(debug.session.seasonId).toBe('lua-chin');
  expect(debug.session.saveNow()).toBe(false);
  expect(debug.writeGroup).not.toHaveBeenCalled();
});

it.each(['solo', 'group', 'legacy-group'] as const)(
  'restores %s autumn weather from the saved season without fetching a December forecast',
  (mode) => {
    const fetch = vi.spyOn(weather, 'fetchWeather').mockResolvedValue(null);
    const source = setup();
    if (mode !== 'solo') expect(source.session.enterGroup(room)).toBe(true);
    start(source.session, 'lua-chin', true);
    const save = source.session.toSave();
    if (mode === 'legacy-group') delete save.seasonId;
    const target = setup();
    const result =
      mode === 'solo' ? target.session.resume(save) : target.session.resumeGroup(room, save);
    expect(result).toBe('success');
    expect(target.session.toSave().realWeather).toBe(false);
    expect(target.session.seasonId).toBe('lua-chin');
    expect(target.session.forecast).toBeNull();
    expect(target.session.weatherStatus).toBe('off');
    expect(fetch).not.toHaveBeenCalled();
    const fogCenter = haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng');
    if (fogCenter === undefined) throw new Error('Thiếu đèo Mã Pí Lèng');
    // So sánh nhiều khung giờ để bắt trường hợp vô tình dùng thời tiết mùa hiện tại.
    for (let frame = 0; frame < 24; frame += 1) {
      // Sự kiện sương/mưa có thể tạm dừng mô phỏng giữa hai khung kiểm tra.
      target.session.event = undefined;
      target.session.state.clockMin = 360 + frame * 120;
      const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
      target.session.commit(ride, { ...ride }, 0, 0, 0);
      expect(target.session.weather).toEqual(
        seededWeather(
          save.seed,
          target.session.state.clockMin,
          0,
          fogCenter.distM,
          seasonById('lua-chin'),
        ),
      );
    }
  },
);

it.each(['solo', 'group'] as const)(
  'keeps real weather for a current-season %s restore',
  (mode) => {
    const fetch = vi.spyOn(weather, 'fetchWeather').mockResolvedValue(null);
    const winterRoom: Room = { ...room, seasonId: 'hoa-cai' };
    const source = setup();
    if (mode === 'group') expect(source.session.enterGroup(winterRoom)).toBe(true);
    start(source.session, 'hoa-cai', true);
    const target = setup();
    const save = source.session.toSave();
    expect(
      mode === 'solo' ? target.session.resume(save) : target.session.resumeGroup(winterRoom, save),
    ).toBe('success');
    expect(target.session.toSave().realWeather).toBe(true);
    expect(target.session.weatherStatus).toBe('loading');
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);
