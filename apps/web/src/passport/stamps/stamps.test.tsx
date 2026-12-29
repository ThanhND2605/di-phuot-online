import { haGiangNetwork } from '@phuot/content';
import { buildPassportCatalog } from '@phuot/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TEXT_PAIRS } from '../../ui/color-pairs';
import { Stamp } from './Stamp';
import { neutralStamp, stampDrawings } from './stamp-drawings';

const landmarks = buildPassportCatalog(haGiangNetwork);
const drawings = Object.entries(stampDrawings);
const html = (id: string, earned = true, label?: string) =>
  renderToStaticMarkup(<Stamp id={id} size={72} earned={earned} label={label} />);
const NEW_PLACE = 'noi-chua-ai-ve';

describe('stamp drawings', () => {
  it('cover every landmark of the content and nothing else', () => {
    expect(landmarks).toHaveLength(11);
    expect(Object.keys(stampDrawings).sort()).toEqual(landmarks.map(({ stopId }) => stopId).sort());
    for (const { stopId } of landmarks) expect(html(stopId), stopId).not.toBe(html(NEW_PLACE));
  });

  it('are all different, in the picture and in the outline', () => {
    const pictures = drawings.map(([, { marks }]) => marks.map(({ d }) => d).join());
    expect(new Set(pictures).size).toBe(drawings.length);
    const marks = drawings.flatMap(([, drawing]) => drawing.marks.map(({ d }) => d));
    // Chỉ vòng tròn mảnh bên trong là dùng chung, cho hai dấu Quản Bạ và Mèo Vạc.
    expect(marks.length - new Set(marks).size).toBe(1);
    expect(new Set(drawings.map(([, { outline }]) => outline)).size).toBe(drawings.length - 1);
  });

  it.each(landmarks)('$stopId carries its own name, as spelled in the content', (landmark) => {
    const { name, tilt, ink } = stampDrawings[landmark.stopId]!;
    expect(name!.text.length).toBeGreaterThan(5);
    // Có bề ngang cố định thì font chưa tải xong chữ vẫn không đè lên viền.
    expect(name!.width).toBeGreaterThan(40);
    expect(name!.width).toBeLessThan(80);
    expect(landmark.name.toLocaleUpperCase('vi')).toContain(name!.text);
    // Nghiêng nhẹ: thẳng quá thì giống in, nghiêng quá thì khó đọc tên.
    expect(Math.abs(tilt)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(tilt)).toBeLessThanOrEqual(9);
    for (const paper of ['paper', 'cream'])
      expect(TEXT_PAIRS, `${ink} on ${paper}`).toContainEqual([ink, paper]);
  });

  it('have well formed paths', () => {
    for (const [id, { outline, marks }] of [...drawings, [NEW_PLACE, neutralStamp] as const])
      for (const d of [outline, ...marks.map((mark) => mark.d)]) {
        expect(d, id).toMatch(/^M/);
        expect(d, id).not.toMatch(/NaN|undefined|e-/);
      }
  });
});

describe('Stamp', () => {
  it('shows ink, picture and name once the place is visited', () => {
    const markup = html('ma-pi-leng');
    expect(markup).toContain('color:var(--ui-ink-blue)');
    expect(markup).toContain('rotate:6deg');
    expect(markup).toContain(stampDrawings['ma-pi-leng']!.marks[0]!.d);
    expect(markup).toContain('>MÃ PÍ LÈNG</text>');
    expect(markup).toContain('width="72"');
  });

  it('is only an outline with the name before that', () => {
    const markup = html('tp-ha-giang', false);
    expect(markup).toContain('stamp-empty');
    expect(markup).toContain(stampDrawings['tp-ha-giang']!.outline);
    expect(markup.match(/<path/g)).toHaveLength(1);
    expect(markup.match(/<text/g)).toHaveLength(1);
    expect(markup).toContain('>HÀ GIANG</text>');
    expect(markup).not.toContain('style=');
  });

  it.each([NEW_PLACE, 'constructor', ''])('falls back to the neutral stamp for "%s"', (id) => {
    expect(html(id)).toContain(neutralStamp.marks[1]!.d);
    expect(html(id)).not.toContain('<text');
    expect(html(id, false).match(/<path/g)).toHaveLength(1);
  });

  it('is an image with a name when labelled, and hidden otherwise', () => {
    const named = html('du-gia', true, 'Dấu Du Già');
    expect(named).toContain('role="img" aria-label="Dấu Du Già"');
    expect(named).not.toContain('aria-hidden');
    expect(html('du-gia')).toContain('aria-hidden="true"');
    expect(html('du-gia')).not.toContain('role=');
  });
});
