import { z } from 'zod';
import type { RhythmJudgement, RhythmNote } from './rhythm.ts';

export type DuoRole = 0 | 1;

export const DUO_INVITE_TTL_MS = 30_000;
export const DUO_START_TIMEOUT_MS = 5000;
/** Presence hay chớp tắt khi mạng yếu, nên vắng ngắn hơn mức này chưa bị coi là đã rời. */
export const DUO_ABSENT_GRACE_MS = 5000;
/** Cả hai trò đôi đều có 20 nốt, chia đều cho hai vai. */
export const DUO_NOTES_EACH = 10;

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
      /** Giữ lại để gửi bù được khi tin cuối bị rơi. */
      readonly mine: readonly RhythmJudgement[];
      readonly absentSinceMs: number | null;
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

type Playing = Extract<DuoPhase, { kind: 'playing' }>;

const beginRound = (
  { roundId, offer }: { readonly roundId: string; readonly offer: DuoOffer },
  partnerId: string,
  role: DuoRole,
): Playing => ({
  kind: 'playing',
  roundId,
  partnerId,
  role,
  offer,
  theirs: [],
  mine: [],
  absentSinceMs: null,
  partnerLeft: false,
});

const resultsOf = (
  me: string,
  { roundId, partnerId }: Playing,
  judged: readonly RhythmJudgement[],
): DuoMessage => ({ type: 'judged', roundId, from: me, to: partnerId, judged: encode(judged) });

const sameGame = (a: DuoOffer, b: DuoOffer): boolean =>
  a.gameId === b.gameId && a.placeId === b.placeId;

const isFresh = ({ receivedAtMs }: DuoInvite, nowMs: number): boolean =>
  nowMs - receivedAtMs < DUO_INVITE_TTL_MS;

function joinInvite(state: DuoState, invite: DuoInvite, nowMs: number): DuoStep {
  const { roundId, from: hostId, offer } = invite;
  const phase: DuoPhase = { kind: 'joining', roundId, hostId, offer, sentAtMs: nowMs };
  return {
    // Mỗi người mời chỉ giữ một lời mời, nên lọc theo người cũng bỏ luôn lời mời cũ của họ.
    state: { ...state, phase, invites: state.invites.filter(({ from }) => from !== hostId) },
    send: [{ type: 'accept', roundId, from: state.me, to: hostId }],
  };
}

function receiveMessage(state: DuoState, message: DuoMessage, nowMs: number): DuoStep {
  const { phase } = state;
  const alive =
    phase.kind === 'playing' &&
    phase.absentSinceMs !== null &&
    !phase.partnerLeft &&
    message.type !== 'leave' &&
    message.type !== 'invite' &&
    message.to === state.me &&
    message.from === phase.partnerId &&
    message.roundId === phase.roundId;
  // Còn nhận được tin của ván thì bạn vẫn đang chơi, dù presence nói khác.
  return applyMessage(
    alive ? { ...state, phase: { ...phase, absentSinceMs: null } } : state,
    message,
    nowMs,
  );
}

function applyMessage(state: DuoState, message: DuoMessage, nowMs: number): DuoStep {
  if (message.from === state.me) return unchanged(state);
  const { phase } = state;

  switch (message.type) {
    case 'invite': {
      const invite: DuoInvite = {
        roundId: message.roundId,
        from: message.from,
        offer: message.offer,
        receivedAtMs: nowMs,
      };
      // Mời chéo nhau: mã lớn hơn nhường, để cả hai máy tự chọn cùng một ván mà không cần hỏi lại.
      if (
        phase.kind === 'inviting' &&
        sameGame(phase.offer, message.offer) &&
        state.me > message.from
      ) {
        const joined = joinInvite(state, invite, nowMs);
        return {
          state: joined.state,
          send: [
            { type: 'leave', roundId: phase.roundId, from: state.me, to: null },
            ...joined.send,
          ],
        };
      }
      const same = state.invites.some(
        ({ roundId, from }) => roundId === message.roundId && from === message.from,
      );
      if (same) return unchanged(state);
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
        const playing = beginRound(phase, message.from, 0);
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
      const playing = beginRound(phase, phase.hostId, 1);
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
  const send: DuoMessage[] = [];
  if (phase.kind !== 'playing' || !phase.partnerLeft) {
    // Kết quả đi trước lời chào: tin cuối có thể đã rơi, mà sau lời chào thì không gửi bù được nữa.
    if (phase.kind === 'playing' && phase.mine.length > 0)
      send.push(resultsOf(me, phase, phase.mine));
    send.push({ type: 'leave', roundId: phase.roundId, from: me, to });
  }
  return { state: { ...state, phase: IDLE }, send };
}

function applyMembers(state: DuoState, ids: readonly string[], nowMs: number): DuoStep {
  const present = new Set(ids);
  const invites = state.invites.filter(({ from }) => present.has(from));
  const { phase } = state;
  let nextPhase = phase;
  if (phase.kind === 'joining' && !present.has(phase.hostId)) nextPhase = IDLE;
  else if (phase.kind === 'playing' && !phase.partnerLeft) {
    const absentSinceMs = present.has(phase.partnerId) ? null : (phase.absentSinceMs ?? nowMs);
    if (absentSinceMs !== phase.absentSinceMs) nextPhase = { ...phase, absentSinceMs };
  }
  if (nextPhase === phase && invites.length === state.invites.length) return unchanged(state);
  return { state: { ...state, phase: nextPhase, invites }, send: [] };
}

function applyTick(state: DuoState, nowMs: number): DuoStep {
  const invites = state.invites.filter((invite) => isFresh(invite, nowMs));
  const { phase, me } = state;
  let nextPhase = phase;
  const send: DuoMessage[] = [];
  if (phase.kind === 'inviting' && nowMs - phase.sentAtMs >= DUO_INVITE_TTL_MS) {
    nextPhase = IDLE;
    send.push({ type: 'leave', roundId: phase.roundId, from: me, to: null });
  } else if (phase.kind === 'joining') {
    const { roundId, hostId } = phase;
    const late = nowMs - phase.sentAtMs >= DUO_START_TIMEOUT_MS;
    if (late) nextPhase = IDLE;
    // Chưa quá hạn thì xin lại: tin accept hoặc start có thể đã rơi, và chủ ván trả lời lại được.
    send.push({ type: late ? 'leave' : 'accept', roundId, from: me, to: hostId });
  } else if (phase.kind === 'playing' && !phase.partnerLeft) {
    if (phase.absentSinceMs !== null && nowMs - phase.absentSinceMs >= DUO_ABSENT_GRACE_MS) {
      nextPhase = { ...phase, partnerLeft: true };
    } else if (phase.mine.length >= DUO_NOTES_EACH) {
      // Chưa đánh xong thì tin sau tự bù tin trước; chỉ tin cuối cùng là không còn gì bù.
      send.push(resultsOf(me, phase, phase.mine));
    }
  }
  if (nextPhase === phase && invites.length === state.invites.length) return { state, send };
  return { state: { ...state, phase: nextPhase, invites }, send };
}

export function stepDuo(state: DuoState, event: DuoEvent, nowMs: number): DuoStep {
  if (!Number.isFinite(nowMs)) throw new RangeError('nowMs phải là số hữu hạn');
  const { phase, me } = state;
  switch (event.type) {
    case 'invite': {
      if (phase.kind !== 'idle') return unchanged(state);
      const waiting = state.invites
        .filter((invite) => isFresh(invite, nowMs) && sameGame(invite.offer, event.offer))
        .at(-1);
      // Bạn đã rủ đúng trò này rồi: vào luôn ván đó thay vì mở ván thứ hai rồi chờ nhau.
      if (waiting) return joinInvite(state, waiting, nowMs);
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
      if (phase.kind !== 'idle' || !invite || !isFresh(invite, nowMs)) {
        return unchanged(state);
      }
      return joinInvite(state, invite, nowMs);
    }
    case 'leave':
      return leaveLocally(state);
    case 'judged': {
      if (phase.kind !== 'playing' || phase.partnerLeft) return unchanged(state);
      const { judged } = event;
      const grown = judged.length > phase.mine.length;
      return {
        state: grown ? { ...state, phase: { ...phase, mine: judged } } : state,
        send: [resultsOf(me, phase, judged)],
      };
    }
    case 'receive':
      return receiveMessage(state, event.message, nowMs);
    case 'members':
      return applyMembers(state, event.ids, nowMs);
    case 'tick':
      return applyTick(state, nowMs);
  }
}
