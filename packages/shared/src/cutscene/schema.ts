import { z } from 'zod';

const finite = z.number().finite();
// Metres relative to the player's bike heading; the renderer maps these to world space.
export const LocalSchema = z.object({ right: finite, up: finite, forward: finite }).strict();
const CameraKeyframeSchema = z
  .object({ atS: finite.nonnegative(), position: LocalSchema, lookAt: LocalSchema })
  .strict();
const ActorKeyframeSchema = z
  .object({
    atS: finite.nonnegative(),
    position: LocalSchema,
    headingRad: finite,
    action: z.enum([
      'idle',
      'walk',
      'wave',
      'kneel',
      'push',
      'hand-over',
      'eat',
      'fix',
      'lie',
      'sit',
    ]),
  })
  .strict();
const propLooks = [
  'corn-grill',
  'corn-cob',
  'first-aid-kit',
  'tow-cart',
  'toolbox',
  'bike',
  'sleeping-mat',
  'lantern',
  'house-front',
  'fuel-pump',
  'cafe-table',
  'stool',
  'noodle-bowl',
  'thang-co-pot',
  'porridge-bowl',
  'tea-set',
];
export const ActorSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(['rider', 'villager', 'prop']),
    look: z.string().min(1).optional(),
    keyframes: z.array(ActorKeyframeSchema).min(1, 'Actor needs at least one keyframe'),
  })
  .strict()
  .superRefine((actor, ctx) => {
    if (actor.kind === 'prop' && actor.look !== undefined && !propLooks.includes(actor.look)) {
      ctx.addIssue({ code: 'custom', path: ['look'], message: 'Unknown prop look' });
    }
  });

export const ShotSchema = z
  .object({
    // Omission preserves legacy data; the stage interprets it as daylight.
    light: z.enum(['day', 'night', 'dawn']).optional(),
    durationS: finite
      .min(0.5, 'Shot duration must be at least 0.5 s')
      .max(20, 'Shot duration must be at most 20 s'),
    camera: z
      .object({
        keyframes: z.array(CameraKeyframeSchema).min(1, 'Camera needs at least one keyframe'),
      })
      .strict(),
    actors: z.array(ActorSchema),
    subtitles: z.array(
      z
        .object({ key: z.string().min(1), fromS: finite.nonnegative(), toS: finite.nonnegative() })
        .strict(),
    ),
  })
  .strict()
  .superRefine((shot, ctx) => {
    const checkFrames = (frames: { atS: number }[], path: (string | number)[]) => {
      for (const [i, frame] of frames.entries()) {
        if (frame.atS > shot.durationS) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, i, 'atS'],
            message: 'Keyframe time must not exceed shot duration',
          });
        }
        if (i > 0 && frame.atS <= frames[i - 1]!.atS) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, i, 'atS'],
            message: 'Keyframe times must be strictly increasing',
          });
        }
      }
    };
    checkFrames(shot.camera.keyframes, ['camera', 'keyframes']);
    const ids = new Set<string>();
    for (const [i, actor] of shot.actors.entries()) {
      if (ids.has(actor.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['actors', i, 'id'],
          message: 'Actor IDs must be unique within a shot',
        });
      }
      ids.add(actor.id);
      checkFrames(actor.keyframes, ['actors', i, 'keyframes']);
    }
    for (const [i, subtitle] of shot.subtitles.entries()) {
      if (subtitle.fromS >= subtitle.toS) {
        ctx.addIssue({
          code: 'custom',
          path: ['subtitles', i, 'toS'],
          message: 'Subtitle fromS must be less than toS',
        });
      }
      if (subtitle.toS > shot.durationS) {
        ctx.addIssue({
          code: 'custom',
          path: ['subtitles', i, 'toS'],
          message: 'Subtitle end must not exceed shot duration',
        });
      }
    }
  });

const CutsceneGroupActivitySchema = z.enum([
  'eating',
  'repairing',
  'sleeping',
  'first-aid',
  'rescue',
  'refueling',
  'resting',
]);
export type CutsceneGroupActivity = z.infer<typeof CutsceneGroupActivitySchema>;

export const CutsceneSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Cutscene ID must be kebab-case'),
    groupActivity: CutsceneGroupActivitySchema.optional(),
    shots: z.array(ShotSchema).min(1, 'Cutscene needs at least one shot'),
  })
  .strict();

export type Local = z.infer<typeof LocalSchema>;
export type Actor = z.infer<typeof ActorSchema>;
export type Shot = z.infer<typeof ShotSchema>;
export type Cutscene = z.infer<typeof CutsceneSchema>;

export function parseCutscene(input: unknown): Cutscene {
  return CutsceneSchema.parse(input);
}
