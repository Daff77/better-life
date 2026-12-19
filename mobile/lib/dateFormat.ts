const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

interface ParsedDateKey {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

function parseDateKey(dateKey: string): ParsedDateKey | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/**
 * Formats two YYYY-MM-DD keys into a compact Indonesian range label.
 * Examples:
 * - same month & year: "14–20 Des 2026"
 * - different month, same year: "28 Nov–4 Des 2026"
 * - different year: "28 Des 2026–3 Jan 2027"
 */
export function formatShortDateRangeId(startKey: string, endKey: string): string {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  if (!start || !end) return `${startKey}–${endKey}`;

  const startMonth = SHORT_MONTHS_ID[start.month - 1];
  const endMonth = SHORT_MONTHS_ID[end.month - 1];

  if (start.year === end.year && start.month === end.month) {
    if (start.day === end.day) {
      return `${start.day} ${endMonth} ${end.year}`;
    }
    return `${start.day}–${end.day} ${endMonth} ${end.year}`;
  }

  if (start.year === end.year) {
    return `${start.day} ${startMonth}–${end.day} ${endMonth} ${end.year}`;
  }

  return `${start.day} ${startMonth} ${start.year}–${end.day} ${endMonth} ${end.year}`;
}
