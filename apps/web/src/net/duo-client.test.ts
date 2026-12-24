import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { DuoMessage, DuoOffer } from '@phuot/shared';
import type { SignalRoomState } from './chat-store';
import type { SignalKind } from './room-transport';
import { createDuoClient } from './duo-client';

const me = '11111111-1111-4111-8111-111111111111';
const peer = '22222222-2222-4222-8222-222222222222';
const offer: DuoOffer = { gameId: 'pound-cake', placeId: 'meo-vac', easy: true, seed: 7 };

function fixture(status: SignalRoomState['status']) {
  let serial = 0;
  const listeners = new Set<(kind: SignalKind, data: unknown) => void>();
  const sendSignal = vi.fn<SignalRoomState['sendSignal']>().mockResolvedValue(true);
  const onSignal = vi.fn<SignalRoomState['onSignal']>((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  const room = createStore<SignalRoomState>(() => ({
    status,
    userId: me,
    room: { code: 'ABC234', hostId: me, seed: 1, difficultyId: 'real', status: 'riding' },
    members: [me, peer].map((userId) => ({
      userId,
      nickname: userId === me ? 'Minh' : 'Lan',
      joinedAt: 0,
      isHost: userId === me,
    })),
    sendSignal,
    onSignal,
  }));
  const client = createDuoClient(room, {
    now: () => 1000,
    randomUUID: () => `33333333-3333-4333-8333-${String(++serial).padStart(12, '0')}`,
  });
  const receive = (message: DuoMessage) => {
    for (const listener of [...listeners]) listener('duo', message);
  };
  const sent = () => sendSignal.mock.calls.map(([, message]) => (message as DuoMessage).type);
  return { client, room, onSignal, receive, sent };
}

describe('createDuoClient', () => {
  it('không có phòng thì đứng yên và không mời được', () => {
    const client = createDuoClient(undefined, { now: () => 0, randomUUID: () => me });
    expect(client.getState()).toBeNull();
    expect(client.members()).toEqual([]);
    expect(client.members()).toBe(client.members());
    expect(client.invite(offer)).toBeUndefined();
    expect(client.accept(me)).toBe(false);
  });

  it('chỉ nghe phòng từ lúc chuyến đi bắt đầu và báo cho người nghe', () => {
    const f = fixture('lobby');
    const listener = vi.fn();
    f.client.subscribe(listener);
    expect(f.onSignal).not.toHaveBeenCalled();
    f.room.setState({ status: 'started' });
    expect(f.onSignal).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledOnce();
    expect(f.client.getState()?.me).toBe(me);
  });

  it('mời trả về mã ván, mời lần nữa khi đang bận thì không', () => {
    const f = fixture('started');
    const id = f.client.invite(offer);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'inviting', roundId: id, offer });
    expect(f.client.invite(offer)).toBeUndefined();
    expect(f.sent()).toEqual(['invite']);
  });

  it('dọn dẹp tới trễ của ván cũ không phá ván mới', () => {
    const f = fixture('started');
    const first = f.client.invite(offer);
    if (!first) throw new Error('không mở được ván đầu');
    f.client.leaveRound(first);
    const second = f.client.invite(offer);
    f.client.leaveRound(first);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'inviting', roundId: second });
    expect(f.sent()).toEqual(['invite', 'leave', 'invite']);
  });

  it('nhận lời mời còn hiệu lực, từ chối lời mời đã huỷ', () => {
    const f = fixture('started');
    const roundId = '44444444-4444-4444-8444-444444444444';
    f.receive({ type: 'invite', roundId, from: peer, offer });
    f.receive({ type: 'leave', roundId, from: peer, to: null });
    expect(f.client.accept(roundId)).toBe(false);
    f.receive({ type: 'invite', roundId, from: peer, offer });
    expect(f.client.accept(roundId)).toBe(true);
    expect(f.client.getState()?.phase).toMatchObject({ kind: 'joining', hostId: peer });
  });

  it('báo khi danh sách thành viên đổi, im lặng khi phòng đổi thứ khác', () => {
    const f = fixture('started');
    const listener = vi.fn();
    f.client.subscribe(listener);
    f.room.setState({ sendSignal: async () => false });
    expect(listener).not.toHaveBeenCalled();
    f.room.setState({ members: [] });
    expect(listener).toHaveBeenCalledOnce();
    expect(f.client.members()).toEqual([]);
  });
});
