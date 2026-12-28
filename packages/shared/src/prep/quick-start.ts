import { z } from 'zod';
import { InventorySchema } from '../save/schema.ts';
import { DifficultyParamsSchema } from '../sim/types.ts';
import type { DifficultyId, DifficultyParams, PartId } from '../sim/types.ts';
import { finalizePrep } from './logic.ts';
import type {
  BikeOption,
  FinalizePrepResult,
  Inventory,
  ItemDef,
  MaintenancePrices,
  PackLimits,
} from './types.ts';

/** What the player picks before a trip; remembered so the next one can start in one click. */
export interface PrepChoice {
  difficultyId: DifficultyId;
  bikeId: BikeOption['id'];
  inventory: Inventory;
  maintain: PartId[];
}

export interface QuickStartInput {
  /** null for someone who has never prepared a trip on this device. */
  last: PrepChoice | null;
  preset: PrepChoice;
  seed: number;
  startWeekday: number;
  difficulties: Record<DifficultyId, DifficultyParams>;
  bikes: readonly BikeOption[];
  catalog: readonly ItemDef[];
  limits: PackLimits;
  maintenancePrices: MaintenancePrices;
}

export interface QuickStart {
  /** The choice really used, which can differ from the last one. */
  choice: PrepChoice;
  result: Extract<FinalizePrepResult, { ok: true }>;
}

const PrepChoiceSchema: z.ZodType<PrepChoice> = z
  .object({
    difficultyId: DifficultyParamsSchema.shape.id,
    bikeId: z.enum(['wave', 'exciter', 'xr150']),
    inventory: InventorySchema,
    maintain: z
      .array(z.enum(['tyre', 'brake', 'chain', 'oil']))
      .refine((parts) => new Set(parts).size === parts.length, 'Part IDs must be unique'),
  })
  .strict();

/** null instead of an error: an unreadable choice only means the player starts from the preset. */
export function parsePrepChoice(raw: unknown): PrepChoice | null {
  const parsed = PrepChoiceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// tại sao: lựa chọn cũ có thể có trước khi đổi danh mục, mà finalizePrep không kiểm tra maxCount.
function stillSold(inventory: Inventory, catalog: readonly ItemDef[]): Inventory {
  const kept: Inventory = {};
  for (const { id, maxCount } of catalog) {
    const count = Math.min(inventory[id] ?? 0, maxCount);
    if (count > 0) kept[id] = count;
  }
  return kept;
}

function tryStart(wanted: PrepChoice, input: QuickStartInput): QuickStart | undefined {
  const bike = input.bikes.find((entry) => entry.id === wanted.bikeId);
  if (!bike) return undefined;
  // tại sao: nơi gọi giữ và lưu lại lựa chọn này, nên không được dùng chung túi đồ với đầu vào.
  const choice: PrepChoice = {
    difficultyId: wanted.difficultyId,
    bikeId: wanted.bikeId,
    inventory: { ...wanted.inventory },
    maintain: [...wanted.maintain],
  };
  const result = finalizePrep({
    difficulty: input.difficulties[choice.difficultyId],
    seed: input.seed,
    startWeekday: input.startWeekday,
    bike,
    maintain: choice.maintain,
    inventory: choice.inventory,
    catalog: input.catalog,
    limits: input.limits,
    maintenancePrices: input.maintenancePrices,
  });
  return result.ok ? { choice, result } : undefined;
}

/**
 * Prepares a trip without asking anything. Gives up as little of the last choice as it can: first
 * the bag and the maintenance, and only then the bike and the difficulty.
 */
export function quickStart(input: QuickStartInput): QuickStart {
  const { last, preset, catalog } = input;
  const attempts = last
    ? [
        { ...last, inventory: stillSold(last.inventory, catalog) },
        { ...last, inventory: preset.inventory, maintain: [] },
        preset,
      ]
    : [preset];
  for (const wanted of attempts) {
    const started = tryStart(wanted, input);
    if (started) return started;
  }
  // tại sao: bộ đồ mẫu hỏng là lỗi nội dung; báo ngay thay vì cho đi một chuyến thiếu tiền.
  throw new RangeError('The quick start preset cannot start a trip');
}
