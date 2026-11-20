import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

type GroupPhotoPhase =
  | { kind: 'idle' }
  | { kind: 'posing'; id: string; openedAtMs: number }
  | { kind: 'countdown'; id: string; startedAtMs: number };

type GroupPhotoEvent = { type: 'open' | 'shoot' | 'cancel'; id: string } | { type: 'tick' };

interface GroupPhotoResult {
  phase: GroupPhotoPhase;
  capture: boolean;
}

interface GroupPhotoModule {
  GROUP_PHOTO_POSING_TIMEOUT_MS: number;
  groupPhotoStep(phase: GroupPhotoPhase, event: GroupPhotoEvent, nowMs: number): GroupPhotoResult;
  groupPhotoPoseLocked(phase: GroupPhotoPhase, ready: boolean): boolean;
  groupPhotoReadyCount(
    memberIds: string[],
    hostId: string,
    readyFor: ReadonlyMap<string, string>,
    sessionId: string,
  ): { ready: number; total: number };
}

// Resolve at runtime so missing exports fail assertions instead of TypeScript imports.
const modulePath = './group-photo.ts';
const mod = (await import(modulePath).catch(() => ({}))) as Partial<GroupPhotoModule>;

function requireFunction<T>(fn: T | undefined): T {
  expect(typeof fn).toBe('function');
  if (fn === undefined) throw new Error('Missing group-photo session function');
  return fn;
}

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const HOST = '33333333-3333-4333-8333-333333333333';
const MEMBER_1 = '44444444-4444-4444-8444-444444444444';
const MEMBER_2 = '55555555-5555-4555-8555-555555555555';
const MEMBER_3 = '66666666-6666-4666-8666-666666666666';
const LEFT_MEMBER = '77777777-7777-4777-8777-777777777777';
const idle: GroupPhotoPhase = { kind: 'idle' };
const posing: GroupPhotoPhase = { kind: 'posing', id: A, openedAtMs: 1000 };
const countdown: GroupPhotoPhase = { kind: 'countdown', id: A, startedAtMs: 1000 };

interface StepCase {
  label: string;
  phase: GroupPhotoPhase;
  event: GroupPhotoEvent;
  nowMs: number;
  expected: GroupPhotoResult;
}

describe('GROUP_PHOTO_POSING_TIMEOUT_MS (group-chat-photo-design §2.2)', () => {
  it('exports a 60000 ms posing timeout', () => {
    expect(mod.GROUP_PHOTO_POSING_TIMEOUT_MS).toBe(60000);
  });
});

describe('groupPhotoStep (group-chat-photo-design §2.2)', () => {
  const cases: StepCase[] = [
    {
      label: 'idle + open(A) starts posing at receipt time',
      phase: idle,
      event: { type: 'open', id: A },
      nowMs: 1000,
      expected: { phase: posing, capture: false },
    },
    {
      label: 'duplicate open(A) preserves openedAtMs',
      phase: posing,
      event: { type: 'open', id: A },
      nowMs: 5000,
      expected: { phase: posing, capture: false },
    },
    {
      label: 'open(B) replaces posing(A)',
      phase: posing,
      event: { type: 'open', id: B },
      nowMs: 5000,
      expected: { phase: { kind: 'posing', id: B, openedAtMs: 5000 }, capture: false },
    },
    {
      label: 'idle + shoot(A) recovers a missed open',
      phase: idle,
      event: { type: 'shoot', id: A },
      nowMs: 2000,
      expected: { phase: { kind: 'countdown', id: A, startedAtMs: 2000 }, capture: false },
    },
    ...([A, B] as const).map((id): StepCase => ({
      label: `posing(A) + shoot(${id}) starts countdown at receipt time`,
      phase: posing,
      event: { type: 'shoot', id },
      nowMs: 5000,
      expected: { phase: { kind: 'countdown', id, startedAtMs: 5000 }, capture: false },
    })),
    {
      label: 'cancel(A) ends posing(A)',
      phase: posing,
      event: { type: 'cancel', id: A },
      nowMs: 5000,
      expected: { phase: idle, capture: false },
    },
    {
      label: 'cancel(B) leaves posing(A) unchanged',
      phase: posing,
      event: { type: 'cancel', id: B },
      nowMs: 5000,
      expected: { phase: posing, capture: false },
    },
    {
      label: 'idle ignores cancel(A)',
      phase: idle,
      event: { type: 'cancel', id: A },
      nowMs: 5000,
      expected: { phase: idle, capture: false },
    },
    ...(['open', 'shoot', 'cancel'] as const).flatMap((type) =>
      [A, B].map((id): StepCase => ({
        label: `countdown ignores ${type}(${id}) even after its deadline until tick`,
        phase: countdown,
        event: { type, id },
        nowMs: 5000,
        expected: { phase: countdown, capture: false },
      })),
    ),
    {
      label: 'posing tick at openedAtMs + 59999 stays posing',
      phase: posing,
      event: { type: 'tick' },
      nowMs: 60999,
      expected: { phase: posing, capture: false },
    },
    {
      label: 'posing tick at openedAtMs + 60000 expires without capture',
      phase: posing,
      event: { type: 'tick' },
      nowMs: 61000,
      expected: { phase: idle, capture: false },
    },
    {
      label: 'countdown tick at 3999 is not finished',
      phase: countdown,
      event: { type: 'tick' },
      nowMs: 3999,
      expected: { phase: countdown, capture: false },
    },
    {
      label: 'countdown tick at 4000 captures',
      phase: countdown,
      event: { type: 'tick' },
      nowMs: 4000,
      expected: { phase: idle, capture: true },
    },
    {
      label: 'idle tick does not capture',
      phase: idle,
      event: { type: 'tick' },
      nowMs: 9000,
      expected: { phase: idle, capture: false },
    },
    ...([posing, countdown] as const).map((phase): StepCase => ({
      label: `clock rollback does not end ${phase.kind}`,
      phase,
      event: { type: 'tick' },
      nowMs: 500,
      expected: { phase, capture: false },
    })),
  ];

  it.each(cases)('$label', ({ phase, event, nowMs, expected }) => {
    const step = requireFunction(mod.groupPhotoStep);
    expect(step(phase, event, nowMs)).toEqual(expected);
  });

  it('captures once, then later ticks stay idle without capturing again', () => {
    const step = requireFunction(mod.groupPhotoStep);
    const captured = step(countdown, { type: 'tick' }, 4000);
    expect(captured).toEqual({ phase: idle, capture: true });
    const next = step(captured.phase, { type: 'tick' }, 4000);
    expect(next).toEqual({ phase: idle, capture: false });
    expect(step(next.phase, { type: 'tick' }, 9000)).toEqual({ phase: idle, capture: false });
  });

  it('clock rollback preserves the original countdown deadline', () => {
    const step = requireFunction(mod.groupPhotoStep);
    const rolledBack = step(countdown, { type: 'tick' }, 500);
    expect(rolledBack).toEqual({ phase: countdown, capture: false });
    expect(step(rolledBack.phase, { type: 'tick' }, 4000)).toEqual({
      phase: idle,
      capture: true,
    });
  });

  it('captures only on countdown → idle and never more often than countdown entries', () => {
    const step = requireFunction(mod.groupPhotoStep);
    const eventArb: fc.Arbitrary<GroupPhotoEvent> = fc.oneof(
      fc.constant<GroupPhotoEvent>({ type: 'tick' }),
      fc.record({ type: fc.constantFrom('open', 'shoot', 'cancel'), id: fc.constantFrom(A, B) }),
    );
    fc.assert(
      fc.property(
        fc.array(fc.record({ event: eventArb, advanceMs: fc.integer({ min: 1, max: 65000 }) }), {
          minLength: 1,
          maxLength: 100,
        }),
        (events) => {
          let phase: GroupPhotoPhase = { kind: 'idle' };
          let nowMs = 1000;
          let captures = 0;
          let countdownEntries = 0;
          for (const { event, advanceMs } of events) {
            nowMs += advanceMs;
            const result = step(phase, event, nowMs);
            if (phase.kind !== 'countdown' && result.phase.kind === 'countdown') {
              countdownEntries += 1;
            }
            if (result.capture) {
              expect(phase.kind).toBe('countdown');
              expect(event.type).toBe('tick');
              expect(result).toEqual({ phase: idle, capture: true });
              captures += 1;
            }
            expect(captures).toBeLessThanOrEqual(countdownEntries);
            phase = result.phase;
          }
        },
      ),
      { seed: 20261120, numRuns: 200 },
    );
  });
});

describe('groupPhotoPoseLocked (group-chat-photo-design §2.2)', () => {
  it.each([
    { phase: idle, ready: true, expected: false },
    { phase: posing, ready: true, expected: true },
    { phase: countdown, ready: true, expected: true },
    { phase: idle, ready: false, expected: false },
    { phase: posing, ready: false, expected: false },
    { phase: countdown, ready: false, expected: false },
  ])('$phase.kind with ready=$ready locks=$expected', ({ phase, ready, expected }) => {
    const locked = requireFunction(mod.groupPhotoPoseLocked);
    expect(locked(phase, ready)).toBe(expected);
  });
});

describe('groupPhotoReadyCount (group-chat-photo-design §2.2)', () => {
  const members = [HOST, MEMBER_1, MEMBER_2, MEMBER_3];

  it('counts only members ready for this session among three guests', () => {
    const count = requireFunction(mod.groupPhotoReadyCount);
    const readyFor = new Map([
      [MEMBER_1, A],
      [MEMBER_2, A],
      [MEMBER_3, B],
    ]);
    expect(count(members, HOST, readyFor, A)).toEqual({ ready: 2, total: 3 });
  });

  it('excludes a ready host from ready and total', () => {
    const count = requireFunction(mod.groupPhotoReadyCount);
    expect(count(members, HOST, new Map([[HOST, A]]), A)).toEqual({ ready: 0, total: 3 });
  });

  it('ignores readiness from a user who has left memberIds', () => {
    const count = requireFunction(mod.groupPhotoReadyCount);
    expect(count(members, HOST, new Map([[LEFT_MEMBER, A]]), A)).toEqual({
      ready: 0,
      total: 3,
    });
  });

  it('reports all three guests in total when nobody is ready', () => {
    const count = requireFunction(mod.groupPhotoReadyCount);
    expect(count(members, HOST, new Map(), A)).toEqual({ ready: 0, total: 3 });
  });

  it('reports zero ready and zero total with only a ready host', () => {
    const count = requireFunction(mod.groupPhotoReadyCount);
    expect(count([HOST], HOST, new Map([[HOST, A]]), A)).toEqual({ ready: 0, total: 0 });
  });
});
