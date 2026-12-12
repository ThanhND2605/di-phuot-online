import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  CHARACTER_COLORS,
  CHARACTER_GENDERS,
  CharacterLookSchema,
  DEFAULT_CHARACTER_LOOK,
  HAIR_STYLES,
  HELMET_STYLES,
  characterColorHex,
  fallbackLook,
  parseCharacterLook,
  withGender,
} from './look.ts';
import type { CharacterColorId, CharacterGender, CharacterLook } from './look.ts';

const defaultLook: CharacterLook = {
  gender: 'male',
  hairId: 'crew',
  helmetId: 'three-quarter',
  shirtColor: 'teal',
  pantsColor: 'sky',
  helmetColor: 'coral',
};
const colors = [
  { id: 'pink', hex: '#f5b5ce' },
  { id: 'peach', hex: '#f7c3a8' },
  { id: 'lemon', hex: '#ffe5a1' },
  { id: 'mint', hex: '#a5d9c2' },
  { id: 'teal', hex: '#94d9cc' },
  { id: 'sky', hex: '#a9c9f3' },
  { id: 'lavender', hex: '#c6b4ed' },
  { id: 'coral', hex: '#ff9f8a' },
] as const;
const colorArb = fc.constantFrom(...colors.map(({ id }) => id));
const genderArb = fc.constantFrom<CharacterGender>('male', 'female');
const lookArb: fc.Arbitrary<CharacterLook> = genderArb.chain((gender) =>
  fc.record({
    gender: fc.constant(gender),
    hairId:
      gender === 'male'
        ? fc.constantFrom('crew' as const, 'side-part' as const, 'spiky' as const, 'curly' as const)
        : fc.constantFrom(
            'bob' as const,
            'ponytail' as const,
            'long' as const,
            'twin-buns' as const,
          ),
    helmetId: fc.constantFrom('half' as const, 'three-quarter' as const, 'adventure' as const),
    shirtColor: colorArb,
    pantsColor: colorArb,
    helmetColor: colorArb,
  }),
);

const invalidCases: [string, unknown][] = [
  ['female with crew', { ...defaultLook, gender: 'female' }],
  ['male with bob', { ...defaultLook, hairId: 'bob' }],
  ['unknown gender', { ...defaultLook, gender: 'other' }],
  ['unknown hair', { ...defaultLook, hairId: 'mohawk' }],
  ['unknown helmet', { ...defaultLook, helmetId: 'full-face' }],
  ['extra field', { ...defaultLook, extra: true }],
  ['null', null],
  ['string', 'look'],
  ['number', 42],
  ['array', [defaultLook]],
];
for (const field of ['shirtColor', 'pantsColor', 'helmetColor'] as const) {
  for (const color of ['black', '#ffffff']) {
    invalidCases.push([`${field} rejects ${color}`, { ...defaultLook, [field]: color }]);
  }
}
for (const field of Object.keys(defaultLook) as (keyof CharacterLook)[]) {
  const missing: Partial<CharacterLook> = { ...defaultLook };
  delete missing[field];
  invalidCases.push([`missing ${field}`, missing]);
}

describe('character look constants (T29 K1a)', () => {
  it('exports exactly two genders, four distinct hairs per gender and three helmets', () => {
    expect(CHARACTER_GENDERS).toEqual(['male', 'female']);
    expect(HAIR_STYLES).toEqual({
      male: ['crew', 'side-part', 'spiky', 'curly'],
      female: ['bob', 'ponytail', 'long', 'twin-buns'],
    });
    for (const gender of CHARACTER_GENDERS) {
      expect(HAIR_STYLES[gender]).toHaveLength(4);
      expect(new Set(HAIR_STYLES[gender]).size).toBe(4);
    }
    expect(new Set([...HAIR_STYLES.male, ...HAIR_STYLES.female]).size).toBe(8);
    expect(HELMET_STYLES).toEqual(['half', 'three-quarter', 'adventure']);
  });

  it('exports the eight exact pastel colors with unique ids and lowercase hex values', () => {
    expect(CHARACTER_COLORS).toEqual(colors);
    expect(CHARACTER_COLORS).toHaveLength(8);
    expect(new Set(CHARACTER_COLORS.map(({ id }) => id)).size).toBe(8);
    for (const { hex } of CHARACTER_COLORS) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('CharacterLookSchema', () => {
  it('parses the exact default look unchanged', () => {
    expect(DEFAULT_CHARACTER_LOOK).toEqual(defaultLook);
    expect(CharacterLookSchema.parse(DEFAULT_CHARACTER_LOOK)).toEqual(defaultLook);
  });

  it('accepts combinations of gender-compatible hair, helmet and three independent colors', () => {
    fc.assert(
      fc.property(lookArb, (look) => {
        expect(CharacterLookSchema.parse(look)).toEqual(look);
      }),
    );
  });

  it.each(invalidCases)('rejects %s with ZodError', (_label, input) => {
    expect(() => CharacterLookSchema.parse(input)).toThrow(ZodError);
  });
});

describe('parseCharacterLook', () => {
  it('returns a valid look by value', () => {
    expect(parseCharacterLook(defaultLook)).toEqual(defaultLook);
  });

  it.each(invalidCases)('returns null for %s', (_label, input) => {
    expect(parseCharacterLook(input)).toBeNull();
  });

  it('never throws for arbitrary input and returns only a matching look or null', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        // Calling directly makes every thrown error fail the property, including shrinking.
        const parsed = parseCharacterLook(input);
        if (parsed === null) {
          expect(CharacterLookSchema.safeParse(input).success).toBe(false);
        } else {
          expect(parsed).toEqual(input);
          expect(CharacterLookSchema.parse(parsed)).toEqual(parsed);
        }
      }),
    );
  });
});

describe('withGender', () => {
  it.each<[CharacterLook, CharacterGender, CharacterLook]>([
    [defaultLook, 'male', defaultLook],
    [defaultLook, 'female', { ...defaultLook, gender: 'female', hairId: 'bob' }],
    [{ ...defaultLook, gender: 'female', hairId: 'ponytail' }, 'male', defaultLook],
    [
      { ...defaultLook, gender: 'female', hairId: 'long' },
      'female',
      { ...defaultLook, gender: 'female', hairId: 'long' },
    ],
  ])(
    'changes %j to %s with the expected hair and preserves the four other fields',
    (input, gender, expected) => {
      const look = { ...input };
      const before = JSON.parse(JSON.stringify(look)) as CharacterLook;
      expect(withGender(look, gender)).toEqual(expected);
      expect(look).toEqual(before);
    },
  );

  it('always produces a valid look without mutating input', () => {
    fc.assert(
      fc.property(lookArb, genderArb, (look, gender) => {
        const before = { ...look };
        const result = withGender(look, gender);
        expect(result).toEqual({
          ...before,
          gender,
          hairId: before.gender === gender ? before.hairId : gender === 'male' ? 'crew' : 'bob',
        });
        expect(CharacterLookSchema.parse(result)).toEqual(result);
        expect(look).toEqual(before);
      }),
    );
  });
});

describe('fallbackLook', () => {
  it('is deterministic for the same userId', () => {
    fc.assert(
      fc.property(fc.string(), (userId) => {
        expect(fallbackLook(userId)).toEqual(fallbackLook(userId));
      }),
    );
  });

  it('produces valid looks for arbitrary strings, explicitly including the empty string', () => {
    fc.assert(
      fc.property(fc.string(), (userId) => {
        const look = fallbackLook(userId);
        expect(CharacterLookSchema.parse(look)).toEqual(look);
      }),
      { examples: [['']] },
    );
  });

  it('spreads 50 user ids across both genders and at least four shirt colors', () => {
    const looks = Array.from({ length: 50 }, (_, i) => fallbackLook(`user-${i}`));
    expect(new Set(looks.map(({ gender }) => gender))).toEqual(new Set(['male', 'female']));
    expect(new Set(looks.map(({ shirtColor }) => shirtColor)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('characterColorHex', () => {
  it.each(colors)('maps $id to $hex', ({ id, hex }) => {
    expect(characterColorHex(id)).toBe(hex);
  });

  it('throws RangeError for an unknown id forced through the type', () => {
    expect(() => characterColorHex('black' as CharacterColorId)).toThrow(RangeError);
  });
});
