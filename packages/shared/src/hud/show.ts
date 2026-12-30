/** The four things that run out, in the order they always stand on the screen. */
export const HUD_RESOURCES = ['fuelL', 'stamina', 'satiety', 'hydration'] as const;
export type HudResource = (typeof HUD_RESOURCES)[number];
export type HudLevel = 'ok' | 'warn' | 'low';
export type HudLevels = Partial<Record<HudResource, HudLevel>>;

export interface HudShowInput {
  dtS: number;
  speedKmh: number;
  gas: boolean;
  /** A level that is not known yet, or not any more, is simply left out. */
  levels: HudLevels;
  /** The rider asked to see all gauges all the time. */
  always?: boolean;
}

interface Note {
  /** The last known level, also while the reading is missing: a drop in between is still a drop. */
  readonly level: HudLevel;
  readonly tellS: number;
  readonly sinceToldS: number;
}

export interface HudShow {
  /** The bike stands: the screen has room for the map, the clock and the wallet. */
  readonly atRest: boolean;
  /** The gauges to show now. Keeps its reference for as long as it holds the same ones. */
  readonly shown: readonly HudResource[];
  readonly standingS: number;
  readonly notes: Readonly<Partial<Record<HudResource, Note>>>;
}

/** A shorter halt is a hesitation in a bend, and cards that flash up there only distract. */
const REST_AFTER_S = 0.5;
/** Between these two speeds the bike creeps, and the screen stays the way it is. */
const STANDING_KMH = 1;
const ROLLING_KMH = 4;
/** Long enough to read a few words between two bends. */
const TELL_S = 6;
/** A value that wavers around a limit is not news every time it crosses it. */
const TELL_AGAIN_S = 60;

const FALL: Record<HudLevel, number> = { ok: 0, warn: 1, low: 2 };

/** Before the trip starts: the bike stands, and everything is there to read. */
export function createHudShow(): HudShow {
  return { atRest: true, shown: HUD_RESOURCES, standingS: 0, notes: {} };
}

function stepNote(note: Note | undefined, level: HudLevel | undefined, dtS: number) {
  const tellS = Math.max(0, (note?.tellS ?? 0) - dtS);
  const sinceToldS = (note?.sinceToldS ?? Infinity) + dtS;
  if (level === undefined) return note && { ...note, tellS, sinceToldS };
  const falls = note !== undefined && FALL[level] > FALL[note.level];
  // The first reading is no news, however long the last ride was; only a low one needs a word.
  const tells = level === 'low' ? falls || note === undefined : falls && sinceToldS >= TELL_AGAIN_S;
  return tells ? { level, tellS: TELL_S, sinceToldS: 0 } : { level, tellS, sinceToldS };
}

/**
 * What the ride screen shows: everything at rest, nothing on the road but what has just dropped a
 * level or is low. dtS is 0 while the game is paused.
 */
export function stepHudShow(state: HudShow, input: HudShowInput): HudShow {
  const { dtS, speedKmh, gas, levels, always = false } = input;
  // Written so NaN lands here too: one broken number would stay in the timers for good.
  if (!(dtS >= 0 && dtS < Infinity)) throw new RangeError('dtS must be finite and nonnegative');
  if (!(speedKmh >= 0 && speedKmh < Infinity))
    throw new RangeError('speedKmh must be finite and nonnegative');

  const standingS = !gas && speedKmh < STANDING_KMH ? state.standingS + dtS : 0;
  const leaves = gas || speedKmh >= ROLLING_KMH;
  const atRest = !leaves && (state.atRest || standingS >= REST_AFTER_S);

  const notes: Partial<Record<HudResource, Note>> = {};
  for (const resource of HUD_RESOURCES) {
    const note = stepNote(state.notes[resource], levels[resource], dtS);
    if (note) notes[resource] = note;
  }
  const shown =
    atRest || always
      ? HUD_RESOURCES
      : HUD_RESOURCES.filter(
          (resource) =>
            levels[resource] === 'low' ||
            (levels[resource] !== undefined && notes[resource]!.tellS > 0),
        );
  const same =
    shown.length === state.shown.length && shown.every((entry, i) => entry === state.shown[i]);
  return { atRest, shown: same ? state.shown : shown, standingS, notes };
}
