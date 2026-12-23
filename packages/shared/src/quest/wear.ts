import type { Keepsake } from './keepsake.ts';
export const MAX_BIKE_STICKERS = 3;
export const MAX_PRESENCE_KEEPSAKES = 12;
export function sanitizeWorn(_ids: readonly string[], _catalog: readonly Keepsake[]): string[] {
  void _ids;
  void _catalog;

  throw new Error('not implemented');
}
export function reconcileWorn(
  _worn: readonly string[],
  _ownedIds: readonly string[],
  _catalog: readonly Keepsake[],
): string[] {
  void _worn;
  void _ownedIds;
  void _catalog;

  throw new Error('not implemented');
}
export function wearKeepsake(
  _worn: readonly string[],
  _id: string,
  _catalog: readonly Keepsake[],
): string[] {
  void _worn;
  void _id;
  void _catalog;

  throw new Error('not implemented');
}
export function takeOffKeepsake(_worn: readonly string[], _id: string): string[] {
  void _worn;
  void _id;

  throw new Error('not implemented');
}
export function autoWearKeepsakes(
  _worn: readonly string[],
  _earnedIds: readonly string[],
  _catalog: readonly Keepsake[],
): string[] {
  void _worn;
  void _earnedIds;
  void _catalog;

  throw new Error('not implemented');
}
