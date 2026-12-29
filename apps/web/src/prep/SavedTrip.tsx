import type { Ref } from 'react';
import { timeOfDay, type SaveGame } from '@phuot/shared';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/icons';

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** Chuyến một mình đang dở: đi tiếp, hoặc hỏi lại rồi mới xoá để đi chuyến mới. */
export function SavedTrip({
  save,
  confirming,
  resumeButton,
  confirmButton,
  onResume,
  onAsk,
  onErase,
  onCancel,
}: {
  save: SaveGame;
  confirming: boolean;
  resumeButton: Ref<HTMLButtonElement>;
  confirmButton: Ref<HTMLButtonElement>;
  onResume: () => void;
  onAsk: () => void;
  onErase: () => void;
  onCancel: () => void;
}) {
  const { day, hour, minute } = timeOfDay(save.sim.clockMin);
  return (
    <div className="prep-body prep-step">
      <article className="prep-saved ui-on-cream" data-testid="resume-card">
        <Icon name="motorbike" size={56} />
        <h3>{t('prep.savedTrip')}</h3>
        <p>
          {(save.ride.distM / 1000).toFixed(1)} {t('world.km')} ·{' '}
          {t('prep.savedTime')
            .replace('{day}', String(day + 1))
            .replace('{hour}', twoDigits(hour))
            .replace('{minute}', twoDigits(minute))}
          {' · '}
          {t('prep.step1')}: {t(`prep.${save.difficultyId}`)}
        </p>
        {confirming ? (
          <>
            <p className="prep-reason">
              <Icon name="warning" size={22} />
              {t('prep.eraseTrip')}
            </p>
            <div className="prep-saved-actions">
              <Button ref={confirmButton} variant="pink" onClick={onErase}>
                {t('prep.confirmNew')}
              </Button>
              <Button variant="outline" onClick={onCancel}>
                {t('prep.cancelNew')}
              </Button>
            </div>
          </>
        ) : (
          <div className="prep-saved-actions">
            <Button ref={resumeButton} variant="primary" shape="compact" onClick={onResume}>
              {t('prep.resume')}
            </Button>
            <Button variant="outline" onClick={onAsk}>
              {t('prep.newTrip')}
            </Button>
          </div>
        )}
      </article>
    </div>
  );
}
