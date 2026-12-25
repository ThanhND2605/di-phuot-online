import { clamp } from '../math/clamp.ts';
import type { SeasonId } from '../season/season.ts';
import { requireRange } from '../sim/validate.ts';
import type { LifeMarket, LifeProfile } from './schema.ts';

export interface LifeScene {
  /** 0 on the open road, 1 inside a settlement. */
  village: number;
  clockMin: number;
  raining: boolean;
  season: SeasonId;
  market: boolean;
}

const DAY_MIN = 1440;
const FADE_MIN = 30;
const RUSH = { fromMin: 6 * 60, toMin: 9 * 60 };
const OFF_RUSH_MUL = 0.7;
const MARKET_BONUS = 0.5;
const TRAFFIC = {
  country: 0.45,
  village: 0.9,
  offRush: 0.8,
  rain: 0.6,
  market: 0.2,
  night: 0.15,
  hours: { fromMin: 4 * 60 + 30, toMin: 21 * 60 },
  fadeMin: 60,
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function windowAt(minute: number, hours: LifeProfile['hours'], fadeMin: number): number {
  const lengthMin = hours.toMin - hours.fromMin;
  if (lengthMin >= DAY_MIN) return 1;
  const elapsed = (minute - hours.fromMin + DAY_MIN) % DAY_MIN;
  return clamp(Math.min(elapsed, lengthMin - elapsed) / fadeMin, 0, 1);
}

function minuteOf(scene: LifeScene): number {
  requireRange('village', scene.village, 0, 1);
  requireRange('clockMin', scene.clockMin);
  return scene.clockMin % DAY_MIN;
}

const inRush = (minute: number): boolean => minute >= RUSH.fromMin && minute < RUSH.toMin;

/** Days count from 0, as in timeOfDay. */
export function isMarketDay(market: LifeMarket, day: number): boolean {
  requireRange('day', day);
  if (!Number.isInteger(day)) throw new RangeError('day must be an integer');
  return day >= market.firstDay && (day - market.firstDay) % market.everyDays === 0;
}

/** Share of the placed spawns of this kind that are out right now. */
export function lifeDensity(profile: LifeProfile, scene: LifeScene): number {
  const minute = minuteOf(scene);
  return clamp(
    lerp(profile.place.country, profile.place.village, scene.village) *
      windowAt(minute, profile.hours, FADE_MIN) *
      (inRush(minute) ? 1 : OFF_RUSH_MUL) *
      (scene.raining ? profile.rainMul : 1) *
      (profile.seasonMul[scene.season] ?? 1) *
      (scene.market ? 1 + MARKET_BONUS * scene.village : 1),
    0,
    1,
  );
}

/** Never zero: a lone lorry at night is part of the road. */
export function trafficDensity(scene: LifeScene): number {
  const minute = minuteOf(scene);
  return clamp(
    lerp(TRAFFIC.country, TRAFFIC.village, scene.village) *
      lerp(TRAFFIC.night, 1, windowAt(minute, TRAFFIC.hours, TRAFFIC.fadeMin)) *
      (inRush(minute) ? 1 : TRAFFIC.offRush) *
      (scene.raining ? TRAFFIC.rain : 1) *
      (scene.market ? 1 + TRAFFIC.market * scene.village : 1),
    0,
    1,
  );
}
