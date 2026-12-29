import {
  addFinishedTrip,
  parseFinishedTrips,
  serializeFinishedTrips,
  type FinishedTrip,
} from '@phuot/shared';

export const TRIPS_KEY = 'phuot-chibi:trips:v1';

/** Finished trips on this device, newest first. */
export function loadTrips(): FinishedTrip[] {
  try {
    const read = parseFinishedTrips(
      typeof window === 'undefined' ? null : window.localStorage?.getItem(TRIPS_KEY),
    );
    return read.ok ? read.trips : [];
  } catch {
    // Storage access itself can be denied, even before getItem is called.
    return [];
  }
}

/** Puts a finished trip away, giving up the oldest ones when the device has no room left. */
export function archiveTrip(trip: FinishedTrip): boolean {
  try {
    const storage = typeof window === 'undefined' ? undefined : window.localStorage;
    if (!storage) return false;
    // Not loadTrips: a list that cannot be read must not look like an empty one here.
    const read = parseFinishedTrips(storage.getItem(TRIPS_KEY));
    if (!read.ok) return false;
    let trips = addFinishedTrip(read.trips, trip);
    // Once this trip is the oldest one left there is nothing older to give up for it.
    while (trips.some((entry) => entry.tripId === trip.tripId)) {
      const text = serializeFinishedTrips(trips);
      try {
        storage.setItem(TRIPS_KEY, text);
        return true;
      } catch {
        // A refused write leaves the old list in place, so trying a shorter one is safe.
        trips = trips.slice(0, -1);
      }
    }
    return false;
  } catch {
    return false;
  }
}
