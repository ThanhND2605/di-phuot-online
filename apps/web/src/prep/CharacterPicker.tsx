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
import { CharacterPreview } from './CharacterPreview';

const colorFields = ['shirtColor', 'pantsColor', 'helmetColor'] as const;

export function CharacterPicker() {
  useLocale();
  const worn = useKeepsakeStore((state) => state.worn);
  const { look, setLook } = useCharacterStore();
  return (
    <section id="character-picker" aria-labelledby="character-title" className="prep-body min-w-0">
      <h3 id="character-title">{t('character.title')}</h3>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0" aria-label={t('character.preview')}>
          <CharacterPreview look={look} keepsakes={worn} />
          <p>{t('character.localHint')}</p>
        </div>
        <div className="grid min-w-0 gap-4">
          <fieldset className="min-w-0">
            <legend className="mb-2 font-bold">{t('character.gender')}</legend>
            <div className="flex flex-wrap gap-2">
              {CHARACTER_GENDERS.map((gender) => (
                <button
                  type="button"
                  className="poi-button prep-card"
                  key={gender}
                  aria-pressed={look.gender === gender}
                  onClick={() => setLook(withGender(look, gender))}
                >
                  {t(`character.${gender}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="mb-2 font-bold">{t('character.hair')}</legend>
            <div className="flex flex-wrap gap-2">
              {HAIR_STYLES[look.gender].map((hairId) => (
                <button
                  type="button"
                  className="poi-button prep-card"
                  key={hairId}
                  aria-pressed={look.hairId === hairId}
                  onClick={() => setLook({ ...look, hairId })}
                >
                  {t(`character.hair.${hairId}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="mb-2 font-bold">{t('character.helmet')}</legend>
            <div className="flex flex-wrap gap-2">
              {HELMET_STYLES.map((helmetId) => (
                <button
                  type="button"
                  className="poi-button prep-card"
                  key={helmetId}
                  aria-pressed={look.helmetId === helmetId}
                  onClick={() => setLook({ ...look, helmetId })}
                >
                  {t(`character.helmet.${helmetId}`)}
                </button>
              ))}
            </div>
          </fieldset>
          {colorFields.map((field) => (
            <fieldset key={field} className="min-w-0">
              <legend className="mb-2 font-bold">{t(`character.${field}`)}</legend>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {CHARACTER_COLORS.map(({ id, hex }) => (
                  <button
                    type="button"
                    key={id}
                    className="poi-button h-10 min-w-0 p-0"
                    style={{
                      background: hex,
                      // An inset border remains visible on every pastel without moving the layout.
                      boxShadow: look[field] === id ? 'inset 0 0 0 3px #35452d' : undefined,
                    }}
                    aria-label={t(`character.color.${id}`)}
                    title={t(`character.color.${id}`)}
                    aria-pressed={look[field] === id}
                    onClick={() => setLook({ ...look, [field]: id })}
                  >
                    <span aria-hidden="true">{look[field] === id ? '✓' : ''}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </div>
    </section>
  );
}
