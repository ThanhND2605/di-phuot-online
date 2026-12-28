import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { ICON_NAMES, iconShapes, type IconShape } from './icon-shapes';
import { Icon } from './icons';
import { KmStone } from './KmStone';
import { Slider } from './Slider';
import { TextField } from './TextField';

const html = (node: ReactNode) => renderToStaticMarkup(node);
const attribute = (markup: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`).exec(markup)?.[1];

describe('Icon', () => {
  it('is an image with a name when labelled, and hidden otherwise', () => {
    const named = html(<Icon name="camera" label="Chụp ảnh" />);
    expect(attribute(named, 'role')).toBe('img');
    expect(attribute(named, 'aria-label')).toBe('Chụp ảnh');
    expect(named).not.toContain('aria-hidden');
    const silent = html(<Icon name="camera" size={20} />);
    expect(attribute(silent, 'aria-hidden')).toBe('true');
    expect(attribute(silent, 'width')).toBe('20');
    expect(silent).not.toContain('role=');
  });

  it.each(ICON_NAMES)(
    '%s has at most one accent colour and one line weight for each kind',
    (name) => {
      const shapes: readonly IconShape[] = iconShapes[name];
      expect(shapes.length).toBeGreaterThan(0);
      expect(shapes.some(({ paint }) => paint === 'ink')).toBe(true);
      expect(
        new Set(shapes.map(({ paint }) => paint).filter((paint) => paint !== 'ink')).size,
      ).toBeLessThan(2);
      for (const { d, stroke } of shapes) {
        expect(d).toMatch(/^M/);
        expect(d).not.toMatch(/NaN|undefined|e-/);
        expect([undefined, 3, 4.5]).toContain(stroke);
      }
    },
  );
});

describe('TextField', () => {
  it('ties the hint and the error to the input', () => {
    const markup = html(
      <TextField id="ten" label="Tên bạn" hint="Tối đa 14 chữ" error="Chưa nhập" />,
    );
    expect(markup).toContain('<label for="ten">Tên bạn</label>');
    expect(attribute(markup, 'aria-describedby')).toBe('ten-hint ten-error');
    expect(attribute(markup, 'aria-invalid')).toBe('true');
    expect(markup).toContain('id="ten-hint"');
    expect(markup).toContain('id="ten-error"');
  });

  it('says nothing about errors when there is none', () => {
    const markup = html(<TextField label="Tên bạn" />);
    expect(markup).not.toContain('aria-invalid');
    expect(markup).not.toContain('aria-describedby');
    expect(attribute(markup, 'for')).toBe(/<input[^>]* id="([^"]*)"/.exec(markup)?.[1]);
  });
});

describe('Slider', () => {
  const at = (value: number, min: number, max: number) =>
    /--ui-slider-at:([^;"]*)/.exec(
      html(<Slider label="x" value={value} min={min} max={max} readOnly />),
    )?.[1];

  it('fills the track up to the value', () => {
    expect(at(300, 300, 1260)).toBe('0');
    expect(at(780, 300, 1260)).toBe('0.5');
    expect(at(1260, 300, 1260)).toBe('1');
  });

  it('stays inside the track for values out of range and empty ranges', () => {
    expect(at(-5, 0, 10)).toBe('0');
    expect(at(50, 0, 10)).toBe('1');
    expect(at(3, 3, 3)).toBe('0');
  });

  it('reads the value once, in words', () => {
    const markup = html(
      <Slider label="Giờ lên đường" valueText="6:12" value={372} min={300} max={1260} readOnly />,
    );
    expect(attribute(markup, 'aria-valuetext')).toBe('6:12');
    expect(markup).toContain('<strong aria-hidden="true">6:12</strong>');
  });
});

describe('KmStone', () => {
  it('is read as one thing and scales as a whole', () => {
    const markup = html(<KmStone road="QL4C" place="Mèo Vạc" km={166} width={48} />);
    expect(attribute(markup, 'role')).toBe('img');
    expect(attribute(markup, 'aria-label')).toBe('QL4C, Mèo Vạc, 166 km');
    expect(attribute(markup, 'style')).toBe('font-size:8px');
  });
});

describe('Button', () => {
  it('keeps the class names the title screen relies on', () => {
    expect(attribute(html(<Button>a</Button>), 'class')).toBe('ui-button ui-button-solid');
    expect(attribute(html(<Button variant="primary" className="x" />), 'class')).toBe(
      'ui-button ui-button-primary x',
    );
    expect(attribute(html(<Button variant="pink" shape="tile" />), 'class')).toBe(
      'ui-button ui-button-pink ui-button-tile',
    );
  });

  it('does not submit a form unless asked to', () => {
    expect(attribute(html(<Button />), 'type')).toBe('button');
    expect(attribute(html(<Button type="submit" />), 'type')).toBe('submit');
  });
});
