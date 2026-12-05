import { describe, expect, it } from 'vitest';
import { RoomSchema, SEASON_IDS } from '@phuot/shared';

const room = {
  code: 'ABCDEF',
  hostId: '00000000-0000-4000-8000-000000000001',
  difficultyId: 'phuot',
  seed: 42,
  status: 'lobby',
};

describe('RoomSchema seasonId', () => {
  it.each(SEASON_IDS)('accepts %s', (seasonId) => {
    expect(RoomSchema.parse({ ...room, seasonId }).seasonId).toBe(seasonId);
  });
  it.each(['winter', '', null, 1])('rejects invalid season %s', (seasonId) => {
    expect(() => RoomSchema.parse({ ...room, seasonId })).toThrow(/seasonId/);
  });
  it('accepts legacy rooms while keeping strict object validation', () => {
    expect(RoomSchema.parse(room)).toEqual(room);
    expect(() => RoomSchema.parse({ ...room, unknown: true })).toThrow(/unknown/);
  });
});
