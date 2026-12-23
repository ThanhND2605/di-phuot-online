import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { KEEPSAKE_KINDS, type Keepsake } from './keepsake.ts';
import {
  MAX_BIKE_STICKERS,
  MAX_PRESENCE_KEEPSAKES,
  sanitizeWorn,
  reconcileWorn,
  wearKeepsake,
  takeOffKeepsake,
  autoWearKeepsakes,
} from '../index.ts';
const catalog: readonly Keepsake[] = Object.freeze(
  KEEPSAKE_KINDS.flatMap((kind) =>
    Array.from({ length: 4 }, (_, i) => Object.freeze({ id: kind + '-' + i, kind })),
  ),
);
const frozen = (ids: string[]) => Object.freeze(ids);
describe('wear acceptance', () => {
  it('exports slot and wire limits', () => {
    expect(MAX_BIKE_STICKERS).toBe(3);
    expect(MAX_PRESENCE_KEEPSAKES).toBe(12);
  });
  it('preserves order, removes unknown, duplicates and frames', () => {
    expect(
      sanitizeWorn(frozen(['wrist-0', 'missing', 'head-0', 'wrist-0', 'photo-frame-0']), catalog),
    ).toEqual(['wrist-0', 'head-0']);
  });
  it.each(['bag-charm', 'wrist', 'neck', 'head'])(
    'retains first %s and replaces it on explicit wear',
    (kind) => {
      const worn = frozen([kind + '-0', 'bike-sticker-0']);
      expect(sanitizeWorn(frozen([...worn, kind + '-1']), catalog)).toEqual([...worn]);
      expect(wearKeepsake(worn, kind + '-1', catalog)).toEqual(['bike-sticker-0', kind + '-1']);
    },
  );
  it('retains first three stickers, explicit fourth removes oldest sticker', () => {
    const worn = frozen(['bike-sticker-0', 'head-0', 'bike-sticker-1', 'bike-sticker-2']);
    expect(sanitizeWorn(frozen([...worn, 'bike-sticker-3']), catalog)).toEqual([...worn]);
    expect(wearKeepsake(worn, 'bike-sticker-3', catalog)).toEqual([
      'head-0',
      'bike-sticker-1',
      'bike-sticker-2',
      'bike-sticker-3',
    ]);
  });
  it.each(['missing', 'photo-frame-0', 'wrist-0'])(
    'invalid or already worn %s only sanitizes',
    (id) => {
      expect(wearKeepsake(frozen(['wrist-0', 'wrist-1', 'missing']), id, catalog)).toEqual([
        'wrist-0',
      ]);
    },
  );
  it('filters ownership before allocating slots', () => {
    expect(reconcileWorn(frozen(['wrist-0', 'wrist-1']), frozen(['wrist-1']), catalog)).toEqual([
      'wrist-1',
    ]);
  });
  it('auto fills empty slots in earned order without replacement', () => {
    const worn = frozen(['wrist-0', 'bike-sticker-0', 'bike-sticker-1', 'bike-sticker-2']);
    expect(
      autoWearKeepsakes(
        worn,
        frozen(['wrist-1', 'head-0', 'head-1', 'bike-sticker-3', 'photo-frame-0', 'missing']),
        catalog,
      ),
    ).toEqual([...worn, 'head-0']);
  });
  it('takes off all occurrences and preserves other order', () => {
    expect(takeOffKeepsake(frozen(['head-0', 'wrist-0', 'head-0', 'neck-0']), 'head-0')).toEqual([
      'wrist-0',
      'neck-0',
    ]);
  });
  const ids = fc.array(fc.constantFrom(...catalog.map((k) => k.id), 'missing'), { maxLength: 50 });
  it('property: sanitation is idempotent, unique and obeys every slot limit', () => {
    fc.assert(
      fc.property(ids, (values) => {
        const result = sanitizeWorn(frozen(values), catalog);
        expect(sanitizeWorn(frozen(result), catalog)).toEqual(result);
        expect(new Set(result).size).toBe(result.length);
        expect(
          result.every((id) => catalog.some((k) => k.id === id && k.kind !== 'photo-frame')),
        ).toBe(true);
        for (const kind of KEEPSAKE_KINDS)
          expect(
            result.filter((id) => catalog.some((k) => k.id === id && k.kind === kind)).length,
          ).toBeLessThanOrEqual(kind === 'bike-sticker' ? 3 : kind === 'photo-frame' ? 0 : 1);
      }),
    );
  });
  it('property: wear then take off never retains the requested id', () => {
    fc.assert(
      fc.property(ids, fc.constantFrom(...catalog.map((k) => k.id)), (values, id) => {
        const result = wearKeepsake(frozen(values), id, catalog);
        expect(takeOffKeepsake(frozen(result), id)).not.toContain(id);
      }),
    );
  });
});
it('auto wears only first earned item of a vacant kind', () => {
  expect(autoWearKeepsakes(frozen([]), frozen(['wrist-0', 'wrist-1']), catalog)).toEqual([
    'wrist-0',
  ]);
});
