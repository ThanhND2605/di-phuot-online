import { z } from 'zod';

export const PhotoSlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
const color = z.string().regex(/^#[0-9a-fA-F]{6}$(?![\s\S])/);
const nonnegativeNumber = String.raw`(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)`;
const filterFunction = String.raw`(?:(?:brightness|contrast|saturate|sepia|grayscale)\(${nonnegativeNumber}\)|hue-rotate\([+-]?[0-9]+deg\))`;
const filterCss = new RegExp(
  String.raw`^(?:none|${filterFunction}(?: ${filterFunction})*)$(?![\s\S])`,
);

export const PhotoPoseSchema = z
  .object({
    id: PhotoSlugSchema,
    stance: z.enum(['mounted', 'standing']),
  })
  .strict();

export const PhotoFilterSchema = z
  .object({
    id: PhotoSlugSchema,
    css: z.string().regex(filterCss),
  })
  .strict();

export const PhotoFrameSchema = z
  .object({
    id: PhotoSlugSchema,
    style: z.enum(['none', 'polaroid', 'postcard', 'stamp']),
    paper: color,
    ink: color,
  })
  .strict();

export const PhotoOptionsSchema = z
  .object({
    poses: z.array(PhotoPoseSchema).min(1),
    filters: z.array(PhotoFilterSchema).min(1),
    frames: z.array(PhotoFrameSchema).min(1),
  })
  .strict()
  .superRefine((options, ctx) => {
    for (const key of ['poses', 'filters', 'frames'] as const) {
      const ids = new Set<string>();
      for (const [index, option] of options[key].entries()) {
        if (ids.has(option.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [key, index, 'id'],
            message: 'Option IDs must be unique within each array',
          });
        }
        ids.add(option.id);
      }
    }
    if (options.poses.filter((pose) => pose.stance === 'mounted').length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['poses'],
        message: 'Exactly one mounted pose is required',
      });
    }
    if (options.filters.filter((filter) => filter.css === 'none').length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['filters'],
        message: 'Exactly one none filter is required',
      });
    }
  });

export type PhotoPose = z.infer<typeof PhotoPoseSchema>;
export type PhotoFilter = z.infer<typeof PhotoFilterSchema>;
export type PhotoFrame = z.infer<typeof PhotoFrameSchema>;
export type PhotoOptions = z.infer<typeof PhotoOptionsSchema>;

export function parsePhotoOptions(raw: unknown): PhotoOptions {
  return PhotoOptionsSchema.parse(raw);
}
