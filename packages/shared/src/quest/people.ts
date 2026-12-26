import { z } from 'zod';
import type { Quest } from './types.ts';

/** What somebody who asks for a favour looks like: dressed by job and age, nothing else. */
const HexSchema = z.string().regex(/^#[0-9a-f]{6}$/);
const QuestPersonSchema = z.strictObject({
  questId: z.string().min(1),
  female: z.boolean(),
  /** Silver hair and laughter lines. */
  older: z.boolean().optional(),
  glasses: z.boolean().optional(),
  coat: HexSchema,
  trousers: HexSchema,
  hair: z.enum(['crew', 'side-part', 'curly', 'bob', 'ponytail', 'long', 'twin-buns']).optional(),
  headwear: z
    .strictObject({ kind: z.enum(['beret', 'headscarf', 'cap', 'straw-hat']), paint: HexSchema })
    .optional(),
  basket: z.enum(['corn', 'flowers']).optional(),
  /** What the hands are busy with, which tells the job from afar. */
  holds: z.enum([
    'letter',
    'honey',
    'cane',
    'books',
    'sketchbook',
    'yarn',
    'bowl',
    'flag',
    'phone',
    'postcards',
    'camera',
    'seeds',
  ]),
});
export type QuestPerson = z.infer<typeof QuestPersonSchema>;

/** Every quest has exactly one giver, and every giver a quest. */
export function parseQuestPeople(data: unknown, quests: readonly Quest[]): QuestPerson[] {
  const people = z.array(QuestPersonSchema).parse(data);
  const known = new Set(quests.map(({ id }) => id));
  const seen = new Set<string>();
  for (const { questId } of people) {
    if (!known.has(questId)) throw new Error(`Quest person without a quest: ${questId}`);
    if (seen.has(questId)) throw new Error(`Two people for one quest: ${questId}`);
    seen.add(questId);
  }
  for (const id of known) if (!seen.has(id)) throw new Error(`Quest without a person: ${id}`);
  return people;
}
