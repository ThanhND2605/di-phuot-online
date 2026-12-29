import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEXT_PAIRS } from './color-pairs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const tokensCss = read('../styles/tokens.css');
const uiCss = read('./ui.css');
const colors = new Map(
  [...tokensCss.matchAll(/--ui-([\w-]+):\s*(#[0-9a-f]{6});/g)].map((match) => [
    match[1]!,
    match[2]!,
  ]),
);

/** Độ sáng tương đối theo WCAG 2. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

describe('colours of the new interface', () => {
  it('measures contrast the way WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    // Hai cặp trong bản vẽ không đạt, lý do có thêm pink-text và red-text.
    expect(contrast(colors.get('cream')!, colors.get('pink')!)).toBeLessThan(4.5);
    expect(contrast(colors.get('cream')!, colors.get('red')!)).toBeLessThan(4.5);
  });

  it.each(TEXT_PAIRS)('%s on %s is easy to read', (text, background) => {
    expect(colors.has(text), text).toBe(true);
    expect(colors.has(background), background).toBe(true);
    expect(contrast(colors.get(text)!, colors.get(background)!)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps every colour in tokens.css so the table above covers it', () => {
    expect(uiCss.match(/#[0-9a-f]{3,8}\b/gi)).toBeNull();
  });

  it('only uses variables that exist', () => {
    const defined = new Set(
      [...`${tokensCss}${uiCss}`.matchAll(/(--ui-[\w-]+):/g)].map((match) => match[1]),
    );
    // Slider đặt vị trí núm từ React.
    defined.add('--ui-slider-at');
    const used = [...uiCss.matchAll(/var\((--ui-[\w-]+)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(50);
    expect(used.filter((name) => !defined.has(name))).toEqual([]);
  });
});
