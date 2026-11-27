import { z } from 'zod';

export const POI_KINDS = ['fuel', 'food', 'lodging', 'repair'] as const;
const PoiKindSchema = z.enum(POI_KINDS);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
const distance = z.number().finite().nonnegative();

export const PoiSchema = z
  .object({
    id: slug,
    segmentId: slug.optional(),
    osmId: z
      .string()
      .regex(
        /^(?:(?:node|way)\/\d+|manual\/[a-z0-9]+(?:-[a-z0-9]+)*)$/,
        'Must be node/<id>, way/<id>, or manual/<slug>',
      ),
    kind: PoiKindSchema,
    name: z.string(),
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
    distM: distance,
    offsetM: distance.max(300, 'POI offset must be at most 300 m'),
  })
  .strict();

export const PoiFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    routeId: slug,
    generatedAt: z.iso.datetime(),
    attribution: z.array(z.string().min(1)).min(1),
    pois: z.array(PoiSchema),
  })
  .strict()
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    const previousDistances = new Map<string, number>();
    for (const [i, poi] of file.pois.entries()) {
      const segmentId = poi.segmentId ?? file.routeId;
      const previous = previousDistances.get(segmentId);
      // Different kinds may share a projected location on the road.
      if (previous !== undefined && poi.distM < previous) {
        ctx.addIssue({
          code: 'custom',
          path: ['pois', i, 'distM'],
          message: 'POI distances must be non-decreasing',
        });
      }
      previousDistances.set(segmentId, poi.distM);
      if (ids.has(poi.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pois', i, 'id'],
          message: 'POI IDs must be unique',
        });
      }
      ids.add(poi.id);
    }
  });

export type PoiKind = z.infer<typeof PoiKindSchema>;
export type Poi = z.infer<typeof PoiSchema>;
export type PoiFile = z.infer<typeof PoiFileSchema>;

export function parsePoiFile(data: unknown): PoiFile {
  const result = PoiFileSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.length ? issue.path.join('.') : '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid POI file:\n${issues.join('\n')}`);
  }
  return result.data;
}
