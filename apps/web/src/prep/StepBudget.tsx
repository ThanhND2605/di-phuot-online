import { money } from '../hud/StopMenu';
import { t } from '../i18n';
import { ChoiceInput } from '../ui/Choice';
import { Icon } from '../ui/icons';

export function WeatherChoice({
  checked,
  available,
  loading,
  onChange,
}: {
  checked: boolean;
  /** Dự báo là của hôm nay nên chỉ dùng được cho mùa hiện tại. */
  available: boolean;
  loading: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="prep-weather">
      <ChoiceInput
        type="checkbox"
        checked={checked}
        disabled={loading || !available}
        aria-describedby={!available ? 'season-weather-hint' : undefined}
        onChange={(event) => onChange(event.target.checked)}
      >
        <Icon name="sun" size={28} />
        <span>{t('weather.toggle')}</span>
      </ChoiceInput>
      {!available && <p id="season-weather-hint">{t('season.weatherHint')}</p>}
      {loading && <p role="status">{t('weather.loading')}</p>}
    </div>
  );
}

export interface Costs {
  rental: number;
  /** Không có khi ngồi sau: người lái lo phần bảo dưỡng. */
  maintenance?: number;
  goods: number;
}

export function Receipt({ costs, remaining }: { costs: Costs; remaining: number }) {
  return (
    <dl className="prep-receipt ui-on-cream">
      {(['rental', 'maintenance', 'goods'] as const).map((key) => {
        const cost = costs[key];
        return cost === undefined ? null : (
          <div key={key}>
            <dt>{t(`prep.${key}`)}</dt>
            <dd>{money(cost)}</dd>
          </div>
        );
      })}
      <div data-short={remaining < 0 || undefined}>
        <dt>{t('prep.remaining')}</dt>
        <dd data-testid="prep-remaining">{money(remaining)}</dd>
      </div>
    </dl>
  );
}
