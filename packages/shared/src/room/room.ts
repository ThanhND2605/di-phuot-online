import { z } from 'zod';
import { MAX_PRESENCE_KEEPSAKES } from '../quest/wear.ts';
import { CharacterLookSchema } from '../character/look.ts';
import { SeasonIdSchema } from '../season/season.ts';
import { DifficultyParamsSchema } from '../sim/types.ts';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const ROOM_MAX_MEMBERS = 10;
export const NICKNAME_MAX_LENGTH = 16;
export const ROOM_SEED_MAX = 2_147_483_647;

export const RoomCodeSchema = z.string().regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);

export const RoomSchema = z
  .object({
    code: RoomCodeSchema,
    hostId: z.uuid(),
    difficultyId: DifficultyParamsSchema.shape.id,
    // Cho phép dữ liệu phòng cũ; transport luôn bổ sung mùa trước khi trả về.
    seasonId: SeasonIdSchema.optional(),
    seed: z.number().int().min(0).max(ROOM_SEED_MAX),
    status: z.enum(['lobby', 'riding']),
  })
  .strict();

export const PresenceMemberSchema = z.object({
  userId: z.uuid(),
  nickname: z.string().refine((value) => normalizeNickname(value) === value),
  joinedAt: z.number().int().nonnegative(),
  // Invalid appearance from a peer must not hide their presence in the room.
  look: CharacterLookSchema.optional().catch(undefined),
  keepsakes: z
    .array(
      z
        .string()
        .max(40)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    )
    .max(MAX_PRESENCE_KEEPSAKES)
    .optional()
    .catch(undefined),
});

export type Room = z.infer<typeof RoomSchema>;
export type PresenceMember = z.infer<typeof PresenceMemberSchema>;

export interface LobbyMember extends PresenceMember {
  isHost: boolean;
}

export type JoinCheck = 'ok' | 'notFound' | 'started' | 'notStarted' | 'full';

export function normalizeRoomCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  const result = RoomCodeSchema.safeParse(code);
  return result.success ? result.data : null;
}

export function generateRoomCode(bytes: ArrayLike<number>): string {
  if (bytes.length < ROOM_CODE_LENGTH) {
    throw new RangeError('Room codes require at least six bytes');
  }

  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const byte = bytes[i];
    if (byte === undefined || !Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new RangeError('Room code bytes must be integers from 0 to 255');
    }
    // Every alphabet index has eight byte values, avoiding modulo bias.
    code += ROOM_CODE_ALPHABET.charAt(byte % ROOM_CODE_ALPHABET.length);
  }
  return code;
}

export function normalizeNickname(input: string): string | null {
  // Whitespace controls must become spaces before rejecting other category C characters.
  const nickname = input.normalize('NFC').trim().replace(/\s+/g, ' ');
  const length = Array.from(nickname).length;
  if (length === 0 || length > NICKNAME_MAX_LENGTH || /\p{C}/u.test(nickname)) {
    return null;
  }
  return nickname;
}

export function lobbyMembers(
  presence: Record<string, readonly unknown[]>,
  hostId: string,
): LobbyMember[] {
  const members = new Map<string, PresenceMember>();
  for (const entries of Object.values(presence)) {
    for (const entry of entries) {
      const result = PresenceMemberSchema.safeParse(entry);
      if (!result.success) continue;
      const member = result.data;
      const existing = members.get(member.userId);
      if (!existing || member.joinedAt < existing.joinedAt) {
        members.set(member.userId, member);
      }
    }
  }

  return Array.from(members.values(), (member) => ({
    ...member,
    isHost: member.userId === hostId,
  })).sort(
    (left, right) =>
      Number(right.isHost) - Number(left.isHost) ||
      left.joinedAt - right.joinedAt ||
      (left.userId < right.userId ? -1 : left.userId > right.userId ? 1 : 0),
  );
}

export function checkJoin(input: {
  room: Room | null;
  members: readonly LobbyMember[];
  userId: string;
  rejoin?: boolean;
}): JoinCheck {
  const { room, members, userId, rejoin } = input;
  if (room === null) return 'notFound';
  // Rejoining restores an active trip, so its required room phase differs from a normal join.
  if (rejoin && room.status === 'lobby') return 'notStarted';
  if (!rejoin && room.status === 'riding') return 'started';
  // Reconnecting tabs must not consume another place in a full lobby.
  if (members.some((member) => member.userId === userId)) return 'ok';
  if (members.length >= ROOM_MAX_MEMBERS) return 'full';
  return 'ok';
}
