import { z } from 'zod';

import { RoutePointSchema, RouteStopSchema } from '../route/schema.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
const distance = z.number().finite().nonnegative();

export const NetworkSegmentSchema = z
  .object({
    id: slug,
    name: z.string().min(1),
    lengthM: z.number().finite().positive(),
    points: z.array(RoutePointSchema).min(2),
    stops: z.array(RouteStopSchema),
  })
  .strict()
  .superRefine((segment, ctx) => {
    if (segment.points[0]?.distM !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['points', 0, 'distM'],
        message: 'First point distance must be 0',
      });
    }
    // Interpolation requires a positive denominator between consecutive samples.
    for (let i = 1; i < segment.points.length; i++) {
      if (segment.points[i]!.distM <= segment.points[i - 1]!.distM) {
        ctx.addIssue({
          code: 'custom',
          path: ['points', i, 'distM'],
          message: 'Point distances must be strictly increasing',
        });
      }
    }
    const last = segment.points.at(-1);
    if (last && Math.abs(last.distM - segment.lengthM) > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['points', segment.points.length - 1, 'distM'],
        message: 'Last point distance must be within 1 m of lengthM',
      });
    }
    for (const [i, stop] of segment.stops.entries()) {
      if (stop.distM > segment.lengthM) {
        ctx.addIssue({
          code: 'custom',
          path: ['stops', i, 'distM'],
          message: 'Stop distance must not exceed lengthM',
        });
      }
      const previous = segment.stops[i - 1];
      if (previous && stop.distM < previous.distM) {
        ctx.addIssue({
          code: 'custom',
          path: ['stops', i, 'distM'],
          message: 'Stop distances must be non-decreasing',
        });
      }
    }
  });

export const JunctionSchema = z
  .object({
    id: slug,
    attachments: z.array(z.object({ segmentId: slug, distM: distance }).strict()).min(2),
  })
  .strict();

export const RoadNetworkSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: slug,
    name: z.string().min(1),
    attribution: z.array(z.string().min(1)).min(1),
    generatedAt: z.iso.datetime(),
    origin: z
      .object({
        lat: z.number().finite().min(-90).max(90),
        lon: z.number().finite().min(-180).max(180),
      })
      .strict(),
    segments: z.array(NetworkSegmentSchema).min(1),
    junctions: z.array(JunctionSchema),
  })
  .strict()
  .superRefine((network, ctx) => {
    const segments = new Map<string, NetworkSegment>();
    const stopIds = new Set<string>();
    for (const [i, segment] of network.segments.entries()) {
      if (segments.has(segment.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['segments', i, 'id'],
          message: 'Segment IDs must be unique',
        });
      }
      segments.set(segment.id, segment);
      for (const [j, stop] of segment.stops.entries()) {
        if (stopIds.has(stop.id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['segments', i, 'stops', j, 'id'],
            message: 'Stop IDs must be unique across the network',
          });
        }
        stopIds.add(stop.id);
      }
    }
    const junctionIds = new Set<string>();
    const attachmentOwners = new Map<string, string>();
    for (const [i, junction] of network.junctions.entries()) {
      if (junctionIds.has(junction.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['junctions', i, 'id'],
          message: 'Junction IDs must be unique',
        });
      }
      junctionIds.add(junction.id);
      const attached = new Set<string>();
      const locations: { x: number; y: number }[] = [];
      for (const [j, attachment] of junction.attachments.entries()) {
        const path = ['junctions', i, 'attachments', j];
        const locationKey = `${attachment.segmentId}\0${attachment.distM}`;
        const previousJunctionId = attachmentOwners.get(locationKey);
        if (previousJunctionId !== undefined && previousJunctionId !== junction.id) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'distM'],
            message: 'Different junctions cannot attach to the same segment at the same distance',
          });
        } else {
          attachmentOwners.set(locationKey, junction.id);
        }
        if (attached.has(attachment.segmentId)) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'segmentId'],
            message: 'A segment may attach only once per junction',
          });
        }
        attached.add(attachment.segmentId);
        const segment = segments.get(attachment.segmentId);
        if (!segment) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'segmentId'],
            message: 'Unknown segment',
          });
          continue;
        }
        if (attachment.distM > segment.lengthM) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'distM'],
            message: 'Attachment distance must not exceed lengthM',
          });
          continue;
        }
        // Child validation already reports missing samples; avoid sampling invalid geometry.
        if (segment.points.length < 2) continue;
        const location = sampleRouteAt(segment.points, attachment.distM);
        for (const previous of locations) {
          if (Math.hypot(location.x - previous.x, location.y - previous.y) > 5) {
            ctx.addIssue({
              code: 'custom',
              path,
              message: 'Every pair of attachments must be within 5 m',
            });
          }
        }
        locations.push(location);
      }
    }
  });

export type NetworkSegment = z.infer<typeof NetworkSegmentSchema>;
export type Junction = z.infer<typeof JunctionSchema>;
export type RoadNetwork = z.infer<typeof RoadNetworkSchema>;

export function parseRoadNetwork(data: unknown): RoadNetwork {
  return RoadNetworkSchema.parse(data);
}
