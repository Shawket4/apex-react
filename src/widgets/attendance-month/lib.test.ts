import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { attendanceMonthSchema, type AttendanceMonth } from '@/entities/maintenance/schemas';
import {
  attendanceExcel,
  formatRate,
  kindCode,
  markedDays,
  shiftMonth,
  summarise,
  todayBoard,
  workerDays,
} from './lib';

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

/** Four days, today the 3rd: two workers, the second joined on the 2nd. */
function month(): AttendanceMonth {
  const totals = (o: Record<string, number>) => o;
  return attendanceMonthSchema.parse({
    month: '2026-11',
    first: '2026-11-01',
    last: '2026-11-30',
    today: '2026-11-03',
    days: [1, 2, 3, 4].map((day) => ({
      date: `2026-11-0${day}`,
      day,
      weekday: day,
      is_today: day === 3,
      is_future: day > 3,
    })),
    workers: [
      {
        worker_id: 'a',
        name: 'Amr',
        job: 'Mechanic',
        cells: [
          cell('present', { check_in_at: '2026-11-01T05:00:00Z' }), // never checked out
          cell('absent', { note: 'no call' }),
          cell('present', { check_in_at: '2026-11-03T05:10:00Z' }), // still in
          cell('future'),
        ],
        totals: totals({ present: 2, absent: 1 }),
      },
      {
        worker_id: 'b',
        name: 'Bassem',
        job: null,
        cells: [
          cell('outside'),
          cell('unmarked'),
          cell('present', {
            check_in_at: '2026-11-03T05:00:00Z',
            check_out_at: '2026-11-03T09:00:00Z',
          }),
          cell('future'),
        ],
        totals: totals({ present: 1, unmarked: 1 }),
      },
    ],
    totals: totals({ present: 3, absent: 1, unmarked: 1 }),
  });
}

describe('garage attendance', () => {
  it('moves months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-11', 0)).toBe('2026-11');
  });

  it('shows no code for days outside the list or not come yet', () => {
    expect(kindCode('outside', t)).toBe('');
    expect(kindCode('future', t)).toBe('');
    expect(kindCode('present', t)).toBe('attendance.code.present');
    expect(kindCode('late', t)).toBe('');
  });

  it('reads a month leniently: missing totals and nulls become zeros and dashes', () => {
    const m = attendanceMonthSchema.parse({
      ...month(),
      workers: [{ worker_id: 'w', name: 'W', job: null, cells: [], totals: { present: 1 } }],
      totals: {},
    });
    expect(m.workers[0].totals).toMatchObject({ present: 1, absent: 0, unmarked: 0 });
    expect(m.totals.present).toBe(0);
  });

  it('rates present over answered days, and only past days need following up', () => {
    const s = summarise(month());
    expect(s.marked).toBe(4);
    expect(formatRate(s.rate)).toBe('75%');
    expect(formatRate(s.workers[1].rate)).toBe('100%');
    expect(
      formatRate(
        summarise({ ...month(), workers: [], totals: { ...month().totals, present: 0, absent: 0 } })
          .rate,
      ),
    ).toBe('—');
    expect(s.workers[0].noCheckOut).toEqual(['2026-11-01']); // today's open day is not late
    expect(s.workers[1].unmarkedBefore).toEqual(['2026-11-02']);
    expect(s.absentWorkers).toBe(1);
    expect(s.unmarkedWorkers).toBe(1);
    // Day 1: only Amr is on the list; day 4 has not come.
    expect(s.perDay).toEqual([
      { due: 1, present: 1 },
      { due: 2, present: 0 },
      { due: 2, present: 2 },
      { due: 0, present: 0 },
    ]);
  });

  it('puts everyone on today’s board by where they stand', () => {
    const b = todayBoard(month());
    expect(b?.date).toBe('2026-11-03');
    expect(b?.groups.in.map((e) => e.worker.name)).toEqual(['Amr']);
    expect(b?.groups.left.map((e) => e.worker.name)).toEqual(['Bassem']);
    const past = { ...month(), days: month().days.map((d) => ({ ...d, is_today: false })) };
    expect(todayBoard(past)).toBeNull();
  });

  it('lists answered days newest first, and a worker’s month without the days to come', () => {
    const m = month();
    expect(markedDays(m).map((d) => `${d.worker.name} ${d.date}`)).toEqual([
      'Amr 2026-11-03',
      'Bassem 2026-11-03',
      'Amr 2026-11-02',
      'Amr 2026-11-01',
    ]);
    expect(workerDays(m, m.workers[1]).map((d) => d.cell.kind)).toEqual(['present', 'unmarked']);
  });

  it('exports the grid, the totals with the rate, and every answered day', () => {
    const x = attendanceExcel(month(), 'title', t, 'en');
    expect(x.sheets.map((s) => s.rows.length)).toEqual([2, 2, 4]);
    const totals = x.sheets[1];
    const rateCol = totals.columns.find((c: { key: string }) => c.key === 'rate');
    expect(rateCol?.accessor(totals.rows[0])).toBeCloseTo(2 / 3);
    const days = x.sheets[2];
    expect(days.columns[0].accessor(days.rows[0])).toBe('Amr');
    expect(days.rows[0].date).toBe('2026-11-01'); // oldest first on paper
  });
});
