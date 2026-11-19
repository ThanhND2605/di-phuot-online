import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { LobbyMember, Room } from '@phuot/shared';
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
  countdown: { id: string; startedAtMs: number } | undefined;
  notice: 'tooFar' | 'busy' | undefined;
  cooldownUntilMs: number;
}
interface GroupPhoto {
  getState(): PhotoState;
  start(): Promise<boolean>;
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
const stranger = '00000000-0000-4000-8000-000000000003';
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const packet = (n = 1) => ({ id: uuid(n), userId: host });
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
  const photo = mod.createGroupPhoto(room, session, {
    now: () => now,
    randomUUID: () => uuid(serial++),
    syncFriends: () => friends,
  });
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
describe('group photo acceptance (§3.3)', () => {
  it('allows host to start once per 10 seconds, even if no echo arrives', async () => {
    const { photo, sendSignal, at } = setup(host);
    expect(await photo.start()).toBe(true);
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('photo', { id: uuid(100), userId: host });
    expect(photo.getState().cooldownUntilMs).toBe(11000);
    expect(await photo.start()).toBe(false);
    at(10999);
    expect(await photo.start()).toBe(false);
    expect(sendSignal).toHaveBeenCalledTimes(1);
    at(11000);
    expect(await photo.start()).toBe(true);
    expect(sendSignal).toHaveBeenNthCalledWith(2, 'photo', { id: uuid(101), userId: host });
  });
  it('prevents guests from starting', async () => {
    const { photo, sendSignal } = setup();
    expect(await photo.start()).toBe(false);
    expect(sendSignal).not.toHaveBeenCalled();
  });
  it('rejects start while a countdown is active even after cooldown expires', async () => {
    const { photo, receive, at, sendSignal } = setup(host);
    receive('photo', packet());
    at(12000);
    expect(await photo.start()).toBe(false);
    expect(sendSignal).not.toHaveBeenCalled();
  });
  it.each([40, 100, 160])(
    'joins at self distance %s with host at 100m, inclusive 60m radius',
    (distance) => {
      const s = setup();
      s.distance(distance);
      s.at(5432);
      s.receive('photo', packet());
      expect(s.photo.getState().countdown).toEqual({ id: uuid(1), startedAtMs: 5432 });
      expect(s.photo.getState().notice).toBeUndefined();
      expect(s.session.enterPhoto).toHaveBeenCalledOnce();
      s.receive('photo', packet());
      s.receive('photo', packet(2));
      expect(s.session.enterPhoto).toHaveBeenCalledOnce();
      expect(s.photo.getState().countdown).toEqual({ id: uuid(1), startedAtMs: 5432 });
    },
  );
  it('keeps an existing photo mode and pose when joining', () => {
    const { photo, session, receive } = setup();
    session.photo = { poseId: 'vay-tay' };
    receive('photo', packet());
    expect(photo.getState().countdown?.id).toBe(uuid(1));
    expect(session.enterPhoto).not.toHaveBeenCalled();
    expect(session.photo).toEqual({ poseId: 'vay-tay' });
  });
  it.each([39.99, 160.01, undefined])(
    'notices tooFar for self distance %s or missing host position',
    (distance) => {
      const s = setup();
      if (distance === undefined)
        s.friends([
          {
            userId: guest,
            nickname: 'Lan',
            motion: { distM: 100, lateralM: 0, speedMps: 0, leanRad: 0 },
          },
        ]);
      else s.distance(distance);
      s.receive('photo', packet());
      expect(s.photo.getState()).toMatchObject({ countdown: undefined, notice: 'tooFar' });
      expect(s.session.enterPhoto).not.toHaveBeenCalled();
    },
  );
  it('uses busy notice before distance, without entering photo mode', () => {
    const s = setup();
    s.busy();
    s.distance(500);
    s.receive('photo', packet());
    expect(s.photo.getState()).toMatchObject({ countdown: undefined, notice: 'busy' });
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
  });
  it('ignores a nonhost sender completely, including while busy', () => {
    const s = setup();
    s.busy();
    const before = s.photo.getState();
    s.receive('photo', { ...packet(), userId: guest });
    expect(s.photo.getState()).toEqual(before);
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
  });
  it.each([
    null,
    'photo',
    {},
    { userId: host },
    { ...packet(), id: 'bad' },
    { ...packet(), extra: true },
  ])('ignores malformed photo %j', (data) => {
    const s = setup();
    const before = s.photo.getState();
    expect(() => s.receive('photo', data)).not.toThrow();
    expect(s.photo.getState()).toEqual(before);
    expect(s.session.enterPhoto).not.toHaveBeenCalled();
  });
  it('allows host self echo without a friends entry', async () => {
    const s = setup(host);
    s.friends([]);
    expect(await s.photo.start()).toBe(true);
    s.receive('photo', { id: uuid(100), userId: host });
    expect(s.photo.getState().countdown).toEqual({ id: uuid(100), startedAtMs: 1000 });
    expect(s.session.enterPhoto).toHaveBeenCalledOnce();
  });
  it('tick captures exactly once at 3000ms then clears countdown, keeping photo mode', () => {
    const { photo, receive, at, session } = setup();
    receive('photo', packet());
    for (const ms of [1000, 1999, 2000, 3000, 3999]) {
      at(ms);
      expect(photo.tick()).toBeUndefined();
      expect(photo.getState().countdown?.id).toBe(uuid(1));
    }
    at(4000);
    expect(photo.tick()).toBe('capture');
    expect(photo.getState().countdown).toBeUndefined();
    expect(session.photo).toEqual({ poseId: 'ngoi-xe' });
    expect(photo.tick()).toBeUndefined();
    at(9000);
    expect(photo.tick()).toBeUndefined();
  });
  it('sends poses once per enter, pose change and exit; repeats at exactly 3000ms only while photographing', () => {
    const { photo, session, sendSignal, at } = setup();
    photo.tick();
    expect(sendSignal).not.toHaveBeenCalled();
    session.photo = { poseId: 'ngoi-xe' };
    photo.tick();
    photo.tick();
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('pose', {
      userId: guest,
      poseId: 'ngoi-xe',
    });
    at(3999);
    photo.tick();
    expect(sendSignal).toHaveBeenCalledTimes(1);
    at(4000);
    photo.tick();
    photo.tick();
    expect(sendSignal).toHaveBeenCalledTimes(2);
    expect(sendSignal).toHaveBeenLastCalledWith('pose', { userId: guest, poseId: 'ngoi-xe' });
    at(4100);
    session.photo = { poseId: 'vay-tay' };
    photo.tick();
    session.photo = { poseId: 'vay-tay' };
    photo.tick();
    expect(sendSignal).toHaveBeenCalledTimes(3);
    expect(sendSignal).toHaveBeenLastCalledWith('pose', { userId: guest, poseId: 'vay-tay' });
    at(5000);
    session.photo = undefined;
    photo.tick();
    photo.tick();
    expect(sendSignal).toHaveBeenCalledTimes(4);
    expect(sendSignal).toHaveBeenLastCalledWith('pose', { userId: guest, poseId: null });
    at(15000);
    photo.tick();
    expect(sendSignal).toHaveBeenCalledTimes(4);
  });
  it('keeps valid member poses, replaces them, removes on null and member departure', () => {
    const { photo, room, receive } = setup();
    receive('pose', { userId: host, poseId: 'ngoi-xe' });
    expect(photo.poses()).toEqual(new Map([[host, 'ngoi-xe']]));
    receive('pose', { userId: host, poseId: 'vay-tay' });
    expect(photo.poses().get(host)).toBe('vay-tay');
    receive('pose', { userId: host, poseId: null });
    expect(photo.poses().size).toBe(0);
    receive('pose', { userId: host, poseId: 'chu-v' });
    receive('pose', { userId: guest, poseId: 'dang-tay' });
    room.setState({ members: room.getState().members.filter(({ userId }) => userId !== host) });
    expect(photo.poses()).toEqual(new Map([[guest, 'dang-tay']]));
  });
  it.each([
    { userId: stranger, poseId: 'vay-tay' },
    { userId: host, poseId: 'Bad Slug!' },
    { userId: host },
    { userId: host, poseId: 'vay-tay', extra: true },
    null,
  ])('ignores invalid pose %j', (data) => {
    const { photo, receive } = setup();
    expect(() => receive('pose', data)).not.toThrow();
    expect(photo.poses().size).toBe(0);
  });
  it('ignores chat signals and disposes its signal subscription', () => {
    const { photo, receive, offSignal } = setup();
    receive('chat', packet());
    expect(photo.getState().countdown).toBeUndefined();
    expect(photo.poses().size).toBe(0);
    photo.dispose();
    expect(offSignal).toHaveBeenCalledOnce();
    receive('photo', packet());
    expect(photo.getState().countdown).toBeUndefined();
  });
});
