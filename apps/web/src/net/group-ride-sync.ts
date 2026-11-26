import {
  RideSnapshotSchema,
  shouldSend,
  pushSample,
  sampleTrack,
  lagWarnings,
  type CrashTier,
  type GroupActivity,
  type NetPos,
  type RoadNetwork,
  type RideMotion,
  type RideState,
  type Track,
} from '@phuot/shared';
import type { StoreApi } from 'zustand/vanilla';
import type { RoomStoreState } from './room-store';

export interface FriendRide {
  userId: string;
  nickname: string;
  motion: RideMotion;
}

export interface RideWarning {
  userId: string;
  nickname: string;
  behindM: number;
  self: boolean;
}

export class GroupRideSync {
  private readonly store: Pick<StoreApi<RoomStoreState>, 'getState' | 'subscribe'>;
  private readonly selfUserId: string;
  private readonly now: () => number;
  // Keep frequent position samples outside Zustand so they do not trigger React renders.
  private readonly tracks = new Map<string, Track>();
  private previousWarnings = new Set<string>();
  private last: { motion: RideMotion; atMs: number } | undefined;
  private seq = 0;
  private disposed = false;
  private readonly unsubscribeRide: () => void;
  private readonly unsubscribeStore: () => void;

  constructor(
    store: Pick<StoreApi<RoomStoreState>, 'getState' | 'subscribe'>,
    selfUserId: string,
    now: () => number = () => performance.now(),
  ) {
    this.store = store;
    this.selfUserId = selfUserId;
    this.now = now;
    this.unsubscribeRide = store.getState().onRide((payload) => {
      if (this.disposed) return;
      const parsed = RideSnapshotSchema.safeParse(payload);
      if (!parsed.success) return;
      const { userId, seq, distM, lateralM, speedMps, leanRad } = parsed.data;
      if (
        userId === this.selfUserId ||
        !this.store.getState().members.some((member) => member.userId === userId)
      ) {
        return;
      }
      this.tracks.set(
        userId,
        pushSample(this.tracks.get(userId) ?? [], {
          atMs: this.now(),
          seq,
          motion: { distM, lateralM, speedMps, leanRad },
        }),
      );
    });
    this.unsubscribeStore = store.subscribe(({ members }) => {
      if (this.disposed) return;
      const present = new Set(members.map((member) => member.userId));
      for (const userId of this.tracks.keys()) {
        if (!present.has(userId)) {
          this.tracks.delete(userId);
          this.previousWarnings.delete(userId);
        }
      }
      if (this.tracks.size === 0) this.previousWarnings.clear();
    });
  }

  tick(
    state: RideState &
      Partial<{ segmentId: string; dir: 1 | -1; x: number; y: number; headingRad: number }>,
    paused: boolean,
    activity?: { activity: GroupActivity; crashTier?: CrashTier },
  ): void {
    // E5 acceptance stub: retain the existing sender until the new tests are implemented.
    void activity;
    if (this.disposed || this.store.getState().status !== 'started') return;
    const { distM, lateralM, leanRad } = state;
    const motion: RideMotion = {
      distM,
      lateralM,
      speedMps: paused ? 0 : state.speedMps,
      leanRad,
    };
    const atMs = this.now();
    if (!shouldSend(this.last, motion, atMs)) return;
    const snapshot = { userId: this.selfUserId, seq: this.seq, ...motion };
    // Commit before sending: the next frame must be limited even while the send is pending.
    this.last = { motion, atMs };
    this.seq++;
    void this.store.getState().sendRide(snapshot);
  }

  friends(): FriendRide[] {
    if (this.disposed) return [];
    const nowMs = this.now();
    const friends: FriendRide[] = [];
    for (const { userId, nickname } of this.store.getState().members) {
      if (userId === this.selfUserId) continue;
      const track = this.tracks.get(userId);
      if (!track) continue;
      const motion = sampleTrack(track, nowMs);
      if (motion) friends.push({ userId, nickname, motion });
    }
    return friends;
  }

  warnings(selfDistM: number): RideWarning[] {
    if (this.disposed) return [];
    const friends = this.friends();
    const me = { userId: this.selfUserId, distM: selfDistM };
    const peers = friends.map(({ userId, motion }) => ({ userId, distM: motion.distM }));
    this.previousWarnings = lagWarnings(me, peers, this.previousWarnings);
    const leader = Math.max(selfDistM, ...peers.map(({ distM }) => distM));
    const warnings: RideWarning[] = [];
    if (this.previousWarnings.has(this.selfUserId)) {
      const nickname =
        this.store.getState().members.find((member) => member.userId === this.selfUserId)
          ?.nickname ?? '';
      warnings.push({ userId: this.selfUserId, nickname, behindM: leader - selfDistM, self: true });
    }
    for (const { userId, nickname, motion } of friends) {
      if (this.previousWarnings.has(userId)) {
        warnings.push({ userId, nickname, behindM: leader - motion.distM, self: false });
      }
    }
    return warnings;
  }

  setNetwork(network: RoadNetwork, origin: NetPos): void {
    void network;
    void origin;
  }

  networkWarnings(): RideWarning[] {
    return [];
  }

  drainFriendEvents(): {
    userId: string;
    nickname: string;
    activity: 'crash' | 'rescue';
    crashTier?: CrashTier;
  }[] {
    return [];
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeRide();
    this.unsubscribeStore();
    this.tracks.clear();
    this.previousWarnings.clear();
  }
}
