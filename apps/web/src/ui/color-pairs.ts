/**
 * Mọi cặp chữ và nền mà ui.css và hộ chiếu dùng, tên theo biến trong styles/tokens.css.
 * Thêm cặp mới vào ui.css thì thêm vào đây: test tính tương phản, trang ?ui=1 bày ra để nhìn.
 */
export const TEXT_PAIRS: readonly (readonly [text: string, background: string])[] = [
  ['cream', 'indigo'],
  ['cream', 'indigo-light'],
  ['muted-on-indigo', 'indigo'],
  ['muted-on-indigo', 'indigo-light'],
  ['muted-on-indigo', 'indigo-off'],
  ['saffron', 'indigo'],
  ['pink-soft', 'indigo'],
  ['indigo', 'saffron'],
  ['cream', 'pink-text'],
  ['indigo', 'teal'],
  ['cream', 'red-text'],
  ['indigo', 'cream'],
  ['indigo', 'cream-deep'],
  ['indigo', 'paper'],
  ['muted-on-cream', 'cream'],
  ['muted-on-cream', 'cream-deep'],
  ['muted-on-cream', 'paper'],
  ['pink-text', 'cream'],
  ['pink-text', 'paper'],
  ['plum', 'cream'],
  ['plum', 'paper'],
  // Con dấu và trang hộ chiếu: chữ khắc trên dấu là màu mực trên giấy.
  ['ink-blue', 'cream'],
  ['ink-blue', 'paper'],
  ['ink-clay', 'cream'],
  ['ink-clay', 'paper'],
  ['ink-moss', 'cream'],
  ['ink-moss', 'paper'],
  ['red-text', 'cream'],
  ['red-text', 'paper'],
  ['teal-shade', 'cream'],
  ['teal-shade', 'paper'],
];
