import { z } from 'zod';

export const WaterPointSchema = z
  .object({ x: z.number().finite(), y: z.number().finite(), levelM: z.number().finite() })
  .strict();
export const RiverSchema = z
  .object({
    id: z.string().regex(/^way\/\d+#\d+$/),
    name: z.string(),
    widthM: z.number().finite().min(5).max(300),
    points: z.array(WaterPointSchema).min(2),
  })
  .strict();
export const WaterFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    routeId: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    generatedAt: z.iso.datetime(),
    attribution: z.array(z.string().min(1)).min(1),
    rivers: z.array(RiverSchema),
  })
  .strict()
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    for (const [i, river] of file.rivers.entries()) {
      if (ids.has(river.id))
        ctx.addIssue({
          code: 'custom',
          path: ['rivers', i, 'id'],
          message: 'River IDs must be unique',
        });
      ids.add(river.id);
    }
  });

export type WaterPoint = z.infer<typeof WaterPointSchema>;
export type River = z.infer<typeof RiverSchema>;
export type WaterFile = z.infer<typeof WaterFileSchema>;

export function parseWaterFile(data: unknown): WaterFile {
  const result = WaterFileSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.length ? issue.path.join('.') : '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid water file:\n${issues.join('\n')}`);
  }
  return result.data;
}
