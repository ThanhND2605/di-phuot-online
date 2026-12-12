// Half the old badge size after player feedback; width uses the 512×192 texture ratio.
export function remoteLabelScale(cameraDistance: number): number {
  return Math.max(0.5, Math.min(32, cameraDistance * 0.11));
}
