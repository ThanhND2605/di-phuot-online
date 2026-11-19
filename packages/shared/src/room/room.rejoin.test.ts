import { describe, expect, it } from 'vitest';
import { checkJoin } from './room';
import type { Room, LobbyMember } from './room';

const HOST = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const USER = '11111111-1111-4111-8111-111111111111';

function room(status: Room['status']): Room {
  return { code: 'ABC234', hostId: HOST, difficultyId: 'phuot', seed: 42, status };
}

function members(count: number): LobbyMember[] {
  return Array.from({ length: count }, (_, index) => ({
    userId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    nickname: `Bạn ${index + 1}`,
    joinedAt: index,
    isHost: false,
  }));
}

describe('checkJoin rejoin (group-sync-design §2.5)', () => {
  it('returns notFound for rejoin with a null room before checking capacity', () => {
    expect(checkJoin({ room: null, members: members(10), userId: USER, rejoin: true })).toBe(
      'notFound',
    );
  });

  it('returns notStarted for rejoin into a lobby before checking capacity', () => {
    expect(
      checkJoin({ room: room('lobby'), members: members(10), userId: USER, rejoin: true }),
    ).toBe('notStarted');
  });

  it('allows an existing member back into a riding room of ten before checking capacity', () => {
    const ten = members(10);
    const existing = ten[0];
    if (existing === undefined) throw new Error('Expected a ten-member fixture');
    expect(
      checkJoin({ room: room('riding'), members: ten, userId: existing.userId, rejoin: true }),
    ).toBe('ok');
  });

  it('returns full for a new user rejoining a riding room of ten', () => {
    expect(
      checkJoin({ room: room('riding'), members: members(10), userId: USER, rejoin: true }),
    ).toBe('full');
  });

  it('allows a new user to rejoin a riding room of nine', () => {
    expect(
      checkJoin({ room: room('riding'), members: members(9), userId: USER, rejoin: true }),
    ).toBe('ok');
  });

  it('preserves started for a riding room with explicit rejoin false', () => {
    expect(
      checkJoin({ room: room('riding'), members: members(9), userId: USER, rejoin: false }),
    ).toBe('started');
  });

  it('preserves started for a riding room when rejoin is omitted', () => {
    expect(checkJoin({ room: room('riding'), members: members(9), userId: USER })).toBe('started');
  });
});
