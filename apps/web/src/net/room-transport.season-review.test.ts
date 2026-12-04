import { expect, it, vi } from 'vitest';
import { createLocalRoomTransport, type LocalRoomDeps } from './room-transport';

it.each(['lobby', 'riding'] as const)(
  'migrates a legacy %s room once by its Vietnam creation month and persists across reload',
  async (status) => {
    const key = 'phuot-chibi:local-rooms';
    // 23:30 tháng 11 ở Việt Nam; lần đọc đầu sau nửa đêm, vẫn còn trong TTL một ngày.
    const createdAt = Date.parse('2026-11-30T16:30:00Z');
    let now = Date.parse('2026-11-30T17:30:00Z');
    const storedRoom = {
      code: 'ABC234',
      hostId: '00000000-0000-4000-8000-000000000001',
      difficultyId: 'phuot',
      seed: 42,
      status,
      createdAt,
      startedAt: status === 'riding' ? createdAt : null,
    };
    const storage = new Map([[key, JSON.stringify([storedRoom])]]);
    const setItem = vi.fn((name: string, value: string) => {
      storage.set(name, value);
    });
    const deps: LocalRoomDeps = {
      storage: { getItem: (name) => storage.get(name) ?? null, setItem },
      now: () => now,
      randomBytes: (n) => new Uint8Array(n).fill(1),
      randomUUID: () => storedRoom.hostId,
      createChannel: () => {
        throw new Error('Không dùng channel khi đọc phòng');
      },
      setInterval,
      clearInterval,
    };
    const room = await createLocalRoomTransport(deps).getRoom(storedRoom.code);
    expect(room).toMatchObject({ code: storedRoom.code, status, seasonId: 'tam-giac-mach' });
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(storage.get(key)).toBe(JSON.stringify([{ ...storedRoom, seasonId: 'tam-giac-mach' }]));
    now = Date.parse('2026-12-01T01:00:00Z');
    const reloaded = createLocalRoomTransport(deps);
    expect(await reloaded.getRoom(storedRoom.code)).toEqual(room);
    expect(setItem).toHaveBeenCalledTimes(1);
  },
);

it('uses December in Vietnam even when the creation timestamp is still November in UTC', async () => {
  const key = 'phuot-chibi:local-rooms';
  const createdAt = Date.parse('2026-11-30T17:30:00Z');
  const value = JSON.stringify([
    {
      code: 'ABC234',
      hostId: '00000000-0000-4000-8000-000000000001',
      difficultyId: 'phuot',
      seed: 42,
      status: 'riding',
      createdAt,
      startedAt: createdAt,
    },
  ]);
  const setItem = vi.fn<(name: string, value: string) => void>();
  const transport = createLocalRoomTransport({
    storage: { getItem: () => value, setItem },
    now: () => createdAt + 3600000,
    randomBytes: (n) => new Uint8Array(n).fill(1),
    randomUUID: () => '00000000-0000-4000-8000-000000000001',
    createChannel: () => {
      throw new Error('Không dùng channel khi đọc phòng');
    },
    setInterval,
    clearInterval,
  });
  expect((await transport.getRoom('ABC234'))?.seasonId).toBe('hoa-cai');
  expect(setItem).toHaveBeenCalledTimes(1);
  expect(setItem).toHaveBeenCalledWith(key, expect.stringContaining('"seasonId":"hoa-cai"'));
});
