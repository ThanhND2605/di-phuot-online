/**
 * Hình vẽ của giao diện, thay cho emoji. Khung -15..15, chỉ có toạ độ và vai trò màu.
 * Để riêng khỏi React vì nhãn trong thế giới 3D và dấu trên bản đồ cũng sẽ vẽ từ đây.
 *
 * ink: màu chữ quanh hình. accent: màu nhấn của nền đang đứng. pink: hồng cố định (lá cờ).
 * Mỗi hình tối đa một màu nhấn, và màu nhấn phải cách nét mực một khe: trên nút màu, màu nhấn
 * trùng màu chữ nên hình chỉ còn đọc được nhờ khe đó.
 */
export type IconPaint = 'ink' | 'accent' | 'pink';
export interface IconShape {
  d: string;
  paint: IconPaint;
  /** Bề dày nét; không có thì là mảng đặc. */
  stroke?: number;
}

export const ICON_BOX = '-15 -15 30 30';

/** Nét của đồ vật: 2 px khi hình hiện ở cỡ 20 px. */
const line = (d: string, paint: IconPaint = 'ink'): IconShape => ({ d, paint, stroke: 3 });
/** Mũi tên và dấu chỉ có một nét nên phải đậm hơn mới nặng bằng đồ vật. */
const sign = (d: string, paint: IconPaint = 'ink'): IconShape => ({ d, paint, stroke: 4.5 });
const solid = (d: string, paint: IconPaint = 'ink'): IconShape => ({ d, paint });

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const rect = (x: number, y: number, width: number, height: number, r: number) =>
  `M${x + r} ${y}h${width - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${height - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - width}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - height}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const CLOUD = 'a4.7 4.7 0 0 1-.5-9.4 6.8 6.8 0 0 1 12.9-1 5.2 5.2 0 0 1 .7 10.4z';

export const iconShapes = {
  // Điều khiển và lái xe
  menu: [sign('M-10.5-8.5h21M-10.5 0h21M-10.5 8.5h21')],
  close: [sign('M-8-8L8 8M8-8L-8 8')],
  check: [sign('M-10 1l6.5 7L10-7.5')],
  plus: [sign('M-10 0h20M0-10v20')],
  minus: [sign('M-10 0h20')],
  play: [
    solid('M-8-11a2.2 2.2 0 0 1 3.3-1.9L12-1.9a2.2 2.2 0 0 1 0 3.8L-4.7 12.9A2.2 2.2 0 0 1-8 11z'),
  ],
  pause: [solid(rect(-9.5, -11.5, 7, 23, 2) + rect(2.5, -11.5, 7, 23, 2))],
  settings: [
    solid(
      'M-2.5-9.3L-2.5-12.8L2.5-12.8L2.5-9.3L4.8-8.3L7.2-10.8L10.8-7.2L8.3-4.8L9.3-2.5L12.8-2.5L12.8 2.5L9.3 2.5L8.3 4.8L10.8 7.2L7.2 10.8L4.8 8.3L2.5 9.3L2.5 12.8L-2.5 12.8L-2.5 9.3L-4.8 8.3L-7.2 10.8L-10.8 7.2L-8.3 4.8L-9.3 2.5L-12.8 2.5L-12.8-2.5L-9.3-2.5L-8.3-4.8L-10.8-7.2L-7.2-10.8L-4.8-8.3z' +
        circle(0, 0, 5.8),
    ),
    solid(circle(0, 0, 3), 'accent'),
  ],
  'arrow-up': [sign('M0 11V-10.5M-8.5-2L0-10.5l8.5 8.5')],
  'arrow-down': [sign('M0-11V10.5M-8.5 2L0 10.5 8.5 2')],
  'arrow-left': [sign('M11 0H-10.5M-2-8.5L-10.5 0l8.5 8.5')],
  'arrow-right': [sign('M-11 0H10.5M2-8.5L10.5 0 2 8.5')],
  'turn-left': [sign('M9.5 11.5V2.5c0-5.5-3-8-8-8H-9.5M-3.5-12l-7 6.5 7 6.5')],
  'turn-right': [sign('M-9.5 11.5V2.5c0-5.5 3-8 8-8H9.5M3.5-12l7 6.5-7 6.5')],
  'chevron-left': [sign('M4.5-9.5L-5 0l9.5 9.5')],
  'chevron-right': [sign('M-4.5-9.5L5 0l-9.5 9.5')],
  replay: [sign('M10 0a10 10 0 1 1-3.5-7.6M8-12.5v6H2')],
  handlebar: [sign('M-12.7-6c5 0 5.5 5 9 5h7.4c3.5 0 4-5 9-5'), solid(circle(0, 7, 4.6), 'accent')],
  brake: [
    solid(circle(-1.5, 1.5, 11.5) + circle(-1.5, 1.5, 8.5) + circle(-1.5, 1.5, 3)),
    line('M3.5-12.5a14 14 0 0 1 9 9', 'accent'),
  ],
  wave: [
    line('M-5.3 1.5V-6.5M-1 0V-10.5M3.3 0V-9.5M7.6 1.5V-5.5'),
    solid(
      'M-6.8-1H9.1V4c0 5.5-3.6 9.5-8.6 9.5-3.2 0-5.5-1.3-7.2-4L-12 1.3c-1.3-2.3 1.5-4.3 3.2-2.3l2 2.3z',
    ),
    line('M9.5-12.2c1.5.9 2.6 2 3.3 3.7M-12.3-7c.5-1.9 1.5-3.3 3-4.3', 'accent'),
  ],
  horn: [
    solid(circle(-10, 0, 4)),
    line('M-4.5-2.5L4.5-9v18l-9-6.5z'),
    line('M10-6c2.5 3.5 2.5 8.5 0 12', 'accent'),
  ],
  camera: [
    line(
      'M-10.5-6.5h4l2.5-4h8l2.5 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-21a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2z',
    ),
    solid(circle(0, 1.2, 4.6), 'accent'),
  ],
  flag: [
    line('M-9.5 13V-12.5'),
    solid('M-7-12.2c6-3.6 9 3.6 19 0v12.5c-10 3.6-13-3.6-19 0z', 'pink'),
  ],

  // Bốn mức của người và xe
  fuel: [
    line(rect(-11.5, -12.5, 13.5, 25, 2.5)),
    solid(rect(-8, -9, 6.5, 6, 1), 'accent'),
    line('M2 1.5h1.5a2.5 2.5 0 0 1 2.5 2.5v3.5a3 3 0 0 0 6 0V-4.5L7.5-9.5'),
  ],
  drop: [solid('M0-14c7.5 8.3 10.2 13 10.2 17.6a10.2 10.2 0 0 1-20.4 0C-10.2-1-7.5-5.7 0-14z')],
  bolt: [solid('M4-14.5L-10 2.2h7.5L-4 14.5 10-2.7H2.5z')],
  food: [
    line('M-12.5 0h25c0 6.5-4.5 11.5-9.5 11.5h-6c-5 0-9.5-5-9.5-11.5z'),
    line('M1.5-5L6-12.5M7-5l5-7.5'),
    line('M-6.5-5.5c-1.5-2 1.5-4.5 0-7', 'accent'),
  ],
  water: [
    line(
      'M-3.5-7.5h7c0 3 4 3.5 4 7.5v9.5a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3V0c0-4 4-4.5 4-7.5zM-3.5-12.5h7',
    ),
    solid(rect(-4, 2.5, 8, 6.5, 1), 'accent'),
  ],

  // Trời
  sun: [
    solid(circle(0, 0, 6), 'accent'),
    line(
      'M10.5 0h2.3M7.4 7.4l1.7 1.7M0 10.5v2.3M-7.4 7.4l-1.7 1.7M-10.5 0h-2.3M-7.4-7.4l-1.7-1.7M0-10.5v-2.3M7.4-7.4l1.7-1.7',
    ),
  ],
  moon: [
    solid('M1.5-13.5A13.5 13.5 0 1 0 13.5 4.5 11 11 0 0 1 1.5-13.5z'),
    solid(circle(9, -7.5, 2.6), 'accent'),
  ],
  rain: [
    line('M-6.5 1.5' + CLOUD),
    line('M-6 7.5l-1.5 4.5M.7 7.5L-.8 12M7.4 7.5L5.9 12', 'accent'),
  ],
  fog: [line('M-6.5 1.7' + CLOUD), line('M-12 7.3h16M-4.5 12.5h16.5', 'accent')],

  // Hỏng xe và cảnh báo
  warning: [
    line('M-1.7-11.2a2 2 0 0 1 3.4 0l11 19.5a2 2 0 0 1-1.7 3h-22a2 2 0 0 1-1.7-3z'),
    line('M0-4V2', 'accent'),
    solid(circle(0, 6.4, 1.8), 'accent'),
  ],
  'quest-new': [
    solid(
      'M-2.5-14h5a1.5 1.5 0 0 1 1.5 1.7L2.7 3.5h-5.4L-4-12.3A1.5 1.5 0 0 1-2.5-14z' +
        circle(0, 10, 3.6),
    ),
  ],
  tyre: [
    solid(circle(0, 0, 13.5) + circle(0, 0, 8.7)),
    line('M0 0V-5M0 0L4.3 2.5M0 0L-4.3 2.5', 'accent'),
  ],
  chain: [
    line('M-7.5-6h15a6 6 0 0 1 0 12h-15a6 6 0 0 1 0-12z'),
    solid(circle(-7, 0, 2.2) + circle(7, 0, 2.2), 'accent'),
  ],
  wrench: [
    solid(
      'M12.8-9.5l-5.2 5.2-3.6-1-1-3.6 5.2-5.2A8.3 8.3 0 0 0-2-3.7L-13 7a3.9 3.9 0 0 0 0 5.5l.5.5a3.9 3.9 0 0 0 5.5 0L3.7 2A8.3 8.3 0 0 0 12.8-9.5z',
    ),
  ],
  overheat: [
    line('M-8 1.2V-8.5a4 4 0 0 1 8 0v9.7a6.5 6.5 0 1 1-8 0z'),
    solid(circle(-4, 6.4, 2.6), 'accent'),
    line('M6.5-9.5h5.5M6.5-3h5.5M6.5 3.5h5.5'),
  ],
  patch: [
    line('M-10 .8L.8-10A6.5 6.5 0 0 1 10-.8L-.8 10A6.5 6.5 0 0 1-10 .8z'),
    solid('M0-4.5L4.5 0 0 4.5-4.5 0z', 'accent'),
  ],
  pump: [
    line('M-9.5-12.5h11M-4-12.5v7'),
    line(rect(-8, -5.5, 8, 14.5, 1.5) + 'M-11 13h14'),
    line('M4.5 5h2A5.5 5.5 0 0 0 12-.5V-7', 'accent'),
  ],

  // Đồ mang theo
  backpack: [
    line(
      'M-9-2.5a7.5 7.5 0 0 1 7.5-7.5h3A7.5 7.5 0 0 1 9-2.5v12a3 3 0 0 1-3 3H-6a3 3 0 0 1-3-3zM-3.5-10v-1a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1',
    ),
    solid(rect(-5.2, 1.5, 10.4, 7, 1.5), 'accent'),
  ],
  raincoat: [
    line(
      'M0-13a6.5 6.5 0 0 1 6.5 6.5c0 1.5-.4 2.7-1 3.8C10 1 12.3 6 12.5 12.5h-25C-12.3 6-10 1-5.5-2.7a7 7 0 0 1-1-3.8A6.5 6.5 0 0 1 0-13z',
    ),
    solid(circle(0, -6.2, 2.8), 'accent'),
    line('M0 3.5v9'),
  ],
  biscuit: [
    line(
      'M-11.5-8.5a3 3 0 0 1 3-3H3a4.5 4.5 0 0 0 4 4.5 4.5 4.5 0 0 0 4.5 4V8.5a3 3 0 0 1-3 3h-17a3 3 0 0 1-3-3z',
    ),
    solid(circle(-5, -4, 2) + circle(-5, 5, 2) + circle(4.5, 5, 2), 'accent'),
  ],
  jacket: [
    line(
      'M-4.5-12L-12.8-7.5V5h3M4.5-12l8.3 4.5V5h-3M-6.7-3v15.5H6.7V-3M-4.5-12c.8 4.5 8.2 4.5 9 0',
    ),
    line('M0-1.5v7.5', 'accent'),
  ],
  helmet: [
    line('M11.5-1A12 12 0 0 0-12 1.5V11H-3.5c0-7 4-12 15-12z'),
    line('M4 7.5h8.5', 'accent'),
  ],
  'first-aid': [
    line(rect(-12.5, -7, 25, 19, 3) + 'M-5-7v-2.5a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3V-7'),
    line('M0-1.7v8.4M-4.2 2.5h8.4', 'accent'),
  ],
  battery: [
    line(rect(-8, -8.5, 16, 21, 3) + 'M-3-13h6'),
    solid('M1.7-5.5L-4.7 3H-.8l-.9 6L4.7.8H.8z', 'accent'),
  ],
  box: [line('M0-12.8L11.5-6.5V6.5L0 12.8-11.5 6.5V-6.5zM-11.5-6.5L0-.2l11.5-6.3M0-.2v13')],
  luggage: [
    line(rect(-12.5, -7, 25, 19, 3) + 'M-5-7v-2.5a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3V-7'),
    line('M-6-1.5v8M6-1.5v8', 'accent'),
  ],
  map: [
    line('M-13-8.5l7-3.5L6-8.5 13-12V8.5L6 12-6 8.5-13 12zM-6-12V8.5M6-8.5V12'),
    solid(circle(0, 0, 2.7), 'accent'),
  ],
  'quest-log': [
    line(rect(-10, -12.5, 20, 25, 3)),
    line('M-4.5-3.5L-1.2 0 5-6.5', 'accent'),
    line('M-4 6.5h8'),
  ],
  music: [line('M-5.5 8V-9L9-12.5V5'), solid(circle(-8.7, 8.5, 4.4) + circle(5.8, 5.5, 4.4))],
  chat: [
    line(
      'M-9.5-11.5h19a3 3 0 0 1 3 3V2.5a3 3 0 0 1-3 3H.5L-6 12V5.5h-3.5a3 3 0 0 1-3-3V-8.5a3 3 0 0 1 3-3z',
    ),
    solid(circle(-6, -3, 1.9) + circle(0, -3, 1.9) + circle(6, -3, 1.9), 'accent'),
  ],
  search: [line(circle(-3, -3, 8.5)), sign('M6 6l6 6')],

  // Nơi chốn và xe
  bed: [
    line('M-12.5-9.5v21M-12.5 6.5h25v5M12.5 6.5V3a5 5 0 0 0-5-5H-1.5v8.5'),
    solid(circle(-7, 0.3, 3), 'accent'),
  ],
  pin: [
    line('M0 12.8C-6.5 6-9.8 1.5-9.8-3a9.8 9.8 0 0 1 19.6 0C9.8 1.5 6.5 6 0 12.8z'),
    solid(circle(0, -3, 3.8), 'accent'),
  ],
  motorbike: [
    line(circle(-8.7, 8.2, 4.3) + circle(8.7, 8.2, 4.3)),
    solid(
      'M-14 1C-14-2.5-12-4-9.5-4h5.7c1.3 0 2.1.6 2.6 1.7L.5 1.5h1.8L5-8.5l3.8 1L11.2 1H8.5C5.5 1 3.3 2.5 2.3 5h-4.6C-3.3 2.5-5.5 1-8.5 1z',
    ),
    line('M1-12.5h4.5l1 3'),
    line('M-11.5-8h7', 'accent'),
  ],
  bus: [
    line(rect(-12.5, -11, 25, 18.5, 3) + 'M-12.5-2h25M0-11v9'),
    solid(circle(-7, 10.5, 3.4) + circle(7, 10.5, 3.4)),
    line('M-7 2.8h14', 'accent'),
  ],
  boat: [
    solid('M-14-1C-11 1.5-6 2.3 0 2.3S11 1.5 14-1C13.7 5.2 10 8.5 5 8.5H-5c-5 0-8.7-3.3-9-9.5z'),
    line('M-3-2.5L3-8'),
    solid('M2.3-10.6l3.7-3a3 3 0 0 1 4.3 4.3l-3.7 3.5z'),
    line('M-12 12.5c2.5-1.5 4 .8 6 0s3.5-1.5 6 0 4 .8 6 0 3.5-1.5 6 0', 'accent'),
  ],
  tent: [line('M-2.5-12.5L12.5 11.5h-25L2.5-12.5'), solid('M0-2L4.7 7.8h-9.4z', 'accent')],
  mountain: [line('M-12.8 11.5L-4.5-6 1.5 5.5 5 .5l7.8 11z'), solid(circle(7, -8, 3.6), 'accent')],

  // Trò chơi dọc đường
  corn: [
    line('M-5 1V-4.5c0-3.5 2-6.5 5-8.3 3 1.8 5 4.8 5 8.3V1'),
    solid(circle(0, -6.5, 1.7) + circle(0, -1.5, 1.7) + circle(0, 3.5, 1.7), 'accent'),
    solid(
      'M-1.3 14C-9.5 13-13 5.5-11.5-2.5-6 0-1.3 6-1.3 14zM1.3 14C9.5 13 13 5.5 11.5-2.5 6 0 1.3 6 1.3 14z',
    ),
  ],
  tea: [
    line(
      'M-12.5-2.5H6V4a7.5 7.5 0 0 1-7.5 7.5H-5A7.5 7.5 0 0 1-12.5 4zM6 0h2.5a3.5 3.5 0 0 1 0 7H5.5',
    ),
    line('M-6.5-7c-1.5-2 1.5-3.5 0-5.5M.5-7c-1.5-2 1.5-3.5 0-5.5', 'accent'),
  ],
  goat: [
    solid(
      'M-6-6.5c3-2 9-2 12 0L4.7 3C4.3 6.5 2.5 8.5 0 8.5S-4.3 6.5-4.7 3z' +
        circle(-2.7, -2.2, 1.4) +
        circle(2.7, -2.2, 1.4) +
        'M-2 10.5h4L0 14.3z',
    ),
    solid(
      'M-8-5.5c-2.5-1.5-5-1-6.5.8C-13-1-9.5-.5-7.3-2zM8-5.5c2.5-1.5 5-1 6.5.8C13-1 9.5-.5 7.3-2z',
    ),
    line('M-3.2-10.5C-3.7-12.5-6-13.3-9-12.7M3.2-10.5C3.7-12.5 6-13.3 9-12.7', 'accent'),
  ],
  thread: [
    line('M-8.5-12.5h17M-8.5 12.5h17M-5.5-12.5v3M5.5-12.5v3M-5.5 9.5v3M5.5 9.5v3'),
    line('M-7.5-5h15M-7.5 0h15M-7.5 5h15', 'accent'),
  ],
  'con-ball': [
    solid(circle(4.5, -4.5, 9.3) + 'M4.5-9.2l4.7 4.7-4.7 4.7L-.2-4.5z'),
    line('M-3.2 3.2c-2.5 1-2 3.5-4.5 4.5S-10 11.5-12.5 12.5'),
    line('M-9.5 0c-.7 1.5-1.8 1.7-3 3M0 9.5c-1.5.7-1.7 1.8-3 3', 'accent'),
  ],
  khen: [
    line(
      'M-7.5 12.5V1.5C-7.5-5-5-10 0-12.5M-.7 12.5V1.5C-.7-3.5 2-8 6-10.5M6 12.5V2.5c0-4 2-7 6-9',
    ),
    sign('M-11.5 6H10.5', 'accent'),
  ],
  mortar: [
    line('M-12.5-.5h25C12.5 5.5 9 8 6 9v3.5H-6V9c-3-1-6.5-3.5-6.5-9.5z'),
    sign('M1.5-6L6.5-12', 'accent'),
  ],
  shuttlecock: [
    line(
      'M-4 4L-10.7-7.2a3.6 3.6 0 0 1 7.1-2.2 3.6 3.6 0 0 1 7.2 0 3.6 3.6 0 0 1 7.1 2.2L4 4zM-3.6-9.4L-1.5-1.5M3.6-9.4L1.5-1.5',
    ),
    solid('M-5 7.7H5V9a5 5 0 0 1-10 0z', 'accent'),
  ],
  fire: [
    line(
      'M1.5-13c.5 5 8.5 8 8.5 16A9.8 9.8 0 0 1-9.8 3.5c0-4 2-6.5 3.8-8.5.5 2 1.5 3 2.5 3.5C-3.8-6-2-10.5 1.5-13z',
    ),
    solid('M.3 2.5c2.7 2.2 3.7 3.5 3.7 5a3.8 3.8 0 0 1-7.6 0c0-1.7 1.7-3 3.9-5z', 'accent'),
  ],
  hourglass: [
    line(
      'M-9-12.5H9M-9 12.5H9M-6.5-12.5c0 7.5 5 9 5 12.5s-5 5-5 12.5M6.5-12.5c0 7.5-5 9-5 12.5s5 5 5 12.5',
    ),
    solid('M0 5l3.3 5h-6.6z', 'accent'),
  ],
  bubbles: [line(circle(-4, 4, 8) + circle(8, -8, 4.5)), solid(circle(9.5, 9.5, 2.8), 'accent')],

  // Người và phản ứng
  group: [
    line(circle(-4.5, -6.5, 4.5) + 'M-12.8 12c0-6 3.3-9.5 8.3-9.5S3.8 6 3.8 12z'),
    line('M5-11a4.7 4.7 0 0 1 0 9M9 3c2.6 1.6 3.8 4.7 3.8 9', 'accent'),
  ],
  crown: [
    line('M-12.5-6L-6 0l6-10 6 10 6.5-6-2.5 16.5h-20z'),
    solid(circle(0, 5.5, 2.3), 'accent'),
  ],
  heart: [
    solid('M0 13C-20-1.5-15.5-15-6-13.3-2-12.5 0-9.5 0-7 0-9.5 2-12.5 6-13.3 15.5-15 20-1.5 0 13z'),
  ],
  cheer: [
    solid(circle(0, -6, 4.2), 'accent'),
    line('M-11.5-11.5C-11-3-7.5 1-4 2.5V12.5H4V2.5C7.5 1 11-3 11.5-11.5'),
  ],
  laugh: [
    line(circle(0, 0, 12.3)),
    solid(circle(-4.5, -4, 2) + circle(4.5, -4, 2)),
    solid('M-7 1.5H7a7 7 0 0 1-14 0z', 'accent'),
  ],

  // Dấu hiệu nhỏ
  star: [solid('M0-13.2l4 8.4 9.2 1.2-6.7 6.4 1.7 9.1L0 7.5l-8.2 4.4 1.7-9.1-6.7-6.4L-4-4.8z')],
  flower: [
    line(
      'M-5.2-7.2A5.2 5.2 0 0 1 5.2-7.2A5.2 5.2 0 0 1 8.4 2.7A5.2 5.2 0 0 1 0 8.8A5.2 5.2 0 0 1-8.4 2.7A5.2 5.2 0 0 1-5.2-7.2z',
    ),
    solid(circle(0, 0, 3.2), 'accent'),
  ],
  stamp: [
    solid(
      'M-6-9a6 6 0 0 1 12 0c0 5-2.8 6.5-2.8 11.2H8.5c2 0 3 1.3 3 3.3V8.5h-23V5.5c0-2 1-3.3 3-3.3h5.3C-3.2-2.5-6-4-6-9z',
    ),
    line('M-11 12.5h22', 'accent'),
  ],
  dot: [solid(circle(0, 0, 8))],
  ring: [line(circle(0, 0, 11))],
  'ring-dot': [line(circle(0, 0, 11)), solid(circle(0, 0, 5), 'accent')],
  triangle: [solid('M-1.7-9.5a2 2 0 0 1 3.4 0l9.5 16.5a2 2 0 0 1-1.7 3h-19a2 2 0 0 1-1.7-3z')],
  diamond: [
    solid(
      'M-1.5-11.5a2.1 2.1 0 0 1 3 0l10 10a2.1 2.1 0 0 1 0 3l-10 10a2.1 2.1 0 0 1-3 0l-10-10a2.1 2.1 0 0 1 0-3z',
    ),
  ],
} satisfies Record<string, readonly IconShape[]>;

export type IconName = keyof typeof iconShapes;
export const ICON_NAMES = Object.keys(iconShapes) as IconName[];
