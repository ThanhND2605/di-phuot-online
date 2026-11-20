import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

interface Schema<T> {
  parse(input: unknown): T;
  safeParse(input: unknown): { success: boolean };
}

interface JoinInput {
  selfUserId: string;
  hostId: string;
  senderId: string;
  selfDistM: number;
  hostDistM: number | undefined;
  busy: boolean;
}

interface GroupPhotoModule {
  GROUP_PHOTO_RADIUS_M: number;
  GROUP_PHOTO_COUNTDOWN_MS: number;
  GROUP_PHOTO_COOLDOWN_MS: number;
  POSE_REPEAT_MS: number;
  GroupPhotoSchema: Schema<{ id: string; userId: string; action: 'open' | 'shoot' | 'cancel' }>;
  PoseSignalSchema: Schema<{ userId: string; poseId: string | null; readyFor: string | null }>;
  groupPhotoJoin(input: JoinInput): 'join' | 'notHost' | 'busy' | 'tooFar';
  countdownSeconds(startedAtMs: number, nowMs: number): number;
}

// Resolve at runtime so the absent implementation produces assertions, not TS import errors.
const modulePath = './group-photo.ts';
const mod = (await import(modulePath).catch(() => ({}))) as Partial<GroupPhotoModule>;

function requireFunction<T>(fn: T | undefined): T {
  expect(typeof fn).toBe('function');
  if (fn === undefined) throw new Error('Missing group-photo function');
  return fn;
}

function requireSchema<T>(schema: Schema<T> | undefined): Schema<T> {
  requireFunction(schema?.safeParse);
  requireFunction(schema?.parse);
  if (schema === undefined) throw new Error('Missing group-photo schema');
  return schema;
}

const SELF = '11111111-1111-4111-8111-111111111111';
const HOST = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const ID = '44444444-4444-4444-8444-444444444444';
const photo = { id: ID, userId: HOST, action: 'open' as const };
const pose = { userId: SELF, poseId: 'vay-tay', readyFor: ID };

function joinInput(patch: Partial<JoinInput> = {}): JoinInput {
  return {
    selfUserId: SELF,
    hostId: HOST,
    senderId: HOST,
    selfDistM: 100,
    hostDistM: 100,
    busy: false,
    ...patch,
  };
}

describe('group photo constants (group-chat-photo-design §2.2)', () => {
  it.each([
    ['GROUP_PHOTO_RADIUS_M', 60],
    ['GROUP_PHOTO_COUNTDOWN_MS', 3000],
    ['GROUP_PHOTO_COOLDOWN_MS', 10000],
    ['POSE_REPEAT_MS', 3000],
  ] as const)('exports %s = %s', (name, expected) => {
    expect(mod[name]).toBe(expected);
  });
});

describe('GroupPhotoSchema (group-chat-photo-design §2.2)', () => {
  it.each(['open', 'shoot', 'cancel'] as const)('accepts action %s', (action) => {
    const schema = requireSchema(mod.GroupPhotoSchema);
    const input = { ...photo, action };
    expect(schema.parse(input)).toEqual(input);
  });

  it.each([
    ['missing action', { id: ID, userId: HOST }],
    ['unknown action', { ...photo, action: 'start' }],
    ['missing id', { userId: HOST, action: 'open' }],
    ['missing userId', { id: ID, action: 'open' }],
    ['extra field', { ...photo, atMs: 1000 }],
    ['invalid id', { ...photo, id: 'not-a-uuid' }],
    ['invalid userId', { ...photo, userId: 'not-a-uuid' }],
  ])('rejects %s', (_label, input) => {
    const schema = requireSchema(mod.GroupPhotoSchema);
    expect(schema.safeParse(input).success).toBe(false);
  });
});

describe('PoseSignalSchema (group-chat-photo-design §2.2)', () => {
  it.each([
    { poseId: 'vay-tay', readyFor: ID },
    { poseId: 'vay-tay', readyFor: null },
    { poseId: null, readyFor: ID },
    { poseId: null, readyFor: null },
  ])('accepts poseId=$poseId, readyFor=$readyFor', ({ poseId, readyFor }) => {
    const schema = requireSchema(mod.PoseSignalSchema);
    const input = { ...pose, poseId, readyFor };
    expect(schema.parse(input)).toEqual(input);
  });

  it.each([
    ['missing readyFor', { userId: SELF, poseId: 'vay-tay' }],
    ['invalid readyFor', { ...pose, readyFor: 'not-a-uuid' }],
    ['uppercase and spaces', { ...pose, poseId: 'Vay Tay' }],
    ['uppercase poseId', { ...pose, poseId: 'VAY-TAY' }],
    ['spaces in poseId', { ...pose, poseId: 'vay tay' }],
    ['empty poseId', { ...pose, poseId: '' }],
    ['missing poseId', { userId: SELF, readyFor: ID }],
    ['extra field', { ...pose, atMs: 1000 }],
    ['missing userId', { poseId: 'vay-tay', readyFor: ID }],
    ['invalid userId', { ...pose, userId: 'not-a-uuid' }],
  ])('rejects %s', (_label, input) => {
    const schema = requireSchema(mod.PoseSignalSchema);
    expect(schema.safeParse(input).success).toBe(false);
  });
});

describe('groupPhotoJoin, in priority order (group-chat-photo-design §2.2)', () => {
  it.each([
    {
      label: 'non-host sender precedes busy and distance',
      patch: { senderId: OTHER, busy: true, hostDistM: 1000 },
      expected: 'notHost',
    },
    {
      label: 'non-host sender precedes being host myself',
      patch: { selfUserId: HOST, senderId: OTHER, busy: true },
      expected: 'notHost',
    },
    { label: 'busy precedes distance', patch: { busy: true, hostDistM: 1000 }, expected: 'busy' },
    {
      label: 'busy precedes being host myself',
      patch: { selfUserId: HOST, busy: true, hostDistM: undefined },
      expected: 'busy',
    },
    {
      label: 'host joins without a host position',
      patch: { selfUserId: HOST, hostDistM: undefined },
      expected: 'join',
    },
    {
      label: 'guest without host position is too far',
      patch: { hostDistM: undefined },
      expected: 'tooFar',
    },
    { label: 'exactly 60 m is in range', patch: { hostDistM: 160 }, expected: 'join' },
    { label: '60.01 m is out of range', patch: { hostDistM: 160.01 }, expected: 'tooFar' },
    { label: 'host 30 m behind is in range', patch: { hostDistM: 70 }, expected: 'join' },
    { label: 'host exactly 60 m behind is in range', patch: { hostDistM: 40 }, expected: 'join' },
    {
      label: 'host 60.01 m behind is out of range',
      patch: { hostDistM: 39.99 },
      expected: 'tooFar',
    },
  ])('$label', ({ patch, expected }) => {
    const join = requireFunction(mod.groupPhotoJoin);
    expect(join(joinInput(patch))).toBe(expected);
  });

  it('joins for every generated gap within 60 m in either direction when the host sends and I am free', () => {
    const join = requireFunction(mod.groupPhotoJoin);
    fc.assert(
      fc.property(
        fc.integer({ min: 60, max: 1_000_000 }),
        fc.double({ min: -60, max: 60, noNaN: true, noDefaultInfinity: true }),
        (hostDistM, gap) => {
          expect(join(joinInput({ hostDistM, selfDistM: hostDistM + gap }))).toBe('join');
        },
      ),
      { seed: 20261119, numRuns: 200 },
    );
  });
});

describe('countdownSeconds (group-chat-photo-design §2.2)', () => {
  it.each([
    [1000, 3],
    [1001, 3],
    [2000, 2],
    [2001, 2],
    [3999, 1],
    [4000, 0],
    [9000, 0],
    [500, 3],
  ])('started at 1000, now %s gives %s', (now, expected) => {
    const countdown = requireFunction(mod.countdownSeconds);
    expect(countdown(1000, now)).toBe(expected);
  });

  it('stays in {0, 1, 2, 3} and never increases as now advances, including clock rollback', () => {
    const countdown = requireFunction(mod.countdownSeconds);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.array(fc.integer({ min: -10000, max: 10000 }), { minLength: 2, maxLength: 50 }),
        (startedAt, offsets) => {
          const times = offsets.map((offset) => startedAt + offset).sort((a, b) => a - b);
          let previous = 3;
          for (const now of times) {
            const seconds = countdown(startedAt, now);
            expect([0, 1, 2, 3]).toContain(seconds);
            expect(seconds).toBeLessThanOrEqual(previous);
            previous = seconds;
          }
        },
      ),
      { seed: 20261119, numRuns: 200 },
    );
  });
});
