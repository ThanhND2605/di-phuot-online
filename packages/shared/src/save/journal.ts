import { z } from 'zod';

/** The road is written down in pieces of this many metres. */
export const JOURNAL_STEP_M = 50;
/** Further than this in one step, the rider was moved, not riding. */
export const JOURNAL_JUMP_M = 200;
/** Keeps the save small however long somebody rides back and forth. */
export const JOURNAL_MAX_LEGS = 300;

/** From mild to bad: the order decides which fall was the worst. */
const FALL_KINDS = ['light', 'scrape', 'heavy', 'cliff'] as const;
export type FallKind = (typeof FALL_KINDS)[number];

const SEGMENT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const segmentId = z.string().regex(SEGMENT_ID, 'Must be a lowercase slug');
const wholeMetres = z.number().int().nonnegative();

export const TripJournalSchema = z
  .object({
    legs: z
      .array(z.object({ segmentId, fromM: wholeMetres, toM: wholeMetres }).strict())
      .max(JOURNAL_MAX_LEGS),
    falls: z.number().int().nonnegative(),
    worstFall: z
      .object({ kind: z.enum(FALL_KINDS), segmentId, distM: wholeMetres })
      .strict()
      .optional(),
  })
  .strict();

export type TripJournal = z.infer<typeof TripJournalSchema>;
type Leg = TripJournal['legs'][number];

export interface JournalPlace {
  segmentId: string;
  distM: number;
}

/** Whole metres, or undefined for a number the save would refuse. */
function savedMetres(distM: number): number | undefined {
  if (!(distM >= 0)) return undefined;
  // JSON turns -0 into 0, so a trip read back would differ from the one written.
  const metres = Math.round(distM) + 0;
  return Number.isSafeInteger(metres) ? metres : undefined;
}

function withNewLeg(journal: TripJournal | undefined, leg: Leg): TripJournal {
  const legs = [...(journal?.legs ?? []), leg];
  if (legs.length > JOURNAL_MAX_LEGS) {
    // The shortest one is missed the least on a map. The new one is where the rider is now.
    let shortest = 0;
    const lengthM = (index: number) => Math.abs(legs[index]!.toM - legs[index]!.fromM);
    for (let index = 1; index < legs.length - 1; index++)
      if (lengthM(index) < lengthM(shortest)) shortest = index;
    legs.splice(shortest, 1);
  }
  return { falls: 0, ...journal, legs };
}

/**
 * Writes down that the rider is at this place. Gives back the same object when there is nothing
 * new, because the game asks on every simulation step.
 */
export function recordRide(
  journal: TripJournal | undefined,
  place: JournalPlace,
  options: {
    /** The rider covered the whole way since the last place, however long it is. */
    continuous?: boolean;
  } = {},
): TripJournal | undefined {
  const metres = savedMetres(place.distM);
  if (metres === undefined) return journal;
  const last = journal?.legs.at(-1);
  if (!journal || !last || last.segmentId !== place.segmentId) {
    // Checked only for a new road: the one already written down was checked then.
    if (!SEGMENT_ID.test(place.segmentId)) return journal;
    return withNewLeg(journal, { segmentId: place.segmentId, fromM: metres, toM: metres });
  }
  const movedM = metres - last.toM;
  if (Math.abs(movedM) < JOURNAL_STEP_M) return journal;
  if (Math.abs(movedM) > JOURNAL_JUMP_M && !options.continuous)
    return withNewLeg(journal, { segmentId: last.segmentId, fromM: metres, toM: metres });
  // Whole pieces only: the metres left over stay part of the next one instead of adding up to a lag.
  const toM = last.toM + Math.trunc(movedM / JOURNAL_STEP_M) * JOURNAL_STEP_M;
  const turnedBack = (last.toM - last.fromM) * movedM < 0;
  if (turnedBack) return withNewLeg(journal, { segmentId: last.segmentId, fromM: last.toM, toM });
  return { ...journal, legs: [...journal.legs.slice(0, -1), { ...last, toM }] };
}

/** Counts a fall and keeps the worst one. Of two equally bad ones, the first stays. */
export function recordFall(
  journal: TripJournal | undefined,
  place: JournalPlace,
  kind: FallKind,
): TripJournal {
  const before = journal ?? { legs: [], falls: 0 };
  const next = { ...before, falls: before.falls + 1 };
  const distM = savedMetres(place.distM);
  // The fall still counts, but a place that cannot be saved would block every later save.
  if (distM === undefined || !SEGMENT_ID.test(place.segmentId)) return next;
  const worst = before.worstFall;
  if (worst && FALL_KINDS.indexOf(kind) <= FALL_KINDS.indexOf(worst.kind)) return next;
  return { ...next, worstFall: { kind, segmentId: place.segmentId, distM } };
}
