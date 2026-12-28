/** Ngón tay là cách điều khiển chính. Không đoán theo cỡ màn hình: cửa sổ hẹp vẫn có thể có bàn phím. */
export const touchInput = () => window.matchMedia('(pointer: coarse)').matches;
