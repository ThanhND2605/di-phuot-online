import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChoiceButton, ChoiceInput, Swatch } from './Choice';
import { Meter } from './Meter';

const html = (node: ReactNode) => renderToStaticMarkup(node);
const attribute = (markup: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`).exec(markup)?.[1];

describe('ChoiceButton', () => {
  it('says whether it is selected, and never submits a form', () => {
    const chosen = html(<ChoiceButton selected>Thật</ChoiceButton>);
    expect(attribute(chosen, 'aria-pressed')).toBe('true');
    expect(attribute(chosen, 'type')).toBe('button');
    expect(
      attribute(html(<ChoiceButton selected={false}>Thật</ChoiceButton>), 'aria-pressed'),
    ).toBe('false');
  });

  it('hides the tick from assistive tech, so the name is only the text', () => {
    const markup = html(<ChoiceButton selected>Thật</ChoiceButton>);
    expect(markup).toMatch(/Thật<span class="ui-tick" aria-hidden="true">/);
  });
});

describe('ChoiceInput', () => {
  it.each(['radio', 'checkbox'] as const)('keeps a real %s inside its label', (type) => {
    const markup = html(
      <ChoiceInput type={type} name="season" value="lua-chin" checked readOnly>
        Lúa chín
      </ChoiceInput>,
    );
    expect(markup).toMatch(/^<label class="ui-choice"><input /);
    expect(attribute(markup, 'type')).toBe(type);
    expect(attribute(markup, 'value')).toBe('lua-chin');
    expect(markup).toContain(' checked=""');
  });
});

describe('Swatch', () => {
  it('has the colour name as its name, and a check only when selected', () => {
    const off = html(<Swatch label="San hô" color="#ff8f72" selected={false} />);
    expect(attribute(off, 'aria-label')).toBe('San hô');
    expect(attribute(off, 'title')).toBe('San hô');
    expect(off).not.toContain('<svg');
    const on = html(<Swatch label="San hô" color="#ff8f72" selected />);
    expect(attribute(on, 'aria-pressed')).toBe('true');
    expect(on).toContain('<svg');
  });
});

describe('Meter', () => {
  it('is a progress element, so assistive tech reads the amount', () => {
    const markup = html(<Meter max={40} value={3} className="load" />);
    expect(markup).toMatch(/^<progress /);
    expect(attribute(markup, 'class')).toBe('ui-meter load');
    expect(attribute(markup, 'max')).toBe('40');
    expect(attribute(markup, 'value')).toBe('3');
  });
});
