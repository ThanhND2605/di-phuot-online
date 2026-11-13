export function parseStartHour(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const hour = Number(value);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : undefined;
}
