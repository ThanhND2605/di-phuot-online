/** Playtest links that must not stamp the passport; the title screen steps aside for them too. */
export const PASSPORT_DEV_PARAMS = [
  'net',
  'km',
  'fuel',
  'difficulty',
  'seed',
  'fly',
  'event',
  'hour',
  'weather',
  'skipPrep',
  'segment',
  'dir',
  'cutscene',
  'cliff',
  'season',
  'wall',
  'tree',
  'crash',
  'speed',
] as const;

// These set up a ride by themselves, so such a link goes straight to the road.
const DIRECT_RIDE_PARAMS = [
  'km',
  'fuel',
  'difficulty',
  'seed',
  'fly',
  'event',
  'hour',
  'weather',
] as const;

export interface TripUrl {
  /** The trip waits for the player to prepare it. */
  preparing: boolean;
  /** A solo trip may be saved and resumed. */
  persistent: boolean;
  /** A group trip may be saved and resumed. */
  groupPersistent: boolean;
  /** The title screen may show. */
  title: boolean;
}

/** What the link allows. The ride and the title screen both ask here, so they cannot disagree. */
export function tripUrl(query: URLSearchParams): TripUrl {
  const hasAny = (keys: readonly string[]) => keys.some((key) => query.has(key));
  const direct = hasAny(DIRECT_RIDE_PARAMS);
  const skipPrep = query.get('skipPrep');
  const preparing = skipPrep === '0' || !(direct || skipPrep === '1');
  // Mùa debug không được đọc/ghi đè save thật, kể cả khi vào lại phòng.
  const groupPersistent = !direct && !hasAny(['skipPrep', 'season']);
  return {
    preparing,
    // Local transport can resume group trips; solo persistence keeps its existing URL guard.
    persistent: groupPersistent && !query.has('net'),
    groupPersistent,
    title: preparing && (query.get('title') === '1' || !hasAny(PASSPORT_DEV_PARAMS)),
  };
}
