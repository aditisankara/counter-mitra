export interface NumericPoint {
  date: string;
  value: number;
}

export interface SeriesStats {
  observations: number;
  first: number;
  latest: number;
  absoluteChange: number;
  percentChange: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  volatility: number;
  direction: "up" | "down" | "flat";
}

function rounded(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function describeSeries(points: NumericPoint[]): SeriesStats | null {
  const clean = points.filter((point) => Number.isFinite(point.value) && point.value >= 0);
  if (!clean.length) return null;
  const values = clean.map((point) => point.value);
  const first = values[0];
  const latest = values[values.length - 1];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const absoluteChange = latest - first;
  const percentChange = first > 0 ? (absoluteChange / first) * 100 : 0;
  return {
    observations: values.length,
    first: rounded(first),
    latest: rounded(latest),
    absoluteChange: rounded(absoluteChange),
    percentChange: rounded(percentChange, 1),
    min: rounded(Math.min(...values)),
    max: rounded(Math.max(...values)),
    mean: rounded(mean),
    median: rounded(median(values)),
    volatility: rounded(Math.sqrt(variance)),
    direction: percentChange > 1 ? "up" : percentChange < -1 ? "down" : "flat",
  };
}
