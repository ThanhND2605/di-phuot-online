import { describe, expect, it } from 'vitest';
import { photoLabel, PHOTO_LABEL_RADIUS_M } from './label.ts';

// Trích packages/content/routes/ha-giang.json; shared không import content.
const stops = Object.freeze([
  Object.freeze({ id: 'tp-ha-giang', name: 'TP Hà Giang', distM: 1.4 }),
  Object.freeze({ id: 'cong-troi-quan-ba', name: 'Cổng trời Quản Bạ', distM: 44529.6 }),
  Object.freeze({ id: 'ma-pi-leng', name: 'Đèo Mã Pí Lèng', distM: 154173.6 }),
  Object.freeze({ id: 'meo-vac', name: 'Mèo Vạc', distM: 165560.8 }),
]);
const defaults = { stops, distM: 45000, clockMin: 420, startWeekday: 6 };

describe('photoLabel (photo-design §1.2)', () => {
  it('exports a 3000 m radius and selects the nearest real stop at 45000 m', () => {
    expect(PHOTO_LABEL_RADIUS_M).toBe(3000);
    expect(photoLabel(defaults)).toEqual({
      stopId: 'cong-troi-quan-ba',
      stopName: 'Cổng trời Quản Bạ',
      km: 45,
      day: 1,
      hour: 7,
      minute: 0,
      weekday: 6,
    });
  });
  it('returns both nulls at 50000 m, 5470.4 m from the nearest stop', () => {
    expect(photoLabel({ ...defaults, distM: 50000 })).toMatchObject({
      stopId: null,
      stopName: null,
    });
  });
  it.each([-3000, 3000])('includes the radius boundary at delta %s m', (delta) => {
    expect(photoLabel({ ...defaults, distM: 44529.6 + delta })).toMatchObject({
      stopId: 'cong-troi-quan-ba',
      stopName: 'Cổng trời Quản Bạ',
    });
  });
  it.each([-3000.01, 3000.01])('excludes just beyond radius at delta %s m', (delta) => {
    expect(photoLabel({ ...defaults, distM: 44529.6 + delta })).toMatchObject({
      stopId: null,
      stopName: null,
    });
  });
  it('breaks equal distances by array order, including a descending stop list', () => {
    const first = { id: 'first', name: 'First', distM: 12000 };
    const second = { id: 'second', name: 'Second', distM: 10000 };
    expect(photoLabel({ ...defaults, stops: [first, second], distM: 11000 })).toMatchObject({
      stopId: 'first',
      stopName: 'First',
    });
    expect(photoLabel({ ...defaults, stops: [second, first], distM: 11000 })).toMatchObject({
      stopId: 'second',
      stopName: 'Second',
    });
  });
  it('returns nulls for an empty stop list', () => {
    expect(photoLabel({ ...defaults, stops: [] })).toMatchObject({ stopId: null, stopName: null });
  });
  it.each([
    [12345, 12.3],
    [12350, 12.4],
    [0, 0],
  ])('rounds %s m to %s km using Math.round', (distM, expected) => {
    // Math.round((12350 / 1000) * 10) / 10 = Math.round(123.5) / 10 = 12.4.
    expect(photoLabel({ ...defaults, distM }).km).toBe(expected);
  });
  it.each([
    [420, 6, 1, 7, 0, 6],
    [1440 + 605, 6, 2, 10, 5, 0],
    [7 * 1440 + 605.9, 6, 8, 10, 5, 6],
  ])('maps clock %s and start weekday %s', (clockMin, startWeekday, day, hour, minute, weekday) => {
    expect(photoLabel({ ...defaults, clockMin, startWeekday })).toMatchObject({
      day,
      hour,
      minute,
      weekday,
    });
  });
  it.each([-1, NaN, Infinity, -Infinity])('rejects invalid distM %s with RangeError', (distM) => {
    expect(() => photoLabel({ ...defaults, distM })).toThrow(RangeError);
  });
  it.each([-1, NaN, Infinity])('preserves timeOfDay RangeError for clockMin %s', (clockMin) => {
    expect(() => photoLabel({ ...defaults, clockMin })).toThrow(RangeError);
  });
  it.each([7, -1, 0.5, NaN, Infinity])(
    'preserves weekday RangeError for startWeekday %s',
    (startWeekday) => {
      expect(() => photoLabel({ ...defaults, startWeekday })).toThrow(RangeError);
    },
  );
});
