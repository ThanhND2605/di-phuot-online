import { useEffect, useState } from 'react';
import type { FriendRide, RideWarning } from '../net/group-ride-sync';
import { getGroupRideSync, getRoomStore } from '../net/room-client';

export type FriendNotice = ReturnType<
  NonNullable<ReturnType<typeof getGroupRideSync>>['drainFriendEvents']
>[number] & { expiresAt: number };

export function useGroupHud() {
  const [group, setGroup] = useState<{
    friends: FriendRide[];
    warnings: RideWarning[];
    events: FriendNotice[];
  }>({
    friends: [],
    warnings: [],
    events: [],
  });
  useEffect(() => {
    const room = getRoomStore();
    if (!room) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      const sync = getGroupRideSync();
      const now = performance.now();
      const incoming = sync?.drainFriendEvents() ?? [];
      // Sample outside the updater: networkWarnings advances hysteresis and must run once.
      const friends = sync?.friends() ?? [];
      const warnings = sync?.networkWarnings() ?? [];
      setGroup((previous) => {
        let events = previous.events.filter((event) => event.expiresAt > now);
        // A newer activity replaces that friend's notice and starts a fresh five seconds.
        for (const event of incoming) {
          events = events.filter((notice) => notice.userId !== event.userId);
          events.push({ ...event, expiresAt: now + 5000 });
        }
        return { friends, warnings, events: events.slice(-2) };
      });
    };
    const changed = () => {
      const started = room.getState().status === 'started';
      if (started && timer === undefined) {
        // World owns tick; sample group HUD data together at 2 Hz, only during a group ride.
        update();
        timer = setInterval(update, 500);
      } else if (!started && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
        setGroup({ friends: [], warnings: [], events: [] });
      }
    };
    const unsubscribe = room.subscribe(changed);
    changed();
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  return group;
}
