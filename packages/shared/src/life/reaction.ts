import { requireRange } from '../sim/validate.ts';
import { placeRandom } from './random.ts';
import type { LifeKind } from './schema.ts';

// Ahead is long because a bike covers 70 m in a few seconds; behind only counts as "just passed".
export const HAIL_AHEAD_M = 70;
export const HAIL_BEHIND_M = 15;
/** Lines each pool holds; the texts themselves live with the translations. */
export const GREETING_LINES = { adult: 8, child: 5 } as const;

// Wide enough for both verges, narrow enough to miss the next leg of a switchback.
const HAIL_SIDE_M = 25;
const REACT_S = { min: 0.15, spread: 0.75 };
const WAVE_S = 2.8;
const SPEAK_CHANCE = 0.5;
const GREETING_S = 4.5;
// A speaker about this far ahead is still in view by the time the bubble has been read.
const BEST_SPEAKER_AHEAD_M = 25;

export type GreetingPool = keyof typeof GREETING_LINES;
export type LifePersonKind = Extract<LifeKind, 'walker' | 'child' | 'farmer' | 'sitter'>;

export interface HailPerson {
  id: string;
  kind: LifePersonKind;
  x: number;
  y: number;
}
export interface HailInput {
  /** Any clock that never runs backwards. */
  timeS: number;
  /** Heading is clockwise from north. */
  rider: { x: number; y: number; headingRad: number };
  people: readonly HailPerson[];
}
export interface Greeting {
  id: string;
  pool: GreetingPool;
  line: number;
}
interface Wave {
  readonly id: string;
  readonly fromS: number;
  readonly untilS: number;
}
export interface ReactionState {
  readonly seed: number;
  /** Waves under way or about to start. */
  readonly waves: readonly Wave[];
  /** Ids that have used up their greeting. */
  readonly greeted: ReadonlySet<string>;
  readonly speech: (Greeting & { readonly fromS: number; readonly untilS: number }) | null;
}

export function createReactions(seed: number): ReactionState {
  if (!Number.isSafeInteger(seed)) throw new RangeError('seed must be a safe integer');
  return { seed, waves: [], greeted: new Set(), speech: null };
}

/** Whether this person ever speaks, and what: fixed per seed, so honking more changes nothing. */
function greetingOf(seed: number, person: HailPerson): Greeting | null {
  const random = placeRandom(seed, `greeting:${person.id}`);
  if (random() >= SPEAK_CHANCE) return null;
  const pool = person.kind === 'child' ? 'child' : 'adult';
  return { id: person.id, pool, line: Math.floor(random() * GREETING_LINES[pool]) };
}

/** The rider sounded the horn or waved. */
export function hail(state: ReactionState, input: HailInput): ReactionState {
  const { timeS, rider, people } = input;
  requireRange('timeS', timeS);
  requireRange('rider.x', rider.x, -Infinity);
  requireRange('rider.y', rider.y, -Infinity);
  requireRange('rider.headingRad', rider.headingRad, -Infinity);
  const sin = Math.sin(rider.headingRad);
  const cos = Math.cos(rider.headingRad);
  const waves = new Map(
    state.waves.filter((wave) => wave.untilS > timeS).map((wave) => [wave.id, wave]),
  );
  let speaker: { greeting: Greeting; missM: number; fromS: number } | undefined;
  const talking = state.speech !== null && state.speech.untilS > timeS;
  for (const person of people) {
    const dx = person.x - rider.x;
    const dy = person.y - rider.y;
    const aheadM = dx * sin + dy * cos;
    const sideM = Math.abs(dx * cos - dy * sin);
    if (!(aheadM <= HAIL_AHEAD_M && aheadM >= -HAIL_BEHIND_M && sideM <= HAIL_SIDE_M)) continue;
    // Everybody has their own reaction time, so a crowd does not move as one.
    const reactS = REACT_S.min + REACT_S.spread * placeRandom(state.seed, `wave:${person.id}`)();
    const wave = waves.get(person.id);
    const fromS = wave?.fromS ?? timeS + reactS;
    waves.set(person.id, { id: person.id, fromS, untilS: timeS + reactS + WAVE_S });
    if (talking || state.greeted.has(person.id)) continue;
    const missM = Math.abs(aheadM - BEST_SPEAKER_AHEAD_M);
    if (speaker && speaker.missM <= missM) continue;
    const greeting = greetingOf(state.seed, person);
    if (greeting) speaker = { greeting, missM, fromS };
  }
  if (!speaker) return { ...state, waves: [...waves.values()] };
  const fromS = Math.max(timeS, speaker.fromS);
  return {
    seed: state.seed,
    waves: [...waves.values()],
    greeted: new Set(state.greeted).add(speaker.greeting.id),
    speech: { ...speaker.greeting, fromS, untilS: fromS + GREETING_S },
  };
}

export function isWaving(state: ReactionState, id: string, timeS: number): boolean {
  return state.waves.some((wave) => wave.id === id && timeS >= wave.fromS && timeS < wave.untilS);
}

export function greetingAt(state: ReactionState, timeS: number): Greeting | null {
  const { speech } = state;
  if (!speech || timeS < speech.fromS || timeS >= speech.untilS) return null;
  return { id: speech.id, pool: speech.pool, line: speech.line };
}
