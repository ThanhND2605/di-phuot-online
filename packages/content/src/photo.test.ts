import { parsePhotoOptions } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { photoOptions } from './photo.ts';

describe('photo options content', () => {
  it('contains the contracted options in order', () => {
    expect(photoOptions.poses.map(({ id }) => id)).toEqual([
      'ngoi-xe',
      'vay-tay',
      'chu-v',
      'dang-tay',
    ]);
    expect(photoOptions.filters.map(({ id }) => id)).toEqual([
      'goc',
      'nang-am',
      'phim-cu',
      'suong-som',
      'den-trang',
    ]);
    expect(photoOptions.frames.map(({ id }) => id)).toEqual([
      'khong-khung',
      'polaroid',
      'buu-thiep',
      'tem',
    ]);
    expect(
      photoOptions.poses.filter(({ stance }) => stance === 'mounted').map(({ id }) => id),
    ).toEqual(['ngoi-xe']);
    expect(photoOptions.filters.filter(({ css }) => css === 'none').map(({ id }) => id)).toEqual([
      'goc',
    ]);
    expect(photoOptions.frames.map(({ style }) => style)).toEqual([
      'none',
      'polaroid',
      'postcard',
      'stamp',
    ]);
  });

  it('round-trips through the schema and rejects unsupported CSS filters', () => {
    expect(parsePhotoOptions(photoOptions)).toEqual(photoOptions);

    const invalid = {
      ...photoOptions,
      filters: photoOptions.filters.map((filter) =>
        filter.id === 'nang-am' ? { ...filter, css: 'blur(1px)' } : filter,
      ),
    };

    expect(() => parsePhotoOptions(invalid)).toThrow(expect.objectContaining({ name: 'ZodError' }));
  });
});
