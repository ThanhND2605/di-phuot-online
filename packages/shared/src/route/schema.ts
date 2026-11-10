import { z } from 'zod';

export const STOP_KINDS = [
  'start',
  'scenic',
  'checkin',
  'rest',
  'overnight',
  'highlight',
  'finish',
] as const;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
const latitude = z.number().finite().min(-90).max(90);
const longitude = z.number().finite().min(-180).max(180);
const distance = z.number().finite().nonnegative();
const StopKindSchema = z.enum(STOP_KINDS);

export const RoutePointSchema = z
  .object({
    lat: latitude,
    lon: longitude,
    x: z.number().finite(),
    y: z.number().finite(),
    elevM: z.number().finite().min(-100).max(9000),
    distM: distance,
  })
  .strict();

export const RouteStopSchema = z
  .object({
    id: slug,
    name: z.string().min(1),
    kind: StopKindSchema,
    lat: latitude,
    lon: longitude,
    distM: distance,
    offsetM: distance,
  })
  .strict();

export const RouteSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: slug,
    name: z.string().min(1),
    attribution: z.array(z.string().min(1)).min(1),
    generatedAt: z.iso.datetime(),
    origin: z.object({ lat: latitude, lon: longitude }).strict(),
    lengthM: z.number().finite().positive(),
    points: z.array(RoutePointSchema).min(2),
    stops: z.array(RouteStopSchema),
  })
  .strict()
  .superRefine((route, ctx) => {
    if (route.points[0]?.distM !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['points', 0, 'distM'],
        message: 'First point distance must be 0',
      });
    }

    // The client interpolates by distance; equal distances would create a zero denominator.
    for (let i = 1; i < route.points.length; i++) {
      const previous = route.points[i - 1];
      const current = route.points[i];
      if (previous && current && current.distM <= previous.distM) {
        ctx.addIssue({
          code: 'custom',
          path: ['points', i, 'distM'],
          message: 'Point distances must be strictly increasing',
        });
      }
    }

    const lastPoint = route.points.at(-1);
    if (lastPoint && Math.abs(lastPoint.distM - route.lengthM) > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['points', route.points.length - 1, 'distM'],
        message: 'Last point distance must be within 1 m of lengthM',
      });
    }

    const stopIds = new Set<string>();
    for (const [i, stop] of route.stops.entries()) {
      if (stop.distM > route.lengthM + 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['stops', i, 'distM'],
          message: 'Stop distance must not exceed lengthM by more than 1 m',
        });
      }

      const previous = route.stops[i - 1];
      if (previous && stop.distM < previous.distM) {
        ctx.addIssue({
          code: 'custom',
          path: ['stops', i, 'distM'],
          message: 'Stop distances must be non-decreasing',
        });
      }

      if (stopIds.has(stop.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['stops', i, 'id'],
          message: 'Stop IDs must be unique',
        });
      }
      stopIds.add(stop.id);
    }
  });

export type StopKind = z.infer<typeof StopKindSchema>;
export type RoutePoint = z.infer<typeof RoutePointSchema>;
export type RouteStop = z.infer<typeof RouteStopSchema>;
export type Route = z.infer<typeof RouteSchema>;

export function parseRoute(data: unknown): Route {
  const result = RouteSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    });
    throw new Error(`Invalid route:\n${issues.join('\n')}`);
  }
  return result.data;
}
