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
  relaxed: assist(1), // Bám làn mạnh để người chơi tập trung ngắm cảnh.
  phuot: assist(0.7), // Cân bằng hỗ trợ và quyền điều khiển đầu xe.
  real: assist(0.35), // Giữ hỗ trợ nhẹ, đòi hỏi người chơi tự sửa hướng.
};
