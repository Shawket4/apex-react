import { useTranslation } from 'react-i18next';
import type { AttendanceMonth } from '@/entities/maintenance/schemas';
import { useIsMobile } from '@/shared/hooks/use-media-query';
import { formatCairoDay, formatCairoTime } from '@/shared/lib/cairo';
import { cn } from '@/shared/lib/cn';
import { Badge } from '@/shared/ui/badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/shared/ui/sheet';
import { KIND_TONE, SHOWN, formatRate, openCheckOut, workerDays, type WorkerSummary } from './lib';

/**
 * One worker's month, day by day, with everything the garage recorded:
 * times, notes and who marked it. The grid's tooltips say the same, but a
 * phone has no hover.
 */
export function AttendanceWorkerSheet({
  month,
  summary,
  open,
  onOpenChange,
}: {
  month: AttendanceMonth;
  /** The worker shown; kept while the sheet slides out. */
  summary: WorkerSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const isMobile = useIsMobile();
  const w = summary?.worker;
  const days = w ? workerDays(month, w) : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'overflow-y-auto overscroll-contain p-0',
          isMobile
            ? 'max-h-[85dvh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]'
            : 'w-full sm:max-w-md',
        )}
      >
        {/* pe-12 clears the close button in the corner. */}
        <SheetHeader className="border-b bg-muted/40 p-4 pe-12 text-start">
          <SheetTitle className="text-base">
            <span dir="auto">{w?.name}</span>
          </SheetTitle>
          <SheetDescription>
            {w?.job && <span dir="auto">{w.job} · </span>}
            {t('attendance.rateOf', {
              rate: formatRate(summary?.rate ?? null),
              present: w?.totals.present ?? 0,
              marked: summary?.marked ?? 0,
            })}
          </SheetDescription>
          {w && (
            <ul className="flex flex-wrap gap-1.5 pt-1" aria-label={t('attendance.sheetTotals')}>
              {SHOWN.map((k) => (
                <li
                  key={k}
                  className={cn(
                    'rounded px-2 py-0.5 text-xs font-medium tabular-nums',
                    KIND_TONE[k],
                  )}
                >
                  {t(`attendance.status.${k}`)} {w.totals[k as keyof typeof w.totals]}
                </li>
              ))}
            </ul>
          )}
        </SheetHeader>

        {days.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {t('attendance.noDaysYet')}
          </p>
        ) : (
          <ol className="divide-y">
            {days.map(({ date, cell: c }) => (
              <li key={date} className="flex items-start gap-3 px-4 py-2.5">
                <span
                  className={cn(
                    'mt-0.5 grid h-7 w-16 shrink-0 place-items-center rounded-md text-[11px] font-semibold',
                    KIND_TONE[c.kind],
                  )}
                >
                  {t(`attendance.status.${c.kind}`)}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">{formatCairoDay(date, lang)}</span>
                    {c.check_in_at && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {t('attendance.inAt', { time: formatCairoTime(c.check_in_at, lang) })}
                      </span>
                    )}
                    {c.check_out_at && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {t('attendance.outAt', { time: formatCairoTime(c.check_out_at, lang) })}
                      </span>
                    )}
                    {openCheckOut(c, date, month.today) && (
                      <Badge variant="warning" className="px-2 py-0.5">
                        {t('attendance.noCheckOut')}
                      </Badge>
                    )}
                  </div>
                  {c.note && (
                    <p dir="auto" className="mt-1 whitespace-pre-line text-[13px]">
                      {c.note}
                    </p>
                  )}
                  {c.marked_by && (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t('attendance.markedBy', { name: c.marked_by })}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </SheetContent>
    </Sheet>
  );
}
