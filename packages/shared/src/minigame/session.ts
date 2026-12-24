import { timeOfDay } from '../sim/resources.ts';

// tại sao: luật chung T38 giữ mỗi lượt ngắn, kể cả khi bật chế độ dễ.
const MIN_DURATION_MS = 20_000;
const MAX_DURATION_MS = 60_000;
// tại sao: chế độ dễ không được nhanh hơn; 3 lần là đủ để lượt ngắn nhất chạm trần thời gian.
const MIN_EASY_TIME_SCALE = 1;
const MAX_EASY_TIME_SCALE = 3;

export interface MiniGameConfig {
  readonly gameId: string;
  readonly durationMs: number;
  readonly easyTimeScale: number;
  readonly passScore: number;
  readonly goodScore: number;
  readonly maxScore: number;
}

export type MiniGameGrade = 'low' | 'pass' | 'good';

export interface RewardClaim {
  readonly gameId: string;
  readonly placeId: string;
  readonly day: number;
}

export type RoundOutcome =
  | (RewardClaim & { readonly type: 'result'; readonly grade: MiniGameGrade })
  | { readonly type: 'skipped'; readonly gameId: string };

interface RoundSettings {
  readonly config: MiniGameConfig;
  readonly easy: boolean;
  readonly limitMs: number;
}

type ReadyRound = RoundSettings & { readonly status: 'ready' };
type RunningRound = RoundSettings & {
  readonly status: 'running';
  readonly placeId: string;
  readonly day: number;
};
type FinishedRound = RoundSettings & {
  readonly status: 'result';
  readonly outcome: RoundOutcome;
};

export type RoundState = ReadyRound | RunningRound | FinishedRound;

export interface RoundStep {
  readonly state: RoundState;
  // tại sao: chỉ lần chuyển sang kết thúc mới phát kết quả, để gọi lặp không thưởng hai lần.
  readonly emitted: RoundOutcome | null;
}

function requireId(name: string, value: string): void {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RangeError(`${name} must be a non-empty string`);
  }
}

function requireBetween(name: string, value: number, min: number, max: number): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}`);
  }
}

function validateConfig(config: MiniGameConfig): void {
  requireId('gameId', config.gameId);
  requireBetween('durationMs', config.durationMs, MIN_DURATION_MS, MAX_DURATION_MS);
  requireBetween('easyTimeScale', config.easyTimeScale, MIN_EASY_TIME_SCALE, MAX_EASY_TIME_SCALE);
  const { passScore, goodScore, maxScore } = config;
  // tại sao: thứ tự chặt này bảo đảm cả ba mức kết quả đều đạt được.
  if (
    !Number.isFinite(maxScore) ||
    !(passScore > 0 && passScore < goodScore && goodScore <= maxScore)
  ) {
    throw new RangeError('score thresholds must satisfy 0 < pass < good <= max');
  }
}

export function createRound(config: MiniGameConfig, options: { easy: boolean }): RoundState {
  validateConfig(config);
  const { easy } = options;
  const limitMs = easy
    ? Math.min(config.durationMs * config.easyTimeScale, MAX_DURATION_MS)
    : config.durationMs;
  return { status: 'ready', config: { ...config }, easy, limitMs };
}

export function startRound(
  state: RoundState,
  at: { placeId: string; clockMin: number },
): RoundStep {
  if (state.status !== 'ready') return { state, emitted: null };
  requireId('placeId', at.placeId);
  const { day } = timeOfDay(at.clockMin);
  return { state: { ...state, status: 'running', placeId: at.placeId, day }, emitted: null };
}

export function gradeScore(config: MiniGameConfig, score: number): MiniGameGrade {
  requireBetween('score', score, 0, config.maxScore);
  if (score < config.passScore) return 'low';
  return score < config.goodScore ? 'pass' : 'good';
}

function endRound({ config, easy, limitMs }: RoundState, outcome: RoundOutcome): RoundStep {
  return { state: { status: 'result', config, easy, limitMs, outcome }, emitted: outcome };
}

export function finishRound(state: RoundState, score: number): RoundStep {
  if (state.status !== 'running') return { state, emitted: null };
  return endRound(state, {
    type: 'result',
    grade: gradeScore(state.config, score),
    gameId: state.config.gameId,
    placeId: state.placeId,
    day: state.day,
  });
}

// tại sao: elapsedMs là tổng thời gian thật từ lúc bắt đầu do caller đo, để logic thuần không đọc đồng hồ.
export function advanceRound(
  state: RoundState,
  input: { elapsedMs: number; score: number },
): RoundStep {
  if (state.status !== 'running') return { state, emitted: null };
  requireBetween('elapsedMs', input.elapsedMs, 0, Number.MAX_VALUE);
  // tại sao: báo điểm sai ngay khung hình đó thay vì đợi đến lúc hết giờ.
  gradeScore(state.config, input.score);
  return input.elapsedMs >= state.limitMs
    ? finishRound(state, input.score)
    : { state, emitted: null };
}

export function skipRound(state: RoundState): RoundStep {
  if (state.status === 'result') return { state, emitted: null };
  return endRound(state, { type: 'skipped', gameId: state.config.gameId });
}

export function decideReward(
  claimed: readonly RewardClaim[],
  outcome: RoundOutcome,
): { grant: boolean; claimed: readonly RewardClaim[] } {
  if (outcome.type !== 'result' || outcome.grade !== 'good') return { grant: false, claimed };
  const { gameId, placeId, day } = outcome;
  const taken = claimed.some(
    (claim) => claim.gameId === gameId && claim.placeId === placeId && claim.day === day,
  );
  if (taken) return { grant: false, claimed };
  return { grant: true, claimed: [...claimed, { gameId, placeId, day }] };
}
