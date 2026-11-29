import type { TFunction } from 'i18next';
import type { AttendanceCell, AttendanceMonth } from '@/entities/maintenance/schemas';
import { formatCairoTime } from '@/shared/lib/cairo';
import type { ExcelExportConfig } from '@/shared/lib/excel';

/* -------------------------------------------------------------------------- */
/* Garage timesheet                                                            */
/*                                                                            */
/* The garage app marks the day and records the clock-in and clock-out; the    */
/* hours are read off those two times here. A day with a clock-in and no       */
/* clock-out is still running only if it is today: an earlier one is a         */
/* clock-out nobody recorded, not a timer.                                     */
/* -------------------------------------------------------------------------- */

export type Worker = AttendanceMonth['workers'][number];

const MINUTE = 60_000;
const MARKED = ['present', 'absent', 'leave', 'sick'];

/** Milliseconds between clock-in and clock-out; null unless both are there and in order. */
export function workedMs(c: AttendanceCell): number | null {
  if (c.kind !== 'present' || !c.check_in_at || !c.check_out_at) return null;
  const ms = Date.parse(c.check_out_at) - Date.parse(c.check_in_at);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/** Clocked in today and not out yet. */
export function isRunning(c: AttendanceCell, isToday: boolean): boolean {
  return isToday && c.kind === 'present' && !!c.check_in_at && !c.check_out_at;
}

/** The worker's closed days added up. A running day joins the total once it closes. */
export function monthMs(w: Worker): number {
  return w.cells.reduce((sum, c) => sum + (workedMs(c) ?? 0), 0);
}

const digits = (n: number, lang: string, width = 1) =>
  n.toLocaleString(lang.startsWith('ar') ? 'ar-EG' : 'en-GB', {
    minimumIntegerDigits: width,
    useGrouping: false,
  });

/** "9h 05m" — whole minutes, rounded down like a time clock. */
export function formatHours(ms: number, t: TFunction, lang: string): string {
  const total = Math.floor(ms / MINUTE);
  return t('attendance.hm', {
    h: digits(Math.floor(total / 60), lang),
    m: digits(total % 60, lang, 2),
  });
}

/** "2:41:05" — the running timer. */
export function formatTimer(ms: number, lang: string): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = digits(Math.floor(s / 3600), lang);
  return `${h}:${digits(Math.floor(s / 60) % 60, lang, 2)}:${digits(s % 60, lang, 2)}`;
}

/** YYYY-MM moved by `n` months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Everything the garage recorded for a day, for the cell's tooltip and screen readers. */
export function cellTitle(c: AttendanceCell, date: string, t: TFunction, lang: string): string {
  const parts = [date, t(`attendance.status.${c.kind}`)];
  if (c.check_in_at)
    parts.push(t('attendance.inAt', { time: formatCairoTime(c.check_in_at, lang) }));
  if (c.check_out_at)
    parts.push(t('attendance.outAt', { time: formatCairoTime(c.check_out_at, lang) }));
  const ms = workedMs(c);
  if (ms !== null) parts.push(formatHours(ms, t, lang));
  if (c.note) parts.push(`“${c.note}”`);
  if (c.marked_by) parts.push(t('attendance.markedBy', { name: c.marked_by }));
  return parts.join(' · ');
}

/** What a day says on paper: "07:27–16:29 (9h 02m)", or its status. */
export function cellText(c: AttendanceCell, t: TFunction, lang: string): string {
  if (c.kind === 'present' && c.check_in_at) {
    const span = [c.check_in_at, c.check_out_at]
      .map((v) => (v ? formatCairoTime(v, lang) : '?'))
      .join('–');
    const ms = workedMs(c);
    return ms === null ? span : `${span} (${formatHours(ms, t, lang)})`;
  }
  return MARKED.includes(c.kind) ? t(`attendance.status.${c.kind}`) : '';
}

/** Two sheets: the timesheet as on screen, and one row per recorded day with its hours. */
export function attendanceExcel(
  m: AttendanceMonth,
  title: string,
  t: TFunction,
  lang: string,
): ExcelExportConfig {
  type Day = { worker: Worker; date: string; cell: AttendanceCell };
  const days: Day[] = m.workers.flatMap((worker) =>
    worker.cells
      .map((cell, i) => ({ worker, date: m.days[i]?.date ?? '', cell }))
      .filter((d) => d.date && MARKED.includes(d.cell.kind)),
  );
  const time = (v: string | null) => (v ? formatCairoTime(v, lang) : '');
  const hours = (ms: number | null) =>
    ms === null ? null : Math.round((ms / 3_600_000) * 100) / 100;
  const worker = { key: 'worker', header: t('attendance.worker'), width: 24 };
  return {
    filename: `${t('attendance.exportFile')}-${m.month}`,
    sheets: [
      {
        name: t('attendance.sheetGrid'),
        title,
        columns: [
          { ...worker, accessor: (w: Worker) => w.name },
          ...m.days.map((d, i) => ({
            key: `d${d.day}`,
            header: String(d.day),
            accessor: (w: Worker) => (w.cells[i] ? cellText(w.cells[i], t, lang) : ''),
            width: 20,
          })),
          {
            key: 'hours',
            header: t('attendance.totalHours'),
            accessor: (w: Worker) => hours(monthMs(w)),
            type: 'number' as const,
          },
        ],
        rows: m.workers,
      },
      {
        name: t('attendance.sheetDays'),
        title,
        totals: true,
        columns: [
          { ...worker, accessor: (d: Day) => d.worker.name },
          {
            key: 'date',
            header: t('attendance.col.date'),
            accessor: (d: Day) => d.date,
            width: 12,
          },
          {
            key: 'status',
            header: t('attendance.col.status'),
            accessor: (d: Day) => t(`attendance.status.${d.cell.kind}`),
            width: 12,
          },
          {
            key: 'in',
            header: t('attendance.col.checkIn'),
            accessor: (d: Day) => time(d.cell.check_in_at),
            width: 10,
          },
          {
            key: 'out',
            header: t('attendance.col.checkOut'),
            accessor: (d: Day) => time(d.cell.check_out_at),
            width: 10,
          },
          {
            key: 'hours',
            header: t('attendance.col.hours'),
            accessor: (d: Day) => hours(workedMs(d.cell)),
            type: 'number',
            total: true,
          },
          {
            key: 'note',
            header: t('attendance.col.note'),
            accessor: (d: Day) => d.cell.note ?? '',
            width: 40,
          },
          {
            key: 'by',
            header: t('attendance.col.markedBy'),
            accessor: (d: Day) => d.cell.marked_by ?? '',
            width: 18,
          },
        ],
        // Worker by worker, each month top to bottom: how payroll reads it.
        rows: days,
      },
    ],
  };
}
