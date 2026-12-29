import { difficulties } from '@phuot/content';
import { SEASON_IDS, type DifficultyId, type SeasonId } from '@phuot/shared';
import { money } from '../hud/StopMenu';
import { t } from '../i18n';
import { SeasonIcon } from '../title/season-icons';
import { ChoiceButton, ChoiceInput } from '../ui/Choice';
import type { IconName } from '../ui/icon-shapes';
import { Icon } from '../ui/icons';

const difficultyIcons: Record<DifficultyId, IconName> = {
  relaxed: 'flower',
  phuot: 'tent',
  real: 'mountain',
};

export function DifficultyChoice({
  value,
  locked,
  onChange,
}: {
  value: DifficultyId;
  /** Đi nhóm thì theo độ khó của phòng. */
  locked: boolean;
  onChange: (id: DifficultyId) => void;
}) {
  return (
    <div className="prep-grid">
      {Object.values(difficulties).map((difficulty) => (
        <ChoiceButton
          key={difficulty.id}
          className="prep-pick"
          selected={value === difficulty.id}
          disabled={locked}
          onClick={() => onChange(difficulty.id)}
        >
          <Icon name={difficultyIcons[difficulty.id]} size={40} />
          <strong>{t(`prep.${difficulty.id}`)}</strong>
          <span>{t(`prep.${difficulty.id}Desc`)}</span>
          <b>{money(difficulty.startMoneyVnd)}</b>
        </ChoiceButton>
      ))}
    </div>
  );
}

/** Sáu mùa của màn mở đầu, thêm tháng và điều cần biết. Phòng chờ còn dùng bản cũ trong GroupLobby. */
export function SeasonChoice({
  value,
  onChange,
}: {
  value: SeasonId;
  onChange: (id: SeasonId) => void;
}) {
  return (
    <fieldset className="season-picker">
      <legend>{t('season.label')}</legend>
      <div className="prep-seasons">
        {SEASON_IDS.map((id) => (
          <ChoiceInput
            key={id}
            className="season-option"
            type="radio"
            name="season"
            value={id}
            checked={value === id}
            onChange={() => onChange(id)}
          >
            <SeasonText id={id} />
          </ChoiceInput>
        ))}
      </div>
    </fieldset>
  );
}

function SeasonText({ id }: { id: SeasonId }) {
  return (
    <>
      <SeasonIcon id={id} />
      <span className="prep-season-name">
        <strong>{t(`season.${id}.name`)}</strong> <small>{t(`season.${id}.months`)}</small>
      </span>
      <span className="prep-season-about">{t(`season.${id}.description`)}</span>
    </>
  );
}

/** Mùa của phòng, chỉ để đọc. */
export function RoomSeason({ id }: { id: SeasonId }) {
  return (
    <div className="season-picker" data-testid="prep-room-season">
      <p className="prep-legend">{t('season.label')}</p>
      <div className="prep-note prep-room-season">
        <SeasonText id={id} />
      </div>
    </div>
  );
}
