import { bikes, maintenanceVnd } from '@phuot/content';
import type { BikeCondition, BikeOption, PartId } from '@phuot/shared';
import { money } from '../hud/StopMenu';
import { t } from '../i18n';
import { ChoiceButton, ChoiceInput } from '../ui/Choice';
import type { IconName } from '../ui/icon-shapes';
import { Icon } from '../ui/icons';
import { Meter } from '../ui/Meter';

const parts: readonly (readonly [PartId, IconName])[] = [
  ['tyre', 'tyre'],
  ['brake', 'brake'],
  ['chain', 'chain'],
  ['oil', 'drop'],
];

export function BikeChoice({
  value,
  onChange,
}: {
  value: BikeOption['id'];
  onChange: (id: BikeOption['id']) => void;
}) {
  return (
    <div className="prep-grid">
      {bikes.map((bike) => (
        <ChoiceButton
          key={bike.id}
          className="prep-pick"
          selected={value === bike.id}
          onClick={() => onChange(bike.id)}
        >
          <Icon name="motorbike" size={44} />
          <strong>{t(`prep.${bike.id}`)}</strong>
          <span>{t(`prep.${bike.id}Desc`)}</span>
          <b>
            <span>
              {Math.round(bike.params.maxSpeedMps * 3.6)} {t('ride.speedUnit')}
            </span>{' '}
            · <span>{money(bike.rentalVnd)}</span>
          </b>
        </ChoiceButton>
      ))}
    </div>
  );
}

export function MaintenanceChoice({
  condition,
  value,
  onChange,
}: {
  condition: BikeCondition;
  value: PartId[];
  onChange: (parts: PartId[]) => void;
}) {
  return (
    <div className="prep-maintenance">
      {parts.map(([part, icon]) => {
        const chosen = value.includes(part);
        const percent = chosen ? 100 : condition[part];
        return (
          <ChoiceInput
            key={part}
            type="checkbox"
            checked={chosen}
            onChange={(event) =>
              onChange(event.target.checked ? [...value, part] : value.filter((p) => p !== part))
            }
          >
            <Icon name={icon} size={28} />
            <span>
              {t(`prep.${part}`)} · {percent}%
            </span>
            {/* Con số ngay bên trên đã nói đủ cho trình đọc màn hình. */}
            <Meter max="100" value={percent} aria-hidden="true" />
            <span className="prep-part-price">
              {t('prep.maintenance')} · {money(maintenanceVnd[part])}
            </span>
          </ChoiceInput>
        );
      })}
    </div>
  );
}

/** Đi đôi: xe chung của hai người và phần tiền của mình. */
export function PairBike({
  bike,
  partnerName,
  shareVnd,
}: {
  /** Chưa có khi người lái chưa chọn. */
  bike?: BikeOption;
  partnerName: string;
  shareVnd: number;
}) {
  return (
    <article className="prep-note prep-pair" role="status" data-testid="tandem-bike">
      <Icon name={bike ? 'motorbike' : 'hourglass'} size={36} />
      <div>
        <strong>{t('tandem.bike')}</strong>
        {bike ? (
          <>
            <p>{t(`prep.${bike.id}`)}</p>
            <p>
              {t('tandem.split')
                .replace('{share}', money(shareVnd))
                .replace('{total}', money(bike.rentalVnd))}
            </p>
          </>
        ) : (
          <p>{t('tandem.waitBike').replace('{name}', partnerName)}</p>
        )}
      </div>
    </article>
  );
}
