import { parsePeriodMonth } from "./time-status.ts";

export type ManagedPeriod = {
  id: string;
  name: string;
  subtitle: string;
  kind?: "month";
  year?: number;
  month?: number;
};

export type PeriodBoard<TTask = { periodId: string; done: boolean }> = {
  periods: ManagedPeriod[];
  tasks: TTask[];
  hiddenPeriodIds?: string[];
  visibleHistoryYears?: number[];
  layoutVersion?: number;
};

export const DEFAULT_LAYOUT_VERSION = 1;
export const PLANNING_PERIOD_ID = "unscheduled";

const CHINESE_MONTH_NAMES = [
  "一月",
  "二月",
  "三月",
  "四月",
  "五月",
  "六月",
  "七月",
  "八月",
  "九月",
  "十月",
  "十一月",
  "十二月",
];

export function isMonthPeriod(period: ManagedPeriod): period is ManagedPeriod & { kind: "month"; year: number; month: number } {
  return period.kind === "month"
    && Number.isInteger(period.year)
    && Number(period.year) >= 1970
    && Number(period.year) <= 9999
    && Number.isInteger(period.month)
    && Number(period.month) >= 1
    && Number(period.month) <= 12;
}

function monthPeriod(year: number, month: number, id: string): ManagedPeriod {
  return {
    id,
    name: month.toString().padStart(2, "0"),
    subtitle: CHINESE_MONTH_NAMES[month - 1],
    kind: "month",
    year,
    month,
  };
}

function nextAvailableId(baseId: string, occupiedIds: Set<string>) {
  if (!occupiedIds.has(baseId)) return baseId;
  let suffix = 2;
  while (occupiedIds.has(`${baseId}-${suffix}`)) suffix += 1;
  return `${baseId}-${suffix}`;
}

export function createYearPeriods(year: number, occupiedIds: Iterable<string> = []) {
  const usedIds = new Set(occupiedIds);
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const id = nextAvailableId(`month-${year}-${month.toString().padStart(2, "0")}`, usedIds);
    usedIds.add(id);
    return monthPeriod(year, month, id);
  });
}

function customPeriod(period: ManagedPeriod): ManagedPeriod {
  const custom = { ...period };
  delete custom.kind;
  delete custom.year;
  delete custom.month;
  return custom;
}

export function getMonthWindow(currentYear: number, currentMonth: number) {
  const normalizedMonth = Math.min(12, Math.max(1, Math.trunc(currentMonth)));
  return Array.from({ length: 3 }, (_, index) => {
    const zeroBasedMonth = normalizedMonth - 1 + index;
    return {
      year: currentYear + Math.floor(zeroBasedMonth / 12),
      month: (zeroBasedMonth % 12) + 1,
    };
  });
}

function monthOrdinal(year: number, month: number) {
  return year * 12 + month;
}

function planningPeriod(): ManagedPeriod {
  return { id: PLANNING_PERIOD_ID, name: "待规划", subtitle: "日期未定" };
}

export function normalizeBoardPeriods<T extends PeriodBoard>(board: T, currentYear: number, currentMonth = 1): T {
  const occupiedIds = new Set(board.periods.map((period) => period.id));
  const claimedMonths = new Set<string>();
  const managed: ManagedPeriod[] = [];
  const custom: ManagedPeriod[] = [];
  let planning: ManagedPeriod | undefined;
  const hasExplicitMonths = board.periods.some(isMonthPeriod);

  board.periods.forEach((period) => {
    if (period.id === PLANNING_PERIOD_ID) {
      planning = planningPeriod();
      return;
    }

    let candidate = period;
    if (!hasExplicitMonths && period.kind === undefined) {
      const parsedMonth = parsePeriodMonth(period);
      if (parsedMonth !== null) candidate = { ...period, kind: "month", year: currentYear, month: parsedMonth };
    }

    if (!isMonthPeriod(candidate)) {
      custom.push(customPeriod(candidate));
      return;
    }

    const key = `${candidate.year}-${candidate.month}`;
    if (claimedMonths.has(key)) {
      custom.push(customPeriod(candidate));
      return;
    }
    claimedMonths.add(key);
    managed.push(monthPeriod(candidate.year, candidate.month, candidate.id));
  });
  planning ??= planningPeriod();
  occupiedIds.add(PLANNING_PERIOD_ID);

  const years = new Set(managed.filter((period) => Number(period.year) <= currentYear).map((period) => period.year as number));
  years.add(currentYear);
  [...years].sort((left, right) => left - right).forEach((year) => {
    for (let month = 1; month <= 12; month += 1) {
      const key = `${year}-${month}`;
      if (claimedMonths.has(key)) continue;
      const id = nextAvailableId(`month-${year}-${month.toString().padStart(2, "0")}`, occupiedIds);
      occupiedIds.add(id);
      claimedMonths.add(key);
      managed.push(monthPeriod(year, month, id));
    }
  });
  getMonthWindow(currentYear, currentMonth).forEach(({ year, month }) => {
    const key = `${year}-${month}`;
    if (claimedMonths.has(key)) return;
    const id = nextAvailableId(`month-${year}-${month.toString().padStart(2, "0")}`, occupiedIds);
    occupiedIds.add(id);
    claimedMonths.add(key);
    managed.push(monthPeriod(year, month, id));
  });

  managed.sort((left, right) => Number(left.year) - Number(right.year) || Number(left.month) - Number(right.month));
  const managedIds = new Set(managed.map((period) => period.id));
  const customIds = new Set(custom.map((period) => period.id));
  const existingHistoricalYears = new Set(managed.filter((period) => Number(period.year) < currentYear).map((period) => Number(period.year)));
  const previousLayoutVersion = Number.isInteger(board.layoutVersion) ? Number(board.layoutVersion) : 0;
  const isFirstLayout = previousLayoutVersion < DEFAULT_LAYOUT_VERSION;
  const hiddenPeriodIds = Array.from(new Set([
    ...(isFirstLayout ? custom.map((period) => period.id) : []),
    ...(board.hiddenPeriodIds ?? []),
  ])).filter((id) => !managedIds.has(id) && id !== PLANNING_PERIOD_ID && customIds.has(id));
  const visibleHistoryYears = Array.from(new Set(board.visibleHistoryYears ?? []))
    .filter((year) => Number.isInteger(year) && existingHistoricalYears.has(year))
    .sort((left, right) => left - right);

  return {
    ...board,
    periods: [...managed, ...custom, planning],
    hiddenPeriodIds,
    visibleHistoryYears,
    layoutVersion: Math.max(previousLayoutVersion, DEFAULT_LAYOUT_VERSION),
  };
}

export function getHistoricalYears(periods: ManagedPeriod[], currentYear: number) {
  return Array.from(new Set(
    periods
      .filter((period) => isMonthPeriod(period) && period.year < currentYear)
      .map((period) => period.year as number),
  )).sort((left, right) => left - right);
}

export function getVisiblePeriods(board: PeriodBoard, currentYear: number, currentMonth: number) {
  const visibleHistoryYears = new Set(board.visibleHistoryYears ?? []);
  const hiddenCustomIds = new Set(board.hiddenPeriodIds ?? []);
  const monthPeriods = board.periods.filter(isMonthPeriod);
  const monthByDate = new Map(monthPeriods.map((period) => [`${period.year}-${period.month}`, period]));
  const history = monthPeriods.filter((period) => period.year < currentYear && visibleHistoryYears.has(period.year));
  const window = getMonthWindow(currentYear, currentMonth)
    .map(({ year, month }) => monthByDate.get(`${year}-${month}`))
    .filter((period): period is ManagedPeriod & { kind: "month"; year: number; month: number } => Boolean(period));
  const custom = board.periods.filter(
    (period) => !isMonthPeriod(period) && period.id !== PLANNING_PERIOD_ID && !hiddenCustomIds.has(period.id),
  );
  const planning = board.periods.filter((period) => period.id === PLANNING_PERIOD_ID);
  return [...history, ...window, ...custom, ...planning];
}

export function getHiddenHistoryTaskIds<T extends { id: string; periodId: string; done: boolean }>(
  board: PeriodBoard<T>,
  currentYear: number,
  currentMonth: number,
) {
  const visibleHistoryYears = new Set(board.visibleHistoryYears ?? []);
  const hiddenHistoricalPeriodIds = new Set(
    board.periods
      .filter((period) => (
        isMonthPeriod(period)
        && monthOrdinal(period.year, period.month) < monthOrdinal(currentYear, currentMonth)
        && !(period.year < currentYear && visibleHistoryYears.has(period.year))
      ))
      .map((period) => period.id),
  );
  return board.tasks
    .filter((task) => !task.done && hiddenHistoricalPeriodIds.has(task.periodId))
    .map((task) => task.id);
}

export function formatPeriodSource(period: ManagedPeriod | undefined) {
  return period && isMonthPeriod(period) ? `${period.year}年${period.month}月` : "未知月份";
}

export function canMoveHistoricalTaskToPeriod(
  period: ManagedPeriod | undefined,
  currentYear: number,
  currentMonth: number,
) {
  return Boolean(period && isMonthPeriod(period) && monthOrdinal(period.year, period.month) >= monthOrdinal(currentYear, currentMonth));
}

export type DisplayManagedPeriod = ManagedPeriod & {
  virtual?: "incomplete";
  summaryCount?: number;
};

export function insertIncompleteSummaryPeriod(
  periods: ManagedPeriod[],
  summaryCount: number,
): DisplayManagedPeriod[] {
  return [{
    id: "virtual-incomplete-history",
    name: "历史未完成",
    subtitle: "过去月份",
    virtual: "incomplete",
    summaryCount,
  }, ...periods];
}
