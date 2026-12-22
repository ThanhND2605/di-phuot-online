import { z } from 'zod';

export const KEEPSAKE_KINDS = [
  'bike-sticker',
  'bag-charm',
  'wrist',
  'neck',
  'head',
  'photo-frame',
] as const;
export type Keepsake = { id: string; kind: (typeof KEEPSAKE_KINDS)[number] };
const schema = z
  .array(
    z.strictObject({
      id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      kind: z.enum(KEEPSAKE_KINDS),
    }),
  )
  .superRefine((entries, context) => {
    const ids = new Set<string>();
    for (const [index, entry] of entries.entries()) {
      if (ids.has(entry.id))
        context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Duplicate keepsake id' });
      ids.add(entry.id);
    }
  });

export function parseKeepsakes(data: unknown): Keepsake[] {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const errors = result.error.issues.flatMap((issue) => {
    // Bổ sung khóa lạ vào đường dẫn để người soạn tìm đúng thuộc tính bị sai.
    const paths =
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => [...issue.path, key])
        : [issue.path];
    return paths.map((path) => `${path.join('.')}: ${issue.message}`);
  });
  throw new Error(`Invalid keepsakes:\n${errors.join('\n')}`);
}
