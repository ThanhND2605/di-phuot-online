import { describe, expect, it } from 'vitest';
import type { CharacterLook } from '../character/look.ts';
import { lobbyMembers, PresenceMemberSchema } from './room.ts';

const hostId = '00000000-0000-4000-8000-000000000001';
const guestId = '00000000-0000-4000-8000-000000000002';
const member = { userId: guestId, nickname: 'Bạn phượt', joinedAt: 42 };
const look: CharacterLook = {
  gender: 'female',
  hairId: 'twin-buns',
  helmetId: 'half',
  shirtColor: 'lemon',
  pantsColor: 'peach',
  helmetColor: 'sky',
};

const lookCases: [string, unknown, CharacterLook | undefined][] = [
  ['valid look', look, look],
  ['no look', undefined, undefined],
  ['unknown hair', { ...look, hairId: 'mohawk' }, undefined],
  ['string look', 'broken-look', undefined],
];

describe('PresenceMemberSchema look (T29 K1a)', () => {
  it('accepts and preserves a valid look', () => {
    const input = { ...member, look };
    expect(PresenceMemberSchema.parse(input)).toEqual(input);
  });

  it('accepts a member without look', () => {
    expect(PresenceMemberSchema.parse(member)).toEqual(member);
  });
});

describe('lobbyMembers look (T29 K1a)', () => {
  it.each(lookCases)(
    'keeps a guest with %s and preserves only a valid look',
    (_label, inputLook, expectedLook) => {
      const input = inputLook === undefined ? member : { ...member, look: inputLook };
      const members = lobbyMembers({ connection: [input] }, hostId);
      expect(members).toHaveLength(1);
      const actual = members[0];
      if (actual === undefined) throw new Error('Lobby dropped the guest');
      expect(actual).toMatchObject({ ...member, isHost: false });
      const actualLook = 'look' in actual ? actual.look : undefined;
      expect(actualLook).toEqual(expectedLook);
    },
  );

  it.each(lookCases)(
    'keeps the host flag with %s and preserves only a valid look',
    (_label, inputLook, expectedLook) => {
      const host = { ...member, userId: hostId };
      const input = inputLook === undefined ? host : { ...host, look: inputLook };
      const members = lobbyMembers({ connection: [input] }, hostId);
      expect(members).toHaveLength(1);
      const actual = members[0];
      if (actual === undefined) throw new Error('Lobby dropped the host');
      expect(actual).toMatchObject({ ...host, isHost: true });
      const actualLook = 'look' in actual ? actual.look : undefined;
      expect(actualLook).toEqual(expectedLook);
    },
  );
});
