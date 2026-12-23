import {
  RideSnapshotSchema,
  shouldSend,
  SYNC_MIN_INTERVAL_MS,
  SYNC_HEARTBEAT_MS,
  pushSample,
  sampleTrack,
  lagWarnings,
  networkLagWarnings,
  type CharacterLook,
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
  keepsakes?: string[];
  look?: CharacterLook;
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

interface FriendEvent {
  userId: string;
  nickname: string;
  activity: 'crash' | 'rescue';
  crashTier?: CrashTier;
}

export interface TandemBridge {
  snapshotFields(): { passengerId?: string; tandemEpoch?: number; passengerLoadKg?: number };
  isPassenger(): boolean;
  onSnapshot(s: {
    userId: string;
    passengerId?: string;
    tandemEpoch?: number;
    passengerLoadKg?: number;
  }): void;
}

export class GroupRideSync {
  private readonly store: Pick<StoreApi<RoomStoreState>, 'getState' | 'subscribe'>;
  private readonly selfUserId: string;
  private readonly now: () => number;
  private readonly tandem?: TandemBridge;
  // Keep frequent position samples outside Zustand so they do not trigger React renders.
  private readonly tracks = new Map<string, Track>();
  private readonly tandemSeq = new Map<string, number>();
  private previousWarnings = new Set<string>();
  private last: { motion: RideMotion; atMs: number } | undefined;
  private network: RoadNetwork | undefined;
  private origin: NetPos | undefined;
  private progress: ((pos: NetPos, loopVisited?: boolean) => number) | undefined;
  private selfMotion: RideMotion | undefined;
  private previousNetworkWarnings = new Map<string, number>();
  private friendEvents: FriendEvent[] = [];
  private seq = 0;
  private disposed = false;
  private readonly unsubscribeRide: () => void;
  private readonly unsubscribeStore: () => void;

  constructor(
    store: Pick<StoreApi<RoomStoreState>, 'getState' | 'subscribe'>,
    selfUserId: string,
    now: () => number = () => performance.now(),
    tandem?: TandemBridge,
  ) {
    this.store = store;
    this.selfUserId = selfUserId;
    this.now = now;
    this.tandem = tandem;
    this.unsubscribeRide = store.getState().onRide((payload) => {
      if (this.disposed) return;
      const parsed = RideSnapshotSchema.safeParse(payload);
      if (!parsed.success) return;
      const { userId, seq, ...motion } = parsed.data;
      if (
        userId === this.selfUserId ||
        !this.store.getState().members.some((member) => member.userId === userId)
      ) {
        return;
      }
      const previous = this.tracks.get(userId) ?? [];
      const sample = { atMs: this.now(), seq, motion };
      const next = pushSample(previous, sample);
      this.tracks.set(userId, next);
      // Replayed packets must not renew partner liveness or influence bike authority,
      // even when interpolation resets its track after a long silence.
      if (next.at(-1) === sample && seq > (this.tandemSeq.get(userId) ?? -1)) {
        this.tandemSeq.set(userId, seq);
        this.tandem?.onSnapshot({
          userId,
          passengerId: motion.passengerId,
          tandemEpoch: motion.tandemEpoch,
          ...(motion.passengerLoadKg === undefined
            ? {}
            : { passengerLoadKg: motion.passengerLoadKg }),
        });
      }
      const before = previous.at(-1);
      // Only accepted latest samples can change activity; late packets and initial presence
      // must not announce a crash or rescue that the rider already experienced.
      if (
        next.at(-1) === sample &&
        before !== undefined &&
        before.motion.activity !== motion.activity &&
        (motion.activity === 'crash' || motion.activity === 'rescue')
      ) {
        const nickname =
          this.store.getState().members.find((member) => member.userId === userId)?.nickname ?? '';
        this.friendEvents.push({
          userId,
          nickname,
          activity: motion.activity,
          ...(motion.activity === 'crash' ? { crashTier: motion.crashTier } : {}),
        });
        // Bound undrained notifications even when the HUD is not consuming them.
        if (this.friendEvents.length > 20) this.friendEvents.shift();
      }
    });
    this.unsubscribeStore = store.subscribe(({ members }) => {
      if (this.disposed) return;
      const present = new Set(members.map((member) => member.userId));
      for (const userId of this.tracks.keys()) {
        if (!present.has(userId)) {
          this.tracks.delete(userId);
          this.tandemSeq.delete(userId);
          this.previousWarnings.delete(userId);
          this.previousNetworkWarnings.delete(userId);
        }
      }
      this.friendEvents = this.friendEvents.filter((event) => present.has(event.userId));
      if (this.tracks.size === 0) {
        this.previousWarnings.clear();
        this.previousNetworkWarnings.clear();
      }
    });
  }

  tick(
    state: RideState &
      Partial<{ segmentId: string; dir: 1 | -1; x: number; y: number; headingRad: number }>,
    paused: boolean,
    activity?: { activity: GroupActivity; crashTier?: CrashTier },
    loopVisited?: boolean,
  ): void {
    if (this.disposed) return;
    const { distM, lateralM, leanRad } = state;
    const motion: RideMotion = {
      distM,
      lateralM,
      speedMps: paused ? 0 : state.speedMps,
      leanRad,
    };
    if (state.segmentId !== undefined && state.dir !== undefined) {
      motion.segmentId = state.segmentId;
      motion.dir = state.dir;
    }
    if (state.x !== undefined && state.y !== undefined) {
      motion.x = state.x;
      motion.y = state.y;
    }
    if (state.headingRad !== undefined) motion.headingRad = state.headingRad;
    if (this.network !== undefined && loopVisited !== undefined) motion.loopVisited = loopVisited;
    if (activity !== undefined) {
      motion.activity = activity.activity;
      if (activity.activity === 'crash') motion.crashTier = activity.crashTier;
    }
    // Local warnings need the current position, even between broadcasts or while paused.
    this.selfMotion = motion;
    if (this.store.getState().status !== 'started') return;
    const atMs = this.now();
    const loopChanged =
      this.last !== undefined &&
      atMs - this.last.atMs >= SYNC_MIN_INTERVAL_MS &&
      motion.loopVisited !== this.last.motion.loopVisited;
    // A passenger follows the driver's track; extra movement packets only spend quota.
    if (this.tandem?.isPassenger()) {
      if (this.last && atMs - this.last.atMs < SYNC_HEARTBEAT_MS) return;
    } else if (!loopChanged && !shouldSend(this.last, motion, atMs)) return;
    const snapshot = RideSnapshotSchema.parse({
      userId: this.selfUserId,
      seq: this.seq,
      ...motion,
      ...this.tandem?.snapshotFields(),
    });
    // Commit before sending: the next frame must be limited even while the send is pending.
    this.last = { motion, atMs };
    this.seq++;
    void this.store.getState().sendRide(snapshot);
  }

  motionOf(userId: string): RideMotion | null {
    if (this.disposed) return null;
    const track = this.tracks.get(userId);
    return track ? sampleTrack(track, this.now()) : null;
  }

  private carriedMembers(): Set<string> {
    const carried = new Set<string>();
    // Use accepted latest samples, not interpolated or late packets, for bike ownership.
    for (const [userId, track] of this.tracks) {
      const passengerId = track.at(-1)?.motion.passengerId;
      if (passengerId !== undefined && passengerId !== userId) carried.add(passengerId);
    }
    const passengerId = this.tandem?.snapshotFields().passengerId;
    if (passengerId !== undefined && passengerId !== this.selfUserId) carried.add(passengerId);
    return carried;
  }

  friends(): FriendRide[] {
    if (this.disposed) return [];
    const nowMs = this.now();
    const friends: FriendRide[] = [];
    const carried = this.carriedMembers();
    for (const { userId, nickname, look, keepsakes } of this.store.getState().members) {
      if (userId === this.selfUserId || carried.has(userId)) continue;
      const track = this.tracks.get(userId);
      if (!track) continue;
      const motion = sampleTrack(track, nowMs);
      if (motion)
        friends.push({
          userId,
          nickname,
          motion,
          ...(look ? { look } : {}),
          ...(keepsakes ? { keepsakes: [...keepsakes] } : {}),
        });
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
    if (this.previousWarnings.has(this.selfUserId) && !this.carriedMembers().has(this.selfUserId)) {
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

  setNetwork(
    network: RoadNetwork,
    origin: NetPos,
    progress?: (pos: NetPos, loopVisited?: boolean) => number,
  ): void {
    if (this.disposed) return;
    this.network = network;
    this.origin = { ...origin };
    this.progress = progress;
    // Hysteresis belongs to one road network, origin, and progress rule.
    this.previousNetworkWarnings.clear();
  }

  networkWarnings(): RideWarning[] {
    if (this.disposed || !this.network || !this.origin || !this.selfMotion) return [];
    // A finished local rider no longer needs lag warnings for the ongoing group ride.
    if (this.selfMotion.activity === 'finished') {
      this.previousNetworkWarnings.clear();
      return [];
    }
    const origin = this.origin;
    const position = (motion: RideMotion): NetPos => ({
      segmentId: motion.segmentId ?? origin.segmentId,
      distM: motion.distM,
      dir: motion.dir ?? 1,
    });
    // Finished peers must neither lead the group nor receive lag warnings.
    const friends = this.friends().filter(({ motion }) => motion.activity !== 'finished');
    try {
      // Road distance queries run only when the HUD asks, never in the frame loop.
      this.previousNetworkWarnings = networkLagWarnings(
        this.network,
        origin,
        {
          userId: this.selfUserId,
          pos: position(this.selfMotion),
          loopVisited: this.selfMotion.loopVisited ?? false,
        },
        friends.map(({ userId, motion }) => ({
          userId,
          pos: position(motion),
          loopVisited: motion.loopVisited ?? false,
        })),
        this.previousNetworkWarnings,
        this.progress,
      );
    } catch (error) {
      // During a local segment transition the position may temporarily be invalid;
      // omit warnings for this HUD refresh instead of breaking the HUD render.
      if (error instanceof RangeError) return [];
      throw error;
    }
    const warnings: RideWarning[] = [];
    const selfGap = this.previousNetworkWarnings.get(this.selfUserId);
    if (selfGap !== undefined && !this.carriedMembers().has(this.selfUserId)) {
      const nickname =
        this.store.getState().members.find((member) => member.userId === this.selfUserId)
          ?.nickname ?? '';
      warnings.push({ userId: this.selfUserId, nickname, behindM: selfGap, self: true });
    }
    for (const { userId, nickname } of friends) {
      const behindM = this.previousNetworkWarnings.get(userId);
      if (behindM !== undefined) warnings.push({ userId, nickname, behindM, self: false });
    }
    return warnings;
  }

  drainFriendEvents(): FriendEvent[] {
    const events = this.friendEvents;
    this.friendEvents = [];
    return events;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeRide();
    this.unsubscribeStore();
    this.tracks.clear();
    this.tandemSeq.clear();
    this.previousWarnings.clear();
    this.previousNetworkWarnings.clear();
    this.friendEvents = [];
    this.selfMotion = undefined;
    this.last = undefined;
    this.network = undefined;
    this.origin = undefined;
    this.progress = undefined;
  }
}
