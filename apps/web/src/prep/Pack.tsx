import { items, packLimits } from '@phuot/content';
import { packTotals } from '@phuot/shared';
import type { Inventory, ItemId } from '@phuot/shared';
import { t } from '../i18n';
export const icons: Record<ItemId, string> = {
  raincoat: '☔',
  'patch-kit': '🛞',
  'tool-kit': '🔧',
  'fuel-can': '⛽',
  water: '💧',
  'dry-food': '🍙',
  'warm-jacket': '🧥',
  'first-aid': '🩹',
  'power-bank': '🔋',
  camera: '📷',
};
export function PackTotals({ inventory }: { inventory: Inventory }) {
  const totals = packTotals(inventory, items);
  return (
    <div className="prep-meters">
      {(['volumeL', 'weightKg'] as const).map((key) => (
        <label key={key}>
          {t(key === 'volumeL' ? 'prep.volume' : 'prep.weight')}{' '}
          <strong>
            {totals[key].toFixed(1)} / {packLimits[key]}{' '}
            {t(key === 'volumeL' ? 'hud.liter' : 'prep.kg')}
          </strong>
          <progress max={packLimits[key]} value={totals[key]} />
        </label>
      ))}
    </div>
  );
}
