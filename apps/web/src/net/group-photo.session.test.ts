import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { GroupPhotoPhase, LobbyMember, Room } from '@phuot/shared';
import type { FriendRide } from './group-ride-sync';

type Kind = 'chat' | 'photo' | 'pose';
interface RoomState {
  status: 'idle' | 'busy' | 'lobby' | 'started';
  userId: string | undefined;
  room: Room | undefined;
  members: LobbyMember[];
  sendSignal(kind: Kind, data: unknown): Promise<boolean>;
  onSignal(listener: (kind: Kind, data: unknown) => void): () => void;
}
// Poll session on tick, as GroupRideSync does for motion. No reactive session API required.
interface PhotoSession {
  photo: { poseId: string } | undefined;
  enterPhoto(): void;
  isBusy(): boolean;
  selfDistM(): number;
}
interface PhotoState {
  phase: GroupPhotoPhase;
  ready: boolean;
  readyCount: { ready: number; total: number } | undefined;
  countdown: { id: string; startedAtMs: number } | undefined;
  notice: 'tooFar' | 'busy' | undefined;
  cooldownUntilMs: number;
}
interface GroupPhoto {
  getState(): PhotoState;
  open(): Promise<boolean>;
  shoot(): Promise<boolean>;
  cancel(): Promise<unknown>;
  setReady(ready: boolean): boolean;
  poseLocked(): boolean;
  // Caller runs each frame; capture occurs exactly once, then countdown is cleared.
  tick(): 'capture' | undefined;
  poses(): Map<string, string>;
  dispose(): void;
}
interface PhotoModule {
  createGroupPhoto(
    room: Pick<StoreApi<RoomState>, 'getState' | 'subscribe'>,
    session: PhotoSession,
    deps: { now(): number; randomUUID(): string; syncFriends(): FriendRide[] },
  ): GroupPhoto;
}
const modulePath = './group-photo.ts';
const mod = (await import(modulePath).catch(() => ({}))) as Partial<PhotoModule>;
const host = '00000000-0000-4000-8000-000000000001';
const guest = '00000000-0000-4000-8000-000000000002';
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const packet = (n = 1, action: 'open' | 'shoot' = 'shoot') => ({
  id: uuid(n),
  userId: host,
  action,
});
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
function setup(self = guest) {
  let now = 1000;
  let busy = false;
  let distance = 100;
  let serial = 100;
  let friends: FriendRide[] = [
    {
      userId: host,
      nickname: 'Minh',
      motion: { distM: 100, lateralM: 0, speedMps: 0, leanRad: 0 },
    },
  ];
  const listeners = new Set<(kind: Kind, data: unknown) => void>();
  const sendSignal = vi.fn<RoomState['sendSignal']>().mockResolvedValue(true);
  const offSignal = vi.fn();
  const room = createStore<RoomState>(() => ({
    status: 'started',
    userId: self,
    room: { code: 'ABC234', hostId: host, difficultyId: 'real', seed: 777, status: 'riding' },
    members: [
      { userId: host, nickname: 'Minh', joinedAt: 0, isHost: true },
      { userId: guest, nickname: 'Lan', joinedAt: 1, isHost: false },
    ],
    sendSignal,
    onSignal: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        offSignal();
      };
    },
  }));
  const session: PhotoSession = {
    photo: undefined,
    enterPhoto: vi.fn(() => {
      session.photo = { poseId: 'ngoi-xe' };
    }),
    isBusy: () => busy,
    selfDistM: () => distance,
  };
  expect(mod.createGroupPhoto, 'missing createGroupPhoto').toBeTypeOf('function');
  if (!mod.createGroupPhoto) throw new Error('Missing createGroupPhoto');
  const controller = mod.createGroupPhoto(room, session, {
    now: () => now,
    randomUUID: () => uuid(serial++),
    syncFriends: () => friends,
  });
  const photo = {
    ...controller,
    open: () => {
      expect(controller.open, 'missing open()').toBeTypeOf('function');
      return controller.open();
    },
    cancel: () => {
      expect(controller.cancel, 'missing cancel()').toBeTypeOf('function');
      return controller.cancel();
    },
    setReady: (ready: boolean) => {
      expect(controller.setReady, 'missing setReady()').toBeTypeOf('function');
      return controller.setReady(ready);
    },
    poseLocked: () => {
      expect(controller.poseLocked, 'missing poseLocked()').toBeTypeOf('function');
      return controller.poseLocked();
    },
    shoot: () => {
      expect(controller.shoot, 'missing shoot()').toBeTypeOf('function');
      return controller.shoot();
    },
  };
  cleanups.push(() => photo.dispose());
  return {
    photo,
    session,
    room,
    sendSignal,
    offSignal,
    at: (ms: number) => {
      now = ms;
    },
    busy: () => {
      busy = true;
    },
    distance: (m: number) => {
      distance = m;
    },
    friends: (value: FriendRide[]) => {
      friends = value;
    },
    receive: (kind: Kind, data: unknown) => {
      for (const listener of listeners) listener(kind, data);
    },
  };
}
const posing = (id = uuid(1), openedAtMs = 1000) => ({ kind: 'posing', id, openedAtMs });
const idle = { kind: 'idle' };
const posePacket = (userId = guest, readyFor: string | null = uuid(1)) => ({
  userId,
  poseId: 'ngoi-xe',
  readyFor,
});

describe('group photo posing session acceptance (§2.2, §3.3)', () => {
  it('host opens with a new id and waits for self echo before entering posing', async () => {
    const s = setup(host);
    expect(await s.photo.open()).toBe(true);
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('photo', packet(100, 'open'));
    expect(s.photo.getState()).toMatchObject({ phase: idle, ready: false, cooldownUntilMs: 0 });
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
    s.receive('photo', packet(100, 'open'));
    expect(s.photo.getState().phase).toEqual(posing(uuid(100)));
    expect(s.session.enterPhoto).toHaveBeenCalledOnce();
  });

  it('guest cannot open a session', async () => {
    const s = setup();
    expect(await s.photo.open()).toBe(false);
    expect(s.sendSignal).not.toHaveBeenCalled();
  });

  it.each(['open', 'shoot'] as const)(
    'host cannot open while phase created by %s is active',
    async (action) => {
      const s = setup(host);
      s.receive('photo', packet(1, action));
      expect(await s.photo.open()).toBe(false);
      expect(s.sendSignal).not.toHaveBeenCalled();
    },
  );

  it('failed open returns false and leaves all state unchanged', async () => {
    const s = setup(host);
    const before = structuredClone(s.photo.getState());
    s.sendSignal.mockResolvedValueOnce(false);
    expect(await s.photo.open()).toBe(false);
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('photo', packet(100, 'open'));
    expect(s.photo.getState()).toEqual(before);
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
  });

  it.each([40, 100, 160])('open joins within inclusive 60m radius at %sm', (distance) => {
    const s = setup();
    s.distance(distance);
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.getState()).toMatchObject({ phase: posing(), countdown: undefined });
    expect(s.session.enterPhoto).toHaveBeenCalledOnce();
  });

  it('open preserves an existing pose and duplicate open preserves openedAtMs', () => {
    const s = setup();
    s.session.photo = { poseId: 'vay-tay' };
    s.receive('photo', packet(1, 'open'));
    s.at(5000);
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.getState().phase).toEqual(posing());
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
    expect(s.session.photo).toEqual({ poseId: 'vay-tay' });
  });

  it.each(['tooFar', 'busy'] as const)(
    'open refused with %s notice never enters a session',
    (notice) => {
      const s = setup();
      s.distance(161);
      if (notice === 'busy') s.busy();
      s.receive('photo', packet(1, 'open'));
      expect(s.photo.getState()).toMatchObject({ phase: idle, notice, countdown: undefined });
      expect(s.session.enterPhoto).not.toHaveBeenCalled();
    },
  );

  it('shoot sends the session id, starts cooldown at click time, and waits for echo', async () => {
    const s = setup(host);
    s.receive('photo', packet(1, 'open'));
    s.at(2500);
    expect(await s.photo.shoot()).toBe(true);
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('photo', packet(1, 'shoot'));
    expect(s.photo.getState()).toMatchObject({ phase: posing(), cooldownUntilMs: 12500 });
    s.at(2600);
    s.receive('photo', packet(1, 'shoot'));
    expect(s.photo.getState().phase).toEqual({ kind: 'countdown', id: uuid(1), startedAtMs: 2600 });
  });

  it('cooldown prevents open until exactly 10000ms after shooting', async () => {
    const s = setup(host);
    s.receive('photo', packet(1, 'open'));
    expect(await s.photo.shoot()).toBe(true);
    s.receive('photo', packet(1, 'shoot'));
    s.at(4000);
    expect(s.photo.tick()).toBe('capture');
    s.sendSignal.mockClear();
    s.at(10999);
    expect(await s.photo.open()).toBe(false);
    expect(s.sendSignal).not.toHaveBeenCalled();
    s.at(11000);
    expect(await s.photo.open()).toBe(true);
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('photo', packet(100, 'open'));
  });

  it('failed shoot keeps posing and has no cooldown', async () => {
    const s = setup(host);
    s.receive('photo', packet(1, 'open'));
    const before = structuredClone(s.photo.getState());
    s.sendSignal.mockResolvedValueOnce(false);
    expect(await s.photo.shoot()).toBe(false);
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('photo', packet(1, 'shoot'));
    expect(s.photo.getState()).toEqual(before);
    expect(s.photo.getState()).toMatchObject({ phase: posing(), cooldownUntilMs: 0 });
  });

  it.each(['shoot', 'cancel'] as const)(
    '%s is only available to host while posing',
    async (action) => {
      const s = setup(host);
      if (action === 'shoot') expect(await s.photo.shoot()).toBe(false);
      else await s.photo.cancel();
      s.receive('photo', packet(1, 'shoot'));
      if (action === 'shoot') expect(await s.photo.shoot()).toBe(false);
      else await s.photo.cancel();
      expect(s.sendSignal).not.toHaveBeenCalled();
      const guestSession = setup();
      guestSession.receive('photo', packet(1, 'open'));
      if (action === 'shoot') expect(await guestSession.photo.shoot()).toBe(false);
      else await guestSession.photo.cancel();
      expect(guestSession.sendSignal).not.toHaveBeenCalled();
    },
  );

  it('cancel sends the current id and only echo returns host to idle', async () => {
    const s = setup(host);
    s.receive('photo', packet(1, 'open'));
    await s.photo.cancel();
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('photo', {
      ...packet(),
      action: 'cancel',
    });
    expect(s.photo.getState().phase).toEqual(posing());
    s.receive('photo', { ...packet(), action: 'cancel' });
    expect(s.photo.getState().phase).toEqual(idle);
  });

  it('shoot in the joined session skips distance and busy checks, captures once and ignores late echo', () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    s.distance(500);
    s.busy();
    s.at(2000);
    s.receive('photo', packet(1, 'shoot'));
    expect(s.photo.getState()).toMatchObject({
      phase: { kind: 'countdown', id: uuid(1), startedAtMs: 2000 },
      countdown: { id: uuid(1), startedAtMs: 2000 },
    });
    s.at(4999);
    expect(s.photo.tick()).toBeUndefined();
    s.at(5000);
    expect(s.photo.tick()).toBe('capture');
    expect(s.photo.getState()).toMatchObject({ phase: idle, countdown: undefined });
    s.receive('photo', packet(1, 'shoot'));
    expect(s.photo.getState().phase).toEqual(idle);
    s.at(10000);
    expect(s.photo.tick()).toBeUndefined();
  });

  it('missing open can join directly on shoot and capture exactly once', () => {
    const s = setup();
    s.receive('photo', packet());
    expect(s.photo.getState().phase).toEqual({ kind: 'countdown', id: uuid(1), startedAtMs: 1000 });
    expect(s.session.enterPhoto).toHaveBeenCalledOnce();
    s.at(4000);
    expect(s.photo.tick()).toBe('capture');
    s.receive('photo', packet());
    expect(s.photo.tick()).toBeUndefined();
    expect(s.photo.getState().phase).toEqual(idle);
  });

  it.each(['tooFar', 'busy'] as const)('shoot without open still checks join: %s', (notice) => {
    const s = setup();
    if (notice === 'busy') s.busy();
    else s.distance(161);
    s.receive('photo', packet());
    expect(s.photo.getState()).toMatchObject({ phase: idle, notice });
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
  });

  it('setReady requires posing and a pose, publishes readiness immediately, and locks the pose', () => {
    const s = setup();
    expect(s.photo.setReady(true)).toBe(false);
    expect(s.photo.setReady(false)).toBe(false);
    expect(s.photo.poseLocked()).toBe(false);
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.poseLocked()).toBe(false);
    s.session.photo = undefined;
    expect(s.photo.setReady(true)).toBe(false);
    expect(s.sendSignal).not.toHaveBeenCalled();
    s.session.photo = { poseId: 'ngoi-xe' };
    expect(s.photo.setReady(true)).toBe(true);
    expect(s.photo.getState().ready).toBe(true);
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('pose', posePacket());
    expect(s.photo.poseLocked()).toBe(true);
    expect(s.photo.setReady(false)).toBe(true);
    expect(s.photo.getState().ready).toBe(false);
    expect(s.sendSignal).toHaveBeenLastCalledWith('pose', posePacket(guest, null));
    expect(s.photo.poseLocked()).toBe(false);
  });

  it('countdown freezes ready, then capture resets it and the next pose carries null readiness', () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.setReady(true)).toBe(true);
    s.receive('photo', packet());
    s.sendSignal.mockClear();
    expect(s.photo.setReady(false)).toBe(false);
    expect(s.photo.setReady(true)).toBe(false);
    expect(s.photo.getState().ready).toBe(true);
    expect(s.photo.poseLocked()).toBe(true);
    expect(s.sendSignal).not.toHaveBeenCalled();
    s.at(4000);
    expect(s.photo.tick()).toBe('capture');
    expect(s.photo.getState()).toMatchObject({ phase: idle, ready: false });
    expect(s.photo.poseLocked()).toBe(false);
    s.at(7000);
    s.photo.tick();
    expect(s.sendSignal).toHaveBeenLastCalledWith('pose', posePacket(guest, null));
  });

  it('unready stays unlocked during countdown', () => {
    const s = setup();
    s.receive('photo', packet());
    expect(s.photo.getState().ready).toBe(false);
    expect(s.photo.poseLocked()).toBe(false);
  });

  it.each(['cancel', 'timeout'] as const)(
    '%s clears phase and ready; timeout boundary is 60000ms',
    (reason) => {
      const s = setup();
      s.receive('photo', packet(1, 'open'));
      expect(s.photo.setReady(true)).toBe(true);
      if (reason === 'cancel') s.receive('photo', { ...packet(), action: 'cancel' });
      else {
        s.at(60999);
        s.photo.tick();
        expect(s.photo.getState().phase).toEqual(posing());
        s.at(61000);
        s.photo.tick();
      }
      expect(s.photo.getState()).toMatchObject({ phase: idle, ready: false, countdown: undefined });
      expect(s.photo.poseLocked()).toBe(false);
      s.at(65000);
      s.photo.tick();
      expect(s.sendSignal).toHaveBeenLastCalledWith('pose', posePacket(guest, null));
    },
  );

  it('host counts only current members ready for this session, excluding host and expired poses', () => {
    const s = setup(host);
    expect(s.photo.getState().readyCount).toBeUndefined();
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.getState().readyCount).toEqual({ ready: 0, total: 1 });
    s.receive('pose', posePacket(host));
    s.receive('pose', posePacket(guest, uuid(2)));
    expect(s.photo.getState().readyCount).toEqual({ ready: 0, total: 1 });
    s.receive('pose', posePacket());
    expect(s.photo.getState().readyCount).toEqual({ ready: 1, total: 1 });
    s.at(9999);
    s.photo.tick();
    expect(s.photo.getState().readyCount).toEqual({ ready: 1, total: 1 });
    s.at(10000);
    s.photo.tick();
    expect(s.photo.getState().readyCount).toEqual({ ready: 0, total: 1 });
    s.receive('pose', posePacket());
    s.room.setState({ members: s.room.getState().members.filter((m) => m.userId !== guest) });
    expect(s.photo.getState().readyCount).toEqual({ ready: 0, total: 0 });
    s.receive('photo', packet());
    expect(s.photo.getState().readyCount).toBeUndefined();
  });

  it('guest never sees host readyCount', () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    s.receive('pose', posePacket());
    expect(s.photo.getState().phase).toEqual(posing());
    expect(s.photo.getState().readyCount).toBeUndefined();
  });

  it('leaving photo during posing opts out of repeated open, but accepts the next session', () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    s.photo.tick();
    expect(s.photo.setReady(true)).toBe(true);
    s.session.photo = undefined;
    s.photo.tick();
    expect(s.photo.getState()).toMatchObject({ phase: idle, ready: false });
    expect(s.sendSignal).toHaveBeenLastCalledWith('pose', {
      userId: guest,
      poseId: null,
      readyFor: null,
    });
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.getState().phase).toEqual(idle);
    expect(s.session.enterPhoto).toHaveBeenCalledOnce();
    s.at(2000);
    s.receive('photo', packet(2, 'open'));
    expect(s.photo.getState().phase).toEqual(posing(uuid(2), 2000));
    expect(s.session.enterPhoto).toHaveBeenCalledTimes(2);
  });

  it.each(['host', 'idle'] as const)('%s change resets the session and readiness', (change) => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.setReady(true)).toBe(true);
    if (change === 'host') {
      const room = s.room.getState().room;
      if (!room) throw new Error('fixture room missing');
      s.room.setState({ room: { ...room, hostId: guest } });
    } else s.room.setState({ status: 'idle', room: undefined });
    s.photo.tick();
    expect(s.photo.getState()).toMatchObject({ phase: idle, ready: false, countdown: undefined });
    expect(s.photo.poseLocked()).toBe(false);
  });

  it.each([
    { id: uuid(1), userId: host },
    { ...packet(), action: 'unknown' },
    { ...packet(1, 'open'), userId: guest },
    { ...packet(), userId: guest },
    { ...packet(), userId: guest, action: 'cancel' },
  ])('ignores malformed or nonhost photo %j', (data) => {
    const s = setup();
    const before = structuredClone(s.photo.getState());
    s.receive('photo', data);
    expect(s.photo.getState()).toEqual(before);
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
  });

  it('replaces an older posing session and ignores cancellation for a different id', () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    s.at(2000);
    s.receive('photo', packet(2, 'open'));
    s.receive('photo', { ...packet(1), action: 'cancel' });
    expect(s.photo.getState().phase).toEqual(posing(uuid(2), 2000));
  });

  it('countdown ignores open, shoot and cancel until capture', () => {
    const s = setup();
    s.receive('photo', packet());
    s.at(2000);
    s.receive('photo', packet(2, 'open'));
    s.receive('photo', packet(2, 'shoot'));
    s.receive('photo', { ...packet(), action: 'cancel' });
    expect(s.photo.getState().phase).toEqual({ kind: 'countdown', id: uuid(1), startedAtMs: 1000 });
    s.at(4000);
    expect(s.photo.tick()).toBe('capture');
    expect(s.photo.tick()).toBeUndefined();
  });
});

// Drain the send promise and its retry callback before advancing the fake clock.
async function settleSend() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('session readiness on pose traffic (§3.3)', () => {
  it('repeats the current readyFor at exactly 3000ms', async () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    expect(s.photo.setReady(true)).toBe(true);
    await settleSend();
    s.photo.tick();
    s.at(3999);
    s.photo.tick();
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('pose', posePacket());
    s.at(4000);
    s.photo.tick();
    expect(s.sendSignal).toHaveBeenCalledTimes(2);
    expect(s.sendSignal).toHaveBeenLastCalledWith('pose', posePacket());
  });

  it.each(['false', 'reject'] as const)(
    'retries current readiness after %s at exactly 1000ms',
    async (failure) => {
      const s = setup();
      s.receive('photo', packet(1, 'open'));
      s.photo.tick();
      await settleSend();
      s.sendSignal.mockClear();
      if (failure === 'false') s.sendSignal.mockResolvedValueOnce(false);
      else s.sendSignal.mockRejectedValueOnce(new Error('offline'));
      expect(s.photo.setReady(true)).toBe(true);
      await settleSend();
      expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('pose', posePacket());
      s.at(1999);
      s.photo.tick();
      await settleSend();
      expect(s.sendSignal).toHaveBeenCalledTimes(1);
      s.at(2000);
      s.photo.tick();
      await settleSend();
      expect(s.sendSignal).toHaveBeenCalledTimes(2);
      expect(s.sendSignal).toHaveBeenLastCalledWith('pose', posePacket());
    },
  );

  it('failed readiness is superseded by unready without retrying the old readyFor', async () => {
    const s = setup();
    s.receive('photo', packet(1, 'open'));
    s.photo.tick();
    await settleSend();
    s.sendSignal.mockResolvedValueOnce(false);
    expect(s.photo.setReady(true)).toBe(true);
    await settleSend();
    s.at(1500);
    expect(s.photo.setReady(false)).toBe(true);
    await settleSend();
    s.sendSignal.mockClear();
    for (const ms of [2000, 2500, 3000, 4499]) {
      s.at(ms);
      s.photo.tick();
      await settleSend();
    }
    expect(s.sendSignal).not.toHaveBeenCalled();
    s.at(4500);
    s.photo.tick();
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('pose', posePacket(guest, null));
  });

  it('clears host readiness count when readyFor becomes null or the pose is removed', () => {
    const s = setup(host);
    s.receive('photo', packet(1, 'open'));
    s.receive('pose', posePacket());
    expect(s.photo.getState().readyCount).toEqual({ ready: 1, total: 1 });
    s.receive('pose', posePacket(guest, null));
    expect(s.photo.getState().readyCount).toEqual({ ready: 0, total: 1 });
    s.receive('pose', posePacket());
    expect(s.photo.getState().readyCount).toEqual({ ready: 1, total: 1 });
    s.receive('pose', { userId: guest, poseId: null, readyFor: null });
    expect(s.photo.getState().readyCount).toEqual({ ready: 0, total: 1 });
  });

  it('leaving photo during countdown cancels capture', () => {
    const s = setup();
    s.receive('photo', packet());
    s.photo.tick();
    s.session.photo = undefined;
    s.photo.tick();
    expect(s.photo.getState()).toMatchObject({ phase: idle, countdown: undefined, ready: false });
    s.at(4000);
    expect(s.photo.tick()).toBeUndefined();
  });
});

describe('group photo exit races and local timeout acceptance (§3.3)', () => {
  it.each([
    { action: 'shoot', ready: false },
    { action: 'shoot', ready: true },
    { action: 'open', ready: false },
    { action: 'open', ready: true },
  ] as const)(
    'processes exit before same-id $action arriving before the next tick (ready=$ready)',
    ({ action, ready }) => {
      const s = setup();
      s.receive('photo', packet(1, 'open'));
      expect(s.photo.setReady(ready)).toBe(true);
      s.photo.tick();
      expect(s.photo.getState()).toMatchObject({ phase: posing(), ready });
      expect(s.session.enterPhoto).toHaveBeenCalledOnce();
      s.sendSignal.mockClear();

      s.at(1200);
      s.session.photo = undefined;
      // No tick between the local exit and this delayed broadcast.
      s.receive('photo', packet(1, action));
      expect.soft(s.photo.getState()).toMatchObject({
        phase: idle,
        ready: false,
        countdown: undefined,
      });
      expect.soft(s.session.enterPhoto).toHaveBeenCalledOnce();
      expect.soft(s.session.photo).toBeUndefined();

      expect.soft(s.photo.tick()).toBeUndefined();
      expect.soft(s.sendSignal).toHaveBeenLastCalledWith('pose', {
        userId: guest,
        poseId: null,
        readyFor: null,
      });
      s.at(4200);
      expect.soft(s.photo.tick()).toBeUndefined();
      expect.soft(s.photo.getState()).toMatchObject({ phase: idle, ready: false });
      expect.soft(s.session.enterPhoto).toHaveBeenCalledOnce();
    },
  );

  it.each([true, false])(
    'joins a late shoot after local timeout and captures once (photo still present=%s)',
    (hasPhoto) => {
      const s = setup();
      s.receive('photo', packet(1, 'open'));
      expect(s.photo.setReady(true)).toBe(true);
      s.at(61000);
      expect(s.photo.tick()).toBeUndefined();
      expect(s.photo.getState()).toMatchObject({
        phase: idle,
        ready: false,
        countdown: undefined,
      });
      if (!hasPhoto) s.session.photo = undefined;
      vi.mocked(s.session.enterPhoto).mockClear();

      s.at(61200);
      s.receive('photo', packet(1, 'shoot'));
      expect.soft(s.photo.getState()).toMatchObject({
        phase: { kind: 'countdown', id: uuid(1), startedAtMs: 61200 },
        countdown: { id: uuid(1), startedAtMs: 61200 },
        ready: false,
        notice: undefined,
      });
      expect.soft(s.session.enterPhoto).toHaveBeenCalledTimes(hasPhoto ? 0 : 1);
      expect.soft(s.session.photo).toEqual({ poseId: 'ngoi-xe' });
      s.at(64199);
      expect.soft(s.photo.tick()).toBeUndefined();
      s.at(64200);
      expect.soft(s.photo.tick()).toBe('capture');
      expect.soft(s.photo.getState()).toMatchObject({ phase: idle, countdown: undefined });
      expect.soft(s.photo.tick()).toBeUndefined();
      s.receive('photo', packet(1, 'shoot'));
      expect.soft(s.photo.getState().phase).toEqual(idle);
      s.at(67200);
      expect.soft(s.photo.tick()).toBeUndefined();
      expect.soft(s.session.enterPhoto).toHaveBeenCalledTimes(hasPhoto ? 0 : 1);
    },
  );

  it.each(['tooFar', 'busy'] as const)(
    'rechecks join for a late shoot after local timeout and shows %s without entering photo',
    (notice) => {
      const s = setup();
      s.receive('photo', packet(1, 'open'));
      s.at(61000);
      expect(s.photo.tick()).toBeUndefined();
      expect(s.photo.getState().phase).toEqual(idle);
      s.session.photo = undefined;
      vi.mocked(s.session.enterPhoto).mockClear();
      if (notice === 'tooFar') s.distance(161);
      else s.busy();

      s.at(61200);
      s.receive('photo', packet(1, 'shoot'));
      expect.soft(s.photo.getState()).toMatchObject({
        phase: idle,
        ready: false,
        countdown: undefined,
        notice,
      });
      expect.soft(s.session.enterPhoto).not.toHaveBeenCalled();
      expect.soft(s.session.photo).toBeUndefined();
      s.at(64200);
      expect.soft(s.photo.tick()).toBeUndefined();
      expect.soft(s.session.enterPhoto).not.toHaveBeenCalled();
    },
  );
});
