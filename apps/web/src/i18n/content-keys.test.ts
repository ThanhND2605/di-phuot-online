import { cutscenes, eventDefs, haGiangPois, items } from '@phuot/content';
import { describe, expect, it } from 'vitest';
import { en } from './en';
import { vi } from './vi';

describe('content translation keys', () => {
  it('defines every event card title, body, choice and conditional message in both locales', () => {
    const keys = new Set<string>(['event.missingItem', 'poi.success', 'poi.insufficientFunds']);
    for (const event of eventDefs) {
      keys.add(`event.${event.id}.title`);
      keys.add(`event.${event.id}.body`);
      for (const choice of event.choices) keys.add(`event.${event.id}.${choice.id}`);
    }
    for (const key of keys) {
      expect(vi[key as keyof typeof vi], `vi missing or empty: ${key}`).toBeTruthy();
      expect(en[key as keyof typeof en], `en missing or empty: ${key}`).toBeTruthy();
    }
  });

  it('defines every prep item key in both locales', () => {
    for (const item of items) {
      const key = `prep.${item.id}` as keyof typeof vi;
      expect(vi[key], `vi missing or empty: ${key}`).toBeTruthy();
      expect(en[key], `en missing or empty: ${key}`).toBeTruthy();
    }
  });

  it('defines every cutscene subtitle and POI kind key in both locales', () => {
    const keys = new Set<string>();
    for (const cutscene of cutscenes) {
      for (const shot of cutscene.shots) {
        for (const subtitle of shot.subtitles) keys.add(subtitle.key);
      }
    }
    for (const poi of haGiangPois.pois) keys.add(`poi.${poi.kind}`);
    for (const key of keys) {
      expect(vi[key as keyof typeof vi], `vi missing or empty: ${key}`).toBeTruthy();
      expect(en[key as keyof typeof en], `en missing or empty: ${key}`).toBeTruthy();
    }
  });

  it('uses only unaccented Latin letters in English messages', () => {
    const violations = Object.entries(en)
      .filter(([, value]) =>
        [...value].some((character) => /\p{L}/u.test(character) && !/[A-Za-z]/.test(character)),
      )
      .map(([key]) => key);
    expect(violations, `English entries with non-ASCII letters: ${violations.join(', ')}`).toEqual(
      [],
    );
  });
});
