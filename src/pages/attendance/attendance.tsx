import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Clock, FileSpreadsheet } from 'lucide-react';
import { isMaintConfigured } from '@/entities/maintenance/api';
import { useAttendanceMonth } from '@/entities/maintenance/queries';
import { cairoToday, formatCairoMonth } from '@/shared/lib/cairo';
import { exportToExcel } from '@/shared/lib/excel';
import { SkeletonSwap } from '@/shared/lib/motion';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { PageShell } from '@/shared/ui/page-shell';
import { Skeleton } from '@/shared/ui/skeleton';
import { attendanceExcel, shiftMonth } from '@/widgets/attendance-month/lib';
import { Timesheet } from '@/widgets/attendance-month/timesheet';
import { MaintError, MaintNotConfigured } from '@/widgets/maintenance/maint-states';

const MONTH = /^\d{4}-\d{2}$/;

/**
 * Garage timesheet, view only: the garage clocks its workers in and out in
 * its own app; the office reads the month here and takes it to Excel.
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
      icon={<Clock className="h-5 w-5" aria-hidden="true" />}
      actions={
        isMaintConfigured ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border bg-card">
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('attendance.prevMonth')}
                title={t('attendance.prevMonth')}
                onClick={() => go(shiftMonth(month, -1))}
              >
                <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
              </Button>
              <span className="min-w-32 px-1 text-center text-sm font-semibold" aria-live="polite">
                {label}
              </span>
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
            </div>
            {month < thisMonth && (
              <Button variant="ghost" size="sm" onClick={() => go(thisMonth)}>
                {t('attendance.thisMonth')}
              </Button>
            )}
            {shown && shown.workers.length > 0 && (
              <Button variant="outline" onClick={() => void exportExcel()} disabled={exporting}>
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                {t('attendance.export')}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {!isMaintConfigured ? (
        <MaintNotConfigured />
      ) : isError && !shown ? (
        <MaintError onRetry={() => void refetch()} retrying={isFetching} />
      ) : (
        <SkeletonSwap loading={!shown} skeleton={<Skeleton className="h-96 rounded-xl" />}>
          {shown &&
            (shown.workers.length === 0 ? (
              <EmptyState
                icon={<Clock className="h-5 w-5" aria-hidden="true" />}
                title={t('attendance.empty.title')}
                description={t('attendance.empty.description')}
              />
            ) : (
              <Timesheet month={shown} />
            ))}
        </SkeletonSwap>
      )}
    </PageShell>
  );
}
