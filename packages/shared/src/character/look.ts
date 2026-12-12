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

export interface CharacterLook {
  gender: CharacterGender;
  hairId: HairStyleId;
  helmetId: HelmetStyleId;
  shirtColor: CharacterColorId;
  pantsColor: CharacterColorId;
  helmetColor: CharacterColorId;
}

// K1a: deliberately rejecting stub; K1b supplies strict validation and the hair/gender refinement.
export const CharacterLookSchema: z.ZodType<CharacterLook> = z.never();

export const DEFAULT_CHARACTER_LOOK: CharacterLook = {
  gender: 'male',
  hairId: 'crew',
  helmetId: 'three-quarter',
  shirtColor: 'teal',
  pantsColor: 'sky',
  helmetColor: 'coral',
};

export function parseCharacterLook(input: unknown): CharacterLook | null {
  void input;
  throw new Error('not implemented');
}

export function withGender(look: CharacterLook, gender: CharacterGender): CharacterLook {
  void look;
  void gender;
  throw new Error('not implemented');
}

export function fallbackLook(userId: string): CharacterLook {
  void userId;
  throw new Error('not implemented');
}

export function characterColorHex(id: CharacterColorId): string {
  void id;
  throw new Error('not implemented');
}
