import { z } from 'zod';
import type { RhythmJudgement, RhythmNote } from './rhythm.ts';

export type DuoRole = 0 | 1;

export const DUO_INVITE_TTL_MS = 30_000;
export const DUO_START_TIMEOUT_MS = 5000;

/** Chia nốt theo chỉ số gốc để hai máy tự suy ra cùng một cách mà không cần trao đổi thêm. */
export function duoNotes(notes: readonly RhythmNote[], role: DuoRole): readonly RhythmNote[] {
  return notes.filter((_, index) => index % 2 === role);
}

export function mergeDuo(options: {
  total: number;
  role: DuoRole;
  mine: readonly RhythmJudgement[];
  theirs: readonly RhythmJudgement[];
}): readonly (RhythmJudgement | null)[] {
  const { total, role, mine, theirs } = options;
  const merged: (RhythmJudgement | null)[] = Array.from({ length: total }, () => null);
  const place = (half: readonly RhythmJudgement[], parity: number) => {
    half.forEach((judgement, k) => {
      const index = 2 * k + parity;
      if (index < total) merged[index] = judgement;
    });
  };
  place(mine, role);
  place(theirs, 1 - role);
  return merged;
}

/** Nốt chưa biết kết quả tính là trượt để hai bên không bao giờ lệch điểm theo hướng có lợi. */
export function duoJudged(merged: readonly (RhythmJudgement | null)[]): readonly RhythmJudgement[] {
  return merged.map((judgement) => judgement ?? 'miss');
}

const OfferSchema = z.strictObject({
  gameId: z.enum(['pound-cake', 'shuttlecock']),
  placeId: z.string().min(1).max(100),
  easy: z.boolean(),
  seed: z.number().int().min(0).max(0xffff_ffff),
});

export type DuoOffer = z.infer<typeof OfferSchema>;

export const DuoMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('invite'),
    roundId: z.uuid(),
    from: z.uuid(),
    offer: OfferSchema,
  }),
  z.strictObject({ type: z.literal('accept'), roundId: z.uuid(), from: z.uuid(), to: z.uuid() }),
  z.strictObject({ type: z.literal('start'), roundId: z.uuid(), from: z.uuid(), to: z.uuid() }),
  z.strictObject({
    type: z.literal('judged'),
    roundId: z.uuid(),
    from: z.uuid(),
    to: z.uuid(),
    judged: z.string().regex(/^[hm]{0,10}$/),
  }),
  z.strictObject({
    type: z.literal('leave'),
    roundId: z.uuid(),
    from: z.uuid(),
    to: z.uuid().nullable(),
  }),
]);

export type DuoMessage = z.infer<typeof DuoMessageSchema>;

export interface DuoInvite {
  readonly roundId: string;
  readonly from: string;
  readonly offer: DuoOffer;
  readonly receivedAtMs: number;
}

export type DuoPhase =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'inviting';
      readonly roundId: string;
      readonly offer: DuoOffer;
      readonly sentAtMs: number;
    }
  | {
      readonly kind: 'joining';
      readonly roundId: string;
      readonly hostId: string;
      readonly offer: DuoOffer;
      readonly sentAtMs: number;
    }
  | {
      readonly kind: 'playing';
      readonly roundId: string;
      readonly partnerId: string;
      readonly role: DuoRole;
      readonly offer: DuoOffer;
      readonly theirs: readonly RhythmJudgement[];
      readonly partnerLeft: boolean;
    };

export interface DuoState {
  readonly me: string;
  readonly phase: DuoPhase;
  readonly invites: readonly DuoInvite[];
}

export type DuoEvent =
  | { readonly type: 'invite'; readonly roundId: string; readonly offer: DuoOffer }
  | { readonly type: 'accept'; readonly roundId: string }
  | { readonly type: 'leave' }
  | { readonly type: 'judged'; readonly judged: readonly RhythmJudgement[] }
  | { readonly type: 'receive'; readonly message: DuoMessage }
  | { readonly type: 'members'; readonly ids: readonly string[] }
  | { readonly type: 'tick' };

export interface DuoStep {
  readonly state: DuoState;
  readonly send: readonly DuoMessage[];
}

const IDLE: DuoPhase = { kind: 'idle' };

export function createDuo(me: string): DuoState {
  return { me, phase: IDLE, invites: [] };
}

const unchanged = (state: DuoState): DuoStep => ({ state, send: [] });

const encode = (judged: readonly RhythmJudgement[]): string =>
  judged.map((judgement) => (judgement === 'hit' ? 'h' : 'm')).join('');

const decode = (text: string): readonly RhythmJudgement[] =>
  [...text].map((mark): RhythmJudgement => (mark === 'h' ? 'hit' : 'miss'));

/** Chuỗi mới phải dài hơn và giữ nguyên phần cũ, nên tin tới trễ hay lặp không ghi đè được. */
function extendsKnown(
  known: readonly RhythmJudgement[],
  next: readonly RhythmJudgement[],
): boolean {
  return next.length > known.length && known.every((judgement, i) => next[i] === judgement);
}

function receiveMessage(state: DuoState, message: DuoMessage, nowMs: number): DuoStep {
  if (message.from === state.me) return unchanged(state);
  const { phase } = state;

  switch (message.type) {
    case 'invite': {
      const same = state.invites.some(
        ({ roundId, from }) => roundId === message.roundId && from === message.from,
      );
      if (same) return unchanged(state);
      const invite: DuoInvite = {
        roundId: message.roundId,
        from: message.from,
        offer: message.offer,
        receivedAtMs: nowMs,
      };
      const others = state.invites.filter(({ from }) => from !== message.from);
      return { state: { ...state, invites: [...others, invite] }, send: [] };
    }
    case 'accept': {
      if (message.to !== state.me || phase.kind === 'idle' || phase.roundId !== message.roundId) {
        return unchanged(state);
      }
      const reply: DuoMessage = {
        type: 'start',
        roundId: message.roundId,
        from: state.me,
        to: message.from,
      };
      if (phase.kind === 'inviting') {
        const playing: DuoPhase = {
          kind: 'playing',
          roundId: phase.roundId,
          partnerId: message.from,
          role: 0,
          offer: phase.offer,
          theirs: [],
          partnerLeft: false,
        };
        return { state: { ...state, phase: playing }, send: [reply] };
      }
      if (phase.kind === 'playing' && phase.role === 0) {
        if (phase.partnerId === message.from) return { state, send: [reply] };
        // Người thứ hai tới muộn: báo riêng để máy họ thôi chờ, vòng đang chơi không bị đụng tới.
        return { state, send: [{ ...reply, type: 'leave' }] };
      }
      return unchanged(state);
    }
    case 'start': {
      if (
        message.to !== state.me ||
        phase.kind !== 'joining' ||
        phase.roundId !== message.roundId ||
        phase.hostId !== message.from
      ) {
        return unchanged(state);
      }
      const playing: DuoPhase = {
        kind: 'playing',
        roundId: phase.roundId,
        partnerId: phase.hostId,
        role: 1,
        offer: phase.offer,
        theirs: [],
        partnerLeft: false,
      };
      return { state: { ...state, phase: playing }, send: [] };
    }
    case 'judged': {
      if (
        phase.kind !== 'playing' ||
        message.to !== state.me ||
        message.roundId !== phase.roundId ||
        message.from !== phase.partnerId
      ) {
        return unchanged(state);
      }
      const next = decode(message.judged);
      if (!extendsKnown(phase.theirs, next)) return unchanged(state);
      return { state: { ...state, phase: { ...phase, theirs: next } }, send: [] };
    }
    case 'leave': {
      if (message.to !== null && message.to !== state.me) return unchanged(state);
      const invites = state.invites.filter(
        ({ roundId, from }) => !(roundId === message.roundId && from === message.from),
      );
      let nextPhase = phase;
      if (
        phase.kind === 'joining' &&
        phase.roundId === message.roundId &&
        phase.hostId === message.from
      ) {
        nextPhase = IDLE;
      } else if (
        phase.kind === 'playing' &&
        !phase.partnerLeft &&
        phase.roundId === message.roundId &&
        phase.partnerId === message.from
      ) {
        nextPhase = { ...phase, partnerLeft: true };
      }
      if (nextPhase === phase && invites.length === state.invites.length) return unchanged(state);
      return { state: { ...state, phase: nextPhase, invites }, send: [] };
    }
  }
}

function leaveLocally(state: DuoState): DuoStep {
  const { phase, me } = state;
  if (phase.kind === 'idle') return unchanged(state);
  const to =
    phase.kind === 'inviting' ? null : phase.kind === 'joining' ? phase.hostId : phase.partnerId;
  const silent = phase.kind === 'playing' && phase.partnerLeft;
  const send: DuoMessage[] = silent
    ? []
    : [{ type: 'leave', roundId: phase.roundId, from: me, to }];
  return { state: { ...state, phase: IDLE }, send };
}

function applyMembers(state: DuoState, ids: readonly string[]): DuoStep {
  const present = new Set(ids);
  const invites = state.invites.filter(({ from }) => present.has(from));
  const { phase } = state;
  let nextPhase = phase;
  if (phase.kind === 'joining' && !present.has(phase.hostId)) nextPhase = IDLE;
  else if (phase.kind === 'playing' && !phase.partnerLeft && !present.has(phase.partnerId)) {
    nextPhase = { ...phase, partnerLeft: true };
  }
  if (nextPhase === phase && invites.length === state.invites.length) return unchanged(state);
  return { state: { ...state, phase: nextPhase, invites }, send: [] };
}

function applyTick(state: DuoState, nowMs: number): DuoStep {
  const invites = state.invites.filter(
    ({ receivedAtMs }) => nowMs - receivedAtMs < DUO_INVITE_TTL_MS,
  );
  const { phase, me } = state;
  let nextPhase = phase;
  const send: DuoMessage[] = [];
  if (phase.kind === 'inviting' && nowMs - phase.sentAtMs >= DUO_INVITE_TTL_MS) {
    nextPhase = IDLE;
    send.push({ type: 'leave', roundId: phase.roundId, from: me, to: null });
  } else if (phase.kind === 'joining' && nowMs - phase.sentAtMs >= DUO_START_TIMEOUT_MS) {
    nextPhase = IDLE;
    send.push({ type: 'leave', roundId: phase.roundId, from: me, to: phase.hostId });
  }
  if (nextPhase === phase && invites.length === state.invites.length) return unchanged(state);
  return { state: { ...state, phase: nextPhase, invites }, send };
}

export function stepDuo(state: DuoState, event: DuoEvent, nowMs: number): DuoStep {
  if (!Number.isFinite(nowMs)) throw new RangeError('nowMs phải là số hữu hạn');
  const { phase, me } = state;
  switch (event.type) {
    case 'invite': {
      if (phase.kind !== 'idle') return unchanged(state);
      const next: DuoPhase = {
        kind: 'inviting',
        roundId: event.roundId,
        offer: event.offer,
        sentAtMs: nowMs,
      };
      const message: DuoMessage = {
        type: 'invite',
        roundId: event.roundId,
        from: me,
        offer: event.offer,
      };
      return { state: { ...state, phase: next }, send: [message] };
    }
    case 'accept': {
      const invite = state.invites.find(({ roundId }) => roundId === event.roundId);
      if (phase.kind !== 'idle' || !invite || nowMs - invite.receivedAtMs >= DUO_INVITE_TTL_MS) {
        return unchanged(state);
      }
      const next: DuoPhase = {
        kind: 'joining',
        roundId: invite.roundId,
        hostId: invite.from,
        offer: invite.offer,
        sentAtMs: nowMs,
      };
      const invites = state.invites.filter((other) => other !== invite);
      const message: DuoMessage = {
        type: 'accept',
        roundId: invite.roundId,
        from: me,
        to: invite.from,
      };
      return { state: { ...state, phase: next, invites }, send: [message] };
    }
    case 'leave':
      return leaveLocally(state);
    case 'judged': {
      if (phase.kind !== 'playing' || phase.partnerLeft) return unchanged(state);
      const message: DuoMessage = {
        type: 'judged',
        roundId: phase.roundId,
        from: me,
        to: phase.partnerId,
        judged: encode(event.judged),
      };
      return { state, send: [message] };
    }
    case 'receive':
      return receiveMessage(state, event.message, nowMs);
    case 'members':
      return applyMembers(state, event.ids);
    case 'tick':
      return applyTick(state, nowMs);
  }
}
