import type { TFunction } from 'i18next';
import type { AttendanceCell, AttendanceMonth } from '@/entities/maintenance/schemas';
import { formatCairoTime } from '@/shared/lib/cairo';
import type { ExcelExportConfig } from '@/shared/lib/excel';

/* -------------------------------------------------------------------------- */
/* Garage attendance, as the office reads it                                   */
/*                                                                            */
/* The garage app marks the days (present, absent, leave, sick, with the       */
/* check-in and check-out times of a present day); maint-rust lays out the     */
/* month. The garage works every day: no hours, no lateness, no days off.      */
/* Everything here is read off those cells; nothing is invented.               */
/* -------------------------------------------------------------------------- */

export type Worker = AttendanceMonth['workers'][number];

/** The four answers the garage can give for a day. */
export const MARKED = ['present', 'absent', 'leave', 'sick'] as const;
/** What a square can show: the answers, or the question still open. */
export const SHOWN: string[] = [...MARKED, 'unmarked'];

/** Soft fill + text per day kind. */
export const KIND_TONE: Record<string, string> = {
  present: 'bg-success/15 text-success',
  absent: 'bg-destructive/15 text-destructive',
  leave: 'bg-primary/15 text-primary',
  sick: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
  unmarked: 'border border-dashed border-muted-foreground/40 text-muted-foreground',
  outside: 'text-muted-foreground/40',
  future: '',
};

/** The short code of a day ("ح", "P"…); empty for a day that shows nothing. */
export function kindCode(kind: string, t: TFunction): string {
  return SHOWN.includes(kind) ? t(`attendance.code.${kind}`) : '';
}

/** YYYY-MM moved by `n` months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Present over the days the garage answered; null while it has answered none. */
export function rate(present: number, marked: number): number | null {
  return marked > 0 ? present / marked : null;
}

/** "92%", or a dash when there is nothing to divide. */
export function formatRate(r: number | null): string {
  return r === null ? '—' : `${Math.round(r * 100)}%`;
}

/** Checked in on a day that is over, and never checked out. */
export function openCheckOut(c: AttendanceCell, date: string, today: string): boolean {
  return c.kind === 'present' && !!c.check_in_at && !c.check_out_at && date < today;
}

/* ---------------------------------- month --------------------------------- */

export interface WorkerSummary {
  worker: Worker;
  /** Days with an answer (present, absent, leave, sick). */
  marked: number;
  rate: number | null;
  /** Days before today still waiting for an answer. */
  unmarkedBefore: string[];
  /** Days before today checked in and never checked out. */
  noCheckOut: string[];
}

export interface DayCount {
  /** Workers on the list that day (an answer is due from each). */
  due: number;
  present: number;
}

export interface MonthSummary {
  workers: WorkerSummary[];
  marked: number;
  rate: number | null;
  /** Workers with at least one absent day. */
  absentWorkers: number;
  /** Workers with at least one day not marked (today included). */
  unmarkedWorkers: number;
  /** Per column of `days`. */
  perDay: DayCount[];
}

export function summarise(m: AttendanceMonth): MonthSummary {
  const perDay: DayCount[] = m.days.map(() => ({ due: 0, present: 0 }));
  const workers = m.workers.map((w): WorkerSummary => {
    const unmarkedBefore: string[] = [];
    const noCheckOut: string[] = [];
    w.cells.forEach((c, i) => {
      const date = m.days[i]?.date;
      if (!date) return;
      if (SHOWN.includes(c.kind)) perDay[i].due += 1;
      if (c.kind === 'present') perDay[i].present += 1;
      if (c.kind === 'unmarked' && date < m.today) unmarkedBefore.push(date);
      if (openCheckOut(c, date, m.today)) noCheckOut.push(date);
    });
    const t = w.totals;
    const marked = t.present + t.absent + t.leave + t.sick;
    return { worker: w, marked, rate: rate(t.present, marked), unmarkedBefore, noCheckOut };
  });
  const t = m.totals;
  const marked = t.present + t.absent + t.leave + t.sick;
  return {
    workers,
    marked,
    rate: rate(t.present, marked),
    absentWorkers: m.workers.filter((w) => w.totals.absent > 0).length,
    unmarkedWorkers: m.workers.filter((w) => w.totals.unmarked > 0).length,
    perDay,
  };
}

/* ---------------------------------- today --------------------------------- */

/** Where each worker stands today. A present day with no check-out is still in. */
export const TODAY_GROUPS = ['in', 'left', 'absent', 'leave', 'sick', 'unmarked'] as const;
export type TodayGroup = (typeof TODAY_GROUPS)[number];

export interface TodayEntry {
  worker: Worker;
  cell: AttendanceCell;
}

export interface TodayBoard {
  date: string;
  groups: Record<TodayGroup, TodayEntry[]>;
}

/** Today's board, or null when the month shown is not this month. */
export function todayBoard(m: AttendanceMonth): TodayBoard | null {
  const i = m.days.findIndex((d) => d.is_today);
  if (i < 0) return null;
  const groups = Object.fromEntries(TODAY_GROUPS.map((g) => [g, []])) as unknown as Record<
    TodayGroup,
    TodayEntry[]
  >;
  for (const worker of m.workers) {
    const cell = worker.cells[i];
    if (!cell) continue;
    const g: TodayGroup | undefined =
      cell.kind === 'present'
        ? cell.check_out_at
          ? 'left'
          : 'in'
        : (TODAY_GROUPS as readonly string[]).includes(cell.kind)
          ? (cell.kind as TodayGroup)
          : undefined; // outside the list today
    if (g) groups[g].push({ worker, cell });
  }
  return { date: m.days[i].date, groups };
}

/* ---------------------------------- notes ---------------------------------- */

export interface DayEntry {
  worker: Worker;
  date: string;
  cell: AttendanceCell;
}

/** Every answered day, newest first: the notes list and the day-by-day sheet. */
export function markedDays(m: AttendanceMonth): DayEntry[] {
  const out: DayEntry[] = [];
  for (const worker of m.workers)
    worker.cells.forEach((cell, i) => {
      const date = m.days[i]?.date;
      if (date && (MARKED as readonly string[]).includes(cell.kind))
        out.push({ worker, date, cell });
    });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** One worker's month, newest day first; days not come yet or off the list are left out. */
export function workerDays(
  m: AttendanceMonth,
  w: Worker,
): { date: string; cell: AttendanceCell }[] {
  return w.cells
    .map((cell, i) => ({ date: m.days[i]?.date ?? '', cell }))
    .filter((d) => d.date && SHOWN.includes(d.cell.kind))
    .reverse();
}

/** What a square says when pointed at. */
export function cellTitle(c: AttendanceCell, date: string, t: TFunction, language: string): string {
  const parts = [date, t(`attendance.status.${c.kind}`)];
  if (c.check_in_at)
    parts.push(t('attendance.inAt', { time: formatCairoTime(c.check_in_at, language) }));
  if (c.check_out_at)
    parts.push(t('attendance.outAt', { time: formatCairoTime(c.check_out_at, language) }));
  if (c.note) parts.push(`“${c.note}”`);
  if (c.marked_by) parts.push(t('attendance.markedBy', { name: c.marked_by }));
  return parts.join(' · ');
}

/* ---------------------------------- excel ---------------------------------- */

/** Three sheets: the month's codes, the totals per worker, and every answered day. */
export function attendanceExcel(
  m: AttendanceMonth,
  title: string,
  t: TFunction,
  language: string,
): ExcelExportConfig {
  const s = summarise(m);
  const name = { key: 'worker', header: t('attendance.worker'), width: 24 };
  const workerName = { ...name, accessor: (r: { worker: Worker }) => r.worker.name };
  const count = (k: keyof Worker['totals'], header: string) => ({
    key: k,
    header,
    accessor: (r: WorkerSummary) => r.worker.totals[k],
    type: 'integer' as const,
    total: true,
  });
  const time = (v: string | null) => (v ? formatCairoTime(v, language) : '');
  return {
    filename: `${t('attendance.exportFile')}-${m.month}`,
    sheets: [
      {
        name: t('attendance.sheetGrid'),
        title,
        columns: [
          { ...name, accessor: (w: Worker) => w.name },
          ...m.days.map((d, i) => ({
            key: `d${d.day}`,
            header: String(d.day),
            accessor: (w: Worker) => {
              const k = w.cells[i]?.kind ?? '';
              return k === 'unmarked' ? '' : kindCode(k, t);
            },
            width: 4,
          })),
        ],
        rows: m.workers,
      },
      {
        name: t('attendance.sheetTotals'),
        title,
        totals: true,
        columns: [
          workerName,
          {
            key: 'job',
            header: t('attendance.job'),
            accessor: (r: WorkerSummary) => r.worker.job ?? '',
            width: 18,
          },
          {
            key: 'rate',
            header: t('attendance.rate'),
            accessor: (r: WorkerSummary) => r.rate,
            type: 'percent',
          },
          count('present', t('attendance.totals.present')),
          count('absent', t('attendance.totals.absent')),
          count('leave', t('attendance.totals.leave')),
          count('sick', t('attendance.totals.sick')),
          count('unmarked', t('attendance.totals.unmarked')),
          {
            key: 'noCheckOut',
            header: t('attendance.noCheckOut'),
            accessor: (r: WorkerSummary) => r.noCheckOut.length,
            type: 'integer',
            total: true,
          },
        ],
        rows: s.workers,
      },
      {
        name: t('attendance.sheetDays'),
        title,
        columns: [
          workerName,
          {
            key: 'date',
            header: t('attendance.col.date'),
            accessor: (r: DayEntry) => r.date,
            width: 12,
          },
          {
            key: 'status',
            header: t('attendance.col.status'),
            accessor: (r: DayEntry) => t(`attendance.status.${r.cell.kind}`),
            width: 12,
          },
          {
            key: 'in',
            header: t('attendance.col.checkIn'),
            accessor: (r: DayEntry) => time(r.cell.check_in_at),
            width: 10,
          },
          {
            key: 'out',
            header: t('attendance.col.checkOut'),
            accessor: (r: DayEntry) => time(r.cell.check_out_at),
            width: 10,
          },
          {
            key: 'note',
            header: t('attendance.col.note'),
            accessor: (r: DayEntry) => r.cell.note ?? '',
            width: 40,
          },
          {
            key: 'by',
            header: t('attendance.col.markedBy'),
            accessor: (r: DayEntry) => r.cell.marked_by ?? '',
            width: 18,
          },
        ],
        // Oldest first on paper: a clerk reads the month top to bottom.
        rows: markedDays(m).reverse(),
      },
    ],
  };
}
