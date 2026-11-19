import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_MAX_MEMBERS,
  NICKNAME_MAX_LENGTH,
  ROOM_SEED_MAX,
  RoomCodeSchema,
  RoomSchema,
  PresenceMemberSchema,
  normalizeRoomCode,
  generateRoomCode,
  normalizeNickname,
  lobbyMembers,
  checkJoin,
} from './room';
import type { Room, PresenceMember, LobbyMember } from './room';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HOST = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

function validRoom(): Room {
  return { code: 'ABC234', hostId: HOST, difficultyId: 'phuot', seed: 42, status: 'lobby' };
}

function meta(userId: string, joinedAt: number, nickname = 'Minh'): PresenceMember {
  return { userId, nickname, joinedAt };
}

function member(userId: string, joinedAt: number, nickname = 'Minh'): LobbyMember {
  return { ...meta(userId, joinedAt, nickname), isHost: userId === HOST };
}

function numberedMembers(count: number): LobbyMember[] {
  return Array.from({ length: count }, (_, i) =>
    member(`00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, i),
  );
}

const sixBytes = fc.array(fc.integer({ min: 0, max: 255 }), { minLength: 6, maxLength: 6 });

describe('room constants (multiplayer-design §1)', () => {
  it('exports the exact alphabet with 32 distinct allowed characters', () => {
    expect(ROOM_CODE_ALPHABET).toBe(ALPHABET);
    expect(ROOM_CODE_ALPHABET.length).toBe(32);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(32);
    for (const excluded of ['I', 'O', '0', '1']) {
      expect(ROOM_CODE_ALPHABET.includes(excluded)).toBe(false);
    }
  });

  it('exports the code, member, nickname and seed limits', () => {
    expect(ROOM_CODE_LENGTH).toBe(6);
    expect(ROOM_MAX_MEMBERS).toBe(10);
    expect(NICKNAME_MAX_LENGTH).toBe(16);
    expect(ROOM_SEED_MAX).toBe(2_147_483_647);
  });
});

describe('normalizeRoomCode (multiplayer-design §1)', () => {
  it.each([
    ['abc234', 'ABC234'],
    [' ab-c2 34 ', 'ABC234'],
    ['\tab\nc2\r34\t', 'ABC234'],
  ])('normalizes %j to %s', (input, expected) => {
    expect(normalizeRoomCode(input)).toBe(expected);
  });

  it.each(['', 'ABC23', 'ABC2345', 'ABCDE0', 'ABCDEO', 'ABCDE1', 'ABCDEI', 'ABC_23', 'ÂBC234'])(
    'rejects %j',
    (input) => {
      expect(normalizeRoomCode(input)).toBeNull();
    },
  );

  it('normalizes six alphabet characters with arbitrary case, whitespace and hyphens', () => {
    const separator = fc
      .array(fc.constantFrom(' ', '\t', '\n', '\r', '\u00a0', '-'), {
        maxLength: 4,
      })
      .map((parts) => parts.join(''));
    const decoratedCharacter = fc.record({
      character: fc.constantFrom(...ALPHABET),
      lowercase: fc.boolean(),
      before: separator,
      after: separator,
    });
    fc.assert(
      fc.property(fc.array(decoratedCharacter, { minLength: 6, maxLength: 6 }), (parts) => {
        const input = parts
          .map(
            ({ character, lowercase, before, after }) =>
              before + (lowercase ? character.toLowerCase() : character) + after,
          )
          .join('');
        expect(normalizeRoomCode(input)).toBe(parts.map((part) => part.character).join(''));
      }),
    );
  });

  it('returns only schema-valid fixed points for arbitrary strings', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          sixBytes.map((bytes) => bytes.map((byte) => ALPHABET[byte % 32]).join('')),
        ),
        (input) => {
          const result = normalizeRoomCode(input);
          if (result !== null) {
            expect(RoomCodeSchema.parse(result)).toBe(result);
            expect(normalizeRoomCode(result)).toBe(result);
          }
        },
      ),
    );
  });
});

describe('generateRoomCode (multiplayer-design §1)', () => {
  it.each<[number[], string]>([
    [[0, 1, 2, 3, 4, 5], 'ABCDEF'],
    [[31, 31, 31, 31, 31, 31], '999999'],
    // Remainders: 0, 31, 31, 0, 8, 16; alphabet characters: A, 9, 9, A, J, S.
    [[32, 63, 255, 0, 8, 16], 'A99AJS'],
  ])('maps bytes %j to %s using modulo 32', (bytes, expected) => {
    const result = generateRoomCode(bytes);
    expect(result).toBe(expected);
    bytes.forEach((byte, i) => {
      expect(result[i]).toBe(ALPHABET[byte % 32]);
    });
  });

  it('uses only the first six of eight elements', () => {
    expect(generateRoomCode([32, 63, 255, 0, 8, 16, 10, 20])).toBe('A99AJS');
    expect(generateRoomCode([32, 63, 255, 0, 8, 16, 10, 20])).toBe(
      generateRoomCode([32, 63, 255, 0, 8, 16]),
    );
  });

  it('accepts Uint8Array', () => {
    expect(generateRoomCode(new Uint8Array([32, 63, 255, 0, 8, 16]))).toBe('A99AJS');
  });

  it.each([{ bytes: [] }, { bytes: [0, 1, 2, 3, 4] }])(
    'rejects fewer than six elements: %j',
    ({ bytes }) => {
      expect(() => generateRoomCode(bytes)).toThrow(RangeError);
    },
  );

  it.each([-1, 256, 1.5, NaN])('rejects invalid byte %s at every used position', (invalid) => {
    for (let i = 0; i < 6; i++) {
      const bytes = [0, 1, 2, 3, 4, 5];
      bytes[i] = invalid;
      expect(() => generateRoomCode(bytes)).toThrow(RangeError);
    }
  });

  it('always generates a schema-valid code that normalizes to itself', () => {
    fc.assert(
      fc.property(sixBytes, (bytes) => {
        const result = generateRoomCode(bytes);
        expect(result).toBe(bytes.map((byte) => ALPHABET[byte % 32]).join(''));
        expect(RoomCodeSchema.parse(result)).toBe(result);
        expect(normalizeRoomCode(result)).toBe(result);
      }),
    );
  });
});

describe('normalizeNickname (multiplayer-design §1)', () => {
  it.each([
    ['Minh', 'Minh'],
    ['  Hà   Giang  ', 'Hà Giang'],
    ['Đặng Thị Ánh', 'Đặng Thị Ánh'],
    ['Hà'.normalize('NFD'), 'Hà'],
    ['a\nb', 'a b'],
    ['a'.repeat(16), 'a'.repeat(16)],
    ['😀'.repeat(16), '😀'.repeat(16)],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeNickname(input)).toBe(expected);
  });

  it.each(['', '   ', 'a'.repeat(17)])('rejects empty or overlong nickname %j', (input) => {
    expect(normalizeNickname(input)).toBeNull();
  });

  it.each(['\u0000', '\u0007', '\u200d', '\ue000', '\u202e'])(
    'rejects a non-whitespace Unicode category C character %j',
    (character) => {
      expect(normalizeNickname(`a${character}b`)).toBeNull();
    },
  );

  it('returns fixed points of 1..16 code points with normalized whitespace', () => {
    const unicodeInput = fc
      .array(
        fc.constantFrom('H', 'a', '\u0300', 'à', 'Đ', '😀', ' ', '\t', '\n', '\u0007', '\u200d'),
        { maxLength: 40 },
      )
      .map((parts) => parts.join(''));
    fc.assert(
      fc.property(fc.oneof(fc.string(), unicodeInput), (input) => {
        const result = normalizeNickname(input);
        if (result !== null) {
          expect(normalizeNickname(result)).toBe(result);
          expect(Array.from(result).length).toBeGreaterThanOrEqual(1);
          expect(Array.from(result).length).toBeLessThanOrEqual(16);
          expect(result.trim()).toBe(result);
          expect(result.includes('  ')).toBe(false);
        }
      }),
    );
  });
});

describe('room schemas (multiplayer-design §1)', () => {
  it('accepts a valid room', () => {
    expect(RoomSchema.parse(validRoom())).toEqual(validRoom());
  });

  it.each([
    { code: 'ABCDEO' },
    { hostId: 'not-a-uuid' },
    { difficultyId: 'hard' },
    { seed: -1 },
    { seed: 2_147_483_648 },
    { seed: 1.5 },
    { status: 'closed' },
    { extra: true },
  ])('rejects invalid or extra room fields %j', (change) => {
    expect(RoomSchema.safeParse({ ...validRoom(), ...change }).success).toBe(false);
  });

  it('accepts presence metadata and strips presence_ref', () => {
    const value = meta(A, 100);
    expect(PresenceMemberSchema.parse({ ...value, presence_ref: 'tab-1' })).toEqual(value);
  });

  it.each([
    { nickname: ' Minh' },
    { nickname: '' },
    { joinedAt: -1 },
    { joinedAt: 1.5 },
    { userId: 'not-a-uuid' },
  ])('rejects invalid presence fields %j', (change) => {
    expect(PresenceMemberSchema.safeParse({ ...meta(A, 100), ...change }).success).toBe(false);
  });
});

describe('lobbyMembers (multiplayer-design §1)', () => {
  it('returns an empty list for empty presence', () => {
    expect(lobbyMembers({}, HOST)).toEqual([]);
  });

  it('puts the host first even when joining later, then sorts by joinedAt', () => {
    expect(
      lobbyMembers({ b: [meta(B, 10)], a: [meta(A, 20)], host: [meta(HOST, 30)] }, HOST),
    ).toEqual([member(HOST, 30), member(B, 10), member(A, 20)]);
  });

  it('breaks joinedAt ties by ascending userId and marks only the host', () => {
    expect(
      lobbyMembers({ b: [meta(B, 10)], host: [meta(HOST, 10)], a: [meta(A, 10)] }, HOST),
    ).toEqual([member(HOST, 10), member(A, 10), member(B, 10)]);
  });

  it('deduplicates two tabs across keys using the earliest meta and its nickname', () => {
    expect(
      lobbyMembers({ tab1: [meta(A, 20, 'Sau')], tab2: [meta(A, 10, 'Trước')] }, HOST),
    ).toEqual([member(A, 10, 'Trước')]);
  });

  it('discards invalid metadata while retaining valid metadata under the same key', () => {
    expect(
      lobbyMembers({ mixed: [null, 42, { userId: A }, meta(A, 1, ' Minh'), meta(B, 20)] }, HOST),
    ).toEqual([member(B, 20)]);
  });

  it('marks nobody as host when the host is absent', () => {
    expect(lobbyMembers({ b: [meta(B, 20)], a: [meta(A, 10)] }, HOST)).toEqual([
      member(A, 10),
      member(B, 20),
    ]);
  });

  it('keeps all twelve members instead of truncating at the room capacity', () => {
    const expected = numberedMembers(12);
    const presence = {
      all: expected
        .map(({ userId, nickname, joinedAt }: LobbyMember) => ({ userId, nickname, joinedAt }))
        .reverse(),
    };
    expect(lobbyMembers(presence, HOST)).toEqual(expected);
  });

  it('does not mutate deeply frozen presence, its arrays or metadata', () => {
    const snapshot = { tabs: [meta(B, 20), meta(A, 10), meta(A, 30, 'Sau')] };
    const presence = Object.freeze({
      tabs: Object.freeze(
        snapshot.tabs.map((value: PresenceMember) => Object.freeze({ ...value })),
      ),
    });
    expect(lobbyMembers(presence, HOST)).toEqual([member(A, 10), member(B, 20)]);
    expect(presence).toEqual(snapshot);
  });

  it('returns unique schema-valid members in host, joinedAt and userId order', () => {
    const validMeta = fc.record({
      userId: fc.constantFrom(HOST, A, B),
      nickname: fc.constantFrom('Minh', 'Hà Giang', '😀'),
      joinedAt: fc.integer({ min: 0, max: 100 }),
    });
    const mixedMeta = fc.oneof(validMeta, fc.constant(null), fc.integer(), fc.constant({}));
    fc.assert(
      fc.property(fc.array(fc.array(mixedMeta, { maxLength: 10 }), { maxLength: 5 }), (tabs) => {
        const presence = Object.fromEntries(tabs.map((values, i) => [`tab-${i}`, values]));
        const result: LobbyMember[] = lobbyMembers(presence, HOST);
        const valid: PresenceMember[] = tabs.flat().flatMap((value) => {
          const parsed = PresenceMemberSchema.safeParse(value);
          return parsed.success ? [parsed.data] : [];
        });
        expect(new Set(result.map((value: LobbyMember) => value.userId)).size).toBe(result.length);
        expect(result.map((value: LobbyMember) => value.userId).sort()).toEqual(
          [...new Set(valid.map((value: PresenceMember) => value.userId))].sort(),
        );
        for (const value of result) {
          const { isHost, ...presenceMember } = value;
          expect(PresenceMemberSchema.parse(presenceMember)).toEqual(presenceMember);
          expect(isHost).toBe(value.userId === HOST);
          expect(value.joinedAt).toBe(
            Math.min(
              ...valid
                .filter((entry: PresenceMember) => entry.userId === value.userId)
                .map((entry: PresenceMember) => entry.joinedAt),
            ),
          );
        }
        const sorted = [...result].sort(
          (left: LobbyMember, right: LobbyMember) =>
            Number(right.userId === HOST) - Number(left.userId === HOST) ||
            left.joinedAt - right.joinedAt ||
            (left.userId < right.userId ? -1 : left.userId > right.userId ? 1 : 0),
        );
        expect(result).toEqual(sorted);
      }),
    );
  });
});

describe('checkJoin priority (multiplayer-design §1)', () => {
  const full = numberedMembers(10);
  const cases: [string, Room | null, readonly LobbyMember[], string, string][] = [
    ['missing room wins even when full', null, full, A, 'notFound'],
    [
      'riding wins even for an existing member',
      { ...validRoom(), status: 'riding' },
      [member(A, 0), ...numberedMembers(9)],
      A,
      'started',
    ],
    [
      'existing member may rejoin a full room',
      validRoom(),
      [member(A, 0), ...numberedMembers(9)],
      A,
      'ok',
    ],
    ['new member cannot join a full room', validRoom(), full, A, 'full'],
    ['nine members leave a free place', validRoom(), numberedMembers(9), A, 'ok'],
    ['empty room accepts a member', validRoom(), [], A, 'ok'],
  ];

  it.each(cases)('%s', (_label, room, members, userId, expected) => {
    expect(checkJoin({ room, members, userId })).toBe(expected);
  });
});
