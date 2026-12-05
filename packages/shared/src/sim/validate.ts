import type { SimInput } from './types.ts';

export function requireRange(name: string, value: number, min = 0, max = Infinity): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be finite and in [${min}, ${max}]`);
  }
}

export function requireMoney(name: string, value: number): void {
  requireRange(name, value);
  if (!Number.isInteger(value)) throw new RangeError(`${name} must be an integer`);
}

export function validateInput(input: SimInput): void {
  requireRange('realDtS', input.realDtS);
  requireRange('distanceM', input.distanceM);
  requireRange('speedKmh', input.speedKmh);
  requireRange('loadKg', input.loadKg);
  requireRange('grade', input.grade, -Infinity);
  requireRange('brake', input.brake, 0, 1);
  requireRange('roadRoughness', input.roadRoughness, 0, 1);
  // tại sao: thiếu hệ số giữ hành vi cũ; hệ số được truyền phải nằm trong hợp đồng mùa.
  if (input.coldStaminaMul !== undefined) {
    requireRange('coldStaminaMul', input.coldStaminaMul, 1, 2);
  }
  if (input.distanceM > 0 && input.activity !== 'riding') {
    throw new RangeError('Only riding can cover distance');
  }
}
