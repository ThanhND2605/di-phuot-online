export function seedFor(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

/**
 * Đồng hồ game đứng khi mở menu, nên chuyến + nơi + phút không đủ phân biệt hai ván liên tiếp:
 * số thứ tự ván làm mỗi lần mở trò ra một đề mới, không chép được từ ván trước.
 */
export function roundSeed(game: {
  session: { seed: string | number; state: { clockMin: number } };
  menu: { id: string };
  round: number;
}): number {
  return seedFor(
    `${game.session.seed}:${game.menu.id}:${Math.floor(game.session.state.clockMin)}:${game.round}`,
  );
}
