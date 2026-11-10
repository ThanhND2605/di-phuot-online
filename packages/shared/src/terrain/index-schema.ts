import { z } from 'zod';

const TerrainIndexSchema = z
  .object({
    schemaVersion: z.literal(1),
    routeId: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug'),
    tileSizeM: z.literal(512),
    gridSize: z.literal(33),
    radiusM: z.number().finite().positive(),
    attribution: z.array(z.string().min(1)).min(1),
    blocks: z.array(z.string().regex(/^b_-?\d+_-?\d+$/, 'Must be a block key')),
  })
  .strict()
  .superRefine((index, ctx) => {
    const seen = new Set<string>();
    // Report the repeated entry so callers can locate the offending block directly.
    for (const [i, key] of index.blocks.entries()) {
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['blocks', i], message: 'Block keys must be unique' });
      }
      seen.add(key);
    }
  });

export type TerrainIndex = z.infer<typeof TerrainIndexSchema>;

export function parseTerrainIndex(data: unknown): TerrainIndex {
  const result = TerrainIndexSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    });
    throw new Error(`Invalid terrain index:\n${issues.join('\n')}`);
  }
  return result.data;
}
