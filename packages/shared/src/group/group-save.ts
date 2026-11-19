import { z } from 'zod';
import { ROOM_SEED_MAX, RoomCodeSchema } from '../room/room.ts';
import { SaveGameSchema } from '../save/schema.ts';

export const GROUP_SAVE_VERSION = 1;

export const GroupSaveSchema = z
  .object({
    version: z.literal(GROUP_SAVE_VERSION),
    roomCode: RoomCodeSchema,
    // Solo saves allow broader seeds; group saves must fit the room's seed range.
    save: SaveGameSchema.refine((save) => save.seed >= 0 && save.seed <= ROOM_SEED_MAX, {
      path: ['seed'],
      message: 'Seed must fit the room seed range',
    }),
  })
  .strict();

export type GroupSave = z.infer<typeof GroupSaveSchema>;

export function parseGroupSave(raw: string | null | undefined):
  | { ok: true; groupSave: GroupSave }
  | { ok: false; reason: 'empty' | 'malformed' | 'version' | 'invalid' } {
  if (raw == null || raw.trim() === '') return { ok: false, reason: 'empty' };

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  // Report incompatible versions before interpreting the current version's shape.
  if (
    typeof data === 'object' &&
    data !== null &&
    'version' in data &&
    typeof data.version === 'number' &&
    data.version !== GROUP_SAVE_VERSION
  ) {
    return { ok: false, reason: 'version' };
  }

  const result = GroupSaveSchema.safeParse(data);
  return result.success
    ? { ok: true, groupSave: result.data }
    : { ok: false, reason: 'invalid' };
}

export function serializeGroupSave(groupSave: GroupSave): string {
  GroupSaveSchema.parse(groupSave);
  return JSON.stringify(groupSave);
}
