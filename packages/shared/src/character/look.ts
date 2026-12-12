import { z } from 'zod';

export const CHARACTER_GENDERS = ['male', 'female'] as const;
export type CharacterGender = (typeof CHARACTER_GENDERS)[number];

export const HAIR_STYLES = {
  male: ['crew', 'side-part', 'spiky', 'curly'],
  female: ['bob', 'ponytail', 'long', 'twin-buns'],
} as const;
export type HairStyleId = (typeof HAIR_STYLES)[CharacterGender][number];

export const HELMET_STYLES = ['half', 'three-quarter', 'adventure'] as const;
export type HelmetStyleId = (typeof HELMET_STYLES)[number];

export const CHARACTER_COLORS = [
  { id: 'pink', hex: '#f5b5ce' },
  { id: 'peach', hex: '#f7c3a8' },
  { id: 'lemon', hex: '#ffe5a1' },
  { id: 'mint', hex: '#a5d9c2' },
  { id: 'teal', hex: '#94d9cc' },
  { id: 'sky', hex: '#a9c9f3' },
  { id: 'lavender', hex: '#c6b4ed' },
  { id: 'coral', hex: '#ff9f8a' },
] as const;
export type CharacterColorId = (typeof CHARACTER_COLORS)[number]['id'];

const CharacterColorSchema = z.enum(CHARACTER_COLORS.map(({ id }) => id));

export const CharacterLookSchema = z
  .object({
    gender: z.enum(CHARACTER_GENDERS),
    hairId: z.enum([...HAIR_STYLES.male, ...HAIR_STYLES.female]),
    helmetId: z.enum(HELMET_STYLES),
    shirtColor: CharacterColorSchema,
    pantsColor: CharacterColorSchema,
    helmetColor: CharacterColorSchema,
  })
  .strict()
  .refine((look) => HAIR_STYLES[look.gender].some((hairId) => hairId === look.hairId), {
    path: ['hairId'],
    message: 'Hair style must match gender',
  });

export type CharacterLook = z.infer<typeof CharacterLookSchema>;

export const DEFAULT_CHARACTER_LOOK: CharacterLook = {
  gender: 'male',
  hairId: 'crew',
  helmetId: 'three-quarter',
  shirtColor: 'teal',
  pantsColor: 'sky',
  helmetColor: 'coral',
};

export function parseCharacterLook(input: unknown): CharacterLook | null {
  const result = CharacterLookSchema.safeParse(input);
  return result.success ? { ...result.data } : null;
}

export function withGender(look: CharacterLook, gender: CharacterGender): CharacterLook {
  return {
    ...look,
    gender,
    hairId: look.gender === gender ? look.hairId : HAIR_STYLES[gender][0],
  };
}

export function fallbackLook(userId: string): CharacterLook {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    hash = Math.imul(hash ^ userId.charCodeAt(i), 0x01000193) >>> 0;
  }

  // Separate bit ranges keep appearance choices from sharing the same index.
  const gender = CHARACTER_GENDERS[hash & 1]!;
  return {
    gender,
    hairId: HAIR_STYLES[gender][(hash >>> 1) & 3]!,
    helmetId: HELMET_STYLES[((hash >>> 3) & 3) % HELMET_STYLES.length]!,
    shirtColor: CHARACTER_COLORS[(hash >>> 5) & 7]!.id,
    pantsColor: CHARACTER_COLORS[(hash >>> 8) & 7]!.id,
    helmetColor: CHARACTER_COLORS[(hash >>> 11) & 7]!.id,
  };
}

export function characterColorHex(id: CharacterColorId): string {
  const color = CHARACTER_COLORS.find((color) => color.id === id);
  if (color === undefined) throw new RangeError(`Unknown character color: ${id}`);
  return color.hex;
}
