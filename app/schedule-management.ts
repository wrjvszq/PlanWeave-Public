import { isMonthPeriod, type ManagedPeriod } from "./period-management.ts";

export type LocalDate = { year: number; month: number; day: number };

export type CalendarWeek = {
  id: string;
  start: string;
  end: string;
  dates: string[];
};

function toLocalDate(date: Date): LocalDate {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

function toDate(value: LocalDate) {
  return new Date(value.year, value.month - 1, value.day, 12);
}

function addDays(value: LocalDate, days: number) {
  const date = toDate(value);
  date.setDate(date.getDate() + days);
  return toLocalDate(date);
}

export function formatScheduledDate(value: LocalDate) {
  return `${value.year.toString().padStart(4, "0")}-${value.month.toString().padStart(2, "0")}-${value.day.toString().padStart(2, "0")}`;
}

export function parseScheduledDate(value: string): LocalDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const parsed = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  if (parsed.year < 1970 || parsed.year > 9999 || parsed.month < 1 || parsed.month > 12 || parsed.day < 1 || parsed.day > 31) return null;
  const date = toDate(parsed);
  return date.getFullYear() === parsed.year && date.getMonth() + 1 === parsed.month && date.getDate() === parsed.day ? parsed : null;
}

export function startOfWeek(value: LocalDate) {
  const date = toDate(value);
  const mondayOffset = (date.getDay() + 6) % 7;
  return addDays(value, -mondayOffset);
}

export function getWeeksForMonth(year: number, month: number): CalendarWeek[] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return [];
  const firstWeekStart = startOfWeek({ year, month, day: 1 });
  const lastDay = new Date(year, month, 0, 12).getDate();
  const lastWeekStart = startOfWeek({ year, month, day: lastDay });
  const weeks: CalendarWeek[] = [];
  for (let cursor = firstWeekStart; ; cursor = addDays(cursor, 7)) {
    const dates = Array.from({ length: 7 }, (_, index) => formatScheduledDate(addDays(cursor, index)));
    weeks.push({ id: dates[0], start: dates[0], end: dates[6], dates });
    if (formatScheduledDate(cursor) === formatScheduledDate(lastWeekStart)) break;
  }
  return weeks;
}

export function findMonthPeriodForDate<T extends ManagedPeriod>(periods: T[], scheduledDate: string) {
  const parsed = parseScheduledDate(scheduledDate);
  if (!parsed) return undefined;
  return periods.find((period) => isMonthPeriod(period) && period.year === parsed.year && period.month === parsed.month);
}

