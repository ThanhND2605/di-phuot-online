import { expect, it } from 'vitest';
import {
  PresenceMemberSchema,
  lobbyMembers,
  DEFAULT_CHARACTER_LOOK,
  CharacterLookSchema,
} from '../index.ts';
const member = {
  userId: '00000000-0000-4000-8000-000000000001',
  nickname: 'Lan',
  joinedAt: 0,
  look: DEFAULT_CHARACTER_LOOK,
};
it('accepts legacy peers without keepsakes', () => {
  expect(PresenceMemberSchema.parse(member)).toEqual(member);
});
it.each(
  [Array.from({ length: 12 }, (_, i) => 'item-' + i), ['a'.repeat(40)]].map((keepsakes) => ({
    keepsakes,
  })),
)('accepts boundary payload %j', ({ keepsakes }) => {
  expect(PresenceMemberSchema.parse({ ...member, keepsakes })).toEqual({ ...member, keepsakes });
});
it.each(
  [
    Array.from({ length: 13 }, (_, i) => 'item-' + i),
    ['a'.repeat(41)],
    ['Bad'],
    ['a_b'],
    ['-a'],
    ['a--b'],
    'item',
    null,
    42,
  ].map((keepsakes) => ({ keepsakes })),
)('drops corrupt keepsakes but retains identity and look: %j', ({ keepsakes }) => {
  const parsed = PresenceMemberSchema.parse({ ...member, keepsakes });
  expect(parsed).toMatchObject(member);
  expect(Reflect.get(parsed, 'keepsakes')).toBeUndefined();
});
it('lobby preserves keepsakes', () => {
  expect(lobbyMembers({ peer: [{ ...member, keepsakes: ['head-0'] }] }, member.userId)).toEqual([
    { ...member, keepsakes: ['head-0'], isHost: true },
  ]);
});
it('keepsakes remain outside strict CharacterLook', () => {
  expect(
    CharacterLookSchema.safeParse({ ...DEFAULT_CHARACTER_LOOK, keepsakes: ['head-0'] }).success,
  ).toBe(false);
});
