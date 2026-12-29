import { parseDifficultyParams, type DifficultyId, type DifficultyParams } from '@phuot/shared';

export const difficulties: Record<DifficultyId, DifficultyParams> = {
  relaxed: parseDifficultyParams({
    id: 'relaxed',
    fuelMul: 0.8, // Giảm áp lực tìm cây xăng khi ngắm cảnh.
    staminaMul: 0.5, // Cho phép đi lâu hơn giữa các lần nghỉ.
    hungerMul: 0.6, // Giảm số lần phải dừng ăn uống.
    wearMul: 0.5, // Giữ xe bền hơn trong chuyến đi thư giãn.
    failureMul: 0, // Loại bỏ rủi ro hỏng xe ở chế độ thư giãn.
    fuelCanRunOut: false,
    failuresEnabled: false,
    fastTravel: true,
    startMoneyVnd: 3_000_000,
  }),
  phuot: parseDifficultyParams({
    id: 'phuot',
    fuelMul: 1,
    staminaMul: 1,
    hungerMul: 1,
    wearMul: 1,
    failureMul: 1,
    fuelCanRunOut: true,
    failuresEnabled: true,
    fastTravel: true,
    startMoneyVnd: 2_000_000,
  }),
  real: parseDifficultyParams({
    id: 'real',
    fuelMul: 1.25, // Buộc người chơi lên kế hoạch tiếp nhiên liệu sát hơn.
    staminaMul: 1.3, // Tăng nhu cầu nghỉ trên hành trình khắc nghiệt.
    hungerMul: 1.2, // Đòi hỏi chuẩn bị thức ăn và nước kỹ hơn.
    wearMul: 1.5, // Tăng nhu cầu bảo dưỡng xe trên đường.
    failureMul: 2, // Tăng rủi ro để đồ sửa xe có vai trò rõ hơn.
    fuelCanRunOut: true,
    failuresEnabled: true,
    fastTravel: false,
    startMoneyVnd: 1_500_000,
  }),
};

// Assist is steering tuning, not part of the saved difficulty schema, so it lives beside it.
function assist(value: number): number {
  if (!(value >= 0 && value <= 1)) throw new RangeError(`Lane assist must be 0..1: ${value}`);
  return value;
}
export const laneAssist: Record<DifficultyId, number> = {
  relaxed: assist(1), // Tự ôm cua, giữ vị trí ngang người chơi chọn thay vì kéo về giữa.
  phuot: assist(0), // Người chơi tự lái qua mọi khúc cua, xe đi theo hướng đầu xe.
  real: assist(0), // Không hỗ trợ lái, như Phượt; off-road luôn tắt hỗ trợ ở mọi độ khó.
};

/**
 * Lái bằng ngón tay khó chính xác bằng phím, nên Phượt thủ được đỡ bằng nửa mức Thư giãn: cua thoải
 * xe tự bám được một đoạn, cua gắt vẫn phải tự lái (người dùng chốt 2026-12-29). Thật thì không.
 */
export const touchLaneAssist: Record<DifficultyId, number> = {
  ...laneAssist,
  phuot: assist(0.5),
};

type CliffRule = { mode: 'barrier' | 'fall'; rescueMinutes: number; rescuePriceVnd: number };

export function validateCliffRule(value: {
  mode: string;
  rescueMinutes: number;
  rescuePriceVnd: number;
}): CliffRule {
  if (
    (value.mode !== 'barrier' && value.mode !== 'fall') ||
    !Number.isFinite(value.rescueMinutes) ||
    value.rescueMinutes < 0 ||
    !Number.isInteger(value.rescuePriceVnd) ||
    value.rescuePriceVnd < 0
  )
    throw new RangeError('Invalid cliff rule');
  return { ...value, mode: value.mode };
}

export const cliffRules: Record<DifficultyId, CliffRule> = {
  // Rào mềm giữ chuyến ngắm cảnh không bị gián đoạn bởi cứu hộ.
  relaxed: validateCliffRule({ mode: 'barrier', rescueMinutes: 0, rescuePriceVnd: 0 }),
  // Cứu hộ mất vài giờ và tiền kéo xe để việc rơi vực có hậu quả rõ ràng.
  phuot: validateCliffRule({ mode: 'fall', rescueMinutes: 150, rescuePriceVnd: 400_000 }),
  // Cứu hộ lâu và đắt hơn để tăng áp lực chuẩn bị ở độ khó Thật.
  real: validateCliffRule({ mode: 'fall', rescueMinutes: 240, rescuePriceVnd: 900_000 }),
};
