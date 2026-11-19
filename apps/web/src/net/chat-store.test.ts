import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { LobbyMember, Room } from '@phuot/shared';

type Kind = 'chat' | 'photo' | 'pose';
interface RoomState {
  status: 'idle' | 'busy' | 'lobby' | 'started';
  userId: string | undefined;
  room: Room | undefined;
  members: LobbyMember[];
  sendSignal(kind: Kind, data: unknown): Promise<boolean>;
  onSignal(listener: (kind: Kind, data: unknown) => void): () => void;
}
interface Entry {
  id: string;
  userId: string;
  text: string;
  nickname: string;
  atMs: number;
  self: boolean;
  failed?: boolean;
}
interface ChatState {
  messages: Entry[];
  unread: number;
  open: boolean;
  send(text: string): Promise<'empty' | 'rateLimited' | 'sent' | 'failed'>;
  setOpen(open: boolean): void;
  dispose(): void;
}
interface ChatModule {
  createChatStore(
    room: Pick<StoreApi<RoomState>, 'getState' | 'subscribe'>,
    deps: { now(): number; randomUUID(): string },
  ): StoreApi<ChatState>;
}
const modulePath = './chat-store.ts';
const mod = (await import(modulePath).catch(() => ({}))) as Partial<ChatModule>;
const self = '00000000-0000-4000-8000-000000000001';
const peer = '00000000-0000-4000-8000-000000000002';
const stranger = '00000000-0000-4000-8000-000000000003';
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const message = (n = 1) => ({ id: uuid(n), userId: peer, text: 'hi' });
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
function setup() {
  let now = 1000;
  let serial = 100;
  const listeners = new Set<(kind: Kind, data: unknown) => void>();
  const sendSignal = vi.fn<RoomState['sendSignal']>().mockResolvedValue(true);
  const offSignal = vi.fn();
  const room = createStore<RoomState>(() => ({
    status: 'lobby',
    userId: self,
    room: { code: 'ABC234', hostId: self, difficultyId: 'real', seed: 777, status: 'lobby' },
    members: [
      { userId: self, nickname: 'Minh', joinedAt: 0, isHost: true },
      { userId: peer, nickname: 'Lan', joinedAt: 1, isHost: false },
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
  const unsubscribeRoom = vi.fn();
  const input = {
    getState: room.getState,
    subscribe: (listener: Parameters<typeof room.subscribe>[0]) => {
      const off = room.subscribe(listener);
      return () => {
        off();
        unsubscribeRoom();
      };
    },
  };
  expect(mod.createChatStore, 'missing createChatStore').toBeTypeOf('function');
  if (!mod.createChatStore) throw new Error('Missing createChatStore');
  const randomUUID = vi.fn(() => uuid(serial++));
  const chat = mod.createChatStore(input, { now: () => now, randomUUID });
  cleanups.push(() => chat.getState().dispose());
  return {
    chat,
    room,
    sendSignal,
    randomUUID,
    offSignal,
    unsubscribeRoom,
    at: (ms: number) => {
      now = ms;
    },
    receive: (kind: Kind, data: unknown) => {
      for (const listener of listeners) listener(kind, data);
    },
  };
}
describe('chat store acceptance (§3.2)', () => {
  it('uses member nickname and local receipt time; open clears unread and suppresses increments', () => {
    const { chat, receive, at } = setup();
    expect(chat.getState()).toMatchObject({ messages: [], unread: 0, open: false });
    at(4321);
    receive('chat', message());
    expect(chat.getState().messages).toEqual([
      { ...message(), nickname: 'Lan', atMs: 4321, self: false },
    ]);
    expect(chat.getState().unread).toBe(1);
    chat.getState().setOpen(true);
    expect(chat.getState()).toMatchObject({ open: true, unread: 0 });
    receive('chat', message(2));
    expect(chat.getState().messages).toHaveLength(2);
    expect(chat.getState().unread).toBe(0);
    chat.getState().setOpen(false);
    receive('chat', message(3));
    expect(chat.getState().unread).toBe(1);
  });
  it.each([
    { ...message(), userId: stranger },
    { ...message(), text: ' hi' },
    { userId: peer, text: 'hi' },
    { ...message(), nickname: 'Forged' },
    { ...message(), id: 'bad' },
    null,
    'hi',
  ])('ignores invalid or nonmember chat %j without throwing', (data) => {
    const { chat, receive } = setup();
    expect(() => receive('chat', data)).not.toThrow();
    expect(chat.getState()).toMatchObject({ messages: [], unread: 0 });
    receive('chat', message());
    expect(chat.getState().messages[0]?.nickname).toBe('Lan');
  });
  it.each(['photo', 'pose'] as const)('ignores kind %s', (kind) => {
    const { chat, receive } = setup();
    receive(kind, message());
    expect(chat.getState()).toMatchObject({ messages: [], unread: 0 });
  });
  it('normalizes and appends optimistically before send resolves; later echo is deduplicated', async () => {
    const { chat, sendSignal, receive, randomUUID } = setup();
    let resolve!: (sent: boolean) => void;
    sendSignal.mockReturnValueOnce(
      new Promise<boolean>((done) => {
        resolve = done;
      }),
    );
    const sending = chat.getState().send('  xin   chào ');
    const data = { id: uuid(100), userId: self, text: 'xin chào' };
    expect(randomUUID).toHaveBeenCalledOnce();
    expect(sendSignal).toHaveBeenCalledExactlyOnceWith('chat', data);
    expect(chat.getState().messages).toEqual([
      { ...data, nickname: 'Minh', atMs: 1000, self: true },
    ]);
    resolve(true);
    expect(await sending).toBe('sent');
    receive('chat', data);
    receive('chat', data);
    expect(chat.getState().messages).toHaveLength(1);
    expect(chat.getState().unread).toBe(0);
  });
  it('deduplicates remote receipts without incrementing unread twice', () => {
    const { chat, receive } = setup();
    receive('chat', message());
    receive('chat', message());
    expect(chat.getState().messages).toHaveLength(1);
    expect(chat.getState().unread).toBe(1);
  });
  it('rejects empty text without sending or consuming history', async () => {
    const { chat, sendSignal } = setup();
    expect(await chat.getState().send('   ')).toBe('empty');
    expect(sendSignal).not.toHaveBeenCalled();
    expect(chat.getState().messages).toEqual([]);
  });
  it('limits the sixth concurrent send and admits again exactly at 10 seconds', async () => {
    const { chat, sendSignal, at } = setup();
    expect(await Promise.all(Array.from({ length: 6 }, () => chat.getState().send('hi')))).toEqual([
      'sent',
      'sent',
      'sent',
      'sent',
      'sent',
      'rateLimited',
    ]);
    expect(sendSignal).toHaveBeenCalledTimes(5);
    at(10999);
    expect(await chat.getState().send('hi')).toBe('rateLimited');
    at(11000);
    expect(await chat.getState().send('hi')).toBe('sent');
    expect(sendSignal).toHaveBeenCalledTimes(6);
  });
  it('marks the optimistic entry failed when sendSignal returns false', async () => {
    const { chat, sendSignal } = setup();
    sendSignal.mockResolvedValueOnce(false);
    expect(await chat.getState().send('hi')).toBe('failed');
    expect(chat.getState().messages).toEqual([
      {
        id: uuid(100),
        userId: self,
        text: 'hi',
        nickname: 'Minh',
        atMs: 1000,
        self: true,
        failed: true,
      },
    ]);
  });
  it.each(['idle', 'room-code'] as const)('clears history and unread on %s', (change) => {
    const { chat, room, receive } = setup();
    receive('chat', message());
    expect(chat.getState().unread).toBe(1);
    if (change === 'idle') room.setState({ status: 'idle' });
    else room.setState({ room: { ...room.getState().room!, code: 'XYZ234' } });
    expect(chat.getState()).toMatchObject({ messages: [], unread: 0 });
  });
  it('disposes both subscriptions and ignores later signals', () => {
    const { chat, receive, offSignal, unsubscribeRoom } = setup();
    chat.getState().dispose();
    expect(offSignal).toHaveBeenCalledOnce();
    expect(unsubscribeRoom).toHaveBeenCalledOnce();
    receive('chat', message());
    expect(chat.getState().messages).toEqual([]);
  });
  it('keeps only the latest 50 messages in receipt order', () => {
    const { chat, receive } = setup();
    for (let n = 1; n <= 55; n++) receive('chat', message(n));
    expect(chat.getState().messages.map(({ id }) => id)).toEqual(
      Array.from({ length: 50 }, (_, i) => uuid(i + 6)),
    );
  });
});
