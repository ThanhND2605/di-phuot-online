import type { Keepsake } from './keepsake.ts';
export const MAX_BIKE_STICKERS = 3;
export const MAX_PRESENCE_KEEPSAKES = 12;
export function sanitizeWorn(ids: readonly string[], catalog: readonly Keepsake[]): string[] {
  const result: string[] = [];
  const counts = new Map<Keepsake['kind'], number>();
  for (const id of ids) {
    const item = catalog.find((item) => item.id === id);
    if (!item || item.kind === 'photo-frame' || result.includes(id)) continue;
    const count = counts.get(item.kind) ?? 0;
    if (count >= (item.kind === 'bike-sticker' ? MAX_BIKE_STICKERS : 1)) continue;
    result.push(id);
    counts.set(item.kind, count + 1);
  }
  return result;
}
export function reconcileWorn(
  worn: readonly string[],
  ownedIds: readonly string[],
  catalog: readonly Keepsake[],
): string[] {
  return sanitizeWorn(
    worn.filter((id) => ownedIds.includes(id)),
    catalog,
  );
}
export function wearKeepsake(
  worn: readonly string[],
  id: string,
  catalog: readonly Keepsake[],
): string[] {
  const clean = sanitizeWorn(worn, catalog);
  const item = catalog.find((item) => item.id === id);
  if (!item || item.kind === 'photo-frame' || clean.includes(id)) return clean;
  const sameKind = clean.filter(
    (id) => catalog.find((entry) => entry.id === id)?.kind === item.kind,
  );
  const removed =
    item.kind === 'bike-sticker'
      ? sameKind.length >= MAX_BIKE_STICKERS
        ? sameKind.slice(0, 1)
        : []
      : sameKind;
  return [...clean.filter((id) => !removed.includes(id)), id];
}
export function takeOffKeepsake(worn: readonly string[], id: string): string[] {
  return worn.filter((entry) => entry !== id);
}
export function autoWearKeepsakes(
  worn: readonly string[],
  earnedIds: readonly string[],
  catalog: readonly Keepsake[],
): string[] {
  return sanitizeWorn([...sanitizeWorn(worn, catalog), ...earnedIds], catalog);
}
