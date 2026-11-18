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
  void input;
  throw new Error('not implemented');
}
