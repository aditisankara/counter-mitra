export interface NumericPoint {
  date: string;
  value: number;
}

export interface SeriesStats {
  observations: number;
  first: number;
  latest: number;
  firstDate: string;
  latestDate: string;
  spanDays: number;
  coveragePct: number;
  absoluteChange: number;
  percentChange: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  volatility: number;
  volatilityPct: number;
  latestVsMedianPct: number;
  quality: "limited" | "moderate" | "strong";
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
  // Upstream data is external and old IndexedDB rows may predate current
  // validation. Discard bad values/dates, sort, and keep the last value for a
  // duplicate date. This prevents a single malformed row from poisoning every
  // aggregate with NaN.
  const byDate = new Map<string, NumericPoint>();
  for (const point of points) {
    if (!Number.isFinite(point.value) || point.value < 0) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(point.date)) continue;
    const epoch = new Date(`${point.date}T00:00:00`).getTime();
    if (!Number.isFinite(epoch)) continue;
    byDate.set(point.date, point);
  }
  const clean = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!clean.length) return null;
  const values = clean.map((point) => point.value);
  const first = values[0];
  const latest = values[values.length - 1];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const volatility = Math.sqrt(variance);
  const absoluteChange = latest - first;
  const percentChange = first > 0 ? (absoluteChange / first) * 100 : 0;
  const med = median(values);
  const firstEpoch = new Date(`${clean[0].date}T00:00:00`).getTime();
  const latestEpoch = new Date(`${clean[clean.length - 1].date}T00:00:00`).getTime();
  const spanDays = Math.max(1, Math.round((latestEpoch - firstEpoch) / 86_400_000) + 1);
  const coveragePct = Math.min(100, Math.round((values.length / spanDays) * 100));
  const volatilityPct = mean > 0 ? (volatility / mean) * 100 : 0;
  const latestVsMedianPct = med > 0 ? ((latest - med) / med) * 100 : 0;
  const quality: SeriesStats["quality"] = values.length >= 14 && coveragePct >= 60
    ? "strong"
    : values.length >= 5 && coveragePct >= 25
      ? "moderate"
      : "limited";
  return {
    observations: values.length,
    first: rounded(first),
    latest: rounded(latest),
    firstDate: clean[0].date,
    latestDate: clean[clean.length - 1].date,
    spanDays,
    coveragePct,
    absoluteChange: rounded(absoluteChange),
    percentChange: rounded(percentChange, 1),
    min: rounded(Math.min(...values)),
    max: rounded(Math.max(...values)),
    mean: rounded(mean),
    median: rounded(med),
    volatility: rounded(volatility),
    volatilityPct: rounded(volatilityPct, 1),
    latestVsMedianPct: rounded(latestVsMedianPct, 1),
    quality,
    direction: percentChange > 1 ? "up" : percentChange < -1 ? "down" : "flat",
  };
}
