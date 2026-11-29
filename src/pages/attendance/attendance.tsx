import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileSpreadsheet,
  HeartPulse,
  UserCheck,
  UserX,
} from 'lucide-react';
import { isMaintConfigured } from '@/entities/maintenance/api';
import type { AttendanceMonth } from '@/entities/maintenance/schemas';
import { useAttendanceMonth } from '@/entities/maintenance/queries';
import { cairoToday, formatCairoMonth } from '@/shared/lib/cairo';
import { exportToExcel } from '@/shared/lib/excel';
import { SkeletonSwap } from '@/shared/lib/motion';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { EmptyState } from '@/shared/ui/empty-state';
import { PageShell } from '@/shared/ui/page-shell';
import { Skeleton } from '@/shared/ui/skeleton';
import { StatCard } from '@/shared/ui/stat-card';
import {
  AttendanceFollowUp,
  AttendanceNotes,
} from '@/widgets/attendance-month/attendance-follow-up';
import { AttendanceGrid, AttendanceLegend } from '@/widgets/attendance-month/attendance-grid';
import { AttendanceToday } from '@/widgets/attendance-month/attendance-today';
import { AttendanceWorkerSheet } from '@/widgets/attendance-month/attendance-worker-sheet';
import {
  attendanceExcel,
  formatRate,
  shiftMonth,
  summarise,
  todayBoard,
} from '@/widgets/attendance-month/lib';
import { MaintError, MaintNotConfigured } from '@/widgets/maintenance/maint-states';

const MONTH = /^\d{4}-\d{2}$/;

/**
 * Garage attendance, view only: the garage marks each worker's day in its own
 * app; the office reads it here — who is in today, how the month went, what
 * is still missing — and takes it to Excel.
 */
export default function AttendancePage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const today = cairoToday(); // month 0-indexed, like Date
  const thisMonth = `${today.y}-${String(today.m + 1).padStart(2, '0')}`;
  const asked = params.get('month') ?? '';
  const month = MONTH.test(asked) && asked <= thisMonth ? asked : thisMonth;
  const [y, m] = month.split('-').map(Number);
  const label = formatCairoMonth(y, m - 1, lang);

  const { data, isError, isFetching, refetch } = useAttendanceMonth(month);
  // The previous month stays in `data` while the next loads; never show it as this one.
  const shown = data && data.month === month ? data : undefined;

  const go = (next: string) =>
    setParams(
      (current) => {
        const p = new URLSearchParams(current);
        if (next >= thisMonth) p.delete('month');
        else p.set('month', next);
        return p;
      },
      { replace: true },
    );

  const [exporting, setExporting] = React.useState(false);
  const exportExcel = async () => {
    if (!shown) return;
    setExporting(true);
    try {
      await exportToExcel(
        attendanceExcel(shown, t('attendance.exportTitle', { month: label }), t, lang),
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageShell
      title={t('attendance.title')}
      description={t('attendance.subtitle')}
      icon={<UserCheck className="h-5 w-5" aria-hidden="true" />}
      actions={
        isMaintConfigured && shown && shown.workers.length > 0 ? (
          <Button variant="outline" onClick={() => void exportExcel()} disabled={exporting}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            {t('attendance.export')}
          </Button>
        ) : undefined
      }
    >
      {!isMaintConfigured ? (
        <MaintNotConfigured />
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <CardContent className="flex items-center gap-2 p-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('attendance.prevMonth')}
                title={t('attendance.prevMonth')}
                onClick={() => go(shiftMonth(month, -1))}
              >
                <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
              </Button>
              <h2
                className="min-w-0 flex-1 truncate text-center text-base font-semibold"
                aria-live="polite"
              >
                {label}
              </h2>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('attendance.nextMonth')}
                title={t('attendance.nextMonth')}
                onClick={() => go(shiftMonth(month, 1))}
                disabled={month >= thisMonth}
              >
                <ChevronRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
              </Button>
              {month < thisMonth && (
                <Button variant="outline" size="sm" onClick={() => go(thisMonth)}>
                  {t('attendance.thisMonth')}
                </Button>
              )}
            </CardContent>
          </Card>

          {isError && !shown ? (
            <MaintError onRetry={() => void refetch()} retrying={isFetching} />
          ) : (
            <SkeletonSwap loading={!shown} skeleton={<MonthSkeleton />}>
              {shown &&
                (shown.workers.length === 0 ? (
                  <EmptyState
                    icon={<UserCheck className="h-5 w-5" aria-hidden="true" />}
                    title={t('attendance.empty.title')}
                    description={t('attendance.empty.description')}
                  />
                ) : (
                  <MonthView month={shown} />
                ))}
            </SkeletonSwap>
          )}
        </div>
      )}
    </PageShell>
  );
}

function MonthView({ month }: { month: AttendanceMonth }) {
  const { t } = useTranslation();
  const summary = React.useMemo(() => summarise(month), [month]);
  const board = React.useMemo(() => todayBoard(month), [month]);
  // The id outlives `open` so the sheet keeps its worker while it slides out.
  const [sheet, setSheet] = React.useState<{ id: string | null; open: boolean }>({
    id: null,
    open: false,
  });
  const openWorker = (id: string) => setSheet({ id, open: true });
  const picked = summary.workers.find((s) => s.worker.worker_id === sheet.id) ?? null;
  const totals = month.totals;

  return (
    <div className="flex flex-col gap-4">
      {board && <AttendanceToday board={board} onOpenWorker={openWorker} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label={t('attendance.rate')}
          value={formatRate(summary.rate)}
          subvalue={
            summary.marked > 0
              ? t('attendance.presentOfMarked', { present: totals.present, marked: summary.marked })
              : t('attendance.noneMarked')
          }
          icon={CalendarCheck}
          tone="success"
        />
        <StatCard
          label={t('attendance.totals.absent')}
          value={totals.absent}
          subvalue={t('attendance.workersN', { n: summary.absentWorkers })}
          icon={UserX}
          tone="destructive"
        />
        <StatCard
          label={t('attendance.leaveSick')}
          value={totals.leave + totals.sick}
          subvalue={t('attendance.leaveSickSplit', { leave: totals.leave, sick: totals.sick })}
          icon={HeartPulse}
          tone="primary"
        />
        <StatCard
          label={t('attendance.totals.unmarked')}
          value={totals.unmarked}
          subvalue={
            totals.unmarked > 0
              ? t('attendance.workersN', { n: summary.unmarkedWorkers })
              : t('attendance.allMarked')
          }
          icon={CircleHelp}
          tone={totals.unmarked > 0 ? 'warning' : 'default'}
        />
      </div>

      <AttendanceGrid month={month} summary={summary} onOpenWorker={openWorker} />
      <AttendanceLegend />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <AttendanceFollowUp summary={summary} onOpenWorker={openWorker} />
        <AttendanceNotes month={month} onOpenWorker={openWorker} />
      </div>

      <AttendanceWorkerSheet
        month={month}
        summary={picked}
        open={sheet.open && picked !== null}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
      />
    </div>
  );
}

function MonthSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-32 rounded-lg" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}
