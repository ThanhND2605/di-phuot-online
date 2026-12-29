/** Mực của từng dấu, tên theo biến --ui-* trong styles/tokens.css. */
export type StampInk =
  | 'red-text'
  | 'ink-blue'
  | 'teal-shade'
  | 'ink-moss'
  | 'ink-clay'
  | 'indigo'
  | 'plum'
  | 'pink-text';

/** Một nét của dấu. Có stroke là nét vẽ dày chừng đó, không có là mảng tô. */
export interface StampMark {
  d: string;
  /** paper: chỗ không dính mực, lộ giấy bên dưới. */
  paint?: 'paper';
  stroke?: number;
  dash?: string;
}

/** Chữ khắc trên dấu; y là đường chân chữ. */
export interface StampLetters {
  text: string;
  y: number;
  size: number;
  /** Bề ngang của chữ trong Baloo 2: font khác thay vào thì chữ co lại cho vừa, không đè lên viền. */
  width?: number;
  paint?: 'paper';
}

export interface StampDrawing {
  ink: StampInk;
  /** Độ nghiêng cố định: dấu đóng bằng tay không bao giờ thẳng. */
  tilt: number;
  /** Viền ngoài, cũng là ô in sẵn khi chưa có dấu. */
  outline: string;
  marks: readonly StampMark[];
  letters?: readonly StampLetters[];
  /**
   * Tên khắc trên dấu, luôn là tiếng Việt vì là một phần của hình chứ không phải lời của giao diện.
   * Phải là một đoạn trong tên điểm dừng ở packages/content; có test giữ.
   */
  name?: StampLetters & {
    /** Chân chữ khi ô còn trống: mặc định nằm giữa ô, hình tam giác thì chỉ phía dưới mới đủ rộng. */
    emptyY?: number;
  };
}

export const STAMP_BOX = '-50 -50 100 100';

const circle = (r: number) => `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** Viền răng cưa tròn như mép hoa: n cánh, đỉnh cánh chạm bán kính r. */
function scallop(n: number, r: number): string {
  const point = (index: number) => {
    const angle = (index / n) * 2 * Math.PI - Math.PI / 2;
    return `${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
  };
  const petal = (r * Math.sin(Math.PI / n) * 1.12).toFixed(1);
  return `M${point(0)}${Array.from({ length: n }, (_, index) => `A${petal} ${petal} 0 0 1 ${point(index + 1)}`).join('')}Z`;
}

/** Ngôi sao năm cánh. */
function star(x: number, y: number, r: number): string {
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = (index / 10) * 2 * Math.PI - Math.PI / 2;
    const reach = index % 2 ? r * 0.42 : r;
    return `${(x + Math.cos(angle) * reach).toFixed(1)} ${(y + Math.sin(angle) * reach).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}

/** Cây thông ba tầng, gốc ở (x, y), cao h. */
function pine(x: number, y: number, h: number): string {
  const at = (dx: number, dy: number) => `${(x + dx * h).toFixed(1)} ${(y - dy * h).toFixed(1)}`;
  const half = [
    [0, 1],
    [0.2, 0.68],
    [0.1, 0.68],
    [0.28, 0.4],
    [0.14, 0.4],
    [0.36, 0.12],
    [0.05, 0.12],
    [0.05, 0],
  ] as const;
  const right = half.map(([dx, dy]) => at(dx, dy));
  const left = half.map(([dx, dy]) => at(-dx, dy)).reverse();
  return `M${[...right, ...left].join('L')}Z`;
}

/**
 * Mỗi điểm dừng một hình, theo mã stopId. Năm dấu Quản Bạ, Thẩm Mã, Đồng Văn, Mã Pí Lèng và Mèo Vạc
 * lấy theo bản vẽ nhật ký đã duyệt (docs/ui-v2/nhat-ky.png), chữ to hơn để còn đọc được ở 72 px.
 */
export const stampDrawings: Readonly<Record<string, StampDrawing>> = {
  // Cột mốc số 0 giữa thành phố, nơi mọi chuyến lên cao nguyên bắt đầu.
  'tp-ha-giang': {
    ink: 'red-text',
    tilt: -6,
    outline: 'M-39 45V-6A39 39 0 0 1 39-6V45Z',
    marks: [{ d: 'M-32.9-10A33 33 0 0 1 32.9-10Z' }],
    letters: [
      { text: 'KM', y: -15, size: 17, paint: 'paper' },
      { text: '0', y: 17, size: 34 },
    ],
    name: { text: 'HÀ GIANG', y: 37, size: 15, width: 66.3, emptyY: 8 },
  },
  // Sườn núi đặc với con đường gấp khúc và mây dưới chân dốc.
  'doc-bac-sum': {
    ink: 'ink-blue',
    tilt: 5,
    outline: 'M0-47L41-24V24L0 47L-41 24V-24Z',
    marks: [
      { d: 'M-36 7L-15-24L-8-15L5-36L36 7Z' },
      {
        d: 'M-20 8C2 7 23 4 19-2C15-8-9-5-9-11C-9-16 9-14 8-20C7-24 3-24 4-29',
        paint: 'paper',
        stroke: 3.4,
      },
      { d: 'M-13 32H13M-6 38.5H6', stroke: 2.8 },
    ],
    name: { text: 'BẮC SUM', y: 25, size: 15, width: 60.6 },
  },
  'cong-troi-quan-ba': {
    ink: 'teal-shade',
    tilt: -7,
    outline: circle(46),
    marks: [
      { d: circle(39.5), stroke: 1.6 },
      { d: 'M-30 5C-24-17-17-26-12-26C-6-26 0-15 4 5ZM-4 5C2-15 9-23 14-23C20-23 27-13 31 5Z' },
      { d: 'M-34 9h68', stroke: 3 },
    ],
    name: { text: 'QUẢN BẠ', y: 24.5, size: 13.2, width: 54.2 },
  },
  'yen-minh': {
    ink: 'ink-moss',
    tilt: 6,
    outline: scallop(12, 43),
    marks: [
      { d: pine(-23, 11, 31) + pine(23, 11, 31) + pine(0, 11, 46) },
      { d: 'M-34 12.5h68', stroke: 3 },
    ],
    name: { text: 'YÊN MINH', y: 28, size: 13.5, width: 60.6 },
  },
  'doc-tham-ma': {
    ink: 'ink-clay',
    tilt: 5,
    outline: 'M0-45L47 36H-47Z',
    marks: [{ d: 'M-8 11C16 9 17 1 0-3C-15-6-12-12.5 0-14.5C9-16 7.5-22 0-27', stroke: 5.6 }],
    name: { text: 'THẨM MÃ', y: 30, size: 14.8, width: 62.8, emptyY: 26 },
  },
  // Cổng dinh hai tầng mái cong giữa hai hàng sa mộc.
  'dinh-thu-ho-vuong': {
    ink: 'indigo',
    tilt: -4,
    outline:
      'M-38-43H38A8 8 0 0 0 46-35V35A8 8 0 0 0 38 43H-38A8 8 0 0 0-46 35V-35A8 8 0 0 0-38-43Z',
    marks: [
      { d: 'M-18-20C-12-21-9-25-8-31H8C9-25 12-21 18-20L16-16H-16Z' },
      { d: 'M-29-3C-21-4-15-7-13-13H13C15-7 21-4 29-3L27 1H-27Z' },
      { d: 'M-21 1V16M21 1V16', stroke: 3.6 },
      { d: 'M-8 16V9A8 8 0 0 1 8 9V16Z' },
      { d: 'M-36-32L-31.5 10H-40.5ZM36-32L40.5 10H31.5Z' },
      { d: 'M-39 16.5H39', stroke: 2.8 },
    ],
    name: { text: 'HỌ VƯƠNG', y: 33, size: 14.5, width: 74.4 },
  },
  'pho-co-dong-van': {
    ink: 'plum',
    tilt: -4,
    outline:
      'M-37-41H37A9 9 0 0 1 46-32V32A9 9 0 0 1 37 41H-37A9 9 0 0 1-46 32V-32A9 9 0 0 1-37-41Z',
    marks: [
      { d: 'M-37-10L-29-30H29L37-10Z' },
      { d: 'M-29-9H29V11H-29Z', stroke: 3.4 },
      { d: 'M-6 11V-1H6V11M-19-8V10M19-8V10', stroke: 3.4 },
    ],
    name: { text: 'ĐỒNG VĂN', y: 32, size: 14.5, width: 71.3 },
  },
  'ma-pi-leng': {
    ink: 'ink-blue',
    tilt: 6,
    outline: 'M-48 0A48 43 0 1 0 48 0A48 43 0 1 0-48 0Z',
    marks: [
      { d: 'M-40 6L-24-28L-13-17L-5 6ZM40 6L26-30L15-18L7 6Z' },
      { d: 'M1-23C7-17-5-11 1-5C7 1-3 4 1 8', stroke: 4.4 },
    ],
    name: { text: 'MÃ PÍ LÈNG', y: 24, size: 14, width: 71.4 },
  },
  'meo-vac': {
    ink: 'pink-text',
    tilt: -8,
    outline: circle(46),
    marks: [
      { d: circle(39.5), stroke: 1.6, dash: '3 3' },
      { d: 'M-20-21H20L14 9H-14Z' },
      { d: 'M-17-11H17M-15.5-1H15.5M-7-21L-5 9M7-21L5 9', paint: 'paper', stroke: 2.2 },
      { d: 'M-20-22C-15-35 15-35 20-22', stroke: 3.4 },
    ],
    name: { text: 'MÈO VẠC', y: 24.5, size: 13.4, width: 54.5 },
  },
  'cot-co-lung-cu': {
    ink: 'red-text',
    tilt: 4,
    outline: 'M-19-46H19L46-19V19L19 46H-19L-46 19V-19Z',
    marks: [
      { d: 'M-42 14C-32 13-27 7-20 6H0C8 7 16 13 42 14Z' },
      { d: 'M-19 8L-16-9H-4L-1 8ZM-21-14H1V-9H-21Z' },
      { d: 'M-10-13V-37', stroke: 3 },
      { d: 'M-9-38.5C-2-41 4-35.5 11-37.5S19-39 22-38V-19C19-20 17-15.5 11-17.5S-2-21-9-18.5Z' },
      { d: star(6.5, -27.6, 6.6), paint: 'paper' },
      { d: 'M-16.6-2H-3.4', paint: 'paper', stroke: 2 },
    ],
    name: { text: 'LŨNG CÚ', y: 31, size: 14.5, width: 56.9 },
  },
  // Nhà sàn mái cọ trên ruộng bậc thang.
  'du-gia': {
    ink: 'teal-shade',
    tilt: -5,
    outline: 'M-36-45H36A6 6 0 0 1 42-39V2C42 26 22 40 0 47C-22 40-42 26-42 2V-39A6 6 0 0 1-36-45Z',
    marks: [
      { d: 'M-22-17C-15-22-13-30-12-38H12C13-30 15-22 22-17Z' },
      { d: 'M-15-16H15V-7H-15Z', stroke: 3 },
      { d: 'M-13-7V2M-4.5-7V1M4.5-7V1M13-7V2', stroke: 2.8 },
      { d: 'M-36 4C-22 0-8 0 4 3S28 7 36 3M-34 10C-20 6-6 6 6 9S26 13 34 9', stroke: 2.8 },
      { d: 'M-12 33Q-6 30 0 33T12 33', stroke: 2.4 },
    ],
    name: { text: 'DU GIÀ', y: 27, size: 15.5, width: 48.5 },
  },
};

/** Vài đốm thiếu mực dùng chung cho mọi dấu; Stamp xoay đi để không dấu nào thiếu cùng một chỗ. */
export const STAMP_WEAR =
  'M-45-8.7l2.2-.4M-29-37l1.2.9M12.2-46.2l1.8.6M43.4 14.6l1.8.5M-16.8 44.2l1.4-.6M30.2 34.4l.8 1M34.2-30.6l1.2.9M-39.8 22.6l1 .6M-13.6-12.6l.6.1M16.2-5.2l.4.4M25.4-23.2l.4.1M4.4-16.4l.2.2M-5.2 3l.4-.1';

/** Điểm dừng mới chưa ai vẽ dấu: vẫn có một con dấu tử tế, chỉ là không nói tên nơi nào. */
export const neutralStamp: StampDrawing = {
  ink: 'indigo',
  tilt: -5,
  outline: circle(46),
  marks: [
    { d: circle(39.5), stroke: 1.6 },
    { d: 'M0 26C-13 9-18 1-18-8A18 18 0 0 1 18-8C18 1 13 9 0 26Z' },
    { d: 'M7-8A7 7 0 1 1-7-8A7 7 0 1 1 7-8Z', paint: 'paper' },
  ],
};
