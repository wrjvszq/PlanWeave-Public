export type TimePeriod = {
  name: string;
  subtitle: string;
  kind?: "month";
  year?: number;
  month?: number;
};

export type TimeTask = {
  done: boolean;
};

export type PeriodTimeState = "past" | "current" | "future" | "unscheduled";

const CHINESE_MONTHS = new Map<string, number>([
  ["一月", 1],
  ["二月", 2],
  ["三月", 3],
  ["四月", 4],
  ["五月", 5],
  ["六月", 6],
  ["七月", 7],
  ["八月", 8],
  ["九月", 9],
  ["十月", 10],
  ["十一月", 11],
  ["十二月", 12],
]);

function parseMonthLabel(value: string) {
  const label = value.trim();
  const chineseMonth = CHINESE_MONTHS.get(label);
  if (chineseMonth) return chineseMonth;

  const match = /^(0?[1-9]|1[0-2])(?:月)?$/.exec(label);
  return match ? Number(match[1]) : null;
}

export function parsePeriodMonth(period: TimePeriod) {
  return parseMonthLabel(period.name) ?? parseMonthLabel(period.subtitle);
}

export function getPeriodTimeState(period: TimePeriod, now: Date): PeriodTimeState {
  if (
    period.kind === "month"
    && Number.isInteger(period.year)
    && Number.isInteger(period.month)
    && Number(period.month) >= 1
    && Number(period.month) <= 12
  ) {
    const periodIndex = Number(period.year) * 12 + Number(period.month);
    const currentIndex = now.getFullYear() * 12 + now.getMonth() + 1;
    if (periodIndex < currentIndex) return "past";
    if (periodIndex > currentIndex) return "future";
    return "current";
  }

  const month = parsePeriodMonth(period);
  if (month === null) return "unscheduled";

  const currentMonth = now.getMonth() + 1;
  if (month < currentMonth) return "past";
  if (month > currentMonth) return "future";
  return "current";
}

export function isTaskOverdue(task: TimeTask, period: TimePeriod, now: Date) {
  return !task.done && getPeriodTimeState(period, now) === "past";
}

export function formatSystemTime(now: Date) {
  const hours = now.getHours().toString().padStart(2, "0");
  const minutes = now.getMinutes().toString().padStart(2, "0");
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${hours}:${minutes}`;
}
