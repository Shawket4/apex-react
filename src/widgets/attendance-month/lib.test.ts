import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { attendanceMonthSchema, type AttendanceMonth } from '@/entities/maintenance/schemas';
import {
  attendanceExcel,
  cellText,
  formatHours,
  formatTimer,
  isRunning,
  monthMs,
  shiftMonth,
  workedMs,
} from './lib';

// Renders keys with their values, so "attendance.hm{"h":"9","m":"02"}".
const t = ((key: string, vars?: Record<string, unknown>) =>
  `${key}${vars ? JSON.stringify(vars) : ''}`) as unknown as TFunction;

const cell = (kind: string, extra: Record<string, string | null> = {}) => ({
  kind,
  check_in_at: null,
  check_out_at: null,
  note: null,
  marked_by: null,
  ...extra,
});

const H = 3_600_000;

function month(): AttendanceMonth {
  return attendanceMonthSchema.parse({
    month: '2026-11',
    first: '2026-11-01',
    last: '2026-11-30',
    today: '2026-11-02',
    days: [1, 2].map((day) => ({
      date: `2026-11-0${day}`,
      day,
      weekday: day,
      is_today: day === 2,
      is_future: false,
    })),
    workers: [
      {
        worker_id: 'a',
        name: 'Amr',
        job: null,
        cells: [
          cell('present', {
            check_in_at: '2026-11-01T05:30:00Z',
            check_out_at: '2026-11-01T14:35:00Z',
          }),
          cell('present', { check_in_at: '2026-11-02T05:00:00Z' }), // still in
        ],
        totals: { present: 2 },
      },
      {
        worker_id: 'b',
        name: 'Bassem',
        job: null,
        cells: [cell('sick', { note: 'flu' }), cell('unmarked')],
        totals: { sick: 1, unmarked: 1 },
      },
    ],
    totals: { present: 2, sick: 1, unmarked: 1 },
  });
}

describe('garage timesheet', () => {
  it('moves months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('reads hours off the two times, and only when both are there and in order', () => {
    const m = month();
    expect(workedMs(m.workers[0].cells[0])).toBe(9 * H + 5 * 60_000);
    expect(workedMs(m.workers[0].cells[1])).toBeNull(); // still in
    expect(
      workedMs(
        cell('present', {
          check_in_at: '2026-11-01T10:00:00Z',
          check_out_at: '2026-11-01T09:00:00Z',
        }),
      ),
    ).toBeNull(); // out before in: bad data, not negative hours
    expect(workedMs(cell('absent', { check_in_at: 'x', check_out_at: 'y' }))).toBeNull();
    expect(monthMs(m.workers[0])).toBe(9 * H + 5 * 60_000); // the running day is not counted yet
  });

  it('runs a timer only for today’s open day', () => {
    const open = month().workers[0].cells[1];
    expect(isRunning(open, true)).toBe(true);
    expect(isRunning(open, false)).toBe(false); // a past open day is a missed clock-out
    expect(isRunning(month().workers[0].cells[0], true)).toBe(false);
  });

  it('formats hours and the timer', () => {
    expect(formatHours(9 * H + 5 * 60_000 + 59_000, t, 'en')).toBe(
      'attendance.hm{"h":"9","m":"05"}',
    );
    expect(formatTimer(2 * H + 41 * 60_000 + 5_000, 'en')).toBe('2:41:05');
    expect(formatTimer(-5, 'en')).toBe('0:00:00');
    expect(formatTimer(65_000, 'ar')).toBe('٠:٠١:٠٥');
  });

  it('writes a day for paper: times and hours, or its status', () => {
    const [amr, bassem] = month().workers;
    expect(cellText(amr.cells[0], t, 'en')).toMatch(/^\d\d:\d\d–\d\d:\d\d \(attendance\.hm/);
    expect(cellText(amr.cells[1], t, 'en')).toMatch(/^\d\d:\d\d–\?$/);
    expect(cellText(bassem.cells[0], t, 'en')).toBe('attendance.status.sick');
    expect(cellText(bassem.cells[1], t, 'en')).toBe('');
  });

  it('exports the timesheet and one row per recorded day with decimal hours', () => {
    const x = attendanceExcel(month(), 'title', t, 'en');
    const [grid, days] = x.sheets;
    expect(grid.rows.length).toBe(2);
    const total = grid.columns.find((c: { key: string }) => c.key === 'hours');
    expect(total?.accessor(grid.rows[0])).toBeCloseTo(9.08);
    expect(days.rows.length).toBe(3); // unmarked days are not rows
    const hours = days.columns.find((c: { key: string }) => c.key === 'hours');
    expect(days.rows.map((r: unknown) => hours?.accessor(r))).toEqual([9.08, null, null]);
  });
});
