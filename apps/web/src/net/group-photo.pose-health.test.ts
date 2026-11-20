import type { LobbyMember, Room } from '@phuot/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createGroupPhoto } from './group-photo';

type Kind = 'chat' | 'photo' | 'pose';
interface RoomState {
  status: 'idle' | 'busy' | 'lobby' | 'started';
  userId: string | undefined;
  room: Room | undefined;
  members: LobbyMember[];
  sendSignal(kind: Kind, data: unknown): Promise<boolean>;
  onSignal(listener: (kind: Kind, data: unknown) => void): () => void;
}
interface PhotoSession {
  photo: { poseId: string } | undefined;
  enterPhoto(): void;
  isBusy(): boolean;
  selfDistM(): number;
}
interface PoseHealthExports {
  POSE_STALE_MS: number;
  POSE_RETRY_MS: number;
}

// These exports are acceptance requirements; a variable path keeps strict typecheck green
// until production implements them. createGroupPhoto itself is the real static import.
const modulePath = './group-photo';
const health = (await import(modulePath)) as Partial<PoseHealthExports>;
const host = '00000000-0000-4000-8000-000000000001';
const guest = '00000000-0000-4000-8000-000000000002';
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setup() {
  let now = 1000;
  const listeners = new Set<(kind: Kind, data: unknown) => void>();
  const sendSignal = vi.fn<RoomState['sendSignal']>().mockResolvedValue(true);
  const room = createStore<RoomState>(() => ({
    status: 'started',
    userId: guest,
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
      };
    },
  }));
  const session: PhotoSession = {
    photo: undefined,
    enterPhoto: () => {
      session.photo = { poseId: 'ngoi-xe' };
    },
    isBusy: () => false,
    selfDistM: () => 100,
  };
  const photo = createGroupPhoto(room, session, {
    now: () => now,
    randomUUID: () => '11111111-1111-4111-8111-000000000001',
    syncFriends: () => [
      {
        userId: host,
        nickname: 'Minh',
        motion: { distM: 100, lateralM: 0, speedMps: 0, leanRad: 0 },
      },
    ],
  });
  cleanups.push(() => photo.dispose());
  return {
    photo,
    session,
    room,
    sendSignal,
    at: (ms: number) => {
      now = ms;
    },
    receive: (kind: Kind, data: unknown) => {
      for (const listener of listeners) listener(kind, data);
    },
  };
}

// Drain both fulfillment/rejection callbacks and their chained handlers before advancing now.
async function settleSend() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('group photo pose health acceptance (§3.3)', () => {
  it('exports a 9000ms pose lifetime', () => {
    expect(health.POSE_STALE_MS).toBe(9000);
  });

  it('exports a 1000ms retry interval', () => {
    expect(health.POSE_RETRY_MS).toBe(1000);
  });

  it('expires a received pose at exactly 9000ms without a null packet', () => {
    const s = setup();
    s.receive('pose', { userId: host, poseId: 'ngoi-xe', readyFor: null });
    expect(s.photo.poses()).toEqual(new Map([[host, 'ngoi-xe']]));
    s.at(9999);
    s.photo.tick();
    expect(s.photo.poses().get(host)).toBe('ngoi-xe');
    s.at(10000);
    s.photo.tick();
    expect(s.photo.poses().has(host)).toBe(false);
  });

  it('refreshes the expiry timestamp when the same pose arrives again', () => {
    const s = setup();
    s.receive('pose', { userId: host, poseId: 'ngoi-xe', readyFor: null });
    s.at(5000);
    s.receive('pose', { userId: host, poseId: 'ngoi-xe', readyFor: null });
    s.at(10000);
    s.photo.tick();
    expect(s.photo.poses().get(host)).toBe('ngoi-xe');
    s.at(13999);
    s.photo.tick();
    expect(s.photo.poses().get(host)).toBe('ngoi-xe');
    s.at(14000);
    s.photo.tick();
    expect(s.photo.poses().has(host)).toBe(false);
  });

  it('expires each member independently of another member refreshing their pose', () => {
    const s = setup();
    s.receive('pose', { userId: host, poseId: 'ngoi-xe', readyFor: null });
    s.receive('pose', { userId: guest, poseId: 'dang-tay', readyFor: null });
    s.at(5000);
    s.receive('pose', { userId: guest, poseId: 'dang-tay', readyFor: null });
    s.at(9999);
    s.photo.tick();
    expect(s.photo.poses()).toEqual(
      new Map([
        [host, 'ngoi-xe'],
        [guest, 'dang-tay'],
      ]),
    );
    s.at(10000);
    s.photo.tick();
    expect(s.photo.poses()).toEqual(new Map([[guest, 'dang-tay']]));
    s.at(13999);
    s.photo.tick();
    expect(s.photo.poses().get(guest)).toBe('dang-tay');
    s.at(14000);
    s.photo.tick();
    expect(s.photo.poses().size).toBe(0);
  });

  it.each(['false', 'reject'] as const)(
    'retries an exit after %s at exactly 1000ms and stops after success',
    async (failure) => {
      const s = setup();
      s.session.photo = { poseId: 'ngoi-xe' };
      s.photo.tick();
      await settleSend();
      expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('pose', {
        userId: guest,
        poseId: 'ngoi-xe',
        readyFor: null,
      });
      s.at(2000);
      s.session.photo = undefined;
      if (failure === 'false') s.sendSignal.mockResolvedValueOnce(false);
      else s.sendSignal.mockRejectedValueOnce(new Error('offline'));
      s.photo.tick();
      await settleSend();
      expect(s.sendSignal).toHaveBeenNthCalledWith(2, 'pose', {
        userId: guest,
        poseId: null,
        readyFor: null,
      });
      s.at(2999);
      s.photo.tick();
      await settleSend();
      expect(s.sendSignal).toHaveBeenCalledTimes(2);
      s.at(3000);
      s.photo.tick();
      await settleSend();
      expect(s.sendSignal).toHaveBeenCalledTimes(3);
      expect(s.sendSignal).toHaveBeenNthCalledWith(3, 'pose', {
        userId: guest,
        poseId: null,
        readyFor: null,
      });
      for (let ms = 3100; ms <= 20000; ms += 100) {
        s.at(ms);
        s.photo.tick();
        await settleSend();
      }
      expect(s.sendSignal).toHaveBeenCalledTimes(3);
      // Vitest also fails this case if the rejected send leaks an unhandled rejection.
    },
  );

  it('limits continuously failing null sends to at most one per 1000ms', async () => {
    const s = setup();
    s.session.photo = { poseId: 'ngoi-xe' };
    s.photo.tick();
    await settleSend();
    s.session.photo = undefined;
    const nullSentAt: number[] = [];
    let tickAt = 2000;
    s.sendSignal.mockImplementation(async (kind, data) => {
      expect(kind).toBe('pose');
      expect(data).toEqual({ userId: guest, poseId: null, readyFor: null });
      nullSentAt.push(tickAt);
      return false;
    });
    for (tickAt = 2000; tickAt <= 5000; tickAt += 100) {
      s.at(tickAt);
      s.photo.tick();
      await settleSend();
    }
    expect(nullSentAt[0]).toBe(2000);
    expect(nullSentAt.length).toBeGreaterThanOrEqual(3);
    expect(nullSentAt.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < nullSentAt.length; i++) {
      expect(nullSentAt[i]! - nullSentAt[i - 1]!).toBeGreaterThanOrEqual(1000);
    }
  });

  it('never retries a failed old pose after the current pose changes', async () => {
    const s = setup();
    s.sendSignal.mockResolvedValueOnce(false);
    s.session.photo = { poseId: 'ngoi-xe' };
    s.photo.tick();
    await settleSend();
    expect(s.sendSignal).toHaveBeenCalledExactlyOnceWith('pose', {
      userId: guest,
      poseId: 'ngoi-xe',
      readyFor: null,
    });
    s.at(1500);
    s.session.photo = { poseId: 'vay-tay' };
    s.photo.tick();
    await settleSend();
    expect(s.sendSignal).toHaveBeenNthCalledWith(2, 'pose', {
      userId: guest,
      poseId: 'vay-tay',
      readyFor: null,
    });
    for (let ms = 1600; ms <= 2900; ms += 100) {
      s.at(ms);
      s.photo.tick();
      await settleSend();
    }
    expect(s.sendSignal.mock.calls.slice(1)).toEqual([
      ['pose', { userId: guest, poseId: 'vay-tay', readyFor: null }],
    ]);
  });

  it('cancels retries when leaving the room after a failed send', async () => {
    const s = setup();
    s.session.photo = { poseId: 'ngoi-xe' };
    s.photo.tick();
    await settleSend();
    s.at(2000);
    s.session.photo = undefined;
    s.sendSignal.mockResolvedValueOnce(false);
    s.photo.tick();
    await settleSend();
    expect(s.sendSignal).toHaveBeenNthCalledWith(2, 'pose', {
      userId: guest,
      poseId: null,
      readyFor: null,
    });
    s.room.setState({ status: 'idle' });
    for (let ms = 2100; ms <= 20000; ms += 100) {
      s.at(ms);
      s.photo.tick();
      await settleSend();
    }
    expect(s.sendSignal).toHaveBeenCalledTimes(2);
  });
});
