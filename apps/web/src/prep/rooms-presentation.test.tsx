import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SEASON_IDS } from '@phuot/shared';
import { SeasonPicker } from './GroupLobby';
import { MiniGameDialog } from '../minigame/MiniGameDialog';
import { setLocale } from '../i18n/locale-store';
import { t } from '../i18n';

const noop = () => {};
afterEach(() => setLocale('vi'));

describe.each(['vi', 'en'] as const)('room presentation in %s', (locale) => {
  it('keeps all seasons as native radios, with exactly the selected season checked', () => {
    setLocale(locale);
    const markup = renderToStaticMarkup(<SeasonPicker value="hoa-dao" onChange={noop} disabled />);
    expect(markup).toContain('<fieldset class="season-picker" disabled="">');
    const inputs = markup.match(/<input[^>]*>/g) ?? [];
    expect(inputs).toHaveLength(SEASON_IDS.length);
    expect(inputs.filter((input) => input.includes('checked=""'))).toHaveLength(1);
    expect(inputs.find((input) => input.includes('checked=""'))).toContain('value="hoa-dao"');
    for (const id of SEASON_IDS) {
      expect(markup).toContain(`type="radio" name="season"`);
      expect(markup).toContain(`value="${id}"`);
      expect(markup).toContain(t(`season.${id}.name`));
    }
  });

  it('waiting keeps the message, named cancel control and dialog semantics, without game actions', () => {
    setLocale(locale);
    const markup = renderToStaticMarkup(
      <MiniGameDialog
        phase="waiting"
        title={t('minigame.poundCake.title')}
        instructions={t('minigame.duo.waiting')}
        message={t('minigame.duo.waiting')}
        icon="🍡"
        onCancel={noop}
      />,
    );
    expect(markup).toContain('role="dialog" aria-modal="true"');
    expect(markup).toContain('class="minigame-notice minigame-waiting"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain(t('minigame.duo.waiting'));
    expect(markup).toContain(t('minigame.duo.cancel'));
    expect(markup.match(/<button /g)).toHaveLength(1);
    expect(markup).not.toContain('🍡');
    expect(markup).not.toContain('minigame-board');
    expect(markup).not.toContain('minigame-timer');
  });
});
