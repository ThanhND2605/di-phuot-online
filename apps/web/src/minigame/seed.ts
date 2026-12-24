// Tính từ chuyến, nơi và phút trong game: bỏ qua rồi mở lại ngay không đổi được đề.
export function seedFor(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}
