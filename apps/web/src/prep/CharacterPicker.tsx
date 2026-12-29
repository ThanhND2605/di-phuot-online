import type { ReactNode } from 'react';
import { useKeepsakeStore } from '../state/keepsake-store';
import {
  CHARACTER_GENDERS,
  CHARACTER_COLORS,
  HAIR_STYLES,
  HELMET_STYLES,
  withGender,
} from '@phuot/shared';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useCharacterStore } from '../state/character-store';
import { ChoiceButton, Swatch } from '../ui/Choice';
import { CharacterPreview } from './CharacterPreview';

const colorFields = ['shirtColor', 'pantsColor', 'helmetColor'] as const;

function Options({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="character-row">{children}</div>
    </fieldset>
  );
}

export function CharacterPicker() {
  useLocale();
  const worn = useKeepsakeStore((state) => state.worn);
  const { look, setLook } = useCharacterStore();
  return (
    <section id="character-picker" aria-labelledby="character-title">
      <div className="character-stage" role="img" aria-label={t('character.preview')}>
        <CharacterPreview look={look} keepsakes={worn} fill />
      </div>
      <div className="character-options">
        <h3 id="character-title">{t('character.title')}</h3>
        <p>{t('character.localHint')}</p>
        <Options title={t('character.gender')}>
          {CHARACTER_GENDERS.map((gender) => (
            <ChoiceButton
              shape="chip"
              key={gender}
              selected={look.gender === gender}
              onClick={() => setLook(withGender(look, gender))}
            >
              {t(`character.${gender}`)}
            </ChoiceButton>
          ))}
        </Options>
        <Options title={t('character.hair')}>
          {HAIR_STYLES[look.gender].map((hairId) => (
            <ChoiceButton
              shape="chip"
              key={hairId}
              selected={look.hairId === hairId}
              onClick={() => setLook({ ...look, hairId })}
            >
              {t(`character.hair.${hairId}`)}
            </ChoiceButton>
          ))}
        </Options>
        <Options title={t('character.helmet')}>
          {HELMET_STYLES.map((helmetId) => (
            <ChoiceButton
              shape="chip"
              key={helmetId}
              selected={look.helmetId === helmetId}
              onClick={() => setLook({ ...look, helmetId })}
            >
              {t(`character.helmet.${helmetId}`)}
            </ChoiceButton>
          ))}
        </Options>
        {colorFields.map((field) => (
          <Options key={field} title={t(`character.${field}`)}>
            {CHARACTER_COLORS.map(({ id, hex }) => (
              <Swatch
                key={id}
                label={t(`character.color.${id}`)}
                color={hex}
                selected={look[field] === id}
                onClick={() => setLook({ ...look, [field]: id })}
              />
            ))}
          </Options>
        ))}
      </div>
    </section>
  );
}
