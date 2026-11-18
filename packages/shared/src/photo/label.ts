import { timeOfDay, weekday } from '../sim/resources.ts';

export const PHOTO_LABEL_RADIUS_M = 3000;
export interface PhotoLabel {
  stopId: string | null;
  stopName: string | null;
  km: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}
export function photoLabel(input: {
  stops: readonly { id: string; name: string; distM: number }[];
  distM: number;
  clockMin: number;
  startWeekday: number;
}): PhotoLabel {
  if (!Number.isFinite(input.distM) || input.distM < 0) {
    throw new RangeError('distM must be finite and nonnegative');
  }
  const time = timeOfDay(input.clockMin);
  const dayOfWeek = weekday(input);
  let nearest: (typeof input.stops)[number] | undefined;
  let nearestDistance = Infinity;
  for (const stop of input.stops) {
    const distance = Math.abs(stop.distM - input.distM);
    if (distance <= PHOTO_LABEL_RADIUS_M && distance < nearestDistance) {
      nearest = stop;
      nearestDistance = distance;
    }
  }
  return {
    stopId: nearest?.id ?? null,
    stopName: nearest?.name ?? null,
    km: Math.round((input.distM / 1000) * 10) / 10,
    day: time.day + 1,
    hour: time.hour,
    minute: time.minute,
    weekday: dayOfWeek,
  };
}
