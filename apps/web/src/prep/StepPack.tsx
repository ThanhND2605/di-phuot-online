import { items, packLimits } from '@phuot/content';
import { packTotals } from '@phuot/shared';
import type { Inventory, ItemId } from '@phuot/shared';
import { money } from '../hud/StopMenu';
import { t } from '../i18n';
import { formatNumber } from '../i18n/number';
import { Button } from '../ui/Button';
import type { IconName } from '../ui/icon-shapes';
import { Icon } from '../ui/icons';
import { Meter } from '../ui/Meter';

const itemIcons: Record<ItemId, IconName> = {
  raincoat: 'raincoat',
  'patch-kit': 'tyre',
  'tool-kit': 'wrench',
  'fuel-can': 'fuel',
  water: 'water',
  'dry-food': 'biscuit',
  'warm-jacket': 'jacket',
  'first-aid': 'first-aid',
  'power-bank': 'battery',
  camera: 'camera',
};

const measures = [
  ['volumeL', 'prep.volume', 'hud.liter'],
  ['weightKg', 'prep.weight', 'prep.kg'],
] as const;

/** Balo đã đầy tới đâu. */
export function PackLoad({ inventory }: { inventory: Inventory }) {
  const totals = packTotals(inventory, items);
  return (
    <div className="prep-load">
      {measures.map(([key, name, unit]) => (
        <label key={key}>
          <span>{t(name)}</span>{' '}
          <strong>
            {formatNumber(totals[key], 1)} / {packLimits[key]} {t(unit)}
          </strong>
          <Meter max={packLimits[key]} value={totals[key]} />
        </label>
      ))}
    </div>
  );
}

export function PackList({
  inventory,
  onAdd,
  onRemove,
}: {
  inventory: Inventory;
  onAdd: (id: ItemId) => void;
  onRemove: (id: ItemId) => void;
}) {
  return (
    <div className="prep-items">
      {items.map((item) => {
        const count = inventory[item.id] ?? 0;
        const name = t(`prep.${item.id}`);
        return (
          <article
            key={item.id}
            className={`prep-supply ${count ? 'ui-on-cream' : 'ui-on-indigo'}`}
            data-testid={`item-${item.id}`}
          >
            <Icon name={itemIcons[item.id]} size={32} />
            <div>
              <strong>{name}</strong>
              <p>
                {money(item.priceVnd)} · {formatNumber(item.volumeL)}&nbsp;{t('hud.liter')} ·{' '}
                {formatNumber(item.weightKg)}&nbsp;{t('prep.kg')}
              </p>
            </div>
            <Button
              variant="outline"
              shape="icon"
              aria-label={`${t('prep.remove')} ${name}`}
              disabled={!count}
              onClick={() => onRemove(item.id)}
            >
              <Icon name="minus" size={20} />
            </Button>
            <output>{count}</output>
            <Button
              variant="outline"
              shape="icon"
              aria-label={`${t('prep.add')} ${name}`}
              onClick={() => onAdd(item.id)}
            >
              <Icon name="plus" size={20} />
            </Button>
          </article>
        );
      })}
    </div>
  );
}
