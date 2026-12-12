import type { NumericPoint } from "./analytics";

function daysAgo(days: number, now = new Date()): string {
  const date = new Date(now);
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

export function demoShopSeries(itemName: string): NumericPoint[] | null {
  if (!/(cardamom|elaichi|elakki|ಏಲಕ್ಕಿ|इलायची)/i.test(itemName)) return null;
  return [
    { date: daysAgo(14), value: 720 },
    { date: daysAgo(7), value: 760 },
    { date: daysAgo(1), value: 800 },
    { date: daysAgo(0), value: 820 },
  ];
}
