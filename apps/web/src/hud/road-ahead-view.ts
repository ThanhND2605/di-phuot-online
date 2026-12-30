import type { Locale } from '../i18n/locale-store';

/** "4,7 km" or "850 m", the way the language writes it. */
export function signDistance(distM: number, locale: Locale): string {
  // Whole tens of metres, and never 0: the place is still ahead as long as the sign shows it.
  const metres = Math.max(10, Math.round(distM / 10) * 10);
  if (metres < 1000) return `${metres} m`;
  const km = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${km.format(distM / 1000)} km`;
}

/** The strip is drawn this wide and stretched to its place; its height is in screen pixels. */
export const STRIP_WIDTH = 1000;
const POINTS = 121;
const TOP_Y = 5;
const LOW_Y = 28;
const GROUND_Y = 40;
/** A road that hardly climbs has to look flat, not like a pass. */
const LEAST_CLIMB_M = 60;

/** The outline of the heights, and how high the line is at any place along it. */
export function stripShape(heightsOf: (count: number) => readonly number[]) {
  const heights = heightsOf(POINTS);
  const low = Math.min(...heights);
  const climb = Math.max(LEAST_CLIMB_M, Math.max(...heights) - low);
  const ys = heights.map((height) => LOW_Y - ((height - low) / climb) * (LOW_Y - TOP_Y));
  const last = ys.length - 1;
  const line = `M${ys
    .map((y, i) => `${((i / last) * STRIP_WIDTH).toFixed(1)} ${y.toFixed(1)}`)
    .join('L')}`;
  return {
    line,
    land: `${line}V${GROUND_Y}H0Z`,
    yAt(at: number) {
      const place = Math.min(1, Math.max(0, at)) * last;
      const before = Math.min(last - 1, Math.floor(place));
      return ys[before]! + (ys[before + 1]! - ys[before]!) * (place - before);
    },
  };
}

const LABEL_GAP_PX = 8;

/**
 * Where the names under the strip start, in pixels; undefined for a name without room. The next
 * place always keeps its name, then the one behind the bike, then the one after the next.
 */
export function clearLabels(
  labels: readonly { at: number; width: number }[],
  rowWidth: number,
): (number | undefined)[] {
  const lefts = labels.map(({ at, width }) =>
    Math.max(0, Math.min(rowWidth - width, at * rowWidth - width / 2)),
  );
  const next = labels.findIndex(({ at }) => at > 0);
  const order = [next, ...labels.keys()].filter((index, i, all) => all.indexOf(index) === i);
  const kept: number[] = [];
  for (const index of order) {
    if (index < 0) continue;
    const free = kept.every(
      (other) =>
        lefts[index]! >= lefts[other]! + labels[other]!.width + LABEL_GAP_PX ||
        lefts[index]! + labels[index]!.width + LABEL_GAP_PX <= lefts[other]!,
    );
    if (free) kept.push(index);
  }
  return lefts.map((left, index) => (kept.includes(index) ? left : undefined));
}
