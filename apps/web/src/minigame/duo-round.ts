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

/**
 * Phòng mất giữa ván thì coi như bạn đã rời, giữ lại những kết quả đã nhận. Đã rời là chốt luôn:
 * nốt đã nhận thay thì tin tới muộn không được giành lại.
 */
function followPartner(
  partner: DuoPartner | undefined,
  phase: DuoPhase | undefined,
): DuoPartner | undefined {
  if (!partner || partner.left) return partner;
  if (phase?.kind !== 'playing' || phase.roundId !== partner.roundId)
    return { ...partner, left: true };
  if (phase.theirs === partner.theirs && !phase.partnerLeft) return partner;
  return { ...partner, theirs: phase.theirs, left: phase.partnerLeft };
}

/** Bạn đã rời và bảng của mình đã gồm cả nốt của bạn. */
const tookOver = ({ notes, mine, partner }: RhythmRound): boolean =>
  partner !== undefined && mine.notes.length === notes.length;

/** Kết quả bạn đã báo cho nốt thứ index của cả ván; undefined nếu là nốt của mình hoặc chưa biết. */
const partnerVerdict = (
  { role, theirs }: DuoPartner,
  index: number,
): RhythmJudgement | undefined => (index % 2 === role ? undefined : theirs[Math.floor(index / 2)]);

/** Chuyển sang chơi một mình trên toàn bộ nốt, không làm mất nốt nào đã có kết quả. */
function takeOver(
  { notes, mine }: RhythmRound,
  partner: DuoPartner,
  elapsedMs: number,
): RhythmState {
  const { windowMs, spoilMs } = mine;
  const judged: RhythmJudgement[] = [];
  for (const [index, { atMs }] of notes.entries()) {
    const own = index % 2 === partner.role;
    const known = own ? mine.judged[Math.floor(index / 2)] : partnerVerdict(partner, index);
    // Nốt của bạn đã vào vùng bấm sớm thì không còn kịp chuẩn bị, nên không bắt người ở lại đỡ.
    const lost = !own && atMs - windowMs - spoilMs <= elapsedMs;
    if (known) judged.push(known);
    else if (lost) judged.push('miss');
    else break;
  }
  return { ...createRhythm({ notes, windowMs, spoilMs }), judged };
}

/** Bạn có thể đã chấm trước mình vài nốt: tới nốt đó thì lấy kết quả của bạn, không bắt bấm lại. */
function keepKnown(before: RhythmState, after: RhythmState, partner: DuoPartner): RhythmState {
  if (after === before) return after;
  const judged = after.judged.map((verdict, index) => partnerVerdict(partner, index) ?? verdict);
  for (;;) {
    const known = partnerVerdict(partner, judged.length);
    if (!known) return { ...after, judged };
    judged.push(known);
  }
}

export function advanceRoundBoard(
  round: RhythmRound,
  elapsedMs: number,
  phase: DuoPhase | undefined,
): RhythmRound {
  let mine = advanceRhythm(round.mine, elapsedMs);
  const partner = followPartner(round.partner, phase);
  if (partner && tookOver(round)) mine = keepKnown(round.mine, mine, partner);
  else if (partner?.left) mine = takeOver({ ...round, mine }, partner, elapsedMs);
  return mine === round.mine && partner === round.partner ? round : { ...round, mine, partner };
}

export function pressRoundBoard(round: RhythmRound, lane: number, elapsedMs: number): RhythmRound {
  const { partner } = round;
  const mine = pressRhythm(round.mine, lane, elapsedMs);
  return {
    ...round,
    mine: partner && tookOver(round) ? keepKnown(round.mine, mine, partner) : mine,
  };
}

/** Bạn còn đang chơi cùng; đã rời thì mọi nốt là của mình nên không còn gì để hiện riêng. */
export const activePartner = ({ partner }: RhythmRound): DuoPartner | undefined =>
  partner?.left ? undefined : partner;

export function verdictsOf(round: RhythmRound): readonly (RhythmJudgement | null)[] {
  const { notes, mine, partner } = round;
  if (!partner || tookOver(round)) return mine.judged;
  const { role, theirs } = partner;
  return mergeDuo({ total: notes.length, role, mine: mine.judged, theirs });
}

/** Kết quả dùng để chấm điểm lúc ván kết thúc. */
export function finalJudged(round: RhythmRound): readonly RhythmJudgement[] {
  return round.partner ? duoJudged(verdictsOf(round)) : round.mine.judged;
}

/**
 * Phần đã chắc chắn, để đếm chuỗi trong lúc chơi: dừng ở nốt chưa biết đầu tiên thay vì coi là
 * trượt.
 */
export function confirmedJudged(round: RhythmRound): readonly RhythmJudgement[] {
  const confirmed: RhythmJudgement[] = [];
  for (const verdict of verdictsOf(round)) {
    if (!verdict) break;
    confirmed.push(verdict);
  }
  return confirmed;
}

export function roundComplete(round: RhythmRound): boolean {
  if (!rhythmDone(round.mine)) return false;
  if (!round.partner || round.partner.left) return true;
  return verdictsOf(round).every((verdict) => verdict !== null);
}

/** Báo "bạn đã rời" chỉ có nghĩa khi bạn còn nốt dang dở; rời sau khi đã xong phần mình thì thôi. */
export function partnerQuit({ notes, partner }: RhythmRound): boolean {
  if (!partner?.left) return false;
  return partner.theirs.length < duoNotes(notes, partner.role === 0 ? 1 : 0).length;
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
