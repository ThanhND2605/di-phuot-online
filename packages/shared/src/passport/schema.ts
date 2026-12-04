import { z } from 'zod';

export const PASSPORT_SLUG_MAX_LENGTH = 64;
export const PASSPORT_CACHE_VERSION = 1;

export type StampKey = { networkId: string; segmentId: string; stopId: string };
export type PendingStamp = StampKey & { visitedAt: string };
export type ConfirmedStamp = PendingStamp & { createdAt: string };
export type PassportCache = {
  version: 1;
  userId: string;
  confirmed: ConfirmedStamp[];
  pending: PendingStamp[];
};

const slug = z
  .string()
  .min(1)
  .max(PASSPORT_SLUG_MAX_LENGTH)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const timestamp = z.iso.datetime().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
const stampKeySchema = z.strictObject({ networkId: slug, segmentId: slug, stopId: slug });
const pendingStampSchema = stampKeySchema.extend({ visitedAt: timestamp });
const confirmedStampSchema = pendingStampSchema.extend({ createdAt: timestamp });
const passportCacheSchema = z
  .strictObject({
    version: z.literal(PASSPORT_CACHE_VERSION),
    userId: z.uuid(),
    confirmed: z.array(confirmedStampSchema),
    pending: z.array(pendingStampSchema),
  })
  .superRefine((cache, ctx) => {
    // Hai hàng đợi có thể chồng lấp khi phản hồi server và cache cục bộ đến lệch nhau.
    for (const list of ['confirmed', 'pending'] as const) {
      const seen = new Set<string>();
      cache[list].forEach((row, index) => {
        const key = `${row.networkId}/${row.segmentId}/${row.stopId}`;
        if (seen.has(key)) {
          ctx.addIssue({ code: 'custom', path: [list, index], message: 'Duplicate stamp key' });
        }
        seen.add(key);
      });
    }
  });

export function parseStampKey(data: unknown): StampKey {
  return stampKeySchema.parse(data);
}
export function parsePendingStamp(data: unknown): PendingStamp {
  return pendingStampSchema.parse(data);
}
export function parseConfirmedStamp(data: unknown): ConfirmedStamp {
  return confirmedStampSchema.parse(data);
}
export function parsePassportCache(data: unknown): PassportCache {
  return passportCacheSchema.parse(data);
}
