// Pure computations of `npm run stats`: no network here, so they are tested without mocks.

export type DailyDownloads = { day: string; downloads: number };
export type WeeklyDownloads = { weekStart: string; downloads: number };

const DAY_MS = 86_400_000;

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Period of `months` months ending yesterday (UTC): npm publishes the counts the day after. */
export function lastMonthsRange(today: Date, months: number): { start: string; end: string } {
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - DAY_MS);
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - months);
  start.setUTCDate(start.getUTCDate() + 1);
  return { start: isoDate(start), end: isoDate(end) };
}

/** Monday (UTC) of the week of `day` (YYYY-MM-DD). */
export function weekStartOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return isoDate(new Date(date.getTime() - daysSinceMonday * DAY_MS));
}

/** Sums the days per week (from Monday), in chronological order. First and last week may be partial. */
export function toWeekly(days: readonly DailyDownloads[]): WeeklyDownloads[] {
  const totals = new Map<string, number>();
  for (const { day, downloads } of days) {
    const week = weekStartOf(day);
    totals.set(week, (totals.get(week) ?? 0) + downloads);
  }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, downloads]) => ({ weekStart, downloads }));
}

/** Text lines with a bar proportional to the series maximum. */
export function formatWeekly(weeks: readonly WeeklyDownloads[], barWidth = 30): string[] {
  const max = Math.max(0, ...weeks.map((w) => w.downloads));
  const digits = String(max).length;
  return weeks.map(({ weekStart, downloads }) => {
    const bar = max === 0 ? "" : "█".repeat(Math.round((downloads / max) * barWidth));
    return `${weekStart}  ${String(downloads).padStart(digits)}  ${bar}`;
  });
}
