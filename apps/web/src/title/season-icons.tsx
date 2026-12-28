import type { SeasonId } from '@phuot/shared';

// Hình cánh hoa của bản vẽ đã duyệt: n cánh tròn bán kính r đặt cách tâm R.
const petals = (n: number, r: number, R: number) =>
  Array.from({ length: n }, (_, index) => {
    const angle = (index / n) * 2 * Math.PI - Math.PI / 2;
    const x = (Math.cos(angle) * R).toFixed(1);
    const y = (Math.sin(angle) * R - r).toFixed(1);
    return `M${x} ${y}a${r} ${r} 0 1 0 .01 0Z`;
  }).join('');

const icons: Record<SeasonId, readonly (readonly [path: string, color: string])[]> = {
  'hoa-dao': [
    [petals(5, 5.2, 6.6), '#FF9FB4'],
    [petals(1, 3, 0), '#FFF1C9'],
  ],
  'nuoc-do': [
    [
      'M-13-8q6.500-5 13 0t13 0v5q-6.500 5-13 0t-13 0zM-13 3q6.500-5 13 0t13 0v5q-6.500 5-13 0t-13 0z',
      '#8ED0E8',
    ],
  ],
  'he-lua-xanh': [
    [
      'M-1.500 13C-2 4-6-4-13-8C-12 2-7 9-1.500 13ZM1.500 13C2 2 6-7 13-12C13 0 8 9 1.500 13Z',
      '#62C268',
    ],
    ['M-1.500 13h3V-6h-3z', '#3B8F4C'],
  ],
  'lua-chin': [
    [
      'M0-13c4 3 4 7 0 9c-4-2-4-6 0-9zM-6-6c5 0 6 4 5 8c-5 0-7-4-5-8zM6-6c-5 0-6 4-5 8c5 0 7-4 5-8zM-6 2c5 0 6 4 5 8c-5 0-7-4-5-8zM6 2c-5 0-6 4-5 8c5 0 7-4 5-8z',
      '#FFCB45',
    ],
    ['M-1 4h2v10h-2z', '#D49A25'],
  ],
  'tam-giac-mach': [
    [petals(3, 5.6, 6.4), '#F2A9C6'],
    [petals(3, 2.3, 6.4), '#A64F93'],
  ],
  'hoa-cai': [
    [petals(4, 5.6, 6.2), '#FFDF3F'],
    [petals(1, 2.8, 0), '#C99412'],
  ],
};

export function SeasonIcon({ id }: { id: SeasonId }) {
  return (
    <svg className="title-season-icon" aria-hidden="true" viewBox="-15 -15 30 30">
      {icons[id].map(([path, color]) => (
        <path key={path} d={path} fill={color} />
      ))}
    </svg>
  );
}
