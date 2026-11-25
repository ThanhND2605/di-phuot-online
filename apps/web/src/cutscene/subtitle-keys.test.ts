import { expect, it } from 'vitest';
import { cutscenes } from '@phuot/content';
import { vi } from '../i18n/vi';
import { en } from '../i18n/en';

it('provides Vietnamese and English for every content subtitle', () => {
  for (const cutscene of cutscenes) {
    for (const shot of cutscene.shots) {
      for (const { key } of shot.subtitles) {
        expect(Object.hasOwn(vi, key), `vi: ${key}`).toBe(true);
        expect(Object.hasOwn(en, key), `en: ${key}`).toBe(true);
      }
    }
  }
});
