import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/step.ts';
import type { DifficultyParams } from '../sim/types.ts';
import { initEventState } from '../events/scheduler.ts';
import type { SeasonId } from '../season/season.ts';
import { parseSave, SaveGameSchema } from './schema.ts';
import type { SaveGame } from './schema.ts';
import { saveSeasonId } from './season.ts';

const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};

function validSave(): SaveGame {
  // Giữ mẫu hợp lệ như test save hiện có, không cần sửa schema trước task triển khai.
  const sim = createInitialState(difficulty, 42, 1);
  return {
    version: 1,
    savedAt: 1_800_000_000_000,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave-alpha',
    realWeather: true,
    sim: { ...sim, clockMin: sim.clockMin + 60, odometerM: 12_345 },
    ride: { distM: 12_000, lateralM: -0.5 },
    inventory: { raincoat: 1, 'patch-kit': 2 },
    eventState: { ...initEventState(42), lastEventM: 10_000, counts: { 'thung-sam': 1 } },
    pendingEventIds: ['thung-sam'],
    stats: { startClockMin: sim.clockMin, breakdowns: 1, playS: 1200, finished: false },
  };
}

describe('save seasonId (T21-S2b)', () => {
  it('SaveGameSchema chấp nhận và giữ seasonId cấp gốc', () => {
    const save = { ...validSave(), seasonId: 'tam-giac-mach' };
    const parsed = SaveGameSchema.parse(save);
    expect(parsed).toEqual(save);
    // Truy cập qua guard để typecheck vẫn pass khi schema chưa có trường mới.
    const seasonId = 'seasonId' in parsed ? parsed.seasonId : undefined;
    if (seasonId === undefined) throw new Error('Schema đã bỏ mất seasonId');
    expect(seasonId).toBe('tam-giac-mach');
  });

  it('parseSave chấp nhận và giữ seasonId đã lưu', () => {
    const save = { ...validSave(), seasonId: 'tam-giac-mach' };
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
  });

  it('save cũ thiếu seasonId vẫn parse được và giữ nguyên', () => {
    const save = validSave();
    expect(SaveGameSchema.parse(save)).toEqual(save);
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
  });

  it('parseSave phân loại seasonId winter là invalid', () => {
    const save = { ...validSave(), seasonId: 'winter' };
    expect(parseSave(JSON.stringify(save))).toEqual({ ok: false, reason: 'invalid' });
  });

  it.each([1, 7, 12, 13])('ưu tiên seasonId đã lưu bất kể tháng %s', (month) => {
    // Biến có kiểu giao truyền được vào SaveGame dù schema chưa được mở rộng.
    const save: SaveGame & { seasonId: SeasonId } = {
      ...validSave(),
      seasonId: 'tam-giac-mach',
    };
    expect(saveSeasonId(save, month)).toBe('tam-giac-mach');
  });

  it.each([
    { month: 12, expected: 'hoa-cai' },
    { month: 7, expected: 'he-lua-xanh' },
  ])('thiếu seasonId thì tháng $month chọn $expected', ({ month, expected }) => {
    expect(saveSeasonId(validSave(), month)).toBe(expected);
  });

  it('thiếu seasonId và tháng 13 thì ném RangeError', () => {
    expect(() => saveSeasonId(validSave(), 13)).toThrow(RangeError);
  });
});
