import {
  advanceRhythm,
  createRhythm,
  duoJudged,
  duoNotes,
  mergeDuo,
  pressRhythm,
  rhythmDone,
  type DuoInvite,
  type DuoOffer,
  type DuoPhase,
  type DuoRole,
  type DuoState,
  type RhythmJudgement,
  type RhythmNote,
  type RhythmState,
  type RhythmTiming,
} from '@phuot/shared';

export interface DuoPartner {
  readonly roundId: string;
  readonly name: string;
  readonly role: DuoRole;
  readonly theirs: readonly RhythmJudgement[];
  readonly left: boolean;
}

/** Bảng của một ván nhịp; chơi một mình thì không có partner và mine giữ mọi nốt. */
export interface RhythmRound {
  readonly notes: readonly RhythmNote[];
  readonly mine: RhythmState;
  readonly partner?: DuoPartner;
}

export type DuoStage = 'waiting' | 'playing' | 'closed';

export function duoStage(roundId: string, phase: DuoPhase | undefined): DuoStage {
  if (!phase || phase.kind === 'idle' || phase.roundId !== roundId) return 'closed';
  return phase.kind === 'playing' ? 'playing' : 'waiting';
}

export function soloRound(notes: readonly RhythmNote[], timing: RhythmTiming): RhythmRound {
  return { notes, mine: createRhythm({ notes, ...timing }) };
}

export function duoRound(
  notes: readonly RhythmNote[],
  timing: RhythmTiming,
  phase: Extract<DuoPhase, { kind: 'playing' }>,
  name: string,
): RhythmRound {
  const { roundId, role, theirs, partnerLeft } = phase;
  return {
    notes,
    mine: createRhythm({ notes: duoNotes(notes, role), ...timing }),
    partner: { roundId, name, role, theirs, left: partnerLeft },
  };
}

/** Phòng mất giữa ván thì coi như bạn đã rời, giữ lại những kết quả đã nhận. */
function followPartner(
  partner: DuoPartner | undefined,
  phase: DuoPhase | undefined,
): DuoPartner | undefined {
  if (!partner) return undefined;
  if (phase?.kind !== 'playing' || phase.roundId !== partner.roundId)
    return partner.left ? partner : { ...partner, left: true };
  if (phase.theirs === partner.theirs && phase.partnerLeft === partner.left) return partner;
  return { ...partner, theirs: phase.theirs, left: phase.partnerLeft };
}

export function advanceRoundBoard(
  round: RhythmRound,
  elapsedMs: number,
  phase: DuoPhase | undefined,
): RhythmRound {
  const mine = advanceRhythm(round.mine, elapsedMs);
  const partner = followPartner(round.partner, phase);
  return mine === round.mine && partner === round.partner ? round : { ...round, mine, partner };
}

export function pressRoundBoard(round: RhythmRound, lane: number, elapsedMs: number): RhythmRound {
  return { ...round, mine: pressRhythm(round.mine, lane, elapsedMs) };
}

export function verdictsOf({
  notes,
  mine,
  partner,
}: RhythmRound): readonly (RhythmJudgement | null)[] {
  if (!partner) return mine.judged;
  const { role, theirs } = partner;
  return mergeDuo({ total: notes.length, role, mine: mine.judged, theirs });
}

/** Kết quả dùng để chấm điểm lúc ván kết thúc. */
export function finalJudged(round: RhythmRound): readonly RhythmJudgement[] {
  return round.partner ? duoJudged(verdictsOf(round)) : round.mine.judged;
}

/**
 * Phần đã chắc chắn, để đếm chuỗi trong lúc chơi: dừng ở nốt chưa biết đầu tiên thay vì coi là
 * trượt. Bạn đã rời thì nốt của bạn không bao giờ tới nữa, nên lúc đó mới tính là trượt.
 */
export function confirmedJudged(round: RhythmRound): readonly RhythmJudgement[] {
  const { partner } = round;
  const confirmed: RhythmJudgement[] = [];
  for (const [index, verdict] of verdictsOf(round).entries()) {
    if (verdict) confirmed.push(verdict);
    else if (partner?.left && index % 2 !== partner.role) confirmed.push('miss');
    else break;
  }
  return confirmed;
}

export function roundComplete(round: RhythmRound): boolean {
  if (!rhythmDone(round.mine)) return false;
  if (!round.partner || round.partner.left) return true;
  return verdictsOf(round).every((verdict) => verdict !== null);
}

/** Báo "bạn đã rời" chỉ có nghĩa khi bạn còn nốt dang dở; rời sau khi đã xong phần mình thì thôi. */
export function partnerQuit({ notes, mine, partner }: RhythmRound): boolean {
  return Boolean(partner?.left && partner.theirs.length < notes.length - mine.notes.length);
}

/** Nốt sắp tới của bất kỳ ai; nốt của bạn đã trôi qua mà chưa có tin thì không giữ cảnh đứng lại. */
export function upcomingIndex(round: RhythmRound, elapsedMs: number): number {
  const verdicts = verdictsOf(round);
  return round.notes.findIndex(
    ({ atMs }, index) => !verdicts[index] && elapsedMs <= atMs + round.mine.windowMs,
  );
}

/** Lời mời của cả phòng, chỉ giữ cái chơi được ngay tại nơi đang đứng. */
export function invitesHere(
  duo: DuoState | null,
  places: Record<DuoOffer['gameId'], string | undefined>,
): readonly DuoInvite[] {
  if (duo?.phase.kind !== 'idle') return [];
  return duo.invites.filter(({ offer }) => places[offer.gameId] === offer.placeId);
}
