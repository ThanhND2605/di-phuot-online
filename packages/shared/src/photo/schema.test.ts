import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  PhotoPoseSchema,
  PhotoFilterSchema,
  PhotoFrameSchema,
  PhotoOptionsSchema,
  parsePhotoOptions,
} from './schema.ts';
import type { PhotoOptions } from './schema.ts';

const pose = { id: 'ngoi-xe', stance: 'mounted' as const };
const filter = { id: 'goc', css: 'none' };
const frame = { id: 'khong-khung', style: 'none' as const, paper: '#FFAA00', ink: '#ffaa00' };
function minimal(): PhotoOptions {
  return { poses: [{ ...pose }], filters: [{ ...filter }], frames: [{ ...frame }] };
}

// Strict is an explicit acceptance choice, consistent with route/poi schemas.
function rejects(raw: unknown): void {
  expect(() => PhotoOptionsSchema.parse(raw)).toThrow(ZodError);
  expect(() => parsePhotoOptions(raw)).toThrow(ZodError);
}

describe('photo options schema (photo-design §1.3, strict)', () => {
  it('parses the minimal valid set through both public entry points', () => {
    expect(parsePhotoOptions(minimal())).toEqual(minimal());
    expect(PhotoOptionsSchema.parse(minimal())).toEqual(minimal());
  });
  it('exports usable schemas for each option', () => {
    expect(PhotoPoseSchema.parse(pose)).toEqual(pose);
    expect(PhotoFilterSchema.parse(filter)).toEqual(filter);
    expect(PhotoFrameSchema.parse(frame)).toEqual(frame);
  });
  it('accepts additional standing poses alongside the unique mounted pose', () => {
    const standing = { id: 'vay-tay', stance: 'standing' as const };
    const options = { ...minimal(), poses: [pose, standing] };
    expect(PhotoPoseSchema.parse(standing)).toEqual(standing);
    expect(PhotoOptionsSchema.parse(options)).toEqual(options);
    expect(parsePhotoOptions(options)).toEqual(options);
  });
  it.each(['poses', 'filters', 'frames'] as const)('rejects an empty %s array', (key) => {
    rejects({ ...minimal(), [key]: [] });
  });
  it.each(['poses', 'filters', 'frames'] as const)('rejects duplicate ids within %s', (key) => {
    const options = minimal();
    // Keep mounted/none cardinality valid, so duplicate tests isolate ID uniqueness.
    const extras = {
      poses: [
        { id: 'same', stance: 'standing' },
        { id: 'same', stance: 'standing' },
      ],
      filters: [
        { id: 'same', css: 'sepia(1)' },
        { id: 'same', css: 'contrast(1)' },
      ],
      frames: [
        { ...frame, id: 'same' },
        { ...frame, id: 'same' },
      ],
    };
    rejects({ ...options, [key]: [...options[key], ...extras[key]] });
  });
  it('allows an id shared across different arrays', () => {
    const options = {
      poses: [{ ...pose, id: 'same' }],
      filters: [{ ...filter, id: 'same' }],
      frames: [{ ...frame, id: 'same' }],
    };
    expect(parsePhotoOptions(options)).toEqual(options);
  });
  it('rejects zero mounted poses', () => {
    rejects({ ...minimal(), poses: [{ id: 'standing', stance: 'standing' }] });
  });
  it('rejects two mounted poses with distinct ids', () => {
    rejects({ ...minimal(), poses: [pose, { ...pose, id: 'other' }] });
  });
  it('rejects zero none filters', () => {
    rejects({ ...minimal(), filters: [{ id: 'sepia', css: 'sepia(1)' }] });
  });
  it('rejects two none filters with distinct ids', () => {
    rejects({ ...minimal(), filters: [filter, { ...filter, id: 'other' }] });
  });
  it.each([
    'sepia(0.3) saturate(1.2) brightness(1.05)',
    'hue-rotate(-15deg)',
    'grayscale(1) contrast(1.1)',
    'brightness(0)',
    'hue-rotate(15deg)',
  ])('accepts permitted CSS %s', (css) => {
    const options = { ...minimal(), filters: [filter, { id: 'effect', css }] };
    expect(PhotoFilterSchema.parse({ id: 'effect', css })).toEqual({ id: 'effect', css });
    expect(parsePhotoOptions(options)).toEqual(options);
  });
  it.each([
    'blur(2px)',
    'url(#x)',
    'sepia(-1)',
    'sepia(0.3)  saturate(1)',
    'hue-rotate(1.5deg)',
    '',
    'drop-shadow(...)',
    ' sepia(1)',
    'sepia(1) ',
    'sepia(1)\tsaturate(1)',
    'sepia(1)\nsaturate(1)',
    'none sepia(1)',
  ])('rejects forbidden CSS %j with ZodError', (css) => {
    expect(() => PhotoFilterSchema.parse({ id: 'effect', css })).toThrow(ZodError);
    rejects({ ...minimal(), filters: [filter, { id: 'effect', css }] });
  });
  it.each(['paper', 'ink'] as const)('accepts uppercase/lowercase six-digit %s', (key) => {
    for (const color of ['#FFAA00', '#ffaa00']) {
      const value = { ...frame, [key]: color };
      expect(PhotoFrameSchema.parse(value)).toEqual(value);
    }
  });
  for (const key of ['paper', 'ink'] as const) {
    it.each(['#fff', 'red', '#ggaa00'])(`rejects invalid ${key} %s`, (color) => {
      expect(() => PhotoFrameSchema.parse({ ...frame, [key]: color })).toThrow(ZodError);
    });
  }
  for (const id of ['Ngoi Xe', 'a--b']) {
    it(`rejects invalid slug ${id} in all option types`, () => {
      expect(() => PhotoPoseSchema.parse({ ...pose, id })).toThrow(ZodError);
      expect(() => PhotoFilterSchema.parse({ ...filter, id })).toThrow(ZodError);
      expect(() => PhotoFrameSchema.parse({ ...frame, id })).toThrow(ZodError);
    });
  }
  it.each(['none', 'polaroid', 'postcard', 'stamp'])('accepts frame style %s', (style) => {
    expect(PhotoFrameSchema.parse({ ...frame, style })).toEqual({ ...frame, style });
  });
  it('rejects unknown stance and frame style', () => {
    expect(() => PhotoPoseSchema.parse({ ...pose, stance: 'flying' })).toThrow(ZodError);
    expect(() => PhotoFrameSchema.parse({ ...frame, style: 'fancy' })).toThrow(ZodError);
  });
  it('rejects unknown fields at root and at every option object (strict)', () => {
    rejects({ ...minimal(), extra: true });
    expect(() => PhotoPoseSchema.parse({ ...pose, extra: true })).toThrow(ZodError);
    expect(() => PhotoFilterSchema.parse({ ...filter, extra: true })).toThrow(ZodError);
    expect(() => PhotoFrameSchema.parse({ ...frame, extra: true })).toThrow(ZodError);
    for (const key of ['poses', 'filters', 'frames'] as const) {
      const options = minimal();
      rejects({ ...options, [key]: options[key].map((option) => ({ ...option, extra: true })) });
    }
  });
});
