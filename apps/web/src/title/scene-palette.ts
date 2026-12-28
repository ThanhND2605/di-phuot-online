import type { SeasonId } from '@phuot/shared';

export type SceneMood = 'cloudSea' | 'morning' | 'river' | 'afternoon' | 'sunset' | 'evening';

type Rgb = readonly [number, number, number];

interface HourLight {
  hour: number;
  skyTop: string;
  skyMiddle: string;
  skyHorizon: string;
  farPeaks: string;
  nearPeaks: string;
  cliff: string;
  cloud: string;
  /** Nhân vào màu gốc của mọi vật trên mặt đất. */
  light: Rgb;
  cloudCover: number;
  stars: number;
  lamps: number;
}

const NIGHT: Omit<HourLight, 'hour'> = {
  skyTop: '#0C1234',
  skyMiddle: '#1B2859',
  skyHorizon: '#3C5490',
  farPeaks: '#34447B',
  nearPeaks: '#253365',
  cliff: '#161F47',
  cloud: '#7D8EC4',
  light: [0.38, 0.44, 0.72],
  cloudCover: 0.45,
  stars: 1,
  lamps: 1,
};

// Thanh giờ của bản vẽ chỉ chạy 5–21 giờ, nhưng chuyến đã lưu có thể đang ở 2 giờ sáng.
// Hàng 4 giờ lặp lại màu đêm để từ đó trời sáng dần thay vì nhảy màu lúc 5 giờ.
const HOURS: readonly HourLight[] = [
  { hour: 4, ...NIGHT },
  {
    hour: 5,
    skyTop: '#27326D',
    skyMiddle: '#A9698F',
    skyHorizon: '#F2AE8C',
    farPeaks: '#8475A4',
    nearPeaks: '#57588F',
    cliff: '#303A6B',
    cloud: '#E3BFCB',
    light: [0.62, 0.6, 0.82],
    cloudCover: 0.95,
    stars: 0.45,
    lamps: 1,
  },
  {
    hour: 6.2,
    skyTop: '#4356A0',
    skyMiddle: '#EC9AA6',
    skyHorizon: '#FFDD9C',
    farPeaks: '#C3A2C4',
    nearPeaks: '#8890C2',
    cliff: '#4D5F98',
    cloud: '#FFF0E4',
    light: [1, 0.87, 0.84],
    cloudCover: 1,
    stars: 0,
    lamps: 0.55,
  },
  {
    hour: 8.5,
    skyTop: '#3C94D4',
    skyMiddle: '#A3DAF0',
    skyHorizon: '#FFF0CF',
    farPeaks: '#A9C8DA',
    nearPeaks: '#7CA8BE',
    cliff: '#4B7D8A',
    cloud: '#FFFFFF',
    light: [1, 1, 0.95],
    cloudCover: 0.8,
    stars: 0,
    lamps: 0,
  },
  {
    hour: 12,
    skyTop: '#2B89D3',
    skyMiddle: '#86CDF0',
    skyHorizon: '#E8F6EF',
    farPeaks: '#9BC4D8',
    nearPeaks: '#6C9FB3',
    cliff: '#43797A',
    cloud: '#FFFFFF',
    light: [1, 1, 1],
    cloudCover: 0.34,
    stars: 0,
    lamps: 0,
  },
  {
    hour: 16,
    skyTop: '#3F86C4',
    skyMiddle: '#C2D8DC',
    skyHorizon: '#FFE2AC',
    farPeaks: '#B0B9C6',
    nearPeaks: '#8399AC',
    cliff: '#4D6C82',
    cloud: '#FFF3DE',
    light: [1, 0.95, 0.84],
    cloudCover: 0.4,
    stars: 0,
    lamps: 0,
  },
  {
    hour: 17.7,
    skyTop: '#54458E',
    skyMiddle: '#EE826B',
    skyHorizon: '#FFC75E',
    farPeaks: '#C88A9C',
    nearPeaks: '#8E6592',
    cliff: '#55437E',
    cloud: '#FFD0B2',
    light: [1, 0.78, 0.68],
    cloudCover: 0.55,
    stars: 0,
    lamps: 0.5,
  },
  {
    hour: 19,
    skyTop: '#192157',
    skyMiddle: '#4A4387',
    skyHorizon: '#C56D88',
    farPeaks: '#4F508B',
    nearPeaks: '#373D79',
    cliff: '#222A5C',
    cloud: '#9B93C7',
    light: [0.52, 0.5, 0.78],
    cloudCover: 0.5,
    stars: 0.7,
    lamps: 1,
  },
  { hour: 21, ...NIGHT },
];

interface Valley {
  terraceLight: string;
  terraceDark: string;
  verge: string;
  tree: string;
  /** Màu hoa trên ruộng; mùa không có hoa thì bỏ trống. */
  field?: readonly [string, string];
  blossom?: boolean;
  /** Ruộng ngập nước soi màu trời thay cho màu ruộng. */
  water?: boolean;
}

const LEAF = '#3F6F4E';
const LUSH_LEAF = '#2E6B4A';

const VALLEYS: Record<SeasonId, Valley> = {
  'hoa-dao': {
    terraceLight: '#8DBB83',
    terraceDark: '#6F9D69',
    verge: '#C3B78D',
    tree: LEAF,
    blossom: true,
  },
  'nuoc-do': {
    terraceLight: '#A9D3E0',
    terraceDark: '#7FB2C8',
    verge: '#90AA78',
    tree: LUSH_LEAF,
    water: true,
  },
  'he-lua-xanh': {
    terraceLight: '#5DB062',
    terraceDark: '#3B8F4C',
    verge: '#78A65D',
    tree: LUSH_LEAF,
  },
  'lua-chin': {
    terraceLight: '#F2C84B',
    terraceDark: '#DDA935',
    verge: '#B4A77A',
    tree: LEAF,
  },
  'tam-giac-mach': {
    terraceLight: '#E9A9C2',
    terraceDark: '#CF86AC',
    verge: '#A9A080',
    tree: LEAF,
    field: ['#FBE6EC', '#A967A3'],
  },
  'hoa-cai': {
    terraceLight: '#C6D38A',
    terraceDark: '#A9C06F',
    verge: '#C3BA94',
    tree: LEAF,
    field: ['#FFDF3F', '#F5C518'],
  },
};

const INK = '#1B2347';
const WHITE = '#FFFFFF';

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const lerp = (from: number, to: number, k: number) => from + (to - from) * k;
// Bản vẽ làm tròn từng số trước khi đưa vào SVG; giữ đúng để màn hình khớp bản đã duyệt.
const round = (value: number, digits: number) => Number(value.toFixed(digits));

function toRgb(color: string): Rgb {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((channel) =>
      Math.max(0, Math.min(255, Math.round(channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function mix(from: string, to: string, k: number): string {
  const [r, g, b] = toRgb(from);
  const [toR, toG, toB] = toRgb(to);
  return toHex([lerp(r, toR, k), lerp(g, toG, k), lerp(b, toB, k)]);
}

function lightAt(hour: number): Omit<HourLight, 'hour'> {
  const next = HOURS.findIndex((row) => row.hour >= hour);
  const to = HOURS[next];
  const from = HOURS[next - 1];
  // Trước hàng đầu và sau hàng cuối đều là đêm hẳn.
  if (!from || !to) return NIGHT;
  const k = (hour - from.hour) / (to.hour - from.hour);
  return {
    skyTop: mix(from.skyTop, to.skyTop, k),
    skyMiddle: mix(from.skyMiddle, to.skyMiddle, k),
    skyHorizon: mix(from.skyHorizon, to.skyHorizon, k),
    farPeaks: mix(from.farPeaks, to.farPeaks, k),
    nearPeaks: mix(from.nearPeaks, to.nearPeaks, k),
    cliff: mix(from.cliff, to.cliff, k),
    cloud: mix(from.cloud, to.cloud, k),
    light: [
      lerp(from.light[0], to.light[0], k),
      lerp(from.light[1], to.light[1], k),
      lerp(from.light[2], to.light[2], k),
    ],
    cloudCover: lerp(from.cloudCover, to.cloudCover, k),
    stars: lerp(from.stars, to.stars, k),
    lamps: lerp(from.lamps, to.lamps, k),
  };
}

function moonAt(hour: number): { x: number; y: number } {
  // Bản vẽ đặt trăng đứng yên lúc rạng sáng; sau nửa đêm trăng đi nốt từ chỗ 24 giờ tới đó.
  if (hour < 12) {
    const k = clamp01(hour / 5);
    return { x: Math.round(lerp(916, 1010, k)), y: Math.round(lerp(120, 150, k)) };
  }
  return {
    x: Math.round(640 + (hour - 18) * 46),
    y: Math.round(Math.max(120, 400 - (hour - 18) * 120)),
  };
}

/** Bảng màu của màn mở đầu; tên giữ như bản vẽ docs/ui-v2/Main.dc.html.txt để dễ đối chiếu. */
export function scenePalette(hour: number, seasonId: SeasonId) {
  const now = lightAt(hour);
  const valley = VALLEYS[seasonId];
  const lit = (color: string) => {
    const [r, g, b] = toRgb(color);
    return toHex([r * now.light[0], g * now.light[1], b * now.light[2]]);
  };
  // 0 là nắng từ bên trái (sáng), 1 là từ bên phải (chiều); đêm về lại 0 trước bình minh.
  const progress = hour < 5 ? clamp01(5 - hour) : clamp01((hour - 5.5) / 12.9);
  const t0 = valley.water ? mix(now.skyMiddle, WHITE, 0.25) : lit(valley.terraceLight);
  const t1 = valley.water ? mix(now.skyTop, WHITE, 0.12) : lit(valley.terraceDark);
  const [field0, field1] = valley.field ?? [WHITE, WHITE];

  return {
    colors: {
      s0: now.skyTop,
      s1: now.skyMiddle,
      s2: now.skyHorizon,
      a: now.farPeaks,
      aS: mix(now.farPeaks, now.nearPeaks, 0.45),
      b: now.nearPeaks,
      bS: mix(now.nearPeaks, now.cliff, 0.42),
      d: now.cliff,
      dS: mix(now.cliff, INK, 0.38),
      l: mix(now.nearPeaks, now.cliff, 0.45),
      lS: mix(now.cliff, now.nearPeaks, 0.22),
      cloud: now.cloud,
      sun: hour < 7.5 || hour > 16.5 ? '#FFE08A' : '#FFF6D6',
      river: lit('#2FBFA4'),
      t0,
      t1,
      edge: mix(t1, INK, 0.3),
      verge: lit(valley.verge),
      tree: lit(valley.tree),
      f0: lit(field0),
      f1: lit(field1),
      f2: lit('#FFF6E3'),
      bloom: lit('#EF8FA6'),
      bloomL: lit('#FFC9D3'),
      trunk: lit('#6B4A3C'),
      wall: lit('#E2AE62'),
      wallS: lit('#BF8747'),
      roof: lit('#4B506B'),
      roofL: lit('#7A809B'),
      door: lit('#5D3F2C'),
      win: mix(lit('#5D3F2C'), '#FFD76A', now.lamps),
      post: lit('#FFF6E3'),
      red: lit('#D8402F'),
      road: lit('#6D6C80'),
      roadL: lit('#A9A7B6'),
      line: lit('#FFF1C9'),
      stone: lit('#FFFAEF'),
      stoneS: lit('#D6D2D0'),
      stoneT: lit('#2A2F55'),
      steel: lit('#7B849C'),
      steelL: lit('#CDD3E0'),
      bike: lit('#E4573D'),
      bikeS: lit('#B83C2C'),
      tail: mix(lit('#C9413A'), '#FF6A4D', now.lamps),
      lamp: mix('#FFF3C9', '#FFE27A', now.lamps),
      flag: lit('#D8447A'),
      bag: lit('#F2B83B'),
      bagS: lit('#D0922A'),
      mat: lit('#6DB49A'),
      shirt: lit('#3FB6A2'),
      shirtS: lit('#2C8F80'),
      pants: lit('#6F8FD0'),
      pantsS: lit('#5676B6'),
      skin: lit('#FFDCBE'),
      scarf: lit('#D8447A'),
      helmet: lit('#FF8F72'),
      helmetS: lit('#DE6A52'),
    },
    numbers: {
      star: round(now.stars, 3),
      cloudO: round(now.cloudCover, 3),
      am: round(1 - progress, 3),
      pm: round(progress, 3),
      riverO: round(Math.max(0, 1.15 - now.cloudCover), 2),
      fo: valley.field ? 1 : 0,
      bl: valley.blossom ? 1 : 0,
      beam: round(now.lamps * 0.9, 2),
      sunO: hour > 5.3 && hour < 18.7 ? 1 : 0,
    },
    sun: {
      x: Math.round(612 + 236 * progress),
      y: Math.round(424 - Math.sin(Math.PI * progress) * 330),
    },
    moon: moonAt(hour),
    /** Trời sáng: chữ đặt trên nền trời cần màu mực sẫm thay cho màu kem. */
    day: hour > 7.5 && hour < 16.7,
  };
}

export type ScenePalette = ReturnType<typeof scenePalette>;

/** Biến CSS cho scene.svg và scene.css, gắn thẳng vào prop style của React. */
export function sceneStyle({ colors, numbers, sun, moon }: ScenePalette) {
  const style: Record<`--ts-${string}`, string> = {
    '--ts-sun-x': `${sun.x}px`,
    '--ts-sun-y': `${sun.y}px`,
    '--ts-moon-x': `${moon.x}px`,
    '--ts-moon-y': `${moon.y}px`,
  };
  for (const [name, value] of Object.entries({ ...colors, ...numbers }))
    style[`--ts-${name}`] = String(value);
  return style;
}

/** Tên cảnh theo giờ; chữ hiển thị nằm trong i18n. */
export function sceneMood(hour: number): SceneMood {
  if (hour < 5) return 'evening';
  if (hour < 7.6) return 'cloudSea';
  if (hour < 10.5) return 'morning';
  if (hour < 15) return 'river';
  if (hour < 16.9) return 'afternoon';
  if (hour < 18.5) return 'sunset';
  return 'evening';
}
