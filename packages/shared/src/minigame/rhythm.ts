export interface RhythmNote {
  readonly atMs: number;
  readonly lane: number;
}
export type RhythmJudgement = 'hit' | 'miss';
export interface RhythmTiming {
  readonly windowMs: number;
  readonly spoilMs: number;
}
export interface RhythmState extends RhythmTiming {
  readonly notes: readonly RhythmNote[];
  readonly judged: readonly RhythmJudgement[];
}

function requireLane(lane: number): void {
  if (!Number.isInteger(lane) || lane < 0) {
    throw new RangeError('lane must be a non-negative integer');
  }
}

function requireElapsed(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
}

export function createRhythm(options: {
  notes: readonly RhythmNote[];
  windowMs: number;
  spoilMs: number;
}): RhythmState {
  const { notes, windowMs, spoilMs } = options;
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError('windowMs must be a positive finite number');
  }
  if (!Number.isFinite(spoilMs) || spoilMs < 0) {
    throw new RangeError('spoilMs must be a non-negative finite number');
  }
  if (notes.length === 0) throw new RangeError('a rhythm needs at least one note');
  notes.forEach((note, i) => {
    if (!Number.isFinite(note.atMs) || note.atMs < 0) {
      throw new RangeError('note time must be a non-negative finite number');
    }
    requireLane(note.lane);
    // tại sao: vùng chấm của nốt này và vùng phạt của nốt kế không được chồng nhau,
    // nếu không một lần bấm có thể vừa trúng vừa bị phạt.
    const minGapMs = i === 0 ? windowMs + spoilMs : 2 * windowMs + spoilMs;
    const gapMs = i === 0 ? note.atMs : note.atMs - notes[i - 1]!.atMs;
    if (gapMs < minGapMs) throw new RangeError('notes are too close together');
  });
  return { notes, windowMs, spoilMs, judged: [] };
}

export function advanceRhythm(state: RhythmState, elapsedMs: number): RhythmState {
  requireElapsed(elapsedMs);
  const { notes, windowMs } = state;
  let count = state.judged.length;
  while (count < notes.length && elapsedMs > notes[count]!.atMs + windowMs) count += 1;
  if (count === state.judged.length) return state;
  const misses = Array<RhythmJudgement>(count - state.judged.length).fill('miss');
  return { ...state, judged: [...state.judged, ...misses] };
}

export function pressRhythm(state: RhythmState, lane: number, elapsedMs: number): RhythmState {
  requireElapsed(elapsedMs);
  requireLane(lane);
  const current = advanceRhythm(state, elapsedMs);
  const note = current.notes[current.judged.length];
  if (note === undefined) return current;
  const offsetMs = elapsedMs - note.atMs;
  let verdict: RhythmJudgement;
  if (Math.abs(offsetMs) <= current.windowMs) verdict = lane === note.lane ? 'hit' : 'miss';
  // Bấm sớm trong vùng phạt thì mất nốt, để bấm liên tục không thể trúng.
  else if (offsetMs < 0 && offsetMs >= -(current.windowMs + current.spoilMs)) verdict = 'miss';
  else return current;
  return { ...current, judged: [...current.judged, verdict] };
}

export function rhythmDone(state: RhythmState): boolean {
  return state.judged.length >= state.notes.length;
}

export function countHits(judged: readonly RhythmJudgement[]): number {
  return judged.filter((entry) => entry === 'hit').length;
}

export function bestStreak(judged: readonly RhythmJudgement[]): number {
  let best = 0;
  let run = 0;
  for (const entry of judged) {
    run = entry === 'hit' ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
