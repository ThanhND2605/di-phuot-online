import { z } from 'zod';
import { SimStateSchema, type TandemSave } from '../save/schema.ts';
import { canSwap, canDismount, canBoard, type BikeShare, type TandemRole } from './tandem.ts';

export const TANDEM_HANDOVER_GRACE_MS = 2000;

export const TANDEM_PROTOCOL = {
  requestTtlMs: 30000,
  driverTimeoutMs: 10000,
  bikeStateMinIntervalMs: 1000,
  bikeStateHeartbeatMs: 5000,
  bikeStateFuelDeltaL: 0.05,
} as const;
export const TANDEM_EMOTES = ['wave', 'cheer', 'heart', 'laugh'] as const;
export const TANDEM_DIRECTIONS = ['left', 'straight', 'right'] as const;
const id = z.string().min(1).max(64);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const epoch = z.number().int().nonnegative();
// Reuse the persisted simulation's exact bike limits and fault vocabulary.
export const BikeShareSchema = SimStateSchema.pick({ fuelL: true, bike: true, faults: true });
export const TandemPositionSchema = z
  .object({
    segmentId: slug,
    distM: z.number().finite().nonnegative(),
    dir: z.union([z.literal(1), z.literal(-1)]),
    lateralM: z.number().finite(),
  })
  .strict();
export type TandemPosition = z.infer<typeof TandemPositionSchema>;
const common = { v: z.literal(1), id, from: z.uuid() };
const directed = { ...common, to: z.uuid() };
const reply = { replyTo: id, accept: z.boolean() };
export const TandemMessageSchema = z.discriminatedUnion('type', [
  z
    .object({ ...directed, type: z.literal('invite'), driverId: z.uuid() })
    .strict()
    .refine((m) => m.driverId === m.from || m.driverId === m.to, 'Driver must belong to pair'),
  z.object({ ...directed, type: z.literal('invite-reply'), ...reply }).strict(),
  z.object({ ...directed, type: z.literal('unpair') }).strict(),
  z.object({ ...directed, type: z.literal('bike-choice'), bikeId: slug }).strict(),
  z.object({ ...directed, type: z.literal('swap-request') }).strict(),
  z.object({ ...directed, type: z.literal('swap-reply'), ...reply }).strict(),
  z
    .object({
      ...directed,
      type: z.literal('handover'),
      epoch,
      share: BikeShareSchema,
      bikeId: slug.optional(),
      pos: TandemPositionSchema,
    })
    .strict(),
  z
    .object({
      ...directed,
      type: z.literal('dismount'),
      epoch,
      share: BikeShareSchema.optional(),
      pos: TandemPositionSchema.optional(),
    })
    .strict()
    .refine(
      (m) => (m.share === undefined) === (m.pos === undefined),
      'Bike and position must be paired',
    ),
  z.object({ ...directed, type: z.literal('board-offer') }).strict(),
  z.object({ ...directed, type: z.literal('board-reply'), ...reply }).strict(),
  z.object({ ...directed, type: z.literal('direction'), dir: z.enum(TANDEM_DIRECTIONS) }).strict(),
  z.object({ ...common, type: z.literal('emote'), emote: z.enum(TANDEM_EMOTES) }).strict(),
  z
    .object({
      ...directed,
      type: z.literal('bike-state'),
      epoch,
      share: BikeShareSchema,
      bikeId: slug.optional(),
    })
    .strict(),
]);
export type TandemMessage = z.infer<typeof TandemMessageSchema>;
export function parseTandemMessage(data: unknown): TandemMessage | null {
  const parsed = TandemMessageSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
export type TandemState =
  | { kind: 'solo'; status: 'riding' | 'rented' }
  | { kind: 'stranded'; status: 'walking' | 'waiting-support' | 'support-ride' }
  | {
      kind: 'paired';
      partnerId: string;
      role: TandemRole;
      epoch: number;
      partnerConnected: boolean;
      partnerLastSeenMs: number;
      handoverAtMs?: number;
    };
export interface TandemPending {
  type: 'invite' | 'swap' | 'board';
  id: string;
  peerId: string;
  atMs: number;
  driverId?: string;
}
export interface TandemSession {
  me: string;
  state: TandemState;
  outgoing: TandemPending | null;
  incoming: TandemPending | null;
}
export interface TandemCtx {
  bikeId?: string;
  nowMs: number;
  phase: 'lobby' | 'riding';
  speedMps: number;
  busy: boolean;
  share: BikeShare | null;
  pos: TandemPosition | null;
}
export type TandemAction =
  | { type: 'invite'; to: string; driverId: string; id: string }
  | { type: 'reply'; accept: boolean; id: string }
  | { type: 'unpair' | 'request-swap' | 'dismount'; id: string }
  | { type: 'offer-board'; to: string; id: string; distanceM: number; peerBusy: boolean }
  | { type: 'call-support' | 'support-arrived' | 'rent' | 'tick' | 'partner-seen' }
  | { type: 'receive'; message: TandemMessage }
  | { type: 'partner-state'; passengerId?: string; tandemEpoch?: number }
  | { type: 'partner-driving'; epoch: number }
  | { type: 'direction'; dir: (typeof TANDEM_DIRECTIONS)[number]; id: string }
  | { type: 'emote'; emote: (typeof TANDEM_EMOTES)[number]; id: string };
export type TandemEffect =
  | { type: 'paired'; partnerId: string; role: TandemRole }
  | { type: 'unpaired' | 'stranded' }
  | { type: 'become-driver'; share: BikeShare | null; pos: TandemPosition | null; bikeId?: string }
  | { type: 'become-passenger'; driverId: string }
  | { type: 'request'; kind: TandemPending['type']; from: string }
  | { type: 'declined'; kind: TandemPending['type'] }
  | { type: 'direction'; dir: string; from: string }
  | { type: 'emote'; emote: string; from: string }
  | { type: 'bike-state'; share: BikeShare; bikeId?: string };
export interface TandemResult {
  session: TandemSession;
  send: TandemMessage[];
  effects: TandemEffect[];
}
export function createTandemSession(me: string): TandemSession {
  return { me, state: { kind: 'solo', status: 'riding' }, incoming: null, outgoing: null };
}
// Derived IDs remain bounded even when the triggering message uses all 64 characters.
function derivedId(source: string, suffix: string): string {
  return `${source.slice(0, 63 - suffix.length)}-${suffix}`;
}
export function reduceTandem(
  session: TandemSession,
  action: TandemAction,
  ctx: TandemCtx,
): TandemResult {
  const { state, me } = session;
  const result: TandemResult = { session, send: [], effects: [] };
  const update = (patch: Partial<TandemSession>) => {
    result.session = { ...result.session, ...patch };
  };
  const envelope = (id: string, to: string) => ({ v: 1 as const, id, from: me, to });
  const expired = (p: TandemPending) => ctx.nowMs - p.atMs > TANDEM_PROTOCOL.requestTtlMs;
  const swapSafe = () =>
    state.kind === 'paired' && canSwap({ ...ctx, partnerConnected: state.partnerConnected });
  const pair = (p: TandemPending, role: TandemRole) => {
    update({
      state: {
        kind: 'paired',
        partnerId: p.peerId,
        role,
        epoch: 0,
        partnerConnected: true,
        partnerLastSeenMs: ctx.nowMs,
      },
      incoming: null,
      outgoing: null,
    });
    result.effects.push({ type: 'paired', partnerId: p.peerId, role });
    if (role === 'passenger') result.effects.push({ type: 'become-passenger', driverId: p.peerId });
  };
  const handover = (source: string) => {
    if (
      state.kind !== 'paired' ||
      state.role !== 'driver' ||
      ctx.share === null ||
      ctx.pos === null
    )
      return;
    // Relinquish before delivery: the receiver alone promotes after the packet arrives.
    // Incrementing epoch makes delayed handovers from previous swaps harmless.
    update({
      state: { ...state, role: 'passenger', epoch: state.epoch + 1, handoverAtMs: ctx.nowMs },
      incoming: null,
      outgoing: null,
    });
    result.send.push({
      ...envelope(derivedId(source, 'handover'), state.partnerId),
      type: 'handover',
      epoch: state.epoch + 1,
      share: ctx.share,
      pos: ctx.pos,
      ...(ctx.bikeId === undefined ? {} : { bikeId: ctx.bikeId }),
    });
    result.effects.push({ type: 'become-passenger', driverId: state.partnerId });
  };
  const consent = (p: TandemPending) => {
    if (p.type === 'swap')
      return (
        swapSafe() &&
        (state.kind !== 'paired' ||
          state.role !== 'driver' ||
          (ctx.share !== null && ctx.pos !== null))
      );
    if (p.type === 'invite') return ctx.phase === 'lobby' && state.kind === 'solo';
    return state.kind === 'solo' || (state.kind === 'stranded' && state.status !== 'support-ride');
  };
  const accepted = (p: TandemPending, incoming: boolean) => {
    if (p.type === 'swap') handover(p.id);
    else
      pair(
        p,
        p.type === 'board'
          ? incoming
            ? 'passenger'
            : 'driver'
          : p.driverId === me
            ? 'driver'
            : 'passenger',
      );
  };
  const request = (
    type: TandemPending['type'],
    id: string,
    peerId: string,
    incoming: boolean,
    driverId?: string,
  ) => {
    const p: TandemPending = {
      type,
      id,
      peerId,
      atMs: ctx.nowMs,
      ...(driverId === undefined ? {} : { driverId }),
    };
    update(incoming ? { incoming: p } : { outgoing: p });
    if (incoming) result.effects.push({ type: 'request', kind: type, from: peerId });
  };
  switch (action.type) {
    case 'invite':
      if (
        ctx.phase !== 'lobby' ||
        state.kind !== 'solo' ||
        session.outgoing !== null ||
        action.to === me ||
        ![me, action.to].includes(action.driverId)
      )
        return result;
      request('invite', action.id, action.to, false, action.driverId);
      result.send.push({
        ...envelope(action.id, action.to),
        type: 'invite',
        driverId: action.driverId,
      });
      break;
    case 'reply': {
      const p = session.incoming;
      if (p === null || expired(p) || (action.accept && !consent(p))) return result;
      update({ incoming: null });
      result.send.push({
        ...envelope(action.id, p.peerId),
        type: `${p.type}-reply`,
        replyTo: p.id,
        accept: action.accept,
      });
      if (action.accept) accepted(p, true);
      break;
    }
    case 'request-swap':
      // One outstanding negotiation prevents overlapping approvals from transferring twice.
      if (
        !swapSafe() ||
        state.kind !== 'paired' ||
        session.outgoing !== null ||
        session.incoming !== null
      )
        return result;
      request('swap', action.id, state.partnerId, false);
      result.send.push({ ...envelope(action.id, state.partnerId), type: 'swap-request' });
      break;
    case 'unpair':
      if (ctx.phase !== 'lobby' || state.kind !== 'paired') return result;
      update({ state: { kind: 'solo', status: 'riding' }, incoming: null, outgoing: null });
      result.send.push({ ...envelope(action.id, state.partnerId), type: 'unpair' });
      result.effects.push({ type: 'unpaired' });
      break;
    case 'dismount':
      if (
        state.kind !== 'paired' ||
        !canDismount(ctx) ||
        (state.role === 'driver' && (ctx.share === null || ctx.pos === null))
      )
        return result;
      update({ state: { kind: 'stranded', status: 'walking' }, incoming: null, outgoing: null });
      result.effects.push({ type: 'stranded' });
      result.send.push({
        ...envelope(action.id, state.partnerId),
        type: 'dismount',
        epoch: state.epoch,
        ...(state.role === 'driver' && ctx.share !== null && ctx.pos !== null
          ? { share: ctx.share, pos: ctx.pos }
          : {}),
      });
      break;
    case 'offer-board':
      if (
        state.kind !== 'solo' ||
        ctx.share === null ||
        ctx.pos === null ||
        ctx.busy ||
        session.outgoing !== null ||
        !canBoard({
          driverSpeedMps: ctx.speedMps,
          distanceM: action.distanceM,
          driverHasPassenger: false,
          walkerRentedBike: false,
          walkerOnSupportRide: action.peerBusy,
        })
      )
        return result;
      request('board', action.id, action.to, false);
      result.send.push({ ...envelope(action.id, action.to), type: 'board-offer' });
      break;
    case 'call-support':
      if (state.kind === 'stranded' && state.status === 'walking')
        update({ state: { kind: 'stranded', status: 'waiting-support' } });
      break;
    case 'support-arrived':
      if (state.kind === 'stranded' && state.status === 'waiting-support')
        update({ state: { kind: 'stranded', status: 'support-ride' } });
      break;
    case 'rent':
      if (state.kind === 'stranded' && state.status !== 'waiting-support')
        update({ state: { kind: 'solo', status: 'rented' } });
      break;
    case 'tick':
      if (
        state.kind === 'paired' &&
        (state.partnerConnected || state.role === 'passenger') &&
        ctx.nowMs - state.partnerLastSeenMs > TANDEM_PROTOCOL.driverTimeoutMs
      ) {
        update({
          state: {
            ...state,
            partnerConnected: false,
            role: 'driver',
            epoch: state.epoch + (state.role === 'passenger' ? 1 : 0),
          },
        });
        if (state.role === 'passenger')
          result.effects.push({ type: 'become-driver', share: null, pos: null });
      }
      if (session.incoming !== null && expired(session.incoming)) update({ incoming: null });
      if (session.outgoing !== null && expired(session.outgoing)) {
        update({ outgoing: null });
        result.effects.push({ type: 'declined', kind: session.outgoing.type });
      }
      break;
    case 'partner-state': {
      if (state.kind !== 'paired' || state.role !== 'passenger' || state.handoverAtMs === undefined)
        return result;
      if (action.passengerId === me) {
        const next = { ...state };
        delete next.handoverAtMs;
        update({ state: next });
      } else if (
        action.tandemEpoch !== undefined &&
        action.tandemEpoch < state.epoch &&
        ctx.nowMs - state.handoverAtMs > TANDEM_HANDOVER_GRACE_MS
      ) {
        // Fresh snapshots prove the handover was lost; reclaim only after delivery grace.
        const next = { ...state, role: 'driver' as const };
        delete next.handoverAtMs;
        update({ state: next });
        result.effects.push({ type: 'become-driver', share: null, pos: null });
      }
      break;
    }
    case 'partner-driving':
    case 'partner-seen':
      if (state.kind !== 'paired') return result;
      {
        let next = { ...state, partnerConnected: true, partnerLastSeenMs: ctx.nowMs };
        if (action.type === 'partner-driving') {
          if (state.role === 'passenger') next.epoch = Math.max(state.epoch, action.epoch);
          else if (
            resolveDriverConflict({
              meId: me,
              myEpoch: state.epoch,
              peerId: state.partnerId,
              peerEpoch: action.epoch,
            }) === 'yield'
          ) {
            next = { ...next, role: 'passenger', epoch: action.epoch };
            result.effects.push({ type: 'become-passenger', driverId: state.partnerId });
          }
        }
        update({ state: next });
      }
      break;
    case 'direction':
      if (state.kind === 'paired' && state.role === 'passenger')
        result.send.push({
          ...envelope(action.id, state.partnerId),
          type: 'direction',
          dir: action.dir,
        });
      break;
    case 'emote':
      result.send.push({ v: 1, id: action.id, from: me, type: 'emote', emote: action.emote });
      break;
    case 'receive': {
      const m = action.message;
      if (m.type === 'emote') {
        result.effects.push({ type: 'emote', emote: m.emote, from: m.from });
        return result;
      }
      if (m.to !== me) return result;
      if (m.type === 'invite') {
        if (state.kind === 'paired')
          result.send.push({
            ...envelope(derivedId(m.id, 'decline'), m.from),
            type: 'invite-reply',
            replyTo: m.id,
            accept: false,
          });
        else if (state.kind === 'solo' && ctx.phase === 'lobby')
          request('invite', m.id, m.from, true, m.driverId);
        return result;
      }
      if (m.type === 'board-offer') {
        if (state.kind === 'stranded' && state.status !== 'support-ride')
          request('board', m.id, m.from, true);
        return result;
      }
      if (m.type === 'invite-reply' || m.type === 'swap-reply' || m.type === 'board-reply') {
        const p = session.outgoing;
        if (
          p === null ||
          `${p.type}-reply` !== m.type ||
          m.replyTo !== p.id ||
          m.from !== p.peerId ||
          expired(p) ||
          (m.accept && !consent(p))
        )
          return result;
        update({ outgoing: null });
        if (m.accept) accepted(p, false);
        else result.effects.push({ type: 'declined', kind: p.type });
        return result;
      }
      if (state.kind !== 'paired' || m.from !== state.partnerId) return result;
      switch (m.type) {
        case 'unpair':
          if (ctx.phase === 'lobby') {
            update({ state: { kind: 'solo', status: 'riding' }, incoming: null, outgoing: null });
            result.effects.push({ type: 'unpaired' });
          }
          break;
        case 'swap-request':
          if (swapSafe() && session.incoming === null && session.outgoing === null)
            request('swap', m.id, m.from, true);
          break;
        case 'handover':
          if (m.epoch > state.epoch) {
            update({
              state: { ...state, role: 'driver', epoch: m.epoch },
              incoming: null,
              outgoing: null,
            });
            result.effects.push({
              type: 'become-driver',
              share: m.share,
              pos: m.pos,
              ...(m.bikeId === undefined ? {} : { bikeId: m.bikeId }),
            });
          }
          break;
        case 'dismount':
          if (m.epoch !== state.epoch) return result;
          update({ state: { kind: 'solo', status: 'riding' }, incoming: null, outgoing: null });
          if (state.role === 'passenger')
            result.effects.push({
              type: 'become-driver',
              share: m.share ?? null,
              pos: m.pos ?? null,
            });
          break;
        case 'direction':
          if (state.role === 'driver')
            result.effects.push({ type: 'direction', dir: m.dir, from: m.from });
          break;
        case 'bike-state':
          if (state.role === 'passenger' && m.epoch === state.epoch)
            result.effects.push({
              type: 'bike-state',
              share: m.share,
              ...(m.bikeId === undefined ? {} : { bikeId: m.bikeId }),
            });
          break;
      }
      break;
    }
  }
  return result;
}
export function shouldSendBikeState(
  last: { atMs: number; share: BikeShare } | null,
  nowMs: number,
  share: BikeShare,
): boolean {
  if (last === null) return true;
  const elapsed = nowMs - last.atMs;
  if (elapsed < TANDEM_PROTOCOL.bikeStateMinIntervalMs) return false;
  return (
    elapsed >= TANDEM_PROTOCOL.bikeStateHeartbeatMs ||
    Math.abs(last.share.fuelL - share.fuelL) >= TANDEM_PROTOCOL.bikeStateFuelDeltaL ||
    (['tyre', 'brake', 'chain', 'oil'] as const).some(
      (part) => Math.abs(last.share.bike[part] - share.bike[part]) >= 1,
    ) ||
    last.share.faults.length !== share.faults.length ||
    last.share.faults.some((fault) => !share.faults.includes(fault))
  );
}
export function resolveDriverConflict(input: {
  meId: string;
  myEpoch: number;
  peerId: string;
  peerEpoch: number;
}): 'keep' | 'yield' {
  // Epoch favors the promoted survivor; UUID order breaks ties identically at both ends.
  return input.myEpoch > input.peerEpoch ||
    (input.myEpoch === input.peerEpoch && input.meId < input.peerId)
    ? 'keep'
    : 'yield';
}
export function resolveRejoin(
  saved: TandemState,
  me: string,
  partner: { userId: string; passengerId?: string; tandemEpoch?: number } | null,
  nowMs: number,
): TandemState {
  if (saved.kind !== 'paired') return saved;
  if (partner === null || partner.userId !== saved.partnerId)
    return { ...saved, partnerConnected: false };
  if (partner.passengerId !== me) {
    if (partner.tandemEpoch !== saved.epoch) return { kind: 'stranded', status: 'walking' };
    // Same-epoch passengers elect identically at both ends; a saved driver keeps the bike.
    return {
      ...saved,
      role: saved.role === 'driver' || me < partner.userId ? 'driver' : 'passenger',
      partnerConnected: true,
      partnerLastSeenMs: nowMs,
    };
  }
  // A returning client follows the live bike rather than reclaiming its saved authority.
  return {
    ...saved,
    role: 'passenger',
    epoch: partner.tandemEpoch ?? saved.epoch,
    partnerConnected: true,
    partnerLastSeenMs: nowMs,
  };
}
export function tandemToSave(state: TandemState): TandemSave {
  return state.kind === 'paired'
    ? { status: 'riding', partnerId: state.partnerId, role: state.role, epoch: state.epoch }
    : { status: state.status };
}
export function tandemFromSave(save: TandemSave | undefined, nowMs: number): TandemState {
  if (save === undefined) return { kind: 'solo', status: 'riding' };
  if (save.partnerId !== undefined && save.role !== undefined && save.epoch !== undefined)
    return {
      kind: 'paired',
      partnerId: save.partnerId,
      role: save.role,
      epoch: save.epoch,
      partnerConnected: false,
      partnerLastSeenMs: nowMs,
    };
  return save.status === 'riding' || save.status === 'rented'
    ? { kind: 'solo', status: save.status }
    : { kind: 'stranded', status: save.status };
}
