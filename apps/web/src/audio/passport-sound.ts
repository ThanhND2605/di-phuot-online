import { stampKeyId, type StampKey } from '@phuot/shared';
import type { PassportSink } from '../ride/sim-session';

interface StampSnapshot {
  confirmed: readonly StampKey[];
  pending: readonly StampKey[];
  unbound: readonly StampKey[];
}

// Inspect only the synchronous arrival operation, never account refresh/sync notifications.
export function passportSoundSink(sink: PassportSink, read: () => StampSnapshot): PassportSink {
  const has = (key: StampKey) => {
    const snapshot = read();
    return [...snapshot.confirmed, ...snapshot.pending, ...snapshot.unbound].some(
      (stamp) => stampKeyId(stamp) === stampKeyId(key),
    );
  };
  return {
    recordArrival(key) {
      const existed = has(key);
      sink.recordArrival(key);
      return !existed && has(key);
    },
  };
}
