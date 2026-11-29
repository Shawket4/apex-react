import * as React from 'react';
import { useTranslation } from 'react-i18next';
import type { AttendanceCell, AttendanceMonth } from '@/entities/maintenance/schemas';
import { formatCairoDay, formatCairoTime } from '@/shared/lib/cairo';
import { cn } from '@/shared/lib/cn';
import { cellTitle, formatHours, formatTimer, isRunning, monthMs, workedMs } from './lib';

const STATUS_TONE: Record<string, string> = {
  absent: 'bg-destructive/10 text-destructive',
  leave: 'bg-primary/10 text-primary',
  sick: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
};

/** Ticks every second from the clock-in. Its own component, so only it re-renders. */
function LiveTimer({ since }: { since: string }) {
  const { t, i18n } = useTranslation();
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span
      role="timer"
      aria-label={t('attendance.stillIn')}
      className="inline-flex items-center gap-1 rounded bg-success/15 px-1 py-0.5 font-semibold text-success"
    >
      <span
        className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-success"
        aria-hidden="true"
      />
      <bdi className="tabular-nums">{formatTimer(now - Date.parse(since), i18n.language)}</bdi>
    </span>
  );
}

/** One day: in, then the running timer or out + hours; or the day's status. */
function Day({ c, isToday }: { c: AttendanceCell; isToday: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  if (c.kind === 'present' && c.check_in_at) {
    const ms = workedMs(c);
    return (
      <div className="grid justify-items-center gap-0.5 tabular-nums leading-tight">
        <bdi className="font-medium">{formatCairoTime(c.check_in_at, lang)}</bdi>
        {isRunning(c, isToday) ? (
          <LiveTimer since={c.check_in_at} />
        ) : c.check_out_at ? (
          <>
            <bdi className="text-muted-foreground">{formatCairoTime(c.check_out_at, lang)}</bdi>
            {ms !== null && (
              <bdi className="font-semibold text-success">{formatHours(ms, t, lang)}</bdi>
            )}
          </>
        ) : (
          <span className="text-warning">{t('attendance.noClockOut')}</span>
        )}
      </div>
    );
  }
  if (c.kind === 'present')
    return <span className="font-medium">{t('attendance.status.present')}</span>;
  if (STATUS_TONE[c.kind])
    return (
      <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', STATUS_TONE[c.kind])}>
        {t(`attendance.status.${c.kind}`)}
      </span>
    );
  return null; // not marked, not come yet, or off the list: an empty square says it
}

/**
 * The month as a timesheet: workers down, days across, each day showing the
 * times the garage recorded. The names stay put while the days scroll, and
 * the sheet opens on today.
 */
export function Timesheet({ month }: { month: AttendanceMonth }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const scroller = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    // Sideways only, inside the sheet: scrollIntoView would scroll the page too.
    // A screen-space delta works the same in RTL.
    const box = scroller.current;
    const today = box?.querySelector<HTMLElement>('[data-today]');
    if (!box || !today) return;
    const b = box.getBoundingClientRect();
    const d = today.getBoundingClientRect();
    box.scrollLeft += d.left + d.width / 2 - (b.left + b.width / 2);
  }, [month.month]);

  const nameCol =
    'sticky start-0 z-10 w-36 min-w-36 border-e bg-card px-3 text-start md:w-48 md:min-w-48';
  const todayCol = 'bg-primary/[0.04]';

  return (
    <div ref={scroller} className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th scope="col" className={cn(nameCol, 'z-20 border-b py-2.5 font-semibold')}>
              {t('attendance.worker')}
            </th>
            {month.days.map((d) => (
              <th
                key={d.date}
                scope="col"
                data-today={d.is_today || undefined}
                className={cn(
                  'min-w-16 border-b border-e px-1 py-1.5 text-center font-normal last:border-e-0',
                  d.is_today && todayCol,
                )}
              >
                <div className="text-[10px] uppercase text-muted-foreground">
                  {t(`attendance.weekdayShort.${d.weekday}`)}
                </div>
                <div
                  className={cn(
                    'mx-auto mt-0.5 grid h-6 w-6 place-items-center rounded-full text-sm font-semibold tabular-nums',
                    d.is_today && 'bg-primary text-primary-foreground',
                  )}
                >
                  {d.day}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {month.workers.map((w) => {
            const total = monthMs(w);
            return (
              <tr key={w.worker_id}>
                <th scope="row" className={cn(nameCol, 'border-b py-2 font-normal')}>
                  {/* <bdi>: an Arabic name keeps its order without pulling the cell to the far edge. */}
                  <div className="max-w-32 truncate text-sm font-semibold md:max-w-44">
                    <bdi>{w.name}</bdi>
                  </div>
                  {total > 0 && (
                    <div
                      className="text-[11px] tabular-nums text-muted-foreground"
                      title={t('attendance.totalHours')}
                    >
                      {t('attendance.monthHours', { hours: formatHours(total, t, lang) })}
                    </div>
                  )}
                </th>
                {w.cells.map((c, i) => {
                  const d = month.days[i];
                  const title =
                    c.kind === 'future'
                      ? undefined
                      : cellTitle(c, formatCairoDay(d.date, lang), t, lang);
                  return (
                    <td
                      key={d.date}
                      title={title}
                      aria-label={title ? `${w.name} — ${title}` : undefined}
                      className={cn(
                        'h-16 border-b border-e px-1 text-center align-middle last:border-e-0',
                        d.is_today && todayCol,
                        c.kind === 'outside' && 'bg-muted/50',
                      )}
                    >
                      <Day c={c} isToday={d.is_today} />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
