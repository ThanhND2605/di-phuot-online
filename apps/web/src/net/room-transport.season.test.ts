import { describe, expect, it, vi } from 'vitest';
import { SEASON_IDS, type SeasonId } from '@phuot/shared';
import { createSupabaseRoomTransport, type SupabaseRoomClient } from '../lib/supabase';
import { createLocalRoomTransport, RoomTransportError, type LocalRoomDeps } from './room-transport';
import { createRoomStore } from './room-store';

const host = '00000000-0000-4000-8000-000000000001';
const row = { code: 'ABCDEF', host_id: host, difficulty_id: 'phuot', seed: 42, status: 'lobby' };
const now = () => Date.parse('2026-03-31T17:00:00Z');
function remote(data: unknown = row) {
  const rpc = vi.fn<SupabaseRoomClient['rpc']>(async () => ({ data, error: null }));
  const client: SupabaseRoomClient = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: host } } }, error: null }),
      signInAnonymously: async () => ({ data: { user: { id: host } }, error: null }),
    },
    rpc,
    channel: () => {
      throw new Error('Channel not used');
    },
    removeChannel: async () => {},
  };
  return { rpc, transport: createSupabaseRoomTransport(client) };
}
function local() {
  const storage = new Map<string, string>();
  const deps: LocalRoomDeps = {
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
    },
    now,
    randomBytes: (n) => new Uint8Array(n).fill(1),
    randomUUID: () => host,
    createChannel: () => {
      throw new Error('Channel not used');
    },
    setInterval,
    clearInterval,
  };
  return { storage, deps, transport: createLocalRoomTransport(deps) };
}

describe('room season transport', () => {
  it.each(SEASON_IDS)('sends and maps season %s', async (seasonId) => {
    const { rpc, transport } = remote({ ...row, season_id: seasonId });
    expect((await transport.createRoom('phuot', seasonId)).seasonId).toBe(seasonId);
    expect(rpc).toHaveBeenLastCalledWith('create_room', {
      p_difficulty: 'phuot',
      p_season: seasonId,
    });
    expect((await transport.getRoom(row.code))?.seasonId).toBe(seasonId);
    expect((await transport.startRoom(row.code)).seasonId).toBe(seasonId);
  });
  it('omits season when not supplied and preserves a missing database column', async () => {
    const { rpc, transport } = remote();
    expect(await transport.createRoom('phuot')).not.toHaveProperty('seasonId');
    expect(rpc).toHaveBeenLastCalledWith('create_room', { p_difficulty: 'phuot' });
    expect(await transport.getRoom(row.code)).not.toHaveProperty('seasonId');
  });
  it.each(['wrong', null, ''])(
    'rejects invalid database season %s as network',
    async (season_id) => {
      await expect(remote({ ...row, season_id }).transport.getRoom(row.code)).rejects.toThrow(
        /^network$/,
      );
      await expect(
        remote({ ...row, season_id }).transport.getRoom(row.code),
      ).rejects.toBeInstanceOf(RoomTransportError);
    },
  );
  it.each(SEASON_IDS)('persists local season %s through reload and start', async (seasonId) => {
    const { transport, deps, storage } = local();
    const room = await transport.createRoom('phuot', seasonId);
    expect(storage.get('phuot-chibi:local-rooms')).toContain(`"seasonId":"${seasonId}"`);
    const reloaded = createLocalRoomTransport(deps);
    expect(await reloaded.getRoom(room.code)).toEqual(room);
    expect((await reloaded.startRoom(room.code)).seasonId).toBe(seasonId);
  });
  it('fills and persists legacy local data using the clock', async () => {
    const { transport, storage } = local();
    storage.set(
      'phuot-chibi:local-rooms',
      JSON.stringify([
        {
          code: row.code,
          hostId: host,
          difficultyId: 'phuot',
          seed: 42,
          status: 'lobby',
          createdAt: now(),
          startedAt: null,
        },
      ]),
    );
    expect((await transport.getRoom(row.code))?.seasonId).toBe('nuoc-do');
    expect((await transport.startRoom(row.code)).seasonId).toBe('nuoc-do');
    expect(storage.get('phuot-chibi:local-rooms')).toContain('"seasonId":"nuoc-do"');
  });
  it('defaults new local rooms to the clock season', async () => {
    expect((await local().transport.createRoom('phuot')).seasonId).toBe('nuoc-do');
  });
  it('rejects invalid input like difficulty errors before creating rooms', async () => {
    // Ép kiểu chỉ để mô phỏng dữ liệu ngoài TypeScript đi vào API công khai.
    const invalid = 'winter' as SeasonId;
    const { transport, rpc } = remote();
    for (const t of [transport, local().transport]) {
      await expect(t.createRoom('phuot', invalid)).rejects.toThrow(/^network$/);
      await expect(t.createRoom('phuot', invalid)).rejects.toBeInstanceOf(RoomTransportError);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it('forwards the selected season from the room store', async () => {
    const { transport } = local();
    const createRoom = vi.spyOn(transport, 'createRoom');
    const joinChannel = vi.spyOn(transport, 'joinChannel').mockResolvedValue({
      leave: async () => {},
      sendStart: async () => {},
    });
    const store = createRoomStore(transport, now);
    await store.getState().create('Minh', 'phuot', 'lua-chin');
    expect(createRoom).toHaveBeenCalledWith('phuot', 'lua-chin');
    expect(joinChannel).toHaveBeenCalledOnce();
    expect(store.getState().room?.seasonId).toBe('lua-chin');
    await store.getState().leave();
  });
});
