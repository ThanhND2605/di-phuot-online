import { z } from 'zod';
import { guardRailSpans, type GuardSpan } from './guard-rails.ts';
import type { RoutePointLike } from './route-sampling.ts';

export const GuardSpanSchema = z
  .object({
    fromM: z.number().finite().min(0),
    toM: z.number().finite(),
    side: z.union([z.literal(1), z.literal(-1)]),
  })
  .strict()
  .refine((span) => span.toM > span.fromM, {
    path: ['toM'],
    message: 'Span end must be greater than its start',
  });

const GuardRailSegmentSchema = z
  .object({ id: z.string().min(1), spans: z.array(GuardSpanSchema).min(1) })
  .strict();

export const GuardRailFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    networkId: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    generatedAt: z.iso.datetime(),
    roadHalfWidthM: z.number().finite().positive(),
    segments: z.array(GuardRailSegmentSchema),
  })
  .strict()
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    for (const [i, segment] of file.segments.entries()) {
      if (ids.has(segment.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['segments', i, 'id'],
          message: 'Segment IDs must be unique',
        });
      }
      ids.add(segment.id);
      for (let j = 1; j < segment.spans.length; j++) {
        const previous = segment.spans[j - 1];
        const span = segment.spans[j];
        if (!previous || !span) throw new Error('Expected adjacent guard spans');
        if (
          span.side < previous.side ||
          (span.side === previous.side && span.fromM < previous.fromM)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['segments', i, 'spans', j],
            message: 'Spans must be sorted by side and start',
          });
        }
        if (span.side === previous.side && span.fromM < previous.toM) {
          ctx.addIssue({
            code: 'custom',
            path: ['segments', i, 'spans', j],
            message: 'Same-side spans must not overlap',
          });
        }
      }
    }
  });

export type GuardRailFile = z.infer<typeof GuardRailFileSchema>;
export type GuardRailSegment = z.infer<typeof GuardRailSegmentSchema>;

export function parseGuardRailFile(data: unknown): GuardRailFile {
  const result = GuardRailFileSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.length ? issue.path.join('.') : '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid guard rail file:\n${issues.join('\n')}`);
  }
  return result.data;
}

export function buildGuardRailSegments(
  segments: readonly { id: string; points: readonly RoutePointLike[] }[],
  groundElevM: (x: number, y: number) => number,
  roadHalfWidthM: number,
): GuardRailSegment[] {
  const built: GuardRailSegment[] = [];
  // Delegate sampling and validation so callers receive the original RangeError.
  for (const segment of segments) {
    const spans = guardRailSpans(segment.points, groundElevM, roadHalfWidthM);
    if (spans.length > 0) built.push({ id: segment.id, spans });
  }
  return built;
}

export function createGuardRailLookup(
  file: Pick<GuardRailFile, 'segments'>,
): (segmentId: string, distM: number, side: 1 | -1) => boolean {
  const bySegment = new Map<string, Record<1 | -1, GuardSpan[]>>();
  // Prepare separate sorted arrays once to keep per-frame queries allocation-free.
  for (const segment of file.segments) {
    const sides: Record<1 | -1, GuardSpan[]> = { [-1]: [], 1: [] };
    for (const span of segment.spans) sides[span.side].push(span);
    sides[-1].sort((a, b) => a.fromM - b.fromM);
    sides[1].sort((a, b) => a.fromM - b.fromM);
    bySegment.set(segment.id, sides);
  }

  return (segmentId, distM, side) => {
    if (!Number.isFinite(distM)) return false;
    const sides = bySegment.get(segmentId);
    if (!sides) return false;
    const spans = sides[side];
    let low = 0;
    let high = spans.length;
    // Upper bound selects the last start at or before the query, including touching spans.
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const span = spans[mid];
      if (span && span.fromM <= distM) low = mid + 1;
      else high = mid;
    }
    const span = spans[low - 1];
    return span !== undefined && distM <= span.toM;
  };
}
