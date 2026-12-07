export const MIN_SPLIT_RATIO = 0.25;
export const MAX_SPLIT_RATIO = 0.75;

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

export function computeSplitRatioFromClientX(
  clientX: number,
  containerLeft: number,
  containerWidth: number
): number {
  if (containerWidth <= 0) return 0.5;
  return clampSplitRatio((clientX - containerLeft) / containerWidth);
}
